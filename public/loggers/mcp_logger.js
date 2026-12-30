// Run: node mcp_logger.js   (writes events.jsonl)
const fs = require("fs");

const REQUIRED = {
  "TELEM-008": ["agent_identity", "tool", "authorized"],
  "TELEM-009": ["credential_name", "ttl_seconds", "issuer_auth"],
  "TELEM-010": ["login_name", "server", "client_host"],
};

function logEvent(eventType, fields) {
  const missing = (REQUIRED[eventType] || []).filter((name) => !(name in fields));
  if (missing.length) throw new Error(`${eventType} is missing: ${missing}`);
  const record = { ts: new Date().toISOString(), event_type: eventType, ...fields };
  fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
}

// Call this where your server handles a tool request. Summarise arguments; never log secrets.
logEvent("TELEM-008", { agent_identity: null, tool: "warehouse.query",
  arguments_summary: "list servers", authorized: false, session_id: "s-1" });
logEvent("TELEM-008", { agent_identity: null, tool: "warehouse.exec",
  arguments_summary: "remote query (redacted)", authorized: false, session_id: "s-1" });
// Call this where your server issues a credential. Log its name, never its value.
logEvent("TELEM-009", { credential_name: "demo_daily", audience: "*", scope: "read",
  ttl_seconds: 86400, issuer_auth: "None" });
// Call this where your database accepts a sign-in.
logEvent("TELEM-010", { login_name: "demo_daily", server: "wh-a", client_host: "sbx-1", result: "success" });
