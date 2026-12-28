# Spanish copied items and game data — 2026-12-20

Implemented on beta starting at 6842540, preserving relic commit 731b6ca and button commit 6842540. Effective execution runner confirmed from this task's lifecycle log: codex. No delegated task, paid API, Rust change or application restart.

## Sources and observed responses

All six direct requests below returned HTTP **403**, HTML challenge (5665 characters), on 2026-12-20. The browser web tool also could not access the Spanish endpoints. No authenticated request or attempt to bypass the challenge was made. Their current JSON contents were therefore **not validated**:

- https://www.pathofexile.com/api/trade2/data/items
- https://www.pathofexile.com/api/trade2/data/stats
- https://www.pathofexile.com/api/trade2/data/static
- https://es.pathofexile.com/api/trade2/data/items
- https://es.pathofexile.com/api/trade2/data/stats
- https://es.pathofexile.com/api/trade2/data/static

Fallback: Exiled Exchange 2 Spanish data, MIT, pinned to commit `a025aebee21c7cda8076186806df482bba791204`:

- https://github.com/Kvan7/Exiled-Exchange-2/tree/a025aebee21c7cda8076186806df482bba791204/renderer/public/data/es
- `items.ndjson`: HTTP 200, 1817297 characters.
- `stats.ndjson`: HTTP 200, 1180519 characters.
- License copied to `docs/EE2-LICENSE.txt` (HTTP 200).

Existing canonical English trade IDs and EN/FR mappings are reused; no trade IDs were added or rewritten. Spanish data contains 1783 recognized bases and 5568 stat matching keys. These are third-party game/trade-derived translations, not a fresh successful GGG API extraction.

## Updating safely

`node scripts/build-spanish-data.mjs` patches **only** `es` in the existing JSON. It does not regenerate bases, affixes, weights, skills, relics or trade IDs. Removing `es` from the new parsed JSON and comparing with the parsed HEAD JSON returned strict serialized equality. The full build script also includes Spanish for future intentional builds; it was **not** run for this change. Downloaded data lacking Spanish keeps the bundled Spanish mappings.

## Regression and limitations

`src/item/fixtures/rare-dagger-es.txt` preserves the supplied advanced clipboard (including NBSP in modifier headers). Tests cover the production readItem path, base/class, quality/level/socket, physical and fire DPS inputs, hybrid prefix, seven modifiers, wrapped implicit, rune, tier, desecrated/crafted qualifiers, roll ranges, nine canonical IDs and the generated filter minima. Added damage uses the average of both endpoints (44 physical and 72 fire), not its first endpoint.

No OCR changes at that time (since: `docs/screen-read-languages.md`). No actual GGG search executed, installed application validation, build or restart. Unknown Spanish bases/stat texts can remain unresolved; the supplied dagger has no unknown stat. Human review of Spanish terminology remains useful.

## Final validation

- `npx vitest run --testTimeout=10000`: 49 files passed; 335 tests passed, 1 skipped.
- `npx vue-tsc --noEmit`: exit 0.
- `git diff --check` on tracked edits: passed. The final staged check reports the intentional trailing space on `Engarces: S ` in fixture line 14; it is preserved to keep the supplied clipboard exact.
- Pre-existing data comparison against 6842540: passed; only `es` added.
- Generator tracking check: no `make-code.ps1` path tracked.
- Rust unchanged; no Cargo process launched. No running test/compiler process left by this task.
