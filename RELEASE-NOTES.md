## LazyPoe2 0.3.2

### Fixed
- 🛡️ **Settings can't be lost anymore**: at each start, a copy of your last good settings is kept (`settings.backup.json`). If the settings file is missing, empty or can't be read (an antivirus holding it, an interrupted save…), that copy is used instead of the defaults. A file locked for a moment is read again, and each step is written to the log.

Everything new in 0.3.1 (currency prices, one or two columns…): see the [0.3.1 notes](https://github.com/andyanthoine/LazyPoe2/releases/tag/v0.3.1).

> **Windows Defender blocks the installer or the update** (`Trojan:Win32/Bearfoos!ml`)? It's a false positive of Defender's machine-learning on an installer that isn't code-signed yet: the app only reads the clipboard after your Ctrl+C in game. The source is public on this page. **"Windows protected your PC"?** Click **More info → Run anyway**.

---

🇫🇷 **LazyPoe2 0.3.2 :** vos paramètres ne peuvent plus être perdus : une copie des derniers paramètres valides est gardée à chaque démarrage et reprise si le fichier manque ou est illisible. Si Windows Defender bloque l'installeur (Bearfoos!ml), c'est un faux positif lié à l'absence de signature.
