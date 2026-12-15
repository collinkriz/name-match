import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

// One shared store for the household. Strong reads so each phone sees the other's swipes right away.
const store = () => getStore({ name: "name-match", consistency: "strong" });
const PLAYERS = ["a", "b"];
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// Keep only well-formed swipe records so bad input can't break the other phone.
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

  try {
    if (req.method === "GET" && path === "state") {
      const [a, b, settings, list] = await Promise.all([
        s.get("swipes/a", { type: "json" }),
        s.get("swipes/b", { type: "json" }),
        s.get("settings", { type: "json" }),
        s.list({ prefix: "custom/" }),
      ]);
      const custom = (
        await Promise.all(list.blobs.map((x) => s.get(x.key, { type: "json" })))
      ).filter(Boolean);
      return json({ swipes: { a: a ?? {}, b: b ?? {} }, settings: settings ?? null, custom });
    }

    // Each phone sends its player's full list; it replaces what was stored for that player.
    const swipeMatch = path.match(/^swipes\/([ab])$/);
    if (req.method === "PUT" && swipeMatch) {
      const who = swipeMatch[1];
      const body = await req.json();
      const clean = cleanSwipes(body, who);
      if (Object.keys(clean).length > 5000) return json({ error: "too many" }, 413);
      await s.setJSON(`swipes/${who}`, clean);
      return json({ ok: true, count: Object.keys(clean).length });
    }

    if (req.method === "POST" && path === "custom") {
      const b = await req.json();
      const name = String(b?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
      const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!key) return json({ error: "bad name" }, 400);
      const rec = {
        name,
        g: ["g", "b", "n"].includes(b.g) ? b.g : "n",
        by: PLAYERS.includes(b.by) ? b.by : "a",
        t: Date.now(),
      };
      await s.setJSON(`custom/${key}`, rec, { onlyIfNew: true });
      return json({ ok: true });
    }

    if (req.method === "PUT" && path === "settings") {
      const b = await req.json();
      const rec = {
        a: String(b?.a ?? "Player 1").slice(0, 20),
        b: String(b?.b ?? "Player 2").slice(0, 20),
        last: String(b?.last ?? "").slice(0, 30),
      };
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
