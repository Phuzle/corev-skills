// The skill format, as corev reads it (corev: src/engine/skills.ts). Kept small and
// dependency-free so CI and contributors need only Bun. corev's own tests load this repo
// with corev's real parser too, so a rule that drifts here is caught there.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export const LANGUAGES = [
  "typescript", "javascript", "python", "go", "rust", "java", "kotlin", "csharp", "c", "cpp", "ruby", "php",
  "swift", "sql", "shell", "terraform", "dockerfile", "kubernetes", "ci", "css", "html", "markdown", "json", "yaml",
] as const;

export const KINDS = ["review", "language"] as const;
export const DEFAULTS = ["on", "off", "auto"] as const;
export const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AGENT_RE = /^[a-z0-9*]+(?:-[a-z0-9*]+)*$/;
export const REQUIRED_SECTIONS = ["What to look for", "How to report", "Not a finding"] as const;

/** Caps corev applies to skills it did not ship itself (SKILL_LIMITS). */
export const LIMITS = { skillMdBytes: 64 * 1024, fileBytes: 256 * 1024, filesPerSkill: 50, descriptionChars: 1024, nameChars: 64 };

export interface SkillMeta {
  name: string;
  description: string;
  kind: (typeof KINDS)[number];
  languages: string[];
  paths: string[];
  agents: string[];
  default: (typeof DEFAULTS)[number];
  version: number;
  /** Frontmatter keys corev does not route on (license, metadata…). */
  extra: Record<string, unknown>;
  body: string;
}

export function splitFrontmatter(text: string): { frontmatter: string; body: string } | string {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!src.startsWith("---\n")) return "SKILL.md must start with a frontmatter block between two --- lines";
  const end = src.slice(4).search(/^(---|\.\.\.)[ \t]*$/m);
  if (end < 0) return "the frontmatter is not closed: add a line with --- after the last key";
  const rest = src.slice(4 + end).replace(/^(---|\.\.\.)[ \t]*\n?/, "");
  return { frontmatter: src.slice(4, 4 + end), body: rest.replace(/^\s*\n/, "").trimEnd() + "\n" };
}

const list = (v: unknown, key: string, problems: string[]): string[] => {
  if (v === undefined || v === null) return [];
  if (typeof v === "string") return [v];
  if (!Array.isArray(v)) {
    problems.push(`${key} must be a list such as [a, b]`);
    return [];
  }
  return v.flatMap((x, i) => (typeof x === "string" && x.trim() ? [x.trim()] : (problems.push(`${key}[${i}] must be a non-empty string`), [])));
};

/** Parses one SKILL.md. Returns the skill or every problem found. */
export function parseSkill(text: string, folder: string): SkillMeta | string[] {
  const split = splitFrontmatter(text);
  if (typeof split === "string") return [split];
  let fm: unknown;
  try {
    fm = Bun.YAML.parse(split.frontmatter);
  } catch (e) {
    return [`the frontmatter is not valid YAML: ${(e as Error).message}`];
  }
  if (!fm || typeof fm !== "object" || Array.isArray(fm)) return ["the frontmatter must be YAML keys (name: …, description: …)"];
  const f = fm as Record<string, unknown>;
  const p: string[] = [];
  const name = typeof f.name === "string" ? f.name.trim() : "";
  if (!name) p.push("name is required");
  else {
    if (!NAME_RE.test(name)) p.push(`name "${name}" must be kebab-case`);
    if (name.length > LIMITS.nameChars) p.push(`name is longer than ${LIMITS.nameChars} characters`);
    if (name !== folder) p.push(`name "${name}" must equal its folder name "${folder}"`);
  }
  const description = typeof f.description === "string" ? f.description.replace(/\s+/g, " ").trim() : "";
  if (!description) p.push("description is required");
  else if (description.length > LIMITS.descriptionChars) p.push(`description is longer than ${LIMITS.descriptionChars} characters`);
  const kind = (f.kind ?? "review") as SkillMeta["kind"];
  if (!KINDS.includes(kind)) p.push(`kind must be one of ${KINDS.join(", ")}`);
  const languages = list(f.languages, "languages", p);
  languages.forEach((l, i) => (LANGUAGES as readonly string[]).includes(l) || p.push(`languages[${i}]: unknown language "${l}" (known: ${LANGUAGES.join(", ")})`));
  if (kind === "language" && !languages.length) p.push("a skill with kind: language must list its languages");
  const paths = list(f.paths, "paths", p);
  const agents = list(f.agents, "agents", p);
  agents.forEach((a, i) => AGENT_RE.test(a) || p.push(`agents[${i}]: "${a}" is not an agent id`));
  const d = f.default === true ? "on" : f.default === false ? "off" : (f.default ?? "auto");
  if (!DEFAULTS.includes(d as SkillMeta["default"])) p.push(`default must be one of ${DEFAULTS.join(", ")}`);
  const version = f.version ?? 1;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) p.push("version must be a whole number of at least 1");
  if (!split.body.trim()) p.push("the body is empty");
  if (p.length) return p;
  const known = new Set(["name", "description", "kind", "languages", "paths", "agents", "default", "version"]);
  const extra = Object.fromEntries(Object.entries(f).filter(([k]) => !known.has(k)));
  return { name, description, kind, languages: [...new Set(languages)], paths, agents, default: d as SkillMeta["default"], version: version as number, extra, body: split.body };
}

