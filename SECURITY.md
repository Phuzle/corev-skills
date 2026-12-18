# Security policy

## Reporting a vulnerability

Report it privately, as [corev's security policy](https://github.com/Phuzle/corev/blob/main/SECURITY.md)
describes. Don't open a public issue or pull request for it.

Say which skill or file it concerns, what an attacker can do, and how to reproduce it.

## What counts

- A skill that steers corev's reviewers to hide problems, leak code or secrets, or act outside
  corev's rules (prompt injection in skill text).
- A published skill or fixture that contains secrets, personal data or code that wasn't the
  author's to publish.
- Anything that lets a release, a tag or `index.json` change without a maintainer's review:
  workflows, tokens, the checksum checks.

A skill that is found to be harmful is marked `revoked` in `index.json` with the reason; corev
turns revoked skills off.
