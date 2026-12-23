# Fork Mitsu03/LazyPoe2

Fork of [andyanthoine/LazyPoe2](https://github.com/andyanthoine/LazyPoe2), built so it can be installed next to the official app.

`src-tauri/tauri.fork.conf.json` is merged over `tauri.conf.json` at build time and gives the fork its own identity:

| | Official | Fork |
|---|---|---|
| Product name | LazyPoe2 | LazyPoe2 Fork |
| Identifier (settings, logs, single instance) | `com.lazypoe2.app` | `com.mitsu03.lazypoe2` |
| Updater endpoint | andyanthoine releases | Mitsu03 releases |

The updater must not point at the official releases: the fork would download the official installer and install it over the official app.

## Build

```sh
npm install
npx tauri build --no-bundle --config src-tauri/tauri.fork.conf.json
```

Output: `src-tauri/target/release/lazy-poe2.exe`.

Both apps can run at the same time, but they register the same global hotkeys; change them in one of the two.

## Keeping up with upstream

The fork's identity lives only in this file and `tauri.fork.conf.json`; the craft planner adds its own files plus small diffs to four upstream files (listed at the end). Syncing merges `upstream/main` into `main` through a PR on the fork (steps in `CLAUDE.md`); conflicts, when any, are in those files. A merge without conflicts can still break the planner, which runs on upstream's crafting rules (`applyCurrency`, `maxAffixes`): its tests in `src/craft/` are what tells.

## Upstream version notice (fork feature)

At each start the main window compares the running version with the one on upstream's `main` (`raw.githubusercontent.com/andyanthoine/LazyPoe2/main/package.json`, the version a sync would bring) and, when upstream's is newer, shows a notice with a link to upstream's releases. There is no install button on purpose: the official installer would replace the fork. It follows the "Check for updates" switch in the options; a failed check is only logged. Code: `src/upstream-notice.ts`, `src/components/UpstreamNotice.vue` (mounted in `MainView.vue`). It never touches the Tauri updater (`updates.ts`), which in fork builds only looks at this fork's own releases.

## Craft planner (fork feature)

Title bar button (hammer; or **Plan this craft** on a copied item) in the main window. Pick a base, item level and the wanted modifiers with a minimum tier; the planner simulates every known recipe thousands of times on that target and lists each one with its chance per attempt, average materials per finished item, expected cost (from the loaded poe.ninja prices) and numbered steps. Sort by expected cost or by chance.

- Engine: `src/craft/` (`sim.ts` applies currencies with the crafting tab's own rules through `applyCurrency`, rolling by the poe2db spawn weights; `recipes.ts` holds the recipes; `planner.ts` runs and sums them up; `extra-mods.ts` holds the Otherworldly and essence-only modifiers the mod data lacks, taken from the RePoE export, so `mod-data.json` stays upstream's). Tests: `src/craft/craft.test.ts`, `src/craft/extra.test.ts`.
- Page: `src/components/CraftPlanner.vue`. English only. The picked modifiers show as chips above the lists (remove one, or clear all); a progress bar counts the methods while the planner runs, and each method appears as soon as it's worked out (results for an older pick are dimmed). A closed method shows its chance bar and main materials; Greater and Perfect orbs borrow the regular orb's icon with a G or P mark. Colours, buttons, fields and ticks come from upstream's `theme.css` and `glass.css`, so the page follows the chosen theme (upstream's `theme.test.ts` refuses any colour written in a component): each picked modifier shows a row of tier bosses (click the worst tier accepted), and the sort is a two-button toggle.
- Recipes: Transmute/Augment/Regal/Exalts and omen-aimed Exalts with Annulments (normal, Greater and Perfect orbs), Alchemy/Exalts, Alchemy/Exalts then Chaos spam (plain, with Omen of Whittling, or Whittling with Sinistral/Dextral Erasure when the missing modifiers are all on one side: the lowest level line of that side goes), omens used together (Greater Exaltation with a side's Exaltation omen when that side needs two modifiers, Greater Annulment with a side's Annulment omen when that side has two unwanted lines and no wanted one; only offered when a side needs two modifiers or has two bad lines; with normal, Greater and Perfect Exalted Orbs), one recipe per essence that guarantees a wanted modifier, Fracturing Orb on a wanted modifier, Forgemarks (normal, Greater, Perfect) and Upgrading marks (item level 35 or less) from Conquerors of Wraeclast, and a finish with a Bloodmark and/or an Abyssal bone at the Well of Souls (lord omens on weapons and jewellery). Abyss tricks: Essence of the Abyss with a Crystallisation omen (Mark of the Abyssal Lord takes a line of the chosen side; the next bone replaces exactly the Mark, no omens), a bone on a full item aimed with a Necromancy omen, and the Omen of Light loop (Annulment removes only the Desecrated modifier, then a new bone, with Omen of Abyssal Echoes). Perfect/Corrupted essences with a Crystallisation omen to swap an unwanted line. Astrid's Creativity (Artificer's Orb + the rune on weapons and armour: a Greater essence first, a Perfect/Corrupted one last). Forgemarks for targets with a Desecrated modifier (the bone first, with the Omen of Light loop, then Exalts and Forgemarks). Otherworldly modifiers (Altered Collarbone) in the finish, Omen of Light, full-item and Forgemark recipes. Recipes that chain tricks: omens and Annulments, then a bone with the Omen of Light loop; a Lesser to Greater essence first, or a Perfect/Corrupted essence on a bad line, then the bone loop; a Liquid Emotion, then the bone loop (jewels); Alchemy and Chaos until one wanted modifier is left, then Forgemarks. Jewels: Liquid Emotions (each Emotion's modifier for the jewel's colour; any of the three on a Diamond, assumed at random; a crafted modifier), Ancient Emotions on Time-Lost jewels, and Potent Emotions (Melancholy, Ferocity and Contempt, whose modifiers poe2db lists but the mod data lacks; Ferocity and Contempt are assumed to add the version of the removed modifier's side; Contempt's Fractured line allows a third modifier on the other side, in the picker too); jewel weights are unknown, so every jewel modifier counts as equally likely.
- Start from: **A new base** (Normal) or **An item I have**. The item you have comes from **From copied item** (Magic or Rare; it fills the wanted item too when nothing is picked) or is ticked by hand in the same lists ("Ticking: The item I want | The item I have now", exact tiers, Magic or Rare). Its recipes go on from that item: Exalts, omens and Annulments (one omen or several together), Chaos (plain, Whittling, or Whittling with an Erasure omen), Forgemarks, a bone with the Omen of Light loop (an unwanted Desecrated line goes first), a bone on the full item, Perfect essences on a bad line, a Bloodmark. A failed attempt costs another such item ("Your item" in the materials). Fractured lines are only known from a copied item.
- Rules the target picker and the engine keep: 3 prefixes and 3 suffixes (2 and 2 on jewels), one modifier per group, one Desecrated or Otherworldly modifier and one Bloodforged modifier, one crafted (essence) modifier per item (two with Astrid's Creativity), one essence-only modifier.
- Desecrated, Otherworldly, Bloodforged and essence-only modifiers can be picked as wanted (own lists under each column), and **Plan this craft** reads them from a copied item. Desecrated, Otherworldly and Bloodforged weights are unknown: every family counts as equally likely, and the Well of Souls is assumed to offer 3 options. The results say so.
- Otherworldly modifiers: 16 on belts, 16 on rings, 4 on amulets (RePoE: `breach_desecration`; upstream's data build leaves them out). An Altered Collarbone offers regular and Otherworldly families (no Abyssal ones) and is assumed to take Necromancy, Abyssal Echoes and Light omens like other bones, but no lord's omen. Essence-only modifiers (Perfect Essence of Grounding's Lightning Recoup on gloves…) only get the recipes of their essence.
- Not simulated: Homogenising and Catalysing omens (the mod data has no modifier tags), Omen of Putrefaction (corrupts the item), the Essence of the Infinite (random attribute), Otherworldly modifiers in the crafting tab (planner only), Ancient Concentrated Liquid Isolation (its modifier isn't in the data).
- Upstream files touched (small diffs): `possible-mods.ts` (exports `modPool`), `MainView.vue` (also mounts the upstream notice), `TitleBar.vue`, `i18n-pending.ts` (one line: reads `i18n-fork.ts`, the list of the fork's English-only texts, which upstream's translation tests would refuse otherwise; a new text of the fork goes in that list).
