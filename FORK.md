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
- Page: `src/components/CraftPlanner.vue`. English only.
- Recipes so far: Transmute/Augment/Regal/Exalts, Alchemy/Exalts, Alchemy/Exalts/Chaos spam, each essence that guarantees a wanted modifier, and Exalts aimed with Sinistral/Dextral omens with Annulments to clean up.
- Not simulated: desecration (unknown weights), Whittling, Fracturing, Greater/Perfect orbs, Homogenising omens.
- Upstream files touched (small diffs): `possible-mods.ts` (exports `modPool`), `MainView.vue`, `TitleBar.vue`.
