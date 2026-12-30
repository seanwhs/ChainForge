# Run: python mcp_logger.py   (writes events.jsonl)
import json
from datetime import datetime, timezone

def log_event(event_type, **fields):
    record = {"ts": datetime.now(timezone.utc).isoformat(), "event_type": event_type, **fields}
    with open("events.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")

# Call this where your server handles a tool request. Summarise arguments; never log secrets.
log_event("TELEM-008", agent_identity=None, tool="warehouse.query",
          arguments_summary="list servers", authorized=False, session_id="s-1")
# Call this where your server issues a credential. Log its name, never its value.
log_event("TELEM-009", credential_name="demo_daily", audience="*", scope="read",
          ttl_seconds=86400, issuer_auth="None")
