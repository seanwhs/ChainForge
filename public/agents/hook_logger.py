"""Claude Code hook: records MCP tool calls that ran. Reads the event as JSON on stdin."""
import json, os, sys
from datetime import datetime, timezone

try:
    event = json.load(sys.stdin)
    record = {
        "ts": datetime.now(timezone.utc).isoformat(), "event_type": "TELEM-008",
        "agent_identity": "claude-code/" + event.get("agent_id", "main"),
        "tool": event["tool_name"], "authorized": True,  # it ran, so it was permitted
        "arguments_summary": ", ".join(sorted(event.get("tool_input") or {})),
        "session_id": event.get("session_id"),
    }
    path = os.path.join(os.environ.get("CLAUDE_PROJECT_DIR", "."), "events.jsonl")
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")
except Exception as err:
    print("audit hook failed:", err, file=sys.stderr)
