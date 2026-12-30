import json
from datetime import datetime, timezone

record = {"ts": datetime.now(timezone.utc).isoformat(), "event_type": "TELEM-008",
          "agent_identity": None, "tool": "warehouse.query", "authorized": False}
with open("events.jsonl", "a", encoding="utf-8") as f:
    f.write(json.dumps(record) + "\n")
