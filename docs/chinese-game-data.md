# Traditional Chinese: game data, copied items, interface — 2026-12-25

Built on 0.3.44 (patch 1.0.1). Language code `zh-Hant`: a script, not a country, which leaves `zh-Hans` free. Not proofread by a native speaker: `auto` never picks it, whatever the Chinese of Windows.

## Sources

Read on 2026-12-25, one request per file, no account, no refusal met.

| Source | Used for | Licence |
| --- | --- | --- |
| [RePoE PoE2](https://repoe-fork.github.io/poe2/) 1.0.1.2.2, `Traditional Chinese/`: base items, item classes, mods, six stat text files | names of bases, currency and gems by id, affix names, modifier texts | game data, already used for English |
| Official Traditional Chinese trade site, `pathofexile.tw/api/trade2/data/{items,stats,static,filters}` (HTTP 200) and the English lists of the same day | stat texts by stat id, uniques, passives, words of the filters | public lists, Hotcool Technology and GGG |
| [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), commit `153d8ecf23a97d9e053d5af62962456b66f603e9`, `cmn-Hant` | cross-check | MIT, `docs/EE2-LICENSE.txt` |
| [exile-appraiser](https://github.com/Hsiung-Shao/exile-appraiser), commit `c8fba191a121ba0ac09082056eaaaa9ceed47ef1` | 78 texts copied from a real client, tests only | MIT, `src/item/fixtures/zh-Hant/LICENSE.txt` |

`pathofexile.tw` is official: its footer names Hotcool Technology Co. Ltd and Grinding Gear Games, its pictures come from `webtw.poecdn.com`.

## What the data covers

`src/data/local/zh-Hant.json` (1.21 MB; Korean 1.46, Russian 2.09), a file of its own: the data of the other languages is unchanged, byte for byte (`git diff 61edb5b --stat -- src/data ':!src/data/local/zh-Hant.json'` prints nothing). With the interface's texts, about 0.24 MB of the installer once compressed.

Distinct English texts that have a translation, the three languages counted the same way (`mods` of `mod-data.json`; every stat of `trade-data.json`):

| | total | Russian | Korean | Traditional Chinese |
| --- | --- | --- | --- | --- |
| Bases | 1875 | 1874 | 1875 | 1875 |
| Modifiers | 2283 | 2278 | 2281 | 2282 |
| Trade stat texts, as the interface shows them | 4695 | 4561 | 4576 | 4533 |
| Exchange names | 657 | 657 | 657 | 657 |
| Uniques | 528 | 526 | 528 | 527 |
| Passives | 963 | 963 | 963 | 963 |
| Interface texts | 1991 | 1991 | 1991 | 1991 |

68 texts fit several stats: the item's class and the other lines decide, as in English. 9 texts are refused, because their numbers can't be matched with the English ones: such a line isn't recognised, rather than read wrong. 3514 names are the same in Exiled Exchange 2; 15 differ, where the game files are followed.

## What Chinese changes in the reading

- **No spaces.** A name isn't followed by a space, and the real copies put one here and there: spaces around a Chinese character are ignored.
- **The base comes last** in a magic item's name, after its affixes. It is looked for at the end of the name, and only taken when one base fits.
- **"Allocates X"** is `配置X`, in one piece.
- **Both widths**: `（` and `(`, `：` and `:` are read alike.
- **Numbers of its own**, as in Korean (`forms`, `docs/korean-game-data.md`): a line whose fixed number differs isn't recognised.
- **Same names.** Skill, support gems and runes can share one (`元素匯流` is Elemental Conflux and Elemental Confluence). The copy's own words decide (skill or support); when they don't, the gem isn't recognised.
- Simplified and Traditional headers differ (`物品类别` and `物品種類`): a simplified copy isn't taken for a traditional one.

On the 78 real copies, 21 lines stay unrecognised, listed in `chinese.test.ts` (`UNREAD`): mostly older wordings, or lines that can't be searched in English either.

## Font

Chinese is shown with **Microsoft JhengHei** (UI), in Microsoft's list of fonts installed with every Windows 10 and 11 whatever the language, not in the optional ones: nothing is added to the installer. It comes before Malgun Gothic, which has some of these characters in their Korean forms, through `:root:lang(zh-Hant)` (`glass.css`); `lang` is set by `applyLanguage`. Latin letters and numbers keep the application's font.

## Trade site

The searches, the prices and the page opened stay on `www.pathofexile.com`, as for every other language. **Not verified**: whether a player with an account of the Taiwanese service sees the same offers there, and can use "Travel to the seller's hideout".

## What stays in English

- League names, BIG MOD, NICE MODS, FINAL MOD, ilvl, account names.
- One modifier (Hulking Form), the unique "Anoint in Blood", 162 stat texts of the trade site, about 22 effect lines of passives.
- What's new, the label suggested for a saved trade, the profile name "Default".

Translated without an official text found: Well of Souls (`靈魂之井`), Runeshape (`符文塑形`), Reforging Bench (`重鑄台`), Bloodforged (`血鍛`), Liquid Emotion (`液態情緒`), "otherworldly modifiers" (`異界詞綴`).

## Not supported with the game in Traditional Chinese

- Texts on screen (Alt + B: Well of Souls, Runeshape tome): Windows' OCR needs a language pack the player may not have.
- Time given by /played: the log line is only known in English.

The app says both where they matter (`UnreadGameNote.vue`). The Currency tab's counters are read by picture: the language changes nothing.

Not tried in the game itself.

## Simplified Chinese

Not included, and never converted from Traditional: the words differ. Checked on 2026-12-25, without an account:

- The game exists in Simplified Chinese as 流放之路：降临, run by Tencent (`poe2.qq.com`, which names Grinding Gear Games as its developer).
- An official source of data answers without a login: `poe.game.qq.com/api/trade2/data/static` (HTTP 200, 168 kB), with the same ids as `www.pathofexile.com` and its own words (`蜕变石`, `先祖秘藏` for Expedition, `维金` for Verisium). The trade page itself asks for a login.
- RePoE has no Simplified Chinese folder: no game file to confirm the trade site's texts or to give the affix names and the modifiers' own lines.
- Not looked at: the `items`, `stats` and `filters` lists, the header of a real copy, whether that service lets another program read its lists.
