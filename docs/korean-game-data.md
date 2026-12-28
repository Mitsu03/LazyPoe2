# Korean: game data, copied items, interface — 2026-12-25

Built on 0.3.43 (a7eaea8, patch 1.0.1). Not proofread by a native speaker: `auto` never picks Korean.

## Sources

Read on 2026-12-25, one request per file, no account, no refusal met.

| Source | Used for | Licence |
| --- | --- | --- |
| [RePoE PoE2](https://repoe-fork.github.io/poe2/) 1.0.1.1.2, `Korean/`: base items, item classes, mods, six stat text files | names of bases, currency and gems by id, affix names, modifier texts | game data, already used for English |
| Official Korean trade site, `poe.kakaogames.com/api/trade2/data/{items,stats,static,filters}` (HTTP 200) and the English lists of the same day | stat texts by stat id, uniques, passives, names of patch 1.0.1, words of the filters | public lists, Kakao Games and GGG |
| [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), commit `153d8ecf23a97d9e053d5af62962456b66f603e9` | cross-check, the client's own words | MIT, `docs/EE2-LICENSE.txt` |
| path-of-assistant, commit `b9702b35` | cross-check of the client's words | MIT |

The Korean site is run by Kakao Games: there is no `kr.pathofexile.com`, and the older `poe.game.daum.net` no longer answers. Exiled Exchange 2 uses the same address.

Test texts and the real copies used for checking: `src/item/fixtures/ko/README.md`.

## What the data covers

`src/data/local/ko.json` (1.46 MB, Russian 2.09 MB), a file of its own: `mod-data.json` and the English, French, Spanish and Russian data are unchanged, byte for byte (`git diff a7eaea8 --stat -- src/data ':!src/data/local/ko.json'` prints nothing).

Distinct English texts that have a translation, both languages counted the same day:

| | total | Russian | Korean |
| --- | --- | --- | --- |
| Bases | 1875 | 1874 | 1875 |
| Modifier lines, as the interface shows them | 2575 | 2566 | 2570 |
| Trade stat texts, as the interface shows them | 4715 | 4530 | 4547 |
| Exchange names | 657 | 657 | 657 |
| Uniques | 528 | 526 | 528 |
| Passives | 963 | 963 | 963 |

71 Korean texts fit several stats: the item's class and the other lines decide, as in English. 11 texts are refused, because their numbers can't be matched with the English ones: such a line isn't recognised, rather than read wrong. 3527 names are the same in Exiled Exchange 2; 3 differ (Sanguar Oil, Resin and Thread), where the game files are followed.

## What Korean changes in the reading

- **Numbers of its own.** Korean writes a number where English has a word: "Recently" is `최근 4초 이내`, "an additional" `1개 추가`, "per second" `1초마다`. The script pairs the two texts by the values the game files give, not by their order, and writes the 452 texts concerned in `forms`: the English text, which numbers are values, which ones are fixed. A line whose fixed number differs isn't recognised.
- **"Increased" and "reduced"** are told apart by the last word (`증가`/`증폭`, `감소`/`감폭`). An official text that says one for the other is dropped (one found, minions' command skills).
- **"+"**: `퀄리티 최대치 +10%` adds, `퀄리티 최대치 10%` sets. The sign decides.
- **Particles and spaces**: there is no space between a name and its particle. A base is only found in a name at a word's edge.
- The headers name the affix first: `{ 접두어 속성 부여 "코발트색" (등급: 12) — 마나 }`.
- The game's own words are in one table, `src/item/game-words.ts`.
- In the interface, a particle never follows a value whose last sound isn't known (tested).

## Font

Hangul is shown with **Malgun Gothic**, part of every Windows 10 and 11 whatever its language: nothing is added to the installer. Latin letters and numbers keep the application's font. Lines break between words (`word-break: keep-all`).

## Trade site

The searches, the prices and the page opened stay on `www.pathofexile.com`, by the ids and English names, as for every other language: they are the same ids on both sites. The login of "Travel to the seller's hideout" is only ever sent to `www.pathofexile.com`. **Not verified**: whether a player who logs in through Kakao Games sees the same offers there, and can use that button.

## What stays in English

- League names, Runeshape, "otherworldly modifiers", BIG MOD, NICE MODS, FINAL MOD, ilvl, DPS.
- "Well of Souls" (`영혼의 우물`), "The Withered Willow" and "Reforging Bench" are translated without an official Korean text found.
- 16 effect lines of passives and 5 modifier lines, cut elsewhere in Korean; 168 stat texts of the trade site (Russian 185).
- What's new, the label suggested for a saved trade, the profile name "Default".

## Not supported with the game in Korean

- Texts on screen (Alt + B: Well of Souls, Runeshape tome). The reading runs with Windows' OCR in a Latin language; a Korean one needs a language pack the player may not have.
- Time given by /played: the log line is only known in English.

The app says both where they matter (`UnreadGameNote.vue`). The Currency tab's counters are read by picture: the language changes nothing.

Not tried with a real Korean client.

## For Chinese

Traditional Chinese was added after Korean, and what is known of Simplified Chinese is written there: `docs/chinese-game-data.md`.
