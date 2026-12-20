# CLAUDE.md

This repository is the fork `Mitsu03/LazyPoe2` of `andyanthoine/LazyPoe2`. See `FORK.md` for what the fork changes and how it is built.

## Remotes and pull requests

- `origin` = the fork (`Mitsu03/LazyPoe2`), `upstream` = the original (`andyanthoine/LazyPoe2`). Check with `git remote -v` before pushing.
- **Never open pull requests, issues or comments on the original project.** Every PR targets the fork: `gh pr create --repo Mitsu03/LazyPoe2 --base main`. `gh repo set-default` points at the fork, but pass `--repo` anyway: the setting lives in the local git config and a fresh clone resolves to upstream.
- Never push to `upstream`.

## Keeping the fork up to date

The fork follows upstream: when asked to sync (or before starting work on a stale `main`), bring upstream's `main` into the fork.

1. `git fetch upstream origin`, then compare `git rev-list --left-right --count upstream/main...origin/main`.
2. Branch from `origin/main` (e.g. `sync/upstream-<version>`) and `git merge --no-ff upstream/main`. Merge, never rebase: the fork's history is published.
3. Conflicts land in the upstream files the fork touches (listed at the end of `FORK.md`). Keep both sides: upstream's change and the fork's feature.
4. `npm ci`, `npm test`, `npm run build` must pass.
5. Open the PR on the fork and merge it with a merge commit (not squash), so upstream's commits keep their hashes and the next sync stays small.

## GitHub Actions on the fork

- **CI** (`ci.yml`) runs on every PR to the fork: tests, build, `cargo test` and clippy on Windows. Wait for it before merging.
- **Update mod data** (`update-data.yml`) stays **disabled** on purpose. Upstream already commits the refreshed `mod-data.json` daily and the sync brings it in; the fork committing its own copy (different `generatedAt`) would make every sync conflict. Don't enable it.
