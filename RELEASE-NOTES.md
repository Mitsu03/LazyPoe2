## LazyPoe2 0.2.0

<img src="https://raw.githubusercontent.com/andyanthoine/LazyPoe2/main/docs/overlay-exalted.png" width="380" alt="The overlay on a rare crossbow">

### New
- 📌 **New shortcut "Mod check (stays open)"**, Alt + B by default: the overlay stays open when the mouse moves away, no key to hold.
- ⚔️ **Weapon DPS**: total, physical, elemental and chaos DPS, and physical DPS at 20% quality (can be hidden in ⚙ Options → Overlay).
- 💬 **Tooltips in the app's style**, never cut: the list of bases is complete again (crossbows lost their last lines), with each base's physical DPS. Your item's base and tier are highlighted. A tall tooltip grows the overlay, and only uses columns when there is no more room.
- 🎲 Mod chances for swords, axes, daggers, claws, flails, traps and some shields, estimated from the same mods on other items (poe2db has no weights for them yet).
- 🐞 **Crash report**: an unexpected error is logged and shown with "Report the bug" (diagnostic info copied for you) and "Copy diagnostic info". Nothing is sent by itself.
- Tiers the item can't roll yet are greyed out in the tooltips.
- A note in the overlay when the possible mods are hidden in its options.

### Fixed
- The overlay closed while the mod check key was held (a mouse button bound to a key, for instance): holding it now keeps the overlay open, like the keep-open key.

### Changed
- 🦴 Abyssal bones are temporarily disabled while their mod lists are fixed.

Safe to use: no memory reading, one key press = one action in the game, only the clipboard, Client.txt and public APIs.

> **"Windows protected your PC"?** The installer isn't code-signed. Click **More info → Run anyway**.

---

🇫🇷 **LazyPoe2 0.2.0 :** nouveau raccourci « Analyse des mods (reste ouvert) » (Alt + B) : l'overlay reste ouvert sans rien maintenir ; maintenir la touche d'analyse garde aussi l'overlay ouvert ; rapport de bug en cas d'erreur ; DPS des armes (total, physique, élémentaire, chaos, et physique à 20 % de qualité) ; infobulles au style de l'appli qui ne sont plus coupées, avec la base et le tier de votre objet surlignés ; chances des mods pour les épées, haches, dagues, griffes, fléaux, pièges et certains boucliers. Les os abyssaux sont désactivés le temps de corriger leurs listes de mods.
