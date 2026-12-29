<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" alt="LazyPoe2 icon">
</p>

<h1 align="center">LazyPoe2</h1>

<p align="center">
  <b>A crafting and price check overlay for Path of Exile 2: hover an item, press a key, and see its tiers, what every currency can still add, and what it's worth.</b>
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/badge/Download-Windows%2010%20%2F%2011-4C8DFF?style=for-the-badge&logo=windows" alt="Download"></a>
  &nbsp;
  <a href="https://discord.gg/97XVhFRtr5"><img src="https://img.shields.io/badge/Discord-Join%20us-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Join the Discord"></a>
  &nbsp;
  <a href="https://paypal.me/ANTHOINEAndy"><img src="https://img.shields.io/badge/Donate-PayPal-FF6E8C?style=for-the-badge&logo=paypal&logoColor=white" alt="Donate with PayPal"></a>
</p>

<p align="center">
  <sub>Free and open source (GPL-3.0) · English, French, Spanish, Russian, Korean and Traditional Chinese · inspired by Exiled Exchange 2 · a small donation of any amount removes the donate bar (<a href="#support-the-project-">how</a>)</sub>
</p>

> [!WARNING]
> **Spanish, Russian, Korean and Traditional Chinese — Beta: translated by AI. The developer doesn't speak these languages, so mistakes are likely. Please report them!** [Report a mistake on GitHub](../../issues/new/choose) or on [Discord](https://discord.gg/97XVhFRtr5).
>
> - **Español** — Beta: traducido por IA. El desarrollador no habla este idioma, así que es probable que haya errores. ¡Por favor, avísele de ellos!
> - **Русский** — Бета: переведено ИИ. Разработчик не говорит на этом языке, поэтому ошибки вероятны. Пожалуйста, сообщайте о них!
> - **한국어** — 베타: AI가 번역했습니다. 개발자는 이 언어를 할 줄 모르므로 오류가 있을 가능성이 높습니다. 오류를 발견하면 꼭 알려 주세요!
> - **繁體中文** — 測試版：由 AI 翻譯。開發者不會說這種語言，因此很可能有錯誤。發現錯誤請回報！

## Screenshots

Rendered by the actual Vue frontend of LazyPoe2 0.3.56, the published version, with a simulated backend and generic sample data. These are browser captures, not live game captures; items, sellers, prices and Wealth amounts are illustrative. Native window behaviour is not demonstrated here.

| Advanced Crafting | Saved crafts |
|:---:|:---:|
| ![Advanced Crafting: a pair of gloves after one simulated Greater Chaos Orb, with the added modifier in blue, the step, its cost and the omens that change it](docs/advanced-crafting-glass.png) | ![Three crafts saved by name, with their steps and cost, and buttons to open, replace, rename or delete them](docs/saved-crafts-glass.png) |

| Advanced Crafting: click the modifier to remove, then pick its replacement |
|:---:|
| ![Advanced Crafting on a pair of gloves: a modifier marked To be removed, struck through, an added one, the step and its cost, and the possible results with their tiers and chances](docs/mark-modifier-glass.png) |

| Guided recipes (experimental): the next step, why, and its price | Price check of a Lineage Support Gem |
|:---:|:---:|
| ![Guided recipe for a ring: the modifiers accepted, step 4 of 7 with its catalyst, why it is used, its price, and the same step without the catalyst](docs/guided-recipes-glass.png) | ![Price check of a Lineage Support Gem: its poe.ninja price and last 7 days at the top, then why the trade site has no listing](docs/price-lineage-gem-glass.png) |

| Amulet instilling: a passive skill, its three emotions and their total price |
|:---:|
| ![Instilling an amulet: the passive skill Cataclysm found by name, with its three Liquid Emotions in order, the price of each and the total](docs/instilling-glass.png) |

| Advanced Trading |
|:---:|
| ![Advanced Trading: active filters, filter sections, modifier groups and sample listings, started from a crossbow](docs/advanced-trading-glass.png) |

| Saved trades | Bulk exchange |
|:---:|:---:|
| ![Three searches saved by name in Advanced Trading, with buttons to open, replace, rename or delete them](docs/saved-trades-glass.png) | ![Bulk exchange: what I want, what I have, the options and five sample offers](docs/bulk-exchange-glass.png) |

