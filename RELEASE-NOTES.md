## LazyPoe2 0.3.3

### Fixed
- 🛠️ **Settings going back to the defaults after a restart or an update**: on a slow start (an antivirus scanning the app…), a window could read the settings before they were loaded from the file, and the daily update check then saved those defaults over yours. Settings are now always read from the file first.
- A save is tried again when the settings file is held a moment, and any failed save is written to the log.

> **Sorry**: if your settings were reset, please set them again once with 0.3.3: they will be kept from now on.

> **Windows Defender blocks the installer or the update** (`Trojan:Win32/Bearfoos!ml`)? It's a false positive of Defender's machine-learning on an installer that isn't code-signed yet: the app only reads the clipboard after your Ctrl+C in game. The source is public on this page. **"Windows protected your PC"?** Click **More info → Run anyway**.

---

🇫🇷 **LazyPoe2 0.3.3 :** corrige la remise à zéro des paramètres après un redémarrage ou une mise à jour (au démarrage lent, les valeurs par défaut étaient enregistrées par-dessus les vôtres). Si vos paramètres ont été effacés, refaites-les une fois avec la 0.3.3 : ils seront gardés.
