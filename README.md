# Wordora

A small web app for 10 advanced English words each weekday, with the meaning,
pronunciation and example sentences for each word. No quizzes.

It installs on an iPhone home screen and works offline after the first visit.

## Add it to your iPhone home screen

1. Open https://max2w.github.io/Wordora/ in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open it from the new **Wordora** icon. It opens full screen, like an app.

## What's in it

- **Today**: the day's 10 words. Swipe left or right, or use the arrows, to see earlier days.
- **All words**: every word so far, newest first, with search and a starred list.
- The speaker button reads a word aloud with the phone's own voice.
- The star keeps a word in your starred list on this phone.

## How new words arrive

All words live in `data/words.json`:

```json
{ "days": [ { "date": "2026-12-15", "words": [
  { "word": "corroborate", "pos": "verb", "pron": "kuh-ROB-uh-rayt",
    "meaning": "to confirm something with more evidence.",
    "examples": ["The second cohort corroborated the association we saw in the first."] }
] } ] }
```

To add a day, write that day's words as a JSON list and run:

```
python3 scripts/add_day.py 2026-12-16 new_words.json
```

The script refuses a word that is already in the file, so no word repeats.
Commit and push `data/words.json`; the app picks up the new day the next time it opens.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The page |
| `manifest.webmanifest`, `icons/` | Home screen name and icon |
| `sw.js` | Offline support |
| `data/words.json` | The words |
| `scripts/add_day.py` | Adds a day's words safely |

All paths are relative, so the app works from any folder of a static host
(GitHub Pages, Netlify, Cloudflare Pages).
