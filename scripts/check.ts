// Checks this repo. CI runs each part as its own required check.
//
//   bun run check             everything
//   bun run check lint        every skill parses and follows the house format
//   bun run check fixtures    every eval fixture is well formed and every skill has enough of them
//   bun run check index       index.json is up to date and its state fields follow the rules
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { diffProblems, newSideLines } from "./lib/diff";
import { buildIndex, indexProblems, PUBLISHER_RE, readIndex, renderIndex, RESERVED_PUBLISHERS } from "./lib/index";
import { LANGUAGES, lintSkill, NAME_RE, parseSkill, readSkillDirs } from "./lib/skill";

const root = join(import.meta.dir, "..");

/** Skills that can't be measured on a diff, with the reason. */
const NO_FIXTURES: Record<string, string> = {
  "phuzle/ci-doctor": "it reads CI logs, not diffs",
};

function lint(): string[] {
  const out: string[] = [];
  for (const d of readSkillDirs(root)) {
    if (!PUBLISHER_RE.test(d.publisher)) out.push(`skills/${d.publisher}: a publisher folder is kebab-case`);
    if (RESERVED_PUBLISHERS.includes(d.publisher)) out.push(`skills/${d.publisher}: "${d.publisher}" is a name corev keeps for itself`);
    if (!NAME_RE.test(d.name)) out.push(`${d.dir}: a skill folder is kebab-case`);
    out.push(...d.problems.map((p) => `${d.dir}: ${p}`));
    const md = d.files["SKILL.md"];
    if (!md) {
      out.push(`${d.dir}: no SKILL.md`);
      continue;
    }
    if (new TextEncoder().encode(md).length > 64 * 1024) out.push(`${d.dir}/SKILL.md is larger than 64 KB`);
    const s = parseSkill(md, d.name);
    if (Array.isArray(s)) {
      out.push(...s.map((p) => `${d.dir}/SKILL.md: ${p}`));
      continue;
    }
    const rest = Object.fromEntries(Object.entries(d.files).filter(([p]) => p !== "SKILL.md"));
    out.push(...lintSkill(s, rest).map((p) => `${d.dir}/SKILL.md: ${p}`));
    for (const f of Object.keys(rest)) if (!f.startsWith("references/")) out.push(`${d.dir}/${f}: other files go in references/`);
  }
  return out;
}

interface Fixture {
  description: string;
  language: string;
  diff: string;
  expect: { path: string; line: number; mentions: string[] }[];
  clean: boolean;
}

