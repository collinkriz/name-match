import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

// One shared store for the family. Strong reads so each phone sees the others' swipes right away.
const store = () => getStore({ name: "name-match", consistency: "strong" });

// a = Collin, b = Emily (the parents). c, d, e = Emily's sisters, who swipe their own decks.
// Anything that changes the parents' data needs the parents' passcode, checked here on the server.
const PARENTS = ["a", "b"];
const SISTERS = ["c", "d", "e"];
const ALL = [...PARENTS, ...SISTERS];
const MAX_FAILS = 8;
const LOCK_MS = 30 * 60 * 1000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function sha(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Auth = { salt: string; hash: string };
type Fails = { n: number; until: number };

// "ok" | "unset" (no passcode yet) | "bad" | "locked" (too many wrong tries)
async function checkCode(s: ReturnType<typeof store>, code: string | null) {
  const auth = (await s.get("auth", { type: "json" })) as Auth | null;
  if (!auth) return "unset";
  const fails = ((await s.get("auth-fails", { type: "json" })) as Fails | null) ?? { n: 0, until: 0 };
  if (fails.until > Date.now()) return "locked";
  if (code && (await sha(auth.salt + code)) === auth.hash) {
    if (fails.n) await s.setJSON("auth-fails", { n: 0, until: 0 });
    return "ok";
  }
  const n = fails.n + 1;
  await s.setJSON("auth-fails", n >= MAX_FAILS ? { n: 0, until: Date.now() + LOCK_MS } : { n, until: 0 });
  return n >= MAX_FAILS ? "locked" : "bad";
}

const denied = (r: string) =>
  r === "locked"
    ? json({ error: "locked", msg: "Too many wrong tries. Try again in 30 minutes." }, 429)
    : r === "unset"
      ? json({ error: "unset" }, 428)
      : json({ error: "bad code" }, 401);

// Keep only well-formed swipe records so bad input can't break the other phones.
function cleanSwipes(input: unknown, who: string) {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== "object") return out;
  for (const [key, v] of Object.entries(input as Record<string, any>)) {
    if (!/^[a-z0-9-]{1,40}$/.test(key) || !v || typeof v !== "object") continue;
    out[key] = {
      who,
      name: String(v.name ?? "").slice(0, 40),
      g: ["g", "b", "n"].includes(v.g) ? v.g : "n",
      like: v.like === true,
      del: v.del === true || undefined,
      t: Number(v.t) || Date.now(),
    };
  }
  return out;
}

export default async (req: Request, context: Context) => {
  const s = store();
  const path = new URL(req.url).pathname.replace(/^\/api\/?/, "");
  const code = req.headers.get("x-nm-code");

  try {
    if (req.method === "GET" && path === "state") {
      const [settings, auth, list, ...sw] = await Promise.all([
        s.get("settings", { type: "json" }),
        s.get("auth", { type: "json" }),
        s.list({ prefix: "custom/" }),
        ...ALL.map((w) => s.get(`swipes/${w}`, { type: "json" })),
      ]);
      const custom = (
        await Promise.all(list.blobs.map((x) => s.get(x.key, { type: "json" })))
      ).filter(Boolean);
      const swipes = Object.fromEntries(ALL.map((w, i) => [w, sw[i] ?? {}]));
      return json({ swipes, settings: settings ?? null, custom, hasCode: !!auth });
    }

    // Set the parents' passcode the first time, or check it after that.
    if (req.method === "POST" && path === "passcode") {
      const b = await req.json();
      const given = String(b?.code ?? "").trim();
      if (given.length < 4 || given.length > 40) return json({ error: "Use 4 to 40 characters." }, 400);
      const existing = await s.get("auth", { type: "json" });
      if (!existing) {
        const salt = crypto.randomUUID();
        const res = await s.setJSON("auth", { salt, hash: await sha(salt + given) }, { onlyIfNew: true });
        if (res && (res as any).modified === false) return json({ error: "taken" }, 409);
        return json({ ok: true, created: true });
      }
      const r = await checkCode(s, given);
      return r === "ok" ? json({ ok: true }) : denied(r);
    }

    // Change the passcode: needs the current one.
    if (req.method === "PUT" && path === "passcode") {
      const r = await checkCode(s, code);
      if (r !== "ok") return denied(r);
      const b = await req.json();
      const next = String(b?.code ?? "").trim();
      if (next.length < 4 || next.length > 40) return json({ error: "Use 4 to 40 characters." }, 400);
      const salt = crypto.randomUUID();
      await s.setJSON("auth", { salt, hash: await sha(salt + next) });
      return json({ ok: true });
    }

    // Each phone sends its player's full list; it replaces what was stored for that player.
    const swipeMatch = path.match(/^swipes\/([a-e])$/);
    if (req.method === "PUT" && swipeMatch) {
      const who = swipeMatch[1];
      if (PARENTS.includes(who)) {
        const r = await checkCode(s, code);
        if (r !== "ok") return denied(r);
      }
      const body = await req.json();
      const clean = cleanSwipes(body, who);
      if (Object.keys(clean).length > 5000) return json({ error: "too many" }, 413);
      await s.setJSON(`swipes/${who}`, clean);
      return json({ ok: true, count: Object.keys(clean).length });
    }

    // Suggested names go into the parents' decks, so only the parents can add them.
    if (req.method === "POST" && path === "custom") {
      const r = await checkCode(s, code);
      if (r !== "ok") return denied(r);
      const b = await req.json();
      const name = String(b?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
      const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!key) return json({ error: "bad name" }, 400);
      const rec = {
        name,
        g: ["g", "b", "n"].includes(b.g) ? b.g : "n",
        by: PARENTS.includes(b.by) ? b.by : "a",
        t: Date.now(),
      };
      await s.setJSON(`custom/${key}`, rec, { onlyIfNew: true });
      return json({ ok: true });
    }

    if (req.method === "PUT" && path === "settings") {
      const r = await checkCode(s, code);
      if (r !== "ok") return denied(r);
      const b = await req.json();
      const defaults: Record<string, string> = { a: "Player 1", b: "Player 2", c: "Mo", d: "Allison", e: "Riley" };
      const rec: Record<string, string> = { last: String(b?.last ?? "").slice(0, 30) };
      for (const w of ALL) rec[w] = String(b?.[w] || defaults[w]).slice(0, 20);
      await s.setJSON("settings", rec);
      return json({ ok: true });
    }

    return json({ error: "not found" }, 404);
  } catch (err) {
    console.error(err);
    return json({ error: "server error" }, 500);
  }
};

export const config: Config = { path: "/api/*" };
