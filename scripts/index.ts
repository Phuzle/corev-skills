// Brings index.json up to date with the skill folders (checksums, versions, descriptions…).
// State fields (preinstalled, default_on, status, reason) are kept; a new skill starts as
// not preinstalled, off by default and active. Maintainers change state by hand, in a PR.
//
//   bun run index
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildIndex, renderIndex } from "./lib/index";

const root = join(import.meta.dir, "..");
const { index, problems } = buildIndex(root);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
writeFileSync(join(root, "index.json"), renderIndex(index));
console.log(`index.json: ${index.skills.length} skill(s)`);
