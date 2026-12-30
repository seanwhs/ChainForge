// Run every agent tool call through one function: check, log, then act.
const fs = require("fs");
const ALLOWED = { "report-agent": ["warehouse.query"] };

function logEvent(eventType, fields) {
  const record = { ts: new Date().toISOString(), event_type: eventType, ...fields };
  fs.appendFileSync("events.jsonl", JSON.stringify(record) + "\n");
}

// identity comes from your sign-in layer, never from the model's output.
async function callTool(identity, name, args, tools, sessionId) {
  const authorized = (ALLOWED[identity] || []).includes(name);
  logEvent("TELEM-008", { agent_identity: identity, tool: name, authorized,
    arguments_summary: Object.keys(args).join(", "), session_id: sessionId });
  if (!authorized) return "refused: not permitted";
  return tools[name](args);
}

const tools = { "warehouse.query": async () => "1 row" };
callTool("report-agent", "warehouse.query", { sql: "SELECT 1" }, tools, "s-1").then(console.log);
callTool(null, "warehouse.query", { sql: "SELECT 2" }, tools, "s-2").then(console.log);
