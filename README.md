# corev-skills

The review skills that [corev](https://github.com/Phuzle/corev) uses, and the index its
Marketplace reads.

A skill tells corev's review agents what to look for in one area. It uses the Agent Skills
layout: a folder with a `SKILL.md` and optional `references/`. Nothing in a skill is ever run:
corev passes the text to the model as data.

## Layout

| Path | What |
| --- | --- |
| `skills/<publisher>/<name>/` | one skill: `SKILL.md` and `references/*.md` |
| `fixtures/<publisher>/<name>/*.json` | eval cases for that skill: a diff with seeded issues, or a clean one |
| `index.json` | the marketplace state of every skill (below) |
| `scripts/` | the checks CI runs, `bun run index` and the release build |

Phuzle's own skills are under `skills/phuzle/`.

## index.json

One entry per skill, the same for every corev install:

| Field | Set by | Meaning |
| --- | --- | --- |
| `publisher`, `name` | folder | corev shows Phuzle's skills by name and others as `publisher/name` |
| `version`, `description`, `kind`, `languages` | SKILL.md | |
| `author` | SKILL.md `metadata.author`, else the publisher's name | |
| `licence` | SKILL.md `license`, else FSL-1.1-ALv2 for Phuzle and MIT for others | |
| `checksum` | the files | sha256 of the folder's manifest (below) |
| `preinstalled` | maintainers | built into the corev binary; only Phuzle's skills |
| `default_on` | maintainers | on in a new workspace until someone turns it off |
| `status`, `reason` | maintainers | `active`, `deprecated` or `revoked`, with the reason for the last two |

`publishers` lists each publisher's display name and whether Phuzle has verified it.

`bun run index` updates the fields that come from the files and keeps the rest. A new skill
starts as not preinstalled, off by default and active.

### Checksum

Each skill's checksum is the sha256 of a manifest with one line per file in the folder, sorted
by path, in the format `sha256sum` prints:

```sh
cd skills/phuzle/security && find . -type f | sed 's|^\./||' | LC_ALL=C sort \
  | while read -r f; do sha256sum "$f"; done | sha256sum
```

## Releases

A `vX.Y.Z` tag builds `corev-skills-vX.Y.Z.zip` (`index.json`, `LICENSE`, `LICENSES/`, `skills/`,
`fixtures/`) and attaches it to a GitHub release with a copy of `index.json`. corev pins one
release in its `skills.lock` (the tag and the zip's sha256) and `bun run skills` downloads it at
build time. Tags are never moved or deleted.

## Working on skills with corev

Clone this repo next to corev and replace corev's `src/skills/builtin` with a link to the clone:

```sh
cd corev
rm -rf src/skills/builtin && ln -s ../../../corev-skills src/skills/builtin
bun scripts/embed-skills.ts && bun test test/skills
```

The link is ignored by git in corev. `bun run skills` puts the pinned release back.

## Checks

```sh
bun run check            # lint, fixtures and index; CI runs each as a required check
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to add or change a skill.

## Licence

Phuzle's skills are under FSL-1.1-ALv2. A skill from another publisher keeps its own licence,
stated per skill, MIT when it names none. See [LICENSE](LICENSE).
