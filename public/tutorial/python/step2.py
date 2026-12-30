import json
from datetime import datetime, timezone

def log_event(event_type, **fields):
    record = {"ts": datetime.now(timezone.utc).isoformat(), "event_type": event_type, **fields}
    with open("events.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")

log_event("TELEM-008", agent_identity=None, tool="warehouse.query", authorized=False)
