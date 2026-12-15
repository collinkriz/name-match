# Name Match

Tinder for baby names. Collin and Emily each swipe on their own phone; any name you both swipe right on lands in Matches.

- `index.html`: the whole app (cards, swiping, matches, settings)
- `netlify/functions/api.mts`: tiny backend that saves each person's swipes, suggested names and settings in Netlify Blobs
- Swipes are also kept on each phone, so swiping offline still works and syncs later

## Deploy

Connect this repo to a Netlify site (Add new project → Import from Git). No build command needed; Netlify installs the dependencies and deploys the function automatically.