| Stained glass (default) | Slate and gold (optional) | Minimal (optional) |
|:---:|:---:|:---:|
| ![Main window in Stained glass](docs/main-glass.png) | ![Main window in Slate and gold](docs/main-slate.png) | ![Main window in Minimal](docs/main-minimal.png) |

| Item and crafting | Price check |
|:---:|:---:|
| ![Item tiers and crafting choices](docs/item-glass.png) | ![Editable trade search with sample listings](docs/price-glass.png) |

| Mod check of a unique: the skill it grants and its runes, with their names |
|:---:|
| ![Mod check of the unique body armour Cospri's Will: the granted skill Withering Presence, the effects of its two runes with each rune's name, then its unique modifiers](docs/mod-check-lines-glass.png) |

| Alt + B on Heart of the Well: where each option falls in its range, and the whole list |
|:---:|
| ![Heart of the Well read on screen: three sample options, each with its range and the place of its value in it, then the list of possible prefixes with those three marked at the top](docs/well-heart-glass.png) |

| Price check of a waystone: its exact tier and the stats it shows, ticked at first |
|:---:|
| ![Price check of a sample tier 1 waystone: the tier, revives, item rarity, pack size, monster rarity and waystone drop chance ticked, each stat with a slider, and its modifiers unticked below](docs/price-waystone-glass.png) |

| Theme and window options | Map check |
|:---:|:---:|
| ![Theme selector and startup options](docs/options-glass.png) | ![Waystone modifier rules](docs/map-glass.png) |

| Language menu: four languages are in beta | A language in beta: the warning, and where to report a mistake |
|:---:|:---:|
| ![Language menu opened from the title bar: the flags of the other languages, with a Beta mark under Spanish, Russian, Korean and Traditional Chinese](docs/language-menu-glass.png) | ![Options in Traditional Chinese: the language with its Beta mark, the warning that it is translated by AI, and the buttons to report a mistake on GitHub or Discord](docs/language-chinese-glass.png) |

| Item in Korean (beta) | Price check in Traditional Chinese (beta) |
|:---:|:---:|
| ![A sample crossbow in Korean: tiers, modifiers and what can still roll](docs/item-korean-glass.png) | ![Price check of a sample crossbow in Traditional Chinese, with sample listings](docs/price-chinese-glass.png) |

| Notepad | Screen note | Wealth |
|:---:|:---:|:---:|
| ![Notepad with a generic checklist](docs/notepad-glass.png) | ![Unlocked screen note](docs/note-glass.png) | ![Wealth with illustrative local history](docs/wealth-glass.png) |

