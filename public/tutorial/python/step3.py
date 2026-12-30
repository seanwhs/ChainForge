import json, sys
from datetime import datetime, timezone

def summarise(query):
    return (query.split() or [""])[0]  # keep the verb, drop the values

def log_event(event_type, **fields):
    record = {"ts": datetime.now(timezone.utc).isoformat(), "event_type": event_type, **fields}
    try:
        with open("events.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")
    except OSError as err:
        print("LOGGING FAILED:", err, file=sys.stderr)  # tell someone, but keep serving

log_event("TELEM-008", agent_identity=None, tool="warehouse.query", authorized=False,
          arguments_summary=summarise("SELECT * FROM users WHERE token = 'abc'"))
