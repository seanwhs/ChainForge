// Run: node mcp_logger.js   (writes events.jsonl)
const fs = require("fs");

function logEvent(eventType, fields) {
  const record = { ts: new Date().toISOString(), event_type: eventType, ...fields };
  fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
}

// Call this where your server handles a tool request. Summarise arguments; never log secrets.
logEvent("TELEM-008", { agent_identity: null, tool: "warehouse.query",
  arguments_summary: "list servers", authorized: false, session_id: "s-1" });
// Call this where your server issues a credential. Log its name, never its value.
logEvent("TELEM-009", { credential_name: "demo_daily", audience: "*", scope: "read",
  ttl_seconds: 86400, issuer_auth: "None" });
