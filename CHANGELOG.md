# Changelog

## 0.2.2

- With a mod check shortcut without Alt (a key like 8, or a mouse button bound to a key), the item's detailed tooltip stayed open and stuck in game: the Ctrl+Alt+C copy was sent too fast for the game to see Alt released. The keys are now spaced out (same single copy).

## 0.2.1

- In-app updates failed ("Cannot read private member…"): fixed. From 0.1.0 or 0.2.0, install this version from the GitHub page once.
- A mod check key repeated by mouse software (or key repeat) made about 20 copies a second, failed copies and a closing overlay: a repeated key now makes one copy, and counts as held (the overlay stays open).
- A failed copy no longer clears the item shown.
- French item copies were not picked up from the clipboard.
- No more "Simple copy" warning on Normal items (they have no modifiers, so nothing to tell the two copies apart).

## 0.2.0

- Weapon DPS: total, physical, elemental and chaos, and physical DPS at 20% quality (can be hidden in ⚙ Options → Overlay).
- Tooltips in the app's style, never cut (the list of crossbow bases was cut after about 20 lines); the item's own base and tier are highlighted. A tall tooltip grows the overlay, and only uses columns when there is no more height.
- The bases list shows each base's physical DPS.
- New shortcut "Mod check (stays open)" (Alt + B): the overlay doesn't close when the mouse moves away.
- Holding the mod check key keeps the overlay open, like the keep-open key (it closed with a mouse button bound to a key).
- Crash report like LazyScreen: logged, then shown with "Report the bug" and "Copy diagnostic info"; an error that closed the app is shown at the next start.
- Tiers the item can't roll yet are greyed out in tooltips.
- Abyssal bones (desecration) temporarily removed: their mod lists are not reliable yet.

## 0.1.0

First release.

- Mod check overlay: prefixes and suffixes with tiers, free affix slots, the mods that can still roll and their tier ranges at the item's level; every tier on hover, for mods and bases.
- Equipment, jewels, flasks, charms, waystones and tablets.
- Currency bar in two columns (basic orbs, then the others): Transmutation, Augmentation, Regal, Alchemy, Exalted, Chaos, Divine, Annulment, Fracturing, Vaal and Chance, with their Greater and Perfect versions. The tooltip of each line shows the tiers each ticked currency can roll.
- Essences, abyssal bones (desecration) and omens.
- Default currencies picked in the settings (the basic orbs at first).
- Overlay that never takes the focus, closes by itself, and can be pinned, moved and resized; size and position are saved.
- Configurable shortcuts (keyboard keys or mouse buttons, with modifiers).
- System tray app, dark window with its own title bar.
- Options screen (⚙): shortcuts, start with Windows, hot corner (top left or top right) and an optional shortcut to open the window, default currencies, about.
- Mod data refreshed daily on GitHub and downloaded by the app, so a game patch doesn't need a new version.
- Only one copy runs at a time.
- Experimental, on by default: chance of each possible mod and of each tier, from poe2db's spawn weights (Options → Experimental).
- Item classes poe2db has no weights for (swords, axes, daggers, claws, flails, traps, some shields): chances estimated from the same mods on other items, said in the tooltip.
- "Can roll" titles in red when the currency removes or replaces existing mods.
- Overlay options: text size, background opacity, text colours, and which parts of the item view it shows. A ⚙ button in the overlay opens the options.
- English and French: interface language in the options (Windows language by default), and items copied from a French game client are read (bases, tiers and possible mods).
- Updates from GitHub in one click (signed installers), log file, "Copy diagnostic info", donation and donor codes.
