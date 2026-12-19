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
