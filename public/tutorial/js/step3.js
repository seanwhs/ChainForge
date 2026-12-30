const fs = require("fs");
const summarise = (query) => query.trim().split(/\s+/)[0]; // keep the verb, drop the values

function logEvent(eventType, fields) {
  const record = { ts: new Date().toISOString(), event_type: eventType, ...fields };
  try {
    fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
  } catch (err) {
    console.error("LOGGING FAILED:", err.message); // tell someone, but keep serving
  }
}
logEvent("TELEM-008", { agent_identity: null, tool: "warehouse.query", authorized: false,
  arguments_summary: summarise("SELECT * FROM users WHERE token = 'abc'") });
