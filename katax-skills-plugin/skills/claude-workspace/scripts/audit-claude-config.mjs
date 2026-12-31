#!/usr/bin/env node
// audit-claude-config: inventory and lint of a project's Claude Code workspace.
// Usage: node audit-claude-config.mjs [dir] [--json]
// Exit code: 1 if any finding has severity "error", else 0. No dependencies.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const root = path.resolve(args.find((a) => !a.startsWith("--")) ?? ".");

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", ".next", "coverage", ".venv", "vendor", ".turbo", ".cache"]);
const LIMITS = { claudeMdLines: 200, skillLines: 500, descMax: 1536, descMin: 80 };

const findings = [];
const inventory = [];
const add = (severity, rule, file, message) => findings.push({ severity, rule, file: rel(file), message });
const rel = (p) => (p ? path.relative(root, p).split(path.sep).join("/") || "." : "");
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const lines = (t) => (t === "" ? 0 : t.split(/\r?\n/).length);
const tokens = (t) => Math.round(t.length / 4);

function walk(dir, pred, out = [], depth = 0) {
  if (depth > 8 || !isDir(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, pred, out, depth + 1); }
    else if (pred(p, e.name)) out.push(p);
  }
  return out;
}

// Minimal YAML frontmatter reader: top-level scalar keys, quoted values, folded/indented continuations, simple lists.
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\s*(\r?\n|$)/.exec(text);
  if (!m) return null;
  const data = {};
  let key = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const top = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(raw);
    if (top) {
      key = top[1];
      let v = top[2].trim();
      if (v === ">" || v === "|" || v === ">-" || v === "|-") v = "";
      data[key] = unquote(v);
    } else if (key && /^\s+/.test(raw)) {
      const item = raw.trim().replace(/^-\s+/, "");
      data[key] = (data[key] ? data[key] + " " : "") + unquote(item);
    }
  }
  return { data, body: text.slice(m[0].length) };
}
const unquote = (v) => v.replace(/^'(.*)'$/s, "$1").replace(/^"(.*)"$/s, "$1").replace(/''/g, "'");

// ---------- instruction files (always or path-loaded context) ----------
const isPlugin = exists(path.join(root, ".claude-plugin", "plugin.json"));
const memoryFiles = walk(root, (p, n) => n === "CLAUDE.md" || n === "CLAUDE.local.md" || (n === "AGENTS.md" && path.dirname(p) === root));
const ruleFiles = walk(path.join(root, ".claude", "rules"), (p, n) => n.endsWith(".md"));

let alwaysTokens = 0;
for (const f of memoryFiles) {
  const t = read(f) ?? "";
  const nested = path.dirname(f) !== root && path.dirname(f) !== path.join(root, ".claude");
  const stripped = t.replace(/^<!--[\s\S]*?-->\s*$/gm, "");
  inventory.push({ file: rel(f), kind: nested ? "CLAUDE.md (on demand)" : "CLAUDE.md (always)", lines: lines(t), tokens: tokens(stripped) });
  if (!nested) alwaysTokens += tokens(stripped);
  if (lines(t) > LIMITS.claudeMdLines) add("warn", "claude-md-long", f, `${lines(t)} lines (target < ${LIMITS.claudeMdLines}). Move task-specific parts to skills or path-scoped rules.`);
  checkImports(f, t);
  if (path.basename(f) === "CLAUDE.local.md") {
    const gi = read(path.join(root, ".gitignore")) ?? "";
    if (!/CLAUDE\.local\.md/.test(gi)) add("warn", "local-not-ignored", f, "CLAUDE.local.md is not in .gitignore; personal notes may get committed.");
  }
}
for (const f of ruleFiles) {
  const t = read(f) ?? "";
  const fm = frontmatter(t);
  const scoped = !!fm?.data.paths;
  inventory.push({ file: rel(f), kind: scoped ? `rule (paths: ${fm.data.paths})` : "rule (always)", lines: lines(t), tokens: tokens(t) });
  if (!scoped) alwaysTokens += tokens(t);
  checkImports(f, t);
}

