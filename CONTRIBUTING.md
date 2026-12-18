# Contributing

Thanks for helping corev review code better. Changes come in by pull request, and Phuzle's
maintainers review every one.

## Publish a skill

1. Fork this repo and pick a publisher name: your GitHub login or your organization's, in
   kebab-case. Phuzle's maintainers add it to `publishers` in `index.json` when they accept your
   first skill. `phuzle` and names corev uses itself (`corev`, `builtin`, `tenant`, `repo`,
   `local`, `workspace`, `org`) are taken.
2. Add `skills/<publisher>/<name>/SKILL.md` and any `references/*.md`.
3. Add at least two seeded fixtures and one clean one in `fixtures/<publisher>/<name>/`.
4. Run `bun run index`, then `bun run check`, and open a pull request.

corev can also open the pull request for you from its Skills page, from a fork under your own
connected GitHub account.

## SKILL.md

```markdown
---
name: my-skill              # kebab-case, the same as the folder
description: One sentence on what it checks and when it applies.
kind: review                # review | language (language skills are named lang-<language>)
languages: [python]         # optional: corev's language ids
paths: ["**/migrations/**"] # optional globs
agents: [security]          # optional agent ids
default: auto               # on | off | auto: when corev attaches it to a review
version: 1                  # raise it on every change
license: Apache-2.0         # optional SPDX id; MIT when left out
metadata:
  author: Your Name         # optional; the publisher's name when left out
---
## What to look for
## How to report
## Not a finding
## References
```

The body has those sections in that order (References is optional) and is 60 to 180 lines.
The description is one sentence under 300 characters. Every file in `references/` is linked
from SKILL.md. Only `.md`, `.txt`, `.json` and `.yaml` files, with LF line endings, no links.

## Fixtures

A fixture is a JSON file with `description`, `language`, `diff` (a unified diff), `clean` and
`expect`. A seeded case lists each issue as `{ "path", "line", "mentions" }`, where `line` is a
new-side line inside a hunk and `mentions` are words a finding about it should contain. A clean
case has `"clean": true` and expects nothing.

- **Make fixtures up.** Never paste code from a private repo, a client or an employer, even
  with the names changed.
- **No secrets**, real or real-looking: no keys, tokens, passwords or private hostnames. Build a
  fake value from parts if a case needs one (`["xoxb", "1", "fake"].join("-")`).
- No personal data: invented names, `example.com` addresses.

## What gets merged

- The skill finds real problems a reviewer would want flagged, and says what isn't a finding.
- It doesn't tell the model to run anything, fetch anything, or ignore corev's own rules. Skill
  text steers the reviewer, so maintainers read it as untrusted input.
- It doesn't overlap an existing skill without a reason.

Maintainers set `preinstalled`, `default_on`, `status` and `reason` in `index.json`. Only
Phuzle's skills are preinstalled in corev; others are installed from the Marketplace.

## Licence

Phuzle's skills are under FSL-1.1-ALv2. Your skill stays under the licence you name in its
SKILL.md, MIT if you name none. By opening a pull request you confirm you have the right to
publish what it contains under that licence.

## Security

Report security problems privately, never in an issue: see [SECURITY.md](SECURITY.md).
