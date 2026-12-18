// Unified diffs in eval fixtures: a strict shape check and the new-side lines of each hunk.

/** Checks headers in order and hunk line counts against their @@ headers. Returns problems. */
export function diffProblems(diff: string): string[] {
  const out: string[] = [];
  const lines = diff.split("\n");
  if (lines.at(-1) === "") lines.pop();
  let i = 0;
  let files = 0;
  while (i < lines.length) {
    const header = lines[i];
    if (!/^diff --git a\/\S.* b\/\S.*$/.test(header)) {
      out.push(`line ${i + 1}: expected "diff --git a/… b/…", got ${JSON.stringify(header)}`);
      break;
    }
    files++;
    i++;
    while (i < lines.length && /^(new file mode|deleted file mode|old mode|new mode|index |similarity index|rename from|rename to|Binary files)/.test(lines[i])) i++;
    if (!/^--- (a\/\S|\/dev\/null)/.test(lines[i] ?? "") || !/^\+\+\+ (b\/\S|\/dev\/null)/.test(lines[i + 1] ?? "")) {
      out.push(`line ${i + 1}: expected ---/+++ file lines after ${header}`);
      break;
    }
    i += 2;
    let hunks = 0;
    while (i < lines.length && lines[i].startsWith("@@")) {
      const m = lines[i].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (!m) {
        out.push(`line ${i + 1}: bad hunk header ${JSON.stringify(lines[i])}`);
        return out;
      }
      hunks++;
      let oldLeft = m[2] === undefined ? 1 : Number(m[2]);
      let newLeft = m[4] === undefined ? 1 : Number(m[4]);
      const at = i + 1;
      i++;
      while (i < lines.length && (oldLeft > 0 || newLeft > 0)) {
        const l = lines[i];
        if (l.startsWith("\\")) {
          i++;
          continue;
        }
        if (l.startsWith(" ") || l === "") {
          oldLeft--;
          newLeft--;
        } else if (l.startsWith("-")) oldLeft--;
        else if (l.startsWith("+")) newLeft--;
        else break;
        i++;
      }
      while (i < lines.length && lines[i].startsWith("\\")) i++;
      if (oldLeft !== 0 || newLeft !== 0) {
        out.push(`hunk at line ${at}: header counts don't match its lines (old off by ${oldLeft}, new off by ${newLeft})`);
        return out;
      }
    }
    if (hunks === 0) out.push(`${header}: no hunks`);
  }
  if (files === 0) out.push("no files in diff");
  return out;
}

/** New-side line numbers inside hunks (added and context lines), per file path. */
export function newSideLines(diff: string): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  let cur: Set<number> | null = null;
  let line = 0;
  for (const l of diff.split("\n")) {
    const file = l.match(/^\+\+\+ b\/(.+)$/);
    if (file) {
      cur = new Set();
      out.set(file[1], cur);
      continue;
    }
    if (l.startsWith("+++ ") || l.startsWith("--- ") || l.startsWith("diff --git ")) {
      if (l.startsWith("diff --git ")) cur = null;
      continue;
    }
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) {
      line = Number(h[1]);
      continue;
    }
    if (!cur) continue;
    if (l.startsWith("+") || l.startsWith(" ")) cur.add(line++);
  }
  return out;
}