[Features](#features) · [Download](#download) · [Getting started](#getting-started) · [FAQ](#faq) · [Release history](CHANGELOG.md)

## Game interaction and privacy

LazyPoe2 uses clipboard text, screen reading and online data rather than game memory. No third-party tool can guarantee freedom from sanctions.

- it **never reads or writes the game's memory**, injects nothing and doesn't touch network traffic;
- the normal item checks request **one item copy per key press**; optional chat commands are described below;
- it only uses the **clipboard** (the game's own item copy, read once per key press), the **Client.txt** log file (read only), online data from **the official trade site and poe.ninja** and, on manual screen reads, a **capture of the game window** (Windows OCR for Alt + B; a fixed-layout Currency reader for Wealth and for Alt + B on the Currency tab) (read only, nothing sent to the game).

The trade site's addresses that LazyPoe2 uses for prices and searches are the ones its own pages use: they are **not in [GGG's list of documented APIs](https://www.pathofexile.com/developer/docs/reference)**. LazyPoe2 only asks them when you check a price or press Search, follows the limits the site sends back, and names itself in each request.

Chat commands are optional, and **nothing is on by default**; each has its own switch: F5 sends `/hideout` (your own hideout), Wealth can offer **Send /played**, and you can add **your own commands and messages** (Options → Chat commands), such as `/kills` or `thanks`, up to 20, each with its key or mouse button. One key press or one click opens the chat, pastes the text and sends it, once, only while the game is in front: never several on one key, nor a repeat while the key is held. ⚠ A message goes to the channel open in the game's chat, and everyone there may read it; start it with `%` (party), `&` (guild), `#` (global), `$` (trade) or `@` and a character's name (whisper) to choose. Your own commands and messages are exported with your settings, and imported ones arrive turned off.

**Trade-site login** is optional: save your POESESSID in Options → Price check, and each price check and each search goes to www.pathofexile.com with your account, travel to hideout turned on or not. The site then allows more searches, not faster ones (measured on 27 December 2026: up to 60 in 5 minutes instead of 30, still 15 a minute); GGG can change that, and waits remain possible. It gives access to your account: never share it. GGG has not documented this use for other apps, and the site can link the searches to your account: at your own risk. Sign out deletes it from your PC, and searches go without an account. One answer without your account doesn't stop the login: LazyPoe2 waits for several signs, then says that searches go without it. It stays saved, is tried again by itself with a few of your later searches, and a button tries it at once. [GGG says](https://www.pathofexile.com/forum/view-thread/3328601) that logging out of the website and back in changes your POESESSID. A session the site has ended can't be brought back by trying again: a new POESESSID has to be saved.

**Travel to a seller's hideout** is optional and **off by default**: ⚠ use it at your own risk. Its button uses a part of the Path of Exile website that GGG has not documented for other apps, with your own trade-site login (POESESSID). [GGG's rules](https://www.pathofexile.com/developer/docs) forbid reverse-engineering those parts and say that breaking the rules can get the accounts of the developer and of the users closed. LazyPoe2 can't protect you from that and can't be held responsible. The safest choice is to leave it off and use the button on the official trade site. Options → Price check gives GGG's own words, with links, before you can turn it on.

## Features

**Notes, Wealth and appearance**

- **Notepad** — save local text with titles, bullet lists or tasks and per-line priorities. Copy saved content, edit it or delete it; the configurable shortcut is unassigned by default. The [poe.re](https://poe.re) link helps prepare regex; notes never execute regex or send text to the game.
- **Screen notes** — show a saved note with an optional title, font, size, text colour and background opacity. While the main menu has focus, drag or resize the note by its edges/corner, double-click to edit in Notepad, or use × to hide it. Otherwise notes lock and clicks pass through. Hiding preserves the saved note; Delete erases it, after a confirmation. A note stays on its monitor when you use several.
- **Wealth** — manually open your Currency tab, select its matching tab in Wealth and click **Refresh** once per read. Local history (the last 200 readings of each league), sortable quantities and totals use archived prices. Unknown counters and missing prices are excluded and named; an empty slot counts as 0; game windows from 1080 to 2880 px high are read, 4K and ultrawide included; this is a partial fixed-layout reader, not support for every stash layout or interface scale. Refresh never sends a game command. Moving currency between tabs can temporarily double-count it until both tabs are refreshed.
- **Divines per hour** — uses comparable readings and a recent `/played` answer in Client.txt (English answers currently supported). Type the command yourself, or turn on the separate Send /played option. It returns to Wealth after the answer; Refresh remains a separate click.
- **Themes** — **Stained glass** is the default; **Slate and gold** (sober: dark stone, thin gold lines), **Amethyst and gold** and **Minimal** are available under Options → Language and window. The selection persists across windows; note styles and the colours you chose stay yours.

**Crafting**

- 🔍 **Mod check** — hover an item and press **Alt + V**: prefixes and suffixes with their tier, free affix slots, and every mod that can still roll, with its tier range at the item's level. Implicits, enchantments, granted skills and rune effects have their own lines above, with the rune's name when only one can give that effect (with a simple copy, Ctrl+C, implicits aren't read). Hover a line to see every tier.
- ⚔️ **Weapon DPS** — total, physical, elemental and chaos DPS of a weapon, and its physical DPS at 20% quality.
- 🎲 **Mod chances** *(experimental)* — the chance of each possible mod, from the real spawn weights, and the odds of each tier on hover.
- 🟥 **Destructive crafts in red** — when the listed mods come at the cost of existing ones (Chaos Orb, Annulment, Alchemy on a Magic item, an essence or a bone on a full Rare), the list title turns red.
- 🪙 **Currencies** — a side bar with the basic orbs (Transmutation, Augmentation, Regal, Alchemy, Exalted, Chaos) and the others (Divine, Annulment, Fracturing, Vaal). Tick some and the lists show only what they can add; Greater and Perfect versions filter by modifier level.
- 💎 **Essences** — the essences usable on the item and the modifier each one guarantees.
- 🦴 **Abyssal bones** — the desecrated modifiers (regular and Abyssal, ◆) the Well of Souls can offer for the item, without chances: their weights are not published.
- 🔮 **Omens** — tick an omen (Sinistral, Dextral, Greater, the Abyssal lords'…) and the lists follow it.
- 🔨 **Advanced Crafting** — every crafting method in one place, by family (orbs, omens, essences, desecration, reforging, emotions, alloys, fluxes, Runeforging, catalysts, sockets, runes, corruption, gems…), with a search. Only what works on the item is listed at first; untick the box to see the others, each with the reason. Chain steps on a simulated copy: click the modifier to remove, choose each result (what was added is in bright blue), undo, reset, and follow the total cost. Open it with the hammer on an item or in its price check, or give it a shortcut (none by default). It is a simulation: nothing is crafted in the game, you choose each result yourself, some methods or results can't be simulated, and what isn't known is said, not guessed. Save a craft under a name to open it again later, without the item.
- 🧭 **Method 1** *(experimental)* — a guided craft inside Advanced Crafting: choose the modifiers you want and the worst tier you accept, and it tells you the next step, why, its omens, its known cost, its risk and what to do if it fails. Its lists grey out what can't go with the rest of your goal (already chosen, excluded, side full, item level, the item's Fractured modifier) and say why. **Open this step** prepares it in the simulation. It follows a players' chart: no result is promised, and nothing is done in the game.
- 📜 **Guided recipes** *(experimental)* — three crafts guided step by step in Advanced Crafting: a ring, a helmet with Energy Shield only, a body armour with Armour only or Evasion only. Tick the modifiers you accept and their worst tier: it reads the item, even one already begun, and tells you the next step, why, its omens, its known cost and what to do if it fails. Price choices stay yours (Abyssal Echoes, marks at the Reforging Bench, Perfect orbs), and what isn't confirmed says so. Adapted from a Reddit post by a player of the community: no result is promised, and nothing is done in the game.
- 📿 **Amulet instilling** — in Advanced Crafting, search a passive skill by name or effect and see its three Liquid Emotions, their order and the total price, or place the emotions and see what they give. The 963 recipes come from GGG's own passive tree data. The passive skill already on the amulet is read, then replaced in the simulation; no official text confirms that rule, and LazyPoe2 says so. A Corrupted, Mirrored or Sanctified amulet is refused, from player guides.
- 🔎 **Advanced Trading** — the official trade site's whole search in the overlay: type, equipment, requirements, endgame, miscellaneous and trade filters, any modifier of the site in And / Not / If / Count / Weighted groups, open prefixes and suffixes, sort orders, and the bulk exchange. It starts from the copied item, with the price check's sliders on its values, or empty, searches only when you press Search, and opens the same search on the trade site. Open it from the price check, or give it a shortcut (none by default). Live search and weighted sums need a login: they run on the trade site itself. Item and modifier names follow the interface in Russian, Korean and Traditional Chinese; they stay in English in French and Spanish. Save a search under a name to fill the form with it again.
- 💰 **Currency prices** — a ticked currency shows its price from poe.ninja, in Exalted, Chaos and/or Divine Orbs, for the league you play (the current one by default). Prices are never searched in a guessed league.

**Maps and builds**

- 🗺️ **Map check** — copy a waystone or tablet with **Alt + V** and it opens on its map check. Click a modifier to mark it ⛔ **brick** (you can't run the map with this build), ⚠ **dangerous** or ★ **wanted**: next time, the banner tells you at a glance ("Don't run this map", "1 dangerous modifier"…). The **Crafting** and **Price** tabs are one click away. Every waystone and tablet modifier is also listed in Options → Map check, with a search.
- 🎯 **Item check** — decide which tiers you want on each modifier: ★ green (wanted), ⚠ orange (fair), ⛔ red (too low), each with a tier range ("T1 only", "T8–T9") or every tier. The overlay colours your item's modifiers and sums them up ("★ 2 good modifiers · ⛔ 1 low tier"). Click a modifier in the overlay to set its rule on the spot.
- 🏆 **Gear score** — every modifier's tier is worth points (100 for T1, 90 for T2, 80 for T3…, all yours to change, per modifier or per tier), added up at the top of the item with a verdict: **Bad**, **Good** or **Awesome gear**, with the names, colours and score ranges you choose. The price check scores every listing in its verdict's colour (highlighted, normal or dimmed, your choice), and the overlay's title bar or border can take the verdict's colour.
- 👁 **Compare a listing with your item** — open a listing's item with the eye, then click **Compare with my item**: what you gain, lose or change by taking it, line by line, with the totals and both gear scores. No extra request to the trade site.
- ↕ **Sort the listings by a line** — on a listing opened with the eye, click a modifier, or its damage, critical hit chance, attacks per second, evasion or energy shield: the trade site is searched again with the highest value first, then the lowest on a second click, then by price on a third. An arrow marks the line, and a note says when the listings aren't sorted by price. Only modifiers with a number and the lines named above can be clicked: implicit, rune, enchantment, fractured and desecrated lines, armour, quality and chaos damage can't, for now. Price check and Advanced Trading.
- ⇄ **Compare with your gear** — copy your own item in game and click **This is my gear**: other items of that slot get a **Compare** button, side by side with yours (gear score, defences, damage, totals). A shortcut can open the comparison directly (none by default). Saved by hand only: reading what your character wears from the game would break GGG's rules.
- 🧩 **Rules your way** — pick how rules apply: **global** (one rule per modifier for every item), **global with exceptions** (other tiers for some item types, like life on helmets), or **by item type** only. Options → Item check lists every equipment modifier, with where it rolls and a search.
- 👤 **Build profiles** — one per character: each has its own map marks and item rules, and the overlay can switch between them.
- 💾 **Backup** — Options → Backup exports your settings to a file and imports them back (another PC, a reinstall), your saved crafts and trades included, or shares only your build profiles with a friend. Your account name and supporter code are left out unless you choose otherwise.

**Price check**

- 🏷️ **Price check** — hover an item and press **Alt + F**: the overlay lists its defences (at 20% quality), weapon DPS, totals (life, resistances, attributes) and modifiers, each with its tier, ticks the best ones, and shows the 10 or 20 cheapest offers from the official trade site. Hover the item's name for the bases of the same type. Untick, move a slider or type a min / max, and search again. **Similar**, **Exact**, **Base only**, **Tick all** and **Untick all** in one click; **Trade site ↗** (or **Alt + T**) opens the same search on pathofexile.com. Enchantments, instilled passive skills and sockets have their own rows, unticked at first. When nothing is listed, it shows the filters that limit the search.
- ⚒️ **Crafting bases** — a normal or magic item you can still craft is searched from its own item level. If the base is exceptional (quality above 20%, or one more socket than its type usually has), that is ticked too, and marked **exceptional**. On rare, unique and corrupted items it is only marked.
- 🚦 **The item's state** — Corrupted, Mirrored, Sanctified and Fractured start on **With or without**, whatever your item, with one exception: a **unique**, unidentified or not, starts on its own Corrupted state (corrupted copies for a corrupted one, uncorrupted copies for the others). A note under the list says so, and Options → Price check can start uniques on **With or without** too. Choose **Yes** or **No** in the lists to filter, in the price check or in Advanced Trading.
- ⚙️ **Search your way** — the listings (Instant Buyout by default), the tiers ticked (T1 to T2, or the item's best ones), totals searched by total, by modifier or both, totals always ticked (defences, resistances, life, attributes, DPS), or everything / nothing ticked at first. Normal and magic items are searched among items of the same rarity (rare ones whatever the rarity): change it for one search, or in the options. Your own listings are hidden from the prices once you give your account name in the options.
- 🗺️ **Waystones by their stats** — a waystone is searched by its exact tier and by what it shows: item rarity, pack size, monster rarity, monster effectiveness, waystone drop chance and revives. Its modifiers stay in the list, unticked. Options → Price check can start with the tier only, or with the modifiers as on other items.
- ❔ **Unidentified items too** — magic, rare and unique items are searched by their base and rarity, among unidentified ones. Their modifiers are hidden, so a unique's price is that of any unidentified unique of its base. For a unique, the overlay also lists the uniques known on that base, each with a **Price** button that searches identified copies of it, only when you press it. It can't tell which one yours is, and the list may be incomplete.
- 🏠 **Travel to a seller's hideout** *(optional, off by default, at your own risk: see [Game interaction and privacy](#game-interaction-and-privacy))* — a house button next to the Instant Buyout offers and the exchange's sellers. One click sends one travel request; nothing is sent without your click or tried again by itself, and it stops when the site refuses. Your login is encrypted on your PC, sent only to www.pathofexile.com, never in the logs or the exported files. Turning travel off keeps it for your searches; signing out deletes it and turns travel off.
- 💎 **Uniques** — the lines that were rolled, by value or by choice (which Affinity, which passive), are ticked (or all, or none), with runes and granted skills listed. The search starts on the unique's own Corrupted state.
- 🪙 **Currency and stackables** — currency, essences, runes, soul cores, fragments, omens…: **Alt + V** shows the poe.ninja price for one and for the stack, its last 7 days and the volume traded, and compares its real rates in Divine, Exalted and Chaos Orbs, each with the nearest whole number it can be traded for: which currency pays you the most, which costs you the least (a price that rounding distorts isn't compared); **Alt + F** also lists the currency exchange's sellers. **Lineage Support Gems** show their poe.ninja price at the top of the price check, even when the trade site lists none.

**Reading the screen** *(experimental, can be turned off)*

- 👁️ **Alt + B** reads the game window with Windows' own text recognition, only when you press it: on the **Runeshape tome**, each rune's poe.ninja price appears beside its line until you press a key, click or scroll (10 seconds at most; press again to read the page again); on the game's **Currency tab**, the price of each stack is written in its cell, with the total above ("?" when an amount can't be read for certain); on the **Well of Souls**, the tier of each option, for the item whose name is on screen (it is named above the tiers). For **Heart of the Well**, which has modifiers of its own without tiers, it shows the range of each option and where its value falls, and one click opens the whole list (35 prefixes, 38 suffixes), which you can pin while you play. If the item isn't recognised, a message says what to do. OCR can miss or misread lines; verify the item type and result before choosing.

**Everything else**

- 📌 **An overlay that stays out of the way** — it never takes the focus (the game's "mute in background" keeps the sound on), closes when you click elsewhere, move away or leave the game, and can be pinned, moved and resized. It follows Windows' text size and each display's scale. Every view has a close button (×). Its ⚙ button opens the options.
- 🎨 **Make it yours** — text size, text colours, which parts of the overlay are shown, and the background opacity (30 to 100 %): it acts on every background of the overlay, texts and images stay sharp, and at 100 % everything is solid.
- ⌨️ **Every shortcut is configurable**, keyboard keys or mouse buttons, with modifiers, and each one can have an alternate key. They follow the letter you really type, on AZERTY, QWERTZ and other layouts.
- 📍 **A pin** keeps the main window above the game, and a **What's new** page shows once after each update.
- 🧭 Equipment, jewels, flasks, charms, waystones and tablets.
- 💬 **Tooltips that stay out of the way** — hover a line for every tier and more, in the app's own style, never over the text you're pointing at.
- ⬆️ **Updates in one click**, a log and a "Copy diagnostic info" button for bug reports.
- 🎙️ **Record a problem** — something goes wrong? Start a recording in Options → About, do it again, stop, and copy the report: it shows what LazyPoe2 did (shortcuts, the game window, the item read, what the overlay showed). Questions and reports are welcome on [Discord](https://discord.gg/97XVhFRtr5).
- 🌍 **English, French, Spanish, Russian, Korean and Traditional Chinese** — the interface (⚙ Options → Language, English by default), and items copied from a game in any of these languages. **Spanish, Russian, Korean and Traditional Chinese are in beta: translated by AI. The developer doesn't speak these languages, so mistakes are likely. Please report them!** [GitHub](../../issues/new/choose) · [Discord](https://discord.gg/97XVhFRtr5). No native speaker has reviewed them, they haven't been tried in the real game, and some names or crafting explanations can remain in English. Choose the language yourself: these four are never picked automatically. Alt + B reads the texts of a game in English, French or Spanish. With the game in Russian, Korean or Traditional Chinese, texts on screen (Well of Souls, Runeshape tome) and the time given by /played can't be read yet.
- 🪶 **Lives in the system tray**, offers opt-in Start with Windows in the installed app, opens from a hot corner or a shortcut, and only one copy runs at a time. Optional quit with Path of Exile 2 is off by default and waits 10 seconds after the game closes.
- 🔄 **Up to date without new versions** — the mod data is refreshed every day and downloaded by the app.

Craft previews cover supported currencies, quality, sockets/augments, Flux and Runeforging recipes with explicit limits. They do not predict random outcomes or fully recalculate every resulting stat; unavailable weights or results remain unknown.

The main window’s **What LazyPoe2 does** and **Detailed help** explain each workflow. Options provides search, collapsible/reorderable sections, shortcuts, profiles and backup.

Wealth’s Currency layout and recognition data derive from [greesyB/Exiled-Exchange-2-stashvalue](https://github.com/greesyB/Exiled-Exchange-2-stashvalue); see [reader details and attribution](src/wealth/README.md).

Mod data comes from [RePoE PoE2](https://repoe-fork.github.io/poe2/) (extracted from the game files), essences and mod spawn weights from [poe2db](https://poe2db.tw/) (read once a day by the data build, never by the app itself), French texts from [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2)'s data (MIT licence, built from the game and the official trade site), Russian texts from RePoE and the official Russian trade site's public lists, cross-checked with Exiled Exchange 2 ([sources and counts](docs/russian-game-data.md)).

Spanish texts come from Exiled Exchange 2's data too ([sources](docs/spanish-game-data.md)). Korean texts come from RePoE and the public lists of the official Korean trade site, run by Kakao Games, cross-checked with Exiled Exchange 2 and path-of-assistant ([sources and counts](docs/korean-game-data.md)). Traditional Chinese texts come from RePoE and the public lists of the official Traditional Chinese trade site, run by Hotcool Technology, cross-checked with Exiled Exchange 2 ([sources and counts](docs/chinese-game-data.md)). The French and Spanish texts read on screen (Alt + B) come from RePoE and the official French and Spanish trade sites ([details](docs/screen-read-languages.md)).

## Download

Get the installer from the [**latest release**](../../releases/latest) (`LazyPoe2_x.y.z_x64-setup.exe`) and run it. No administrator rights needed.

> **"Windows protected your PC"?** The installer isn't code-signed (certificates are expensive for a free tool). Click **More info → Run anyway**.

### Linux

LazyPoe2 itself is made for Windows. For Linux, [phillipo6](https://github.com/phillipo6) maintains an **unofficial version**: this same app with a Linux layer around it, so that it can follow new versions easily.

**[Get it from phillipo6's repository](https://github.com/phillipo6/LazyPoe2)**, which also has the install instructions and what differs from Windows. One difference: the optional trade-site login is stored in another way than on Windows ([details](https://github.com/phillipo6/LazyPoe2/blob/main/linux/README.md#what-differs-from-windows)).

It isn't built or tested by LazyPoe2's author, and it can be behind the Windows version. Please report problems specific to Linux [on phillipo6's repository](https://github.com/phillipo6/LazyPoe2/issues), not here. Thanks to phillipo6 for this work!

## Getting started

1. Start LazyPoe2: an icon appears in the system tray, near the clock. Click it to open the window, and the ⚙ button for the options (tick *Start with Windows* there).
2. In Path of Exile 2, hover an item and press **Alt + V** for the mod check, or **Alt + F** for the price check (change them in the settings).
3. Click the coin button in the overlay to show the currency bar, and tick the currencies you want to use.
4. For the price check, pick your league at the top of the options, and the way it searches under *Price check*.

## FAQ

**Does it send any data?** No personal data. LazyPoe2 talks to GitHub once a day, to check for a new version (turn it off in the options, under *About*) and to download the latest mod data; to poe.ninja for prices (at most once an hour, plus once an hour for each currency you look at); and to the official trade site when you run a price check or press Search in Advanced Trading. They see your IP address, like any visit to these sites. If you save your trade-site login, it is sent to www.pathofexile.com only: with each price check and search, with the offers they ask for, and with a travel to a seller's hideout if you turned that on. Settings, saved crafts and saved trades are stored in `%APPDATA%\com.lazypoe2.app`.

**Will the price check get me rate-limited?** Each price check or Advanced Trading search is one search, plus one request per 10 prices; a bulk exchange search is a single request. LazyPoe2 follows the trade site's limits, the site's own count of your requests included, and counts down the wait when there is one. The same search asked again within two minutes isn't sent again: its result is shown with its age, and **Refresh** asks the site for real. With a saved login that the site recognises, travel turned on or not, the limits are higher but not gone: see [Game interaction and privacy](#game-interaction-and-privacy). A search uses up the limit of your internet address, shared with the trade site open in your browser.

**Are the mod chances exact?** They are the game's spawn weights as published by [poe2db](https://poe2db.tw/), so they are as good as that data. A few mods have no known weight (shown as **?**), and desecrated mods have none at all, so no chance is shown for abyssal bones. For a few item classes (swords, axes, daggers, claws, flails, traps, some shields) poe2db has no weights yet: the chances use the same mods' weights on other items, and the tooltip says so. Flasks, charms and jewels have none. It's marked experimental: turn it off in ⚙ Options → Experimental if you prefer.

**Does it work on Linux?** Not this version, which is for Windows only. phillipo6 maintains an unofficial Linux version: see [Linux](#linux).

**Does it need an update after each game patch?** Usually not: the mod data is refreshed every day on this repository, and LazyPoe2 downloads it by itself (once a day). New versions of the app are only needed for new features.

**How do I update it?** When a new version is out, a banner appears at the top of the main window: one click downloads it from this page's releases, checks its signature, installs it and restarts, keeping your settings.

**Something went wrong, is there a log?** Yes: `lazypoe2.log` in `%LOCALAPPDATA%\com.lazypoe2.app\logs`. It stays on your PC and never grows past about 512 KB. Open it with **Open the log** in the settings. The easiest way to share it: **Copy diagnostic info**, then paste it in a [bug report](../../issues/new). It has your settings and the end of the log, but no donor name or code.

**How do I uninstall it?** From Windows' *Installed apps*, then delete the `%APPDATA%\com.lazypoe2.app` folder if you want your settings, saved crafts and saved trades gone too.

## Feedback, bugs and ideas 💬

- 🐞 **Found a bug?** [Report it here](../../issues/new), with the diagnostic info if you can.
- 💡 **Have an idea?** [Suggest it](../../issues/new).
- 💬 **Questions, or just want to share a craft?** Head to [Discussions](../../discussions).

## Support the project 💛

LazyPoe2 is free, with no ads and no tracking. If it saves you time, you can [**make a donation with PayPal**](https://paypal.me/ANTHOINEAndy), any amount helps.

**Removing the donate bar:** after a donation, you get a personal code by e-mail, at the address of your PayPal account. Click **♥ Support LazyPoe2 → I have a code** at the bottom of the window (or ⚙ Options → *About*), and enter that e-mail and the code. The bar disappears for good.

Never post your e-mail or payment details in a public issue: if your code doesn't arrive, open an issue with only your first name and the date of the donation.

## Building from source

Needs [Node.js](https://nodejs.org/) and [Rust](https://rustup.rs/).

```
npm install
npm run tauri dev      # development
npm test               # tests
npm run data           # refresh the mod data from RePoE and poe2db
npm run tauri build    # installer
```

Builds made from the public source use a placeholder key for donor codes, so codes only work in the official releases.

## Licence

[GPL-3.0](LICENSE). Path of Exile is a trademark of Grinding Gear Games. This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

Interface action and navigation icons use [Lucide](https://lucide.dev), licensed under ISC, with inherited Feather icons under MIT. Both notices are included in [public/lucide-LICENSE.txt](public/lucide-LICENSE.txt) and distributed with the frontend.

The text of every window uses [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, bundled under the SIL Open Font License 1.1: [public/atkinson-hyperlegible-next-LICENSE.txt](public/atkinson-hyperlegible-next-LICENSE.txt). Its Cyrillic letters are those of [Golos Text](https://github.com/googlefonts/golos-text), under the same licence: [public/golos-text-LICENSE.txt](public/golos-text-LICENSE.txt). Korean and Chinese use fonts that come with Windows (Malgun Gothic, Microsoft JhengHei): none is bundled.

The stone of the Slate and gold theme is made from [rock_face_04](https://polyhaven.com/a/rock_face_04) and [worn_concrete_floor](https://polyhaven.com/a/worn_concrete_floor) by [Poly Haven](https://polyhaven.com), dedicated to the public domain (CC0 1.0): [public/slate-stone-LICENSE.txt](public/slate-stone-LICENSE.txt).
