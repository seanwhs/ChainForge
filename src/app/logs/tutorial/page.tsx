import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { PublicPage, H } from "@/components/public";
import { Lesson } from "./lesson";

const STEPS = [
  { title: "Write one record", text: "A security log answers: when, what kind of event, who, what they did and whether it was allowed. Write those as one JSON object on one line. This format is called JSON Lines. Append to the file so earlier records survive.", check: "events.jsonl now has one line. “null” for the identity means nobody was identified, which is worth recording." },
  { title: "Turn it into a function", text: "You will log from many places. One function adds the time (in UTC) and the event type, so callers only supply what happened and every record has the same shape.", check: "Run it twice. You should get two more lines, each with a different or later time." },
  { title: "Make it safe", text: "Logs get copied and read by many people, so never write passwords, tokens or query values. Keep a short summary. If the log cannot be written, report it loudly without crashing your app.", check: "The new line says SELECT and nothing about the token." },
  { title: "Put it where the action happens", text: "Log at the point where your code decides to allow or refuse. Log both outcomes: refusals show probing, and successes show what was done. Take the identity from your sign-in check, not from what the caller claims.", check: "Two records appear. The second has no identity and authorized is false. Upload the file and the MCP rule should flag it." },
];
const MISTAKES = [
  ["Writing sentences such as “user did a thing”", "Use named fields, so rules can read them."],
  ["Renaming fields between versions", "Keep the names on the Get logs page."],
  ["Local time without a zone", "Use UTC, ending in Z or +00:00."],
  ["Text “false” in one place, false in another", "Use real true, false and null."],
  ["Logging only errors", "Log normal activity too, or you cannot tell what is unusual."],
];

export default function TutorialPage() {
  const read = (path: string) => ({ path: `/${path}`, code: readFileSync(join(process.cwd(), "public", path), "utf8") });
  const files = (dir: string, name: (n: number) => string) => [1, 2, 3, 4].map((n) => read(`tutorial/${dir}/${name(n)}`));
  const langs = [
    { label: "JavaScript", run: "node FILE", files: files("js", (n) => `step${n}.js`) },
    { label: "Python", run: "python FILE", files: files("python", (n) => `step${n}.py`) },
    { label: "Java 11+", run: "java FILE", files: files("java", (n) => `Step${n}.java`) },
    { label: "C++17", run: "g++ -std=c++17 FILE -o logger && ./logger", files: files("cpp", (n) => `step${n}.cpp`) },
  ];
  return (
    <PublicPage title="Tutorial: write your first security logger" intro="Four short steps for developers, from one line in a file to logging inside a request handler. No logging library needed.">
      <Lesson langs={langs} steps={STEPS} />
      <section><H>Common mistakes</H><ul className="space-y-2">{MISTAKES.map(([a, b]) => <li key={a}><b>{a}.</b> {b}</li>)}</ul></section>
      <section><H>Before using this in production</H><p>Use your language’s logging and JSON libraries. Make writes safe across threads and processes, rotate files, restrict who can read them and send copies to a central store that the application cannot edit.</p></section>
      <section><H>Your turn</H><p>Add a log to the place where your app issues a credential: type TELEM-009, with credential_name, ttl_seconds and issuer_auth. Then <Link className="text-primary underline" href="/console/analyze">upload your file</Link>. A lifetime over 3600 seconds should be flagged.</p></section>
    </PublicPage>
  );
}
