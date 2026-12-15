#!/usr/bin/env python3
"""Download a recorded pronunciation for every word in data/words.json.

Recordings come from the free dictionary at dictionaryapi.dev (Wiktionary
recordings, CC BY-SA). Each is saved as audio/<word>.mp3 and listed in
audio/index.json, so the app plays it from its own site. Words with no
recording are listed with "" and the app uses the phone's voice.

Run by .github/workflows/audio.yml whenever the word list changes.
"""
import json, re, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORDS = ROOT / "data" / "words.json"
AUDIO = ROOT / "audio"
INDEX = AUDIO / "index.json"
API = "https://api.dictionaryapi.dev/api/v2/entries/en/"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Wordora/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def main():
    AUDIO.mkdir(exist_ok=True)
    index = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    data = json.loads(WORDS.read_text())
    for word in [w["word"] for d in data.get("days", []) for w in d.get("words", [])]:
        key = word.lower()
        if key in index:
            continue
        try:
            entries = json.loads(get(API + urllib.parse.quote(key)))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                index[key] = ""
            print(f"{word}: no entry ({e.code})")
            continue
        except Exception as e:
            print(f"{word}: lookup failed, will retry next run ({e})")
            continue
        urls = [p.get("audio") for e in entries if isinstance(e, dict)
                for p in e.get("phonetics", []) if p.get("audio")]
        url = (next((u for u in urls if u.endswith("-us.mp3")), None)
               or next((u for u in urls if u.endswith("-uk.mp3")), None)
               or (urls[0] if urls else ""))
        if not url.startswith("https://"):
            index[key] = ""
            print(f"{word}: no recording")
            continue
        try:
            mp3 = get(url)
        except Exception as e:
            print(f"{word}: download failed, will retry next run ({e})")
            continue
        name = re.sub(r"[^a-z0-9]+", "-", key).strip("-") + ".mp3"
        (AUDIO / name).write_bytes(mp3)
        index[key] = f"audio/{name}"
        print(f"{word}: saved {name} ({len(mp3)} bytes)")
        time.sleep(0.3)
    INDEX.write_text(json.dumps(dict(sorted(index.items())), indent=2) + "\n")
    print(f"{sum(1 for v in index.values() if v)} recordings, {sum(1 for v in index.values() if not v)} words without one")


if __name__ == "__main__":
    main()
