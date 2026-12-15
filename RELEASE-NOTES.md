## LazyPoe2 0.3.1

### New
- 💰 **Currency prices**: a ticked currency shows its price next to its name (at its grade: Greater and Perfect included), from poe.ninja. **Options → Prices**: the league (the current one by default, which follows the next league by itself; Hardcore, Standard…) and the currencies prices are shown in (Exalted, Chaos, Divine, several at once). Refreshed every hour, or right away with **Refresh prices now**.
- 📐 **One or two columns**: when the overlay is too tall for the game window, choose prefixes and suffixes side by side (as before) or one column that scrolls (Options → Overlay).

### Fixed
- 🔮 **Omen of Whittling**: with a Chaos Orb, only your lowest level modifier is struck through in red, with its level (it used to strike them all).
- 🛡️ **Your settings are safer**: if the settings file can't be read, it's now kept aside as `settings.broken.json` instead of being replaced by the defaults.

> **Windows Defender blocks the installer or the update** (`Trojan:Win32/Bearfoos!ml`)? It's a false positive of Defender's machine-learning on an installer that isn't code-signed yet: the app only reads the clipboard after your Ctrl+C in game. The source is public on this page. **"Windows protected your PC"?** Click **More info → Run anyway**.

---

🇫🇷 **LazyPoe2 0.3.1 :** prix des currencies cochées (poe.ninja), avec choix de la ligue et de l'unité (Exalted, Chaos, Divine) dans Options → Prix ; overlay sur une ou deux colonnes quand il manque de place ; l'Omen of Whittling ne barre plus que le mod de plus bas niveau ; paramètres mieux protégés. Si Windows Defender bloque l'installeur (Bearfoos!ml), c'est un faux positif lié à l'absence de signature.
