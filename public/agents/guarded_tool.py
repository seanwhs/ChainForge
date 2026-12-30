"""Run every agent tool call through one function: check, log, then act."""
import json
from datetime import datetime, timezone

ALLOWED = {"report-agent": {"warehouse.query"}}  # who may use which tool

def log_event(event_type, **fields):
    record = {"ts": datetime.now(timezone.utc).isoformat(), "event_type": event_type, **fields}
    with open("events.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")

def call_tool(identity, name, args, tools, session_id):
    """identity comes from your sign-in layer, never from the model's output."""
    authorized = name in ALLOWED.get(identity, set())
    log_event("TELEM-008", agent_identity=identity, tool=name, authorized=authorized,
              arguments_summary=", ".join(sorted(args)), session_id=session_id)  # names, not values
    if not authorized:
        return "refused: not permitted"  # goes back to the model as the tool result
    return tools[name](**args)

if __name__ == "__main__":
    tools = {"warehouse.query": lambda sql: "1 row"}
    print(call_tool("report-agent", "warehouse.query", {"sql": "SELECT 1"}, tools, "s-1"))
    print(call_tool(None, "warehouse.query", {"sql": "SELECT 2"}, tools, "s-2"))
