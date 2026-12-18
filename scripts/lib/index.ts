// index.json: the marketplace's state for every skill, the same for every corev install.
//
// Maintainers own the state fields (preinstalled, default_on, status, reason, publishers).
// The rest is derived from the skill folders by `bun run index` and checked by CI.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSkill, readSkillDirs, skillChecksum } from "./skill";

export const SCHEMA = 1;
export const STATUSES = ["active", "deprecated", "revoked"] as const;
/** Phuzle's own skills are under FSL-1.1-ALv2; any other publisher's default to MIT unless their SKILL.md says otherwise. */
export const PHUZLE = "phuzle";
export const PHUZLE_LICENCE = "FSL-1.1-ALv2";
export const COMMUNITY_LICENCE = "MIT";

export interface Publisher {
  /** Shown in corev, e.g. "Phuzle". */
  name: string;
  /** Checked by Phuzle maintainers; corev shows a badge. */
  verified: boolean;
  url: string | null;
}

export interface IndexEntry {
  publisher: string;
  name: string;
  version: number;
  description: string;
  kind: string;
  author: string;
  licence: string;
  languages: string[];
  checksum: string;
  /** Built into the corev binary. */
  preinstalled: boolean;
  /** On in a new workspace until someone turns it off. */
  default_on: boolean;
  status: (typeof STATUSES)[number];
  /** Why it is deprecated or revoked; null while active. */
  reason: string | null;
}

export interface Index {
  schema: number;
  publishers: Record<string, Publisher>;
  skills: IndexEntry[];
}

export const PUBLISHER_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Names corev keeps for itself: a publisher can't take them. */
export const RESERVED_PUBLISHERS = ["corev", "builtin", "tenant", "repo", "local", "workspace", "org", "new", "import"];

export function readIndex(root: string): Index {
  const p = join(root, "index.json");
  if (!existsSync(p)) return { schema: SCHEMA, publishers: {}, skills: [] };
  return JSON.parse(readFileSync(p, "utf8")) as Index;
}

export const renderIndex = (index: Index) => JSON.stringify(index, null, 2) + "\n";

function textOf(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * The index with every derived field brought up to date from the skill folders. New skills get
 * the cautious defaults (not preinstalled, off by default, active); skills whose folder is gone
 * are dropped. State fields of existing entries are kept as they are.
 */
export function buildIndex(root: string, prev = readIndex(root)): { index: Index; problems: string[] } {
  const problems: string[] = [];
  const old = new Map(prev.skills.map((e) => [`${e.publisher}/${e.name}`, e]));
  const skills: IndexEntry[] = [];
  for (const d of readSkillDirs(root)) {
    const md = d.files["SKILL.md"];
    if (!md) {
      problems.push(`${d.dir}: no SKILL.md`);
      continue;
    }
    const s = parseSkill(md, d.name);
    if (Array.isArray(s)) {
      problems.push(...s.map((p) => `${d.dir}/SKILL.md: ${p}`));
      continue;
    }
    const meta = (s.extra.metadata ?? {}) as Record<string, unknown>;
    const was = old.get(`${d.publisher}/${d.name}`);
    skills.push({
      publisher: d.publisher,
      name: d.name,
      version: s.version,
      description: s.description,
      kind: s.kind,
      author: textOf(meta.author) ?? prev.publishers[d.publisher]?.name ?? d.publisher,
      licence: textOf(s.extra.license) ?? (d.publisher === PHUZLE ? PHUZLE_LICENCE : COMMUNITY_LICENCE),
      languages: s.languages,
      checksum: skillChecksum(d.files),
      preinstalled: was?.preinstalled ?? false,
      default_on: was?.default_on ?? false,
      status: was?.status ?? "active",
      reason: was?.reason ?? null,
    });
  }
  return { index: { schema: SCHEMA, publishers: prev.publishers, skills }, problems };
}

/** Rules for the maintainer-owned fields. */
export function indexProblems(index: Index): string[] {
  const out: string[] = [];
  if (index.schema !== SCHEMA) out.push(`schema must be ${SCHEMA}`);
  for (const [id, p] of Object.entries(index.publishers ?? {})) {
    if (!PUBLISHER_RE.test(id)) out.push(`publisher "${id}" must be kebab-case`);
    if (RESERVED_PUBLISHERS.includes(id)) out.push(`publisher "${id}" is a name corev keeps for itself`);
    if (!textOf(p.name)) out.push(`publisher "${id}" needs a name`);
    if (typeof p.verified !== "boolean") out.push(`publisher "${id}": verified must be true or false`);
  }
  const seen = new Set<string>();
  for (const e of index.skills) {
    const id = `${e.publisher}/${e.name}`;
    if (seen.has(id)) out.push(`${id} is listed twice`);
    seen.add(id);
    if (!index.publishers?.[e.publisher]) out.push(`${id}: publisher "${e.publisher}" is not in publishers`);
    if (!STATUSES.includes(e.status)) out.push(`${id}: status must be one of ${STATUSES.join(", ")}`);
    if (e.status === "active" && e.reason !== null) out.push(`${id}: an active skill has reason: null`);
    if (e.status !== "active" && !textOf(e.reason)) out.push(`${id}: a ${e.status} skill needs a reason`);
    if (typeof e.preinstalled !== "boolean" || typeof e.default_on !== "boolean") out.push(`${id}: preinstalled and default_on must be true or false`);
    if (e.preinstalled && e.publisher !== PHUZLE) out.push(`${id}: only Phuzle's skills can be preinstalled`);
    if (e.preinstalled && e.status === "revoked") out.push(`${id}: a revoked skill can't be preinstalled`);
  }
  // A preinstalled skill is addressed by its bare name in corev, so two can't share one.
  const bare = new Map<string, string>();
  for (const e of index.skills.filter((x) => x.preinstalled)) {
    const was = bare.get(e.name);
    if (was) out.push(`${e.publisher}/${e.name} and ${was} are both preinstalled under the name "${e.name}"`);
    bare.set(e.name, `${e.publisher}/${e.name}`);
  }
  return out;
}
