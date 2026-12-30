/**
 * PyYAML-compatible block-style YAML emitter for Sigma rules.
 * Matches `yaml.safe_dump(sort_keys=False, width=104, default_flow_style=False)`:
 * - sequences are NOT indented relative to their key
 * - plain scalars fold at width 104 with continuation indented +2
 * - strings needing quoting get single quotes
 */

function isPlainSafeStart(ch: string): boolean {
  return !"-?:,[]{}#&*!|>'\"%@`".includes(ch);
}

function looksSpecial(s: string): boolean {
  if (s === "" || s === "~" || s === "null" || s === "true" || s === "false" ||
      /^[-+]?(\d+(\.\d+)?|\.inf|\.nan)$/.test(s) || /^(y|n|yes|no|on|off)$/i.test(s)) return true;
  if (/^\s|\s$/.test(s)) return true;
  if (/:\s/.test(s) || s.endsWith(":")) return true;
  if (/ #/.test(s)) return true;
  if (/\t/.test(s)) return true;
  const first = s[0];
  if (!isPlainSafeStart(first)) return true;
  if ((first === "-" || first === "?" || first === ":") && (s.length === 1 || s[1] === " ")) return true;
  return false;
}

function needsQuote(s: string): boolean {
  return looksSpecial(s);
}

function quote(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

/**
 * Fold a long plain scalar with PyYAML's write_plain semantics:
 * at each word boundary (single space), if the column already exceeds best_width,
 * the word starts a continuation line indented by +2.
 */
function foldPlain(keyPrefix: string, text: string, indent: number, width = 104): string {
  const contIndent = " ".repeat(indent + 2);
  // keyPrefix already includes the current indent, so the column starts at its length
  if (keyPrefix.length + text.length <= width || !text.includes(" ")) {
    return keyPrefix + text;
  }
  const words = text.split(" ");
  const lines: string[] = [];
  let line = keyPrefix;
  let col = keyPrefix.length;
  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    if (wi === 0) {
      line += w;
      col += w.length;
      continue;
    }
    if (col > width) {
      lines.push(line);
      line = contIndent + w;
      col = indent + 2 + w.length;
    } else {
      line += " " + w;
      col += 1 + w.length;
    }
  }
  if (line.length) lines.push(line);
  return lines.join("\n");
}

function emitScalar(v: unknown, keyPrefix: string, indent: number): string {
  if (v === null || v === undefined) return keyPrefix + "null";
  if (typeof v === "boolean") return keyPrefix + String(v);
  if (typeof v === "number") return keyPrefix + String(v);
  const s = String(v);
  if (needsQuote(s)) return keyPrefix + quote(s);
  return foldPlain(keyPrefix, s, indent);
}

function emit(node: unknown, indent: number): string[] {
  const pad = " ".repeat(indent);
  const out: string[] = [];
  if (Array.isArray(node)) {
    for (const item of node) {
      if (item !== null && typeof item === "object") {
        const sub = emit(item, indent + 2);
        const first = sub[0];
        out.push(`${pad}- ${first.trimStart()}`);
        for (const l of sub.slice(1)) out.push(pad + "  " + l.trimStart());
      } else {
        out.push(`${pad}- ${scalarInline(item)}`);
      }
    }
    return out;
  }
  if (node !== null && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const key = needsQuote(k) ? quote(k) : k;
      if (v !== null && typeof v === "object") {
        const isList = Array.isArray(v);
        const isEmptyList = isList && (v as unknown[]).length === 0;
        const isEmptyMap = !isList && Object.keys(v as Record<string, unknown>).length === 0;
        if (isEmptyList) {
          out.push(`${pad}${key}: []`);
        } else if (isEmptyMap) {
          out.push(`${pad}${key}: {}`);
        } else if (isList) {
          out.push(`${pad}${key}:`);
          out.push(...emit(v, indent));
        } else {
          out.push(`${pad}${key}:`);
          out.push(...emit(v, indent + 2));
        }
      } else {
        out.push(emitScalar(v, `${pad}${key}: `, indent));
      }
    }
    return out;
  }
  out.push(pad + scalarInline(node));
  return out;
}

function scalarInline(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return String(v);
  if (typeof v === "number") return String(v);
  const s = String(v);
  return needsQuote(s) ? quote(s) : s;
}

/** Top-level dump: emits a mapping document with a trailing newline. */
export function dumpYaml(doc: unknown): string {
  return emit(doc, 0).join("\n") + "\n";
}
