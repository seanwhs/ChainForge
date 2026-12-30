const fs = require("fs");
const record = { ts: new Date().toISOString(), event_type: "TELEM-008",
  agent_identity: null, tool: "warehouse.query", authorized: false };
fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
