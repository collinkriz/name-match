# Name Match

Tinder for baby names. Collin and Emily each swipe on their own phone; any name you both swipe right on lands in Matches.

- `index.html`: the whole app (cards, swiping, matches, settings)
- `netlify/functions/api.mts`: tiny backend that saves each person's swipes, suggested names and settings in Netlify Blobs
- Swipes are also kept on each phone, so swiping offline still works and syncs later

## Deploy

Connect this repo to a Netlify site (Add new project → Import from Git). No build command needed; Netlify installs the dependencies and deploys the function automatically.

## Data

- Names: a hand-picked list plus the most popular US names of 2020–2024 from Social Security Administration data, with spelling variants folded into the most common spelling.
- Nicknames: hand-written, plus entries from [carltonnorthern/nicknames](https://github.com/carltonnorthern/nicknames) (Apache License 2.0), filtered to ones in common use today.
