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

ALLOWED = {"report-agent"}

# Your request handler. `identity` must come from your sign-in check, never from the request text.
def run_tool(identity, tool, query, session_id):
    authorized = identity in ALLOWED
    log_event("TELEM-008", agent_identity=identity, tool=tool, authorized=authorized,
              arguments_summary=summarise(query), session_id=session_id)
    if not authorized:
        return "refused"
    return "ran"  # do the real work here

run_tool("report-agent", "warehouse.query", "SELECT 1", "s-1")
run_tool(None, "warehouse.query", "SELECT name FROM sys.servers", "s-2")
