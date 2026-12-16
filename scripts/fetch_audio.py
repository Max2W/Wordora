#!/usr/bin/env python3
"""Save a recorded pronunciation for every word in data/words.json.

Recordings are Wiktionary's, kept on Wikimedia Commons (CC BY-SA). The free
dictionary at dictionaryapi.dev says which Commons file belongs to a word;
if it doesn't, the usual Commons names (En-us-<word>.ogg ...) are tried.
Each recording is saved as MP3 (which every iPhone plays), using the MP3
copy Commons makes of every audio file, or ffmpeg if that is missing;, saved as
audio/<word>.mp3 and listed in audio/index.json. Words with no recording are
listed with "" and the app uses the phone's voice for them.

Run by .github/workflows/audio.yml whenever the word list changes.
"""
import json, re, subprocess, tempfile, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORDS = ROOT / "data" / "words.json"
AUDIO = ROOT / "audio"
INDEX = AUDIO / "index.json"
DICT = "https://api.dictionaryapi.dev/api/v2/entries/en/"
COMMONS = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "Wordora/1.0 (https://github.com/Max2W/Wordora; vocabulary app)"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def commons_url(**query):
    """URL of the original file for a Commons page id or title, or None."""
    params = {"action": "query", "prop": "imageinfo", "iiprop": "url", "format": "json", **query}
    data = json.loads(get(COMMONS + "?" + urllib.parse.urlencode(params)))
    for page in data.get("query", {}).get("pages", {}).values():
        for info in page.get("imageinfo", []):
            if info.get("url", "").startswith("https://upload.wikimedia.org/"):
                return info["url"]
    return None


def candidates(word):
    """Commons file URLs to try for a word, US first."""
    found = []
    try:
        entries = json.loads(get(DICT + urllib.parse.quote(word)))
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        entries = []
    phon = [p for e in entries if isinstance(e, dict) for p in e.get("phonetics", []) if p.get("audio")]
    phon.sort(key=lambda p: 0 if p["audio"].endswith("-us.mp3") else 1 if p["audio"].endswith("-uk.mp3") else 2)
    for p in phon:
        m = re.search(r"curid=(\d+)", p.get("sourceUrl", ""))
        if m:
            url = commons_url(pageids=m.group(1))
            if url:
                found.append(url)
    if not found:
        for prefix in ("En-us", "En-uk", "En-au"):
            url = commons_url(titles=f"File:{prefix}-{word}.ogg")
            if url:
                found.append(url)
                break
    return found


def transcoded_mp3(url):
    """Commons keeps an MP3 copy of each audio file next to the original."""
    m = re.match(r"https://upload\.wikimedia\.org/wikipedia/commons/(\w)/(\w\w)/([^?]+)", url)
    if not m or m.group(3).lower().endswith(".mp3"):
        return None
    a, b, name = m.groups()
    return f"https://upload.wikimedia.org/wikipedia/commons/transcoded/{a}/{b}/{name}/{name}.mp3"


def save_mp3(url, dest):
    """Save the recording at url as an MP3, preferring Commons' own MP3 copy."""
    if url.split("?")[0].lower().endswith(".mp3"):
        dest.write_bytes(get(url))
        return
    mp3 = transcoded_mp3(url)
    if mp3:
        try:
            data = get(mp3)
            if data[:3] == b"ID3" or data[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
                dest.write_bytes(data)
                return
        except Exception as e:
            print(f"  no ready-made MP3 ({e}), converting instead")
    to_mp3(get(url), dest)


def to_mp3(raw, dest):
    with tempfile.NamedTemporaryFile(suffix=".src") as src:
        src.write(raw)
        src.flush()
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src.name,
                        "-ac", "1", "-ar", "44100", "-b:a", "64k", str(dest)], check=True)


def main():
    AUDIO.mkdir(exist_ok=True)
    index = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    data = json.loads(WORDS.read_text())
    for word in [w["word"] for d in data.get("days", []) for w in d.get("words", [])]:
        key = word.lower()
        if key in index:
            continue
        try:
            urls = candidates(key)
        except Exception as e:
            print(f"{word}: lookup failed, will retry next run ({e})")
            continue
        if not urls:
            index[key] = ""
            print(f"{word}: no recording, the app will use the phone's voice")
            continue
        name = re.sub(r"[^a-z0-9]+", "-", key).strip("-") + ".mp3"
        try:
            save_mp3(urls[0], AUDIO / name)
        except Exception as e:
            print(f"{word}: download or convert failed, will retry next run ({e})")
            continue
        index[key] = f"audio/{name}"
        print(f"{word}: saved {name} from {urls[0]}")
        time.sleep(0.5)
    INDEX.write_text(json.dumps(dict(sorted(index.items())), indent=2) + "\n")
    print(f"{sum(1 for v in index.values() if v)} recordings, {sum(1 for v in index.values() if not v)} words without one")


if __name__ == "__main__":
    main()
