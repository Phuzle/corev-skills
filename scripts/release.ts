// Builds the release files in dist/: corev-skills-<tag>.zip (index.json, LICENSE, LICENSES/, skills/,
// fixtures/) and a copy of index.json. Files go in sorted order with a fixed timestamp, so the
// same commit always gives the same zip. Needs the zip program (on GitHub's Linux and macOS runners).
//
//   bun scripts/release.ts v0.1.0
import { mkdirSync, readdirSync, rmSync, statSync, utimesSync, copyFileSync } from "node:fs";
import { join, relative } from "node:path";

const tag = process.argv[2] ?? "";
if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error("usage: bun scripts/release.ts vX.Y.Z");
  process.exit(2);
}
const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const walk = (d: string): string[] =>
  readdirSync(d)
    .sort()
    .flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const files = ["index.json", "LICENSE", ...walk(join(root, "LICENSES")).map((f) => relative(root, f)), ...walk(join(root, "skills")).map((f) => relative(root, f)), ...walk(join(root, "fixtures")).map((f) => relative(root, f))]
  .map((f) => f.split("\\").join("/"))
  .sort();
const epoch = new Date("1980-01-02T00:00:00Z");
for (const f of files) utimesSync(join(root, f), epoch, epoch);

const zip = join(dist, `corev-skills-${tag}.zip`);
const p = Bun.spawnSync(["zip", "-X", "-D", "-q", zip, "-@"], { cwd: root, stdin: new TextEncoder().encode(files.join("\n") + "\n"), env: { ...process.env, TZ: "UTC" } });
if (p.exitCode !== 0) {
  console.error(p.stderr.toString());
  process.exit(1);
}
copyFileSync(join(root, "index.json"), join(dist, "index.json"));
const sum = new Bun.CryptoHasher("sha256").update(await Bun.file(zip).arrayBuffer()).digest("hex");
console.log(`${relative(root, zip)}: ${files.length} files, sha256 ${sum}`);
