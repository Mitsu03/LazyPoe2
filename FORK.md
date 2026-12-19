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

The fork's changes live only in this file and `tauri.fork.conf.json`, so syncing `main` with upstream does not conflict.

## Craft planner (fork feature)

Title bar button (or **Plan this craft** on a copied item) in the main window. Pick a base, item level and the wanted modifiers with a minimum tier; the planner simulates every known recipe thousands of times on that target and lists each one with its chance per attempt, average materials per finished item, expected cost (from the loaded poe.ninja prices) and numbered steps. Sort by expected cost or by chance.

- Engine: `src/craft/` (`sim.ts` applies currencies with the crafting tab's own rules through `applyCurrency`, rolling by the poe2db spawn weights; `recipes.ts` holds the recipes; `planner.ts` runs and sums them up). Tests: `src/craft/craft.test.ts`.
- Page: `src/components/CraftPlanner.vue`. English only. The picked modifiers show as chips above the lists (remove one, or clear all); a progress bar counts the methods while the planner runs, and each method appears as soon as it's worked out (results for an older pick are dimmed). A closed method shows its chance bar and main materials; Greater and Perfect orbs borrow the regular orb's icon with a G or P mark.
- Recipes: Transmute/Augment/Regal/Exalts and omen-aimed Exalts with Annulments (normal, Greater and Perfect orbs), Alchemy/Exalts, Alchemy/Exalts then Chaos spam (plain or with Omen of Whittling), one recipe per essence that guarantees a wanted modifier, Fracturing Orb on a wanted modifier, Forgemarks (normal, Greater, Perfect) and Upgrading marks (item level 35 or less) from Conquerors of Wraeclast, and a finish with a Bloodmark and/or an Abyssal bone at the Well of Souls (lord omens on weapons and jewellery). Abyss tricks: Essence of the Abyss with a Crystallisation omen (Mark of the Abyssal Lord takes a line of the chosen side; the next bone replaces exactly the Mark, no omens), a bone on a full item aimed with a Necromancy omen, and the Omen of Light loop (Annulment removes only the Desecrated modifier, then a new bone, with Omen of Abyssal Echoes). Perfect/Corrupted essences with a Crystallisation omen to swap an unwanted line. Astrid's Creativity (Artificer's Orb + the rune on weapons and armour: a Greater essence first, a Perfect/Corrupted one last). Forgemarks for targets with a Desecrated modifier (the bone first, with the Omen of Light loop, then Exalts and Forgemarks). Jewels: Liquid Emotions (each Emotion's modifier for the jewel's colour; any of the three on a Diamond, assumed at random; a crafted modifier), Ancient Emotions on Time-Lost jewels, and Potent Emotions (Melancholy, Ferocity and Contempt, whose modifiers poe2db lists but the mod data lacks; Ferocity and Contempt are assumed to add the version of the removed modifier's side; Contempt's Fractured line allows a third modifier on the other side, in the picker too); jewel weights are unknown, so every jewel modifier counts as equally likely.
- Rules the target picker and the engine keep: 3 prefixes and 3 suffixes (2 and 2 on jewels), one modifier per group, one Desecrated and one Bloodforged modifier, one crafted (essence) modifier per item (two with Astrid's Creativity).
- Desecrated and Bloodforged modifiers can be picked as wanted. Their weights are unknown: every family counts as equally likely, and the Well of Souls is assumed to offer 3 options. The results say so.
- Not simulated: Homogenising and Catalysing omens (the mod data has no modifier tags), Omen of Putrefaction (corrupts the item), Perfect essence modifiers from families the base can't roll otherwise, Ancient Concentrated Liquid Isolation (its modifier isn't in the data).
- Upstream files touched (small diffs): `possible-mods.ts` (exports `modPool`), `MainView.vue`, `TitleBar.vue`.