function checkImports(file, text) {
  const dir = path.dirname(file);
  let inFence = false;
  text.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; return; }
    if (inFence) return;
    // code spans: report imports that look intended but are literal
    for (const m of line.matchAll(/`@([^`\s]+)`/g)) {
      if (looksLikePath(m[1]) && resolveImport(dir, m[1])) add("info", "import-in-backticks", file, `line ${i + 1}: \`@${m[1]}\` is inside backticks, so it is NOT imported. Remove the backticks if you meant to import it.`);
    }
    const plain = line.replace(/`[^`]*`/g, "");
    for (const m of plain.matchAll(/(?:^|\s)@([^\s)\]>,;]+)/g)) {
      const p = m[1].replace(/[.:]+$/, "");
      if (!looksLikePath(p)) continue;
      if (p.includes("\\")) { add("error", "import-backslash", file, `line ${i + 1}: @${p} uses backslashes; imports need forward slashes or the file is not loaded.`); continue; }
      if (!resolveImport(dir, p)) add("error", "import-missing", file, `line ${i + 1}: @${p} does not resolve to a file.`);
    }
  });
}
function looksLikePath(p) { return /[/\\]/.test(p) || /\.(md|txt|json|ya?ml)$/i.test(p); }
function resolveImport(dir, p) {
  const clean = p.replace(/[.:]+$/, "").replace(/\\ /g, " ");
  const abs = clean.startsWith("~/") ? path.join(os.homedir(), clean.slice(2)) : path.isAbsolute(clean) || /^[A-Za-z]:\//.test(clean) ? clean : path.join(dir, clean);
  return exists(abs);
}

// ---------- skills ----------
const skillRoots = [path.join(root, ".claude", "skills")];
if (isPlugin) skillRoots.push(path.join(root, "skills"));
const skillNames = new Map();
for (const sr of skillRoots) {
  for (const f of walk(sr, (p, n) => n === "SKILL.md")) {
    const t = read(f) ?? "";
    const dir = path.dirname(f);
    const fm = frontmatter(t);
    inventory.push({ file: rel(f), kind: "skill", lines: lines(t), tokens: tokens(t) });
    if (!fm) { add("error", "skill-no-frontmatter", f, "No YAML frontmatter: Claude has no description to decide when to load it."); continue; }
    const name = fm.data.name || path.basename(dir);
    if (skillNames.has(name)) add("warn", "skill-duplicate-name", f, `Name "${name}" also used by ${rel(skillNames.get(name))}.`);
    skillNames.set(name, f);
    const desc = [fm.data.description, fm.data.when_to_use].filter(Boolean).join(" ");
    if (!fm.data.description) add("error", "skill-no-description", f, "Missing description: it is the trigger.");
    else if (desc.length > LIMITS.descMax) add("error", "skill-desc-long", f, `description + when_to_use = ${desc.length} chars; truncated at ${LIMITS.descMax}. Put the key use case first.`);
    else if (desc.length < LIMITS.descMin) add("warn", "skill-desc-short", f, `description is ${desc.length} chars; say what it does AND when to use it, with trigger phrases.`);
    if (fm.data.description && fm.data["disable-model-invocation"] !== "true" && !/\b(use (it )?(when|for|whenever|before|after)|when the user|triggers?)\b/i.test(desc)) add("info", "skill-desc-no-when", f, "Description doesn't say when to use it (e.g. 'Use when ...').");
    if (lines(t) > LIMITS.skillLines) add("warn", "skill-long", f, `${lines(t)} lines (keep SKILL.md < ${LIMITS.skillLines}); move detail to references/.`);
    // supporting files that SKILL.md never mentions are never found
    for (const sub of ["references", "scripts", "assets", "examples"]) {
      const sd = path.join(dir, sub);
      if (!isDir(sd)) continue;
      const files = walk(sd, () => true);
      const mentionsDir = t.includes(`${sub}/`);
      for (const sf of files) {
        if (!t.includes(path.basename(sf)) && !(sub === "assets" && mentionsDir)) add("warn", "skill-unlinked-file", sf, `Not referenced from ${rel(f)}; Claude won't know to read or run it.`);
      }
    }
  }
}

// ---------- subagents ----------
const agentDirs = [path.join(root, ".claude", "agents")];
if (isPlugin) agentDirs.push(path.join(root, "agents"));
for (const ad of agentDirs) {
  for (const f of walk(ad, (p, n) => n.endsWith(".md"))) {
    const t = read(f) ?? "";
    const fm = frontmatter(t);
    inventory.push({ file: rel(f), kind: "subagent", lines: lines(t), tokens: tokens(t) });
    if (!fm || !fm.data.name || !fm.data.description) { add("error", "agent-frontmatter", f, "Subagents need name and description in frontmatter."); continue; }
    if (!fm.data.tools && !fm.data.disallowedTools) add("info", "agent-all-tools", f, "No tools/disallowedTools: inherits every tool. An allowlist is the only hard restriction.");
    if (!/format|return|report|output/i.test(fm.body)) add("info", "agent-no-output-format", f, "System prompt doesn't define what to return; the parent only sees the final message.");
  }
}

