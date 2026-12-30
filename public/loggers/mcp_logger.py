# Run: python mcp_logger.py   (writes events.jsonl)
import json
from datetime import datetime, timezone

REQUIRED = {
    "TELEM-008": {"agent_identity", "tool", "authorized"},
    "TELEM-009": {"credential_name", "ttl_seconds", "issuer_auth"},
    "TELEM-010": {"login_name", "server", "client_host"},
}

def log_event(event_type, **fields):
    missing = REQUIRED.get(event_type, set()) - fields.keys()
    if missing:
        raise ValueError(f"{event_type} is missing: {sorted(missing)}")
    record = {"ts": datetime.now(timezone.utc).isoformat(), "event_type": event_type, **fields}
    with open("events.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")

# Call this where your server handles a tool request. Summarise arguments; never log secrets.
log_event("TELEM-008", agent_identity=None, tool="warehouse.query",
          arguments_summary="list servers", authorized=False, session_id="s-1")
log_event("TELEM-008", agent_identity=None, tool="warehouse.exec",
          arguments_summary="remote query (redacted)", authorized=False, session_id="s-1")
# Call this where your server issues a credential. Log its name, never its value.
log_event("TELEM-009", credential_name="demo_daily", audience="*", scope="read",
          ttl_seconds=86400, issuer_auth="None")
# Call this where your database accepts a sign-in.
log_event("TELEM-010", login_name="demo_daily", server="wh-a", client_host="sbx-1", result="success")
