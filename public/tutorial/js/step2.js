const fs = require("fs");
function logEvent(eventType, fields) {
  const record = { ts: new Date().toISOString(), event_type: eventType, ...fields };
  fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
}
logEvent("TELEM-008", { agent_identity: null, tool: "warehouse.query", authorized: false });