// ---------- settings, hooks, MCP: secrets and broken hook paths ----------
const configFiles = [
  path.join(root, ".mcp.json"),
  path.join(root, ".claude", "settings.json"),
  path.join(root, ".claude", "settings.local.json"),
  path.join(root, "hooks", "hooks.json"),
].filter(exists);
const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}/, /\bsk-ant-[A-Za-z0-9_-]{10,}/, /\bghp_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{30,}/, /Bearer\s+(?!\$\{)[A-Za-z0-9._-]{16,}/,
];
for (const f of configFiles) {
  const t = read(f) ?? "";
  const local = path.basename(f) === "settings.local.json";
  let json;
  try { json = JSON.parse(t); } catch (e) { add("error", "config-invalid-json", f, `Invalid JSON: ${e.message}`); continue; }
  const sev = local ? "warn" : "error";
  if (SECRET_PATTERNS.some((re) => re.test(t))) add(sev, "secret-literal", f, `Looks like a literal secret. Use \${ENV_VAR}${local ? "" : " and rotate the key if it was committed"}.`);
  visit(json, (k, v) => {
    if (typeof v === "string" && /(token|secret|password|api[_-]?key|auth)/i.test(k) && v.length >= 12 && !/\$\{[^}]+\}/.test(v) && !SECRET_PATTERNS.some((re) => re.test(v)))
      add(sev, "secret-literal", f, `"${k}" has a literal value; reference it as \${ENV_VAR}.`);
  });
  const hooks = json.hooks ?? (path.basename(f) === "hooks.json" ? json.hooks : undefined);
  if (hooks) checkHooks(f, hooks);
}
function visit(o, fn, k = "") {
  if (Array.isArray(o)) o.forEach((v) => visit(v, fn, k));
  else if (o && typeof o === "object") for (const [kk, v] of Object.entries(o)) { fn(kk, v); visit(v, fn, kk); }
}
function checkHooks(file, hooks) {
  for (const [event, groups] of Object.entries(hooks)) {
    for (const g of Array.isArray(groups) ? groups : []) {
      for (const h of g.hooks ?? []) {
        if (h.type !== "command" || typeof h.command !== "string") continue;
        for (const m of h.command.matchAll(/\$\{(CLAUDE_PLUGIN_ROOT|CLAUDE_PROJECT_DIR)\}([^"'\s]*)/g)) {
          const target = path.join(root, m[2]);
          if (m[2] && !exists(target)) add("error", "hook-missing-script", file, `${event}: ${m[0]} not found.`);
        }
        if (/\$\{[A-Z_]+\}/.test(h.command) && !/"\$\{[A-Z_]+\}[^"]*"/.test(h.command) && !h.args) add("info", "hook-unquoted-path", file, `${event}: quote path placeholders ("\${CLAUDE_PLUGIN_ROOT}/...") or use exec form with args.`);
      }
    }
  }
}

// ---------- report ----------
const order = { error: 0, warn: 1, info: 2 };
findings.sort((a, b) => order[a.severity] - order[b.severity] || a.file.localeCompare(b.file));
const summary = { root, plugin: isPlugin, alwaysLoadedTokens: alwaysTokens, counts: { error: 0, warn: 0, info: 0 } };
for (const f of findings) summary.counts[f.severity]++;

if (asJson) {
  console.log(JSON.stringify({ summary, inventory, findings }, null, 2));
} else {
  console.log(`Claude workspace audit: ${root}${isPlugin ? " (plugin)" : ""}\n`);
  if (!inventory.length) console.log("No CLAUDE.md, rules, skills or subagents found.\n");
  else {
    console.log("Files:");
    for (const i of inventory) console.log(`  ${i.file}  [${i.kind}]  ${i.lines} lines, ~${i.tokens} tokens`);
    console.log(`\nAlways-loaded instructions (root CLAUDE.md/AGENTS.md + unscoped rules): ~${alwaysTokens} tokens\n`);
  }
  if (!findings.length) console.log("No findings.");
  for (const f of findings) console.log(`${f.severity.toUpperCase().padEnd(5)} ${f.rule}  ${f.file}\n      ${f.message}`);
  console.log(`\n${summary.counts.error} error, ${summary.counts.warn} warn, ${summary.counts.info} info`);
}
process.exit(summary.counts.error ? 1 : 0);
