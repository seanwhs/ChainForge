export type Tone = "active" | "bad" | "good";
export type Box = { id: string; label: string; sub: string; x: number; y: number };
export type Frame = { beat: "Problem" | "Technique" | "Insight" | "Recap"; text: string; on: Record<string, Tone>; move?: [string, string]; chip?: string };
export type Scene = { title: string; boxes: Box[]; links: [string, string][]; frames: Frame[] };

const box = (id: string, label: string, sub: string, col: 0 | 1, row: number): Box => ({ id, label, sub, x: col ? 210 : 10, y: 20 + row * 110 });

export const SCENES: Record<"attack" | "agent" | "pipeline", Scene> = {
  attack: {
    title: "The attack, step by step",
    boxes: [box("who", "Unknown caller", "no identity", 0, 0), box("mcp", "MCP tool server", "the go-between", 1, 0), box("cred", "Credential broker", "issues passwords", 1, 1), box("db", "Warehouse", "company data", 0, 1), box("log", "Logs", "what was written", 0, 2), box("rule", "Rules", "DETECT-008", 1, 2)],
    links: [["who", "mcp"], ["mcp", "cred"], ["mcp", "db"], ["db", "log"], ["log", "rule"]],
    frames: [
      { beat: "Problem", text: "A caller connects. The tool server does not ask who they are.", on: { who: "bad", mcp: "active" }, move: ["who", "mcp"], chip: "call" },
      { beat: "Problem", text: "The caller lists database servers through the warehouse tool.", on: { who: "bad", mcp: "bad", db: "active" }, move: ["mcp", "db"], chip: "query" },
      { beat: "Problem", text: "A password that lasts 24 hours is issued with no sign-in check.", on: { mcp: "bad", cred: "bad" }, move: ["mcp", "cred"], chip: "24 h" },
      { beat: "Insight", text: "Nothing crashed. The only trace is what the systems wrote down.", on: { db: "active", log: "active" }, move: ["db", "log"], chip: "record" },
      { beat: "Technique", text: "A rule asks: no identity, not permitted, or a long-lived password?", on: { log: "active", rule: "active" }, move: ["log", "rule"], chip: "check" },
      { beat: "Recap", text: "The records are flagged. A person checks them, blocks the session and replaces the password.", on: { rule: "good", log: "good" } },
    ],
  },
  agent: {
    title: "An agent, with a checkpoint",
    boxes: [box("user", "Person", "gives a goal", 0, 0), box("model", "Model", "chooses a tool", 1, 0), box("gate", "Your code", "checks and logs", 1, 1), box("tool", "Tool", "does the work", 0, 1), box("log", "events.jsonl", "audit record", 1, 2), box("rule", "Chain Forge", "checks the export", 0, 2)],
    links: [["user", "model"], ["model", "gate"], ["gate", "tool"], ["gate", "log"], ["log", "rule"]],
    frames: [
      { beat: "Technique", text: "A person gives the agent a goal.", on: { user: "active", model: "active" }, move: ["user", "model"], chip: "goal" },
      { beat: "Problem", text: "The model picks a tool. Text it has read could have steered that choice.", on: { model: "bad", gate: "active" }, move: ["model", "gate"], chip: "request" },
      { beat: "Technique", text: "Your code, not the model, checks identity and permission.", on: { gate: "active" } },
      { beat: "Technique", text: "It writes the decision to the log, whether allowed or refused.", on: { gate: "active", log: "active" }, move: ["gate", "log"], chip: "log" },
      { beat: "Insight", text: "Only a permitted request reaches the tool.", on: { gate: "good", tool: "good" }, move: ["gate", "tool"], chip: "run" },
      { beat: "Recap", text: "Later you export the log and Greymatter Chain Forge checks it.", on: { log: "good", rule: "good" }, move: ["log", "rule"], chip: "upload" },
    ],
  },
  pipeline: {
    title: "From your systems to a report",
    boxes: [box("sys", "Your systems", "apps, sign-in, database", 0, 0), box("file", "Export", "JSON or CSV", 1, 0), box("map", "Rename fields", "match the names", 1, 1), box("rule", "Detection rules", "13 checks", 0, 1), box("find", "Findings", "flagged records", 0, 2), box("act", "Report", "what to check", 1, 2)],
    links: [["sys", "file"], ["file", "map"], ["map", "rule"], ["rule", "find"], ["find", "act"]],
    frames: [
      { beat: "Technique", text: "Systems record events. Export the ones you need.", on: { sys: "active", file: "active" }, move: ["sys", "file"], chip: "export" },
      { beat: "Problem", text: "Your column names rarely match what the rules expect.", on: { file: "bad", map: "active" }, move: ["file", "map"], chip: "username" },
      { beat: "Technique", text: "Rename them, for example username to user, and add an event type.", on: { map: "active", rule: "active" }, move: ["map", "rule"], chip: "user" },
      { beat: "Insight", text: "A rule with no matching records says “not run”. That is not the same as safe.", on: { rule: "active" } },
      { beat: "Technique", text: "Matching records become findings.", on: { rule: "good", find: "active" }, move: ["rule", "find"], chip: "match" },
      { beat: "Recap", text: "Download the report and investigate each match.", on: { find: "good", act: "good" }, move: ["find", "act"], chip: "report" },
    ],
  },
};
