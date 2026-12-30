"""Usage: python chainforge-convert.py export.csv TELEM-001 yourField=chainforgeField ... > upload.jsonl
Accepts CSV, a JSON array, or JSON lines. Runs locally; sends nothing anywhere."""
import csv, json, sys

path, kind = sys.argv[1], sys.argv[2]
names = dict(pair.split("=", 1) for pair in sys.argv[3:])
with open(path, encoding="utf-8-sig", newline="") as f:
    if path.lower().endswith(".csv"):
        rows = list(csv.DictReader(f))
    else:
        text = f.read().strip()
        rows = json.loads(text) if text.startswith("[") else [json.loads(x) for x in text.splitlines() if x.strip()]
for row in rows:
    out = {names.get(k, k): v for k, v in row.items()}
    out["event_type"] = kind
    print(json.dumps(out))