function fixtures(): string[] {
  const out: string[] = [];
  const skills = new Map(readSkillDirs(root).map((d) => [`${d.publisher}/${d.name}`, d]));
  const base = join(root, "fixtures");
  const counts = new Map<string, { seeded: number; clean: number }>();
  for (const publisher of existsSync(base) ? readdirSync(base).sort() : []) {
    for (const name of readdirSync(join(base, publisher)).sort()) {
      const id = `${publisher}/${name}`;
      if (!skills.has(id)) out.push(`fixtures/${id}: no skill at skills/${id}`);
      const c = { seeded: 0, clean: 0 };
      counts.set(id, c);
      for (const file of readdirSync(join(base, publisher, name)).sort()) {
        const where = `fixtures/${id}/${file}`;
        if (!/^[a-z0-9]+(-[a-z0-9]+)*\.json$/.test(file)) {
          out.push(`${where}: name fixtures in kebab-case, ending in .json`);
          continue;
        }
        let f: Fixture;
        try {
          f = JSON.parse(readFileSync(join(base, publisher, name, file), "utf8"));
        } catch (e) {
          out.push(`${where}: not valid JSON (${(e as Error).message})`);
          continue;
        }
        const keys = Object.keys(f).sort().join(",");
        if (keys !== "clean,description,diff,expect,language") {
          out.push(`${where}: keys must be exactly clean, description, diff, expect, language; got ${keys}`);
          continue;
        }
        if (typeof f.description !== "string" || f.description.trim().length <= 10) out.push(`${where}: describe the case in a sentence`);
        if (!(LANGUAGES as readonly string[]).includes(f.language)) out.push(`${where}: unknown language "${f.language}"`);
        if (typeof f.clean !== "boolean" || !Array.isArray(f.expect)) {
          out.push(`${where}: clean is true or false and expect is a list`);
          continue;
        }
        if (f.clean ? f.expect.length !== 0 : f.expect.length === 0) out.push(`${where}: a clean case expects nothing; a seeded case expects at least one finding`);
        if (f.clean) c.clean++;
        else c.seeded++;
        const dp = typeof f.diff === "string" ? diffProblems(f.diff) : ["diff must be text"];
        out.push(...dp.map((p) => `${where}: diff: ${p}`));
        if (dp.length) continue;
        const lines = newSideLines(f.diff);
        for (const [i, e] of f.expect.entries()) {
          if (Object.keys(e).sort().join(",") !== "line,mentions,path") {
            out.push(`${where}: expect[${i}] has exactly path, line and mentions`);
            continue;
          }
          if (!Number.isInteger(e.line) || e.line < 1) out.push(`${where}: expect[${i}].line is a line number`);
          else if (!lines.get(e.path)?.has(e.line)) out.push(`${where}: expect[${i}]: ${e.path}:${e.line} is not a new-side line inside a hunk`);
          if (!Array.isArray(e.mentions) || !e.mentions.length || e.mentions.some((m) => typeof m !== "string" || !m || m.trim() !== m)) {
            out.push(`${where}: expect[${i}].mentions lists words a finding must contain, without spaces around them`);
          }
        }
      }
    }
  }
  for (const id of skills.keys()) {
    if (NO_FIXTURES[id]) continue;
    const c = counts.get(id) ?? { seeded: 0, clean: 0 };
    if (c.seeded < 2 || c.clean < 1) out.push(`skills/${id}: needs at least 2 seeded fixtures and 1 clean one in fixtures/${id}/ (has ${c.seeded} and ${c.clean})`);
  }
  for (const id of Object.keys(NO_FIXTURES)) if (!skills.has(id)) out.push(`scripts/check.ts: NO_FIXTURES lists ${id}, which doesn't exist`);
  return out;
}

function index(): string[] {
  const current = existsSync(join(root, "index.json")) ? readFileSync(join(root, "index.json"), "utf8") : "";
  let prev;
  try {
    prev = readIndex(root);
  } catch (e) {
    return [`index.json is not valid JSON: ${(e as Error).message}`];
  }
  const { index, problems } = buildIndex(root, prev);
  const out = [...problems, ...indexProblems(index)];
  if (renderIndex(index) !== current) {
    const was = new Map(prev.skills.map((e) => [`${e.publisher}/${e.name}`, JSON.stringify(e)]));
    const stale = index.skills.filter((e) => was.get(`${e.publisher}/${e.name}`) !== JSON.stringify(e)).map((e) => `${e.publisher}/${e.name}`);
    const gone = prev.skills.filter((e) => !index.skills.some((x) => x.publisher === e.publisher && x.name === e.name)).map((e) => `${e.publisher}/${e.name}`);
    out.push(`index.json is out of date (${[...stale, ...gone.map((g) => `${g} removed`)].join(", ") || "formatting"}): run bun run index and commit it`);
  }
  return out;
}

const parts = { lint, fixtures, index } as const;
const pick = process.argv.slice(2);
const unknown = pick.filter((p) => !(p in parts));
if (unknown.length) {
  console.error(`unknown check: ${unknown.join(", ")} (known: ${Object.keys(parts).join(", ")})`);
  process.exit(2);
}
let failed = false;
for (const [name, run] of Object.entries(parts)) {
  if (pick.length && !pick.includes(name)) continue;
  const problems = run();
  if (problems.length) {
    failed = true;
    console.error(`${name}: ${problems.length} problem(s)`);
    for (const p of problems) console.error(`  ${p}`);
  } else console.log(`${name}: ok`);
}
process.exit(failed ? 1 : 0);
