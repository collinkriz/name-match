# Name Match

Tinder for baby names. Collin and Emily each swipe on their own phone; any name you both swipe right on lands in Matches.

Emily's sisters (Mo, Allison and Riley) swipe their own decks too. They can see everyone's likes, passes and matches, and their likes show up next to Collin and Emily's matches.

## Passcode

Collin and Emily share a passcode, set the first time one of them opens the app. The server checks it before saving anything for either of them (swipes, settings, suggested names), so the sisters can look but can't change any of it. Each phone asks for the code once and remembers it. After 8 wrong tries, the code is locked for 30 minutes. The code can be changed in Settings.

- `index.html`: the whole app (cards, swiping, matches, settings)
- `netlify/functions/api.mts`: tiny backend that saves each person's swipes, suggested names and settings in Netlify Blobs
- Swipes are also kept on each phone, so swiping offline still works and syncs later

## Deploy

Connect this repo to a Netlify site (Add new project → Import from Git). No build command needed; Netlify installs the dependencies and deploys the function automatically.

## Data

- Names: a hand-picked list plus the most popular US names of 2020–2024 from Social Security Administration data, with spelling variants folded into the most common spelling.
- Nicknames: hand-written, plus entries from [carltonnorthern/nicknames](https://github.com/carltonnorthern/nicknames) (Apache License 2.0), filtered to ones in common use today.
