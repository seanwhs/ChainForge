import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { PublicPage, H } from "@/components/public";
import { DiagramPlayer } from "@/components/diagram/player";
import { CodeTabs } from "../logs/code-tabs";

const LOOP = [["1. A person or system gives a goal", ""], ["2. The model decides which tool to use", "It can be tricked by text it reads."], ["3. Your code checks identity and permission", "Enforce and log here."], ["4. The tool runs", "The database, API or MCP server logs its side."], ["5. The result goes back to the model", "Then it repeats from step 2."]];
const PLACES = [
  ["Code around tool calls, or a gateway", "Yes. Best place.", "It runs every time, and the model cannot skip it."],
  ["Hooks in a coding agent", "Yes, for that agent’s actions.", "The harness runs them at set points. They are not a substitute for server logs."],
  ["Skills", "No, not for logging itself.", "A skill is guidance the model reads. Use it so a coding agent writes the logging code correctly."],
  ["Rules or instruction files", "No, not for logging itself.", "Good for a short standing requirement such as “every tool handler must log”. The model may not follow it."],
  ["Asking the model to write the log", "No.", "It can omit or invent entries, and injected text can tell it to."],
];
const WHEN = [
  ["Designing", "Which tools could hurt us if misused?", "/console/blast", "Attacker reach"],
  ["Building", "Do our tool handlers log the right fields?", "/logs/tutorial", "Logger tutorial"],
  ["Testing", "Does an unauthorised call get flagged?", "/console/analyze", "Check a file"],
  ["Before release", "Which protections are missing?", "/console/posture", "Missing protections"],
  ["Running", "Anything suspicious in this week’s export?", "/console/analyze", "Check a file"],
  ["Practising", "Would the team respond well?", "/console/ttx", "Incident exercise"],
];

export default function AgentsPage() {
  const code = (name: string) => readFileSync(join(process.cwd(), "public", "agents", name), "utf8");
  const files = [["Python agent loop", "guarded_tool.py"], ["JavaScript agent loop", "guarded-tool.js"], ["Claude Code hook", "hook_logger.py"], ["Hook settings", "settings.json"], ["Skill for coding agents", "SKILL.md"]]
    .map(([label, name]) => ({ label, name, code: code(name), folder: "agents" }));
  return (
    <PublicPage title="Agentic workflows: where logging and checking belong" intro="An agent is a model that chooses actions and uses tools in a loop to reach a goal. Because it acts, you need a record of what it did that does not depend on its own account.">
      <section><H>The loop, and where to watch it</H>
        <div className="mb-4"><DiagramPlayer id="agent" /></div>
        <ol className="space-y-2">{LOOP.map(([a, b], i) => <li key={a} className={`rounded-lg border p-3 ${i === 2 ? "border-primary bg-primary/10" : ""}`}><b>{a}</b><p className="text-sm text-muted-foreground">{b}</p></li>)}</ol></section>
      <section><H>Code, hooks, skills or rules?</H>
        <dl className="space-y-3">{PLACES.map(([p, v, why]) => <div key={p} className="border-l-4 border-primary pl-3"><dt className="font-bold">{p}: {v}</dt><dd className="text-muted-foreground">{why}</dd></div>)}</dl></section>
      <section><H>Ready-to-use files</H><CodeTabs files={files} />
        <div className="mt-3 space-y-2 text-sm">
          <p><b>Agent loop:</b> send every tool call through one function. Replace the allow list with your real permission check.</p>
          <p><b>Claude Code:</b> put hook_logger.py in .claude/hooks/ and merge the settings into .claude/settings.json. It records MCP tool calls that ran or failed, not refused ones, so it is an audit trail and will not trip the unauthorised-call rule.</p>
          <p><b>Skill:</b> save SKILL.md as .claude/skills/security-logging/SKILL.md, then ask your coding agent to add logging to a tool handler and review what it wrote.</p>
          <p><a className="text-primary underline" href="https://code.claude.com/docs/en/hooks">Claude Code hooks reference</a></p>
        </div></section>
      <section><H>When to use Greymatter Chain Forge</H>
        <ul className="space-y-3">{WHEN.map(([s, q, h, t]) => <li key={s}><b>{s}.</b> {q} <Link className="text-primary underline" href={h}>{t}</Link></li>)}</ul></section>
      <section><H>Its limits</H><p>It checks exported files after the fact. It is not in the request path and cannot block an agent. The rules cover the listed log types only.</p></section>
    </PublicPage>
  );
}
