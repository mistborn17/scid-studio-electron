# Scid Studio: notes for Claude

## Releases

Before any release, make sure everything is ready to cut the release branch or push the version tag. Check each of these and tell the maintainer what is ready and anything that isn't, before they cut it:

- `version` in `package.json` (and `package-lock.json`) matches the planned tag, for example 1.0.0 for `v1.0.0`. The built files are named from `package.json`, and the Release workflow stops if the two differ.
- The README's release notes section is named for that version ("What's new in 1.0.0").
- CI is green on the commit that will be tagged.
- Nothing pending needs to land first.

The full steps are in [docs/RELEASING.md](../docs/RELEASING.md).