/** The `##` headings of a markdown body, outside code fences. */
export function sectionHeadings(body: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of body.split("\n")) {
    const f = line.match(/^\s*(```+|~~~+)/);
    if (f) {
      if (fence === null) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    const m = fence === null ? line.match(/^##\s+(.+?)\s*#*\s*$/) : null;
    if (m && !line.startsWith("###")) out.push(m[1]);
  }
  return out;
}

/** The house format (corev: lintSkill), required for every skill in this repo. */
export function lintSkill(s: SkillMeta, files: Record<string, string>): string[] {
  const out: string[] = [];
  const headings = sectionHeadings(s.body);
  const expected = headings.at(-1) === "References" ? [...REQUIRED_SECTIONS, "References"] : [...REQUIRED_SECTIONS];
  if (headings.join("|") !== expected.join("|")) out.push(`sections must be exactly ${expected.map((h) => `"## ${h}"`).join(", ")} in that order; found ${headings.map((h) => `"## ${h}"`).join(", ") || "none"}`);
  const lines = s.body.trimEnd().split("\n").length;
  if (lines < 60 || lines > 180) out.push(`the body has ${lines} lines; keep it between 60 and 180 and move longer material to references/`);
  if (s.description.length > 300) out.push(`the description has ${s.description.length} characters; keep it under 300 (one sentence)`);
  if (!s.description.endsWith(".")) out.push("the description must end with a full stop");
  if (s.kind === "language" && !s.name.startsWith("lang-")) out.push(`a language skill is named lang-<language>, not "${s.name}"`);
  const linked = new Set<string>();
  for (const m of s.body.matchAll(/\]\((\.\/)?(references\/[^)#\s]+)/g)) {
    linked.add(m[2]);
    if (!(m[2] in files)) out.push(`links to ${m[2]}, which is not in the skill folder`);
  }
  for (const f of Object.keys(files)) if (f.startsWith("references/") && !linked.has(f)) out.push(`${f} is never linked from SKILL.md`);
  return out;
}

export interface SkillDir {
  publisher: string;
  name: string;
  /** Repo-relative folder, e.g. skills/phuzle/security. */
  dir: string;
  /** Every file in the folder by path relative to it, SKILL.md included. */
  files: Record<string, string>;
  /** Problems found while reading the folder (links, binaries, sizes). */
  problems: string[];
}

const TEXT_OK = /\.(md|txt|json|ya?ml)$/i;

/** Reads skills/<publisher>/<name>/ folders. Links and non-text files are reported, never followed. */
export function readSkillDirs(root: string): SkillDir[] {
  const out: SkillDir[] = [];
  const base = join(root, "skills");
  for (const publisher of readdirSync(base).sort()) {
    if (publisher.startsWith(".")) continue;
    for (const name of readdirSync(join(base, publisher)).sort()) {
      if (name.startsWith(".")) continue;
      const dir = join(base, publisher, name);
      const s: SkillDir = { publisher, name, dir: relative(root, dir).split("\\").join("/"), files: {}, problems: [] };
      const walk = (d: string) => {
        for (const n of readdirSync(d).sort()) {
          const p = join(d, n);
          const rel = relative(dir, p).split("\\").join("/");
          const st = lstatSync(p);
          if (st.isSymbolicLink()) s.problems.push(`${rel} is a link; skills hold plain files only`);
          else if (st.isDirectory()) walk(p);
          else if (!TEXT_OK.test(n)) s.problems.push(`${rel}: only .md, .txt, .json and .yaml files are allowed`);
          else if (st.size > LIMITS.fileBytes) s.problems.push(`${rel} is larger than ${LIMITS.fileBytes / 1024} KB`);
          else {
            const t = readFileSync(p, "utf8");
            if (t.includes("\r")) s.problems.push(`${rel} has CR line endings; use LF`);
            s.files[rel] = t;
          }
        }
      };
      if (lstatSync(dir).isDirectory()) walk(dir);
      else s.problems.push(`${s.dir} is not a folder`);
      if (Object.keys(s.files).length > LIMITS.filesPerSkill + 1) s.problems.push(`more than ${LIMITS.filesPerSkill} reference files`);
      out.push(s);
    }
  }
  return out;
}

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

/**
 * A skill folder's checksum: sha256 of its manifest, one `<sha256 of file>  <path>` line per
 * file sorted by path (the format `sha256sum` prints), so it can be checked without corev.
 */
export function skillChecksum(files: Record<string, string>): string {
  const manifest = Object.keys(files)
    .sort()
    .map((p) => `${sha256(files[p])}  ${p}\n`)
    .join("");
  return `sha256:${sha256(manifest)}`;
}
