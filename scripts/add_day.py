#!/usr/bin/env python3
"""Add one day's words to data/words.json.

Usage:
    python3 scripts/add_day.py DATE NEW_WORDS.json

DATE is YYYY-MM-DD. NEW_WORDS.json is a JSON list of words, each like:
    {"word": "mitigate", "pos": "verb", "pron": "MIT-uh-gayt",
     "meaning": "to make something less severe.",
     "examples": ["We added a control to mitigate batch effects."]}

The script refuses a word that is already in the file, so no word repeats,
and replaces the entry if the same date is added again.
"""
import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "words.json"
REQUIRED = ("word", "pos", "pron", "meaning", "examples")


def fail(msg):
    sys.exit(f"add_day: {msg}")


def main():
    if len(sys.argv) != 3:
        fail("usage: add_day.py YYYY-MM-DD NEW_WORDS.json")
    date, src = sys.argv[1], Path(sys.argv[2])
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
        fail(f"bad date {date!r}")
    words = json.loads(src.read_text(encoding="utf-8"))
    if not isinstance(words, list) or not words:
        fail("NEW_WORDS.json must be a non-empty list")
    for w in words:
        missing = [k for k in REQUIRED if not w.get(k)]
        if missing:
            fail(f"{w.get('word', '?')}: missing {', '.join(missing)}")
        if not isinstance(w["examples"], list):
            fail(f"{w['word']}: examples must be a list")
        w["word"] = w["word"].strip()

    data = json.loads(DATA.read_text(encoding="utf-8")) if DATA.exists() else {"days": []}
    days = [d for d in data.get("days", []) if d.get("date") != date]
    seen = {w["word"].lower() for d in days for w in d["words"]}
    new = [w["word"].lower() for w in words]
    repeats = sorted(seen.intersection(new)) + sorted({x for x in new if new.count(x) > 1})
    if repeats:
        fail(f"already used: {', '.join(repeats)}")

    days.append({"date": date, "words": [{k: w[k] for k in REQUIRED} for w in words]})
    days.sort(key=lambda d: d["date"])
    DATA.write_text(json.dumps({"days": days}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    total = sum(len(d["words"]) for d in days)
    print(f"added {len(words)} words for {date}; {len(days)} days, {total} words in total")


if __name__ == "__main__":
    main()
