const fs = require("fs");
const ALLOWED = new Set(["report-agent"]);
const summarise = (query) => query.trim().split(/\s+/)[0];

function logEvent(eventType, fields) {
  const record = { ts: new Date().toISOString(), event_type: eventType, ...fields };
  try {
    fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
  } catch (err) {
    console.error("LOGGING FAILED:", err.message);
  }
}

// Your request handler. `identity` must come from your sign-in check, never from the request text.
function runTool(identity, tool, query, sessionId) {
  const authorized = ALLOWED.has(identity);
  logEvent("TELEM-008", { agent_identity: identity, tool, authorized,
    arguments_summary: summarise(query), session_id: sessionId });
  if (!authorized) return "refused";
  return "ran"; // do the real work here
}

runTool("report-agent", "warehouse.query", "SELECT 1", "s-1");
runTool(null, "warehouse.query", "SELECT name FROM sys.servers", "s-2");
