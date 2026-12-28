# Russian: game data, copied items, interface — 2026-12-24

Built on 0.3.41 (5bcb32e, patch 1.0.1). Not proofread by a native speaker: `auto` never picks Russian.

## Sources

Read on 2026-12-24, one request per file, no account, no refusal met.

| Source | Used for | Licence |
| --- | --- | --- |
| [RePoE PoE2](https://repoe-fork.github.io/poe2/) 1.0.1.1.2, `Russian/`: base items, item classes, mods, six stat text files | names of bases, currency and gems by id, affix names, modifier texts and their plural forms | game data, already used for English |
| Official Russian trade site, `ru.pathofexile.com/api/trade2/data/{items,stats,static}` (HTTP 200) and the English lists of the same day | stat texts by stat id, uniques, passives, names patch 1.0.1 added | public lists, GGG |
| [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), commit `153d8ecf23a97d9e053d5af62962456b66f603e9` | cross-check, names the two others don't pair | MIT, `docs/EE2-LICENSE.txt` |
| [Golos Text](https://github.com/googlefonts/golos-text) 5.3.1 (`@fontsource/golos-text`), Cyrillic, weights 400, 600, 800 | Atkinson Hyperlegible Next has no Cyrillic letter | SIL OFL 1.1, `public/golos-text-LICENSE.txt` |

Real copied texts used by the tests, with their sources and licences: `src/item/fixtures/ru/README.md`.

## What the data covers

`src/data/local/ru.json`, a file of its own: `mod-data.json` and the English, French and Spanish data are unchanged, byte for byte (`git diff 5bcb32e --stat -- src/data ':!src/data/local'` prints nothing).

Built again on 2026-12-24 with RePoE 1.0.1.1.2, after its export of the patch: every new base has its name. The figures below are those of the first build, on 1.0.0.5.3.

Distinct English texts that have a translation:

| | total | French | Spanish | Russian |
| --- | --- | --- | --- | --- |
| Bases | 1869 | 1861 | 1845 | 1868 |
| Modifier lines | 841 | 730 | 778 | 832 |
| Trade stat texts | 4098 | 756 | 2534 | 4088 |
| Exchange names | 657 | 653 | 657 | 657 |

Also 528 uniques of 528, and 963 passives with their effects (17 effect lines, cut elsewhere in Russian, stay in English). 82 Russian texts fit several stats: the item's class and the other lines decide, as in English. 5 texts have their numbers in another order.

## What Russian changes in the reading

- Grammar: the rarity, "Superior", "Exceptional" and magic affixes agree with the base or go around it (`Обычный`, `… высокого качества`, `Образцовые …`, `Здоровые … тролля`). The base is found inside the name, never by its place.
- Plural forms: modifiers are listed with each of their forms. The interface writes them `{n|день|дня|дней}`.
- `ё` and `е` are the same letter for a search; no-break spaces and decimal commas are read.
- The game's own words (rarity, headers, requirements, states) are in one table, `src/item/game-words.ts`.

## What stays in English

- Names without an official Russian text found: Conscripted Instrument, The Withered Willow, league names. The game itself leaves "upgrading Forgemarks" in English; the interface says «Улучшающая», our own word.
- Players' words: BIG MOD, NICE MODS, FINAL MOD; ilvl, ex.
- Affix names of an item copied in English, Tempered Rune (Lesser, Greater), Thaumaturgic Flux levels 5 to 7, "otherworldly modifiers".
- What's new, the label suggested for a saved trade, the profile name "Default".

## Not supported with the game in Russian

- Texts on screen (Well of Souls, Runeshape tome). The reading runs with Windows' English OCR; a Russian one needs a language pack the player may not have, and its results weren't tested on a real screen.
- Time given by /played: the log line is only known in English (same for French and Spanish).

The app says both where they matter (`UnreadGameNote.vue`). The Currency tab's counters are read by picture: the language changes nothing. Shortcuts are key codes and chat commands are pasted: a Russian keyboard layout changes nothing.

## Gaps of French and Spanish seen on the way

Fixed: "Twice Corrupted" and "You cannot use this item", Spanish map check, Spanish option lists, currency names, comparison of changed values, screen notes in the chosen language.

Closed since: granted skills in Spanish, and the screen read (Alt + B) of a French or Spanish game: `docs/screen-read-languages.md`.

Left as they are: "Corruption Enhancement" headers are read in no language; in French and Spanish, uniques are searched by their local name, and the catalyst type, Raven-Touched and the instilled count aren't read.

## Updating, and adding a language

- `node scripts/build-language-data.mjs ru [folder]` builds the file again; a refusal stops it. New Russian names need a release of the app; until then they show in English.
- New language: one entry in `LANGUAGES` of that script (`site` is the full host of its trade site; `ownNumbers` when its texts have numbers the English ones write in words, as in Korean and Chinese: `docs/korean-game-data.md`, `docs/chinese-game-data.md`), `LANGUAGES` and the dictionary in `src/i18n.ts`, its flag in `LanguageFlag.vue`, its words in `game-words.ts`, the header of its copies in `is_item_text` (`src-tauri/src/item_copy.rs`), what can't be read in `UnreadGameNote.vue`, its months in `src/wealth/format.ts`, a font if Windows has none (`theme.css`). The tests of `src/i18n-dictionaries.test.ts` then apply to it.
