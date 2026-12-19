# Remaining crafting mechanics and explicit data limits

2026-12-19. This is the complete remaining mechanism list identified in the 15-category, 684-entry economy inventory, not a claim of complete game coverage.

Updated catalyst/socket batch: see `catalysts-sockets-2026-12-19.md`. The parser and preview now cover 26 catalyst definitions and 318 exported augment definitions, with explicit local assumptions for sockets/character restrictions. Ancient Infuser is tablet corruption, not a socket currency. The table below lists the remaining numerical/state limits, not absence of all previews.

Implemented in this follow-up: 13 Alloys and 26 Liquid Emotions with item-specific guaranteed results; separate regular/Ancient jewel bases; removal candidates excluding Fractured mods; Crystallisation applies to Alloys, not Emotions. Existing Crafted modifiers explicitly stop the replacement preview because interaction rules are not fully established. Exact removal/output probabilities are not supplied. Four ordinary quality currencies enforce target classes, 20% ceiling and immutable-item guards, without inventing a numerical increment per use.

## Unimplemented or partial mechanisms

| Mechanism / affected names | Missing state or rule needed for a tested implementation |
|---|---|
| Alloy/Emotion with an existing Crafted modifier | Authoritative replacement eligibility and handling of the existing Crafted slot. Preview explicitly reports this limit. |
| Emotion on Diamond / Time-Lost Diamond | Explicit output selection and weighting rules; the imported target descriptions distinguish Ruby/Emerald/Sapphire only. No outcome inferred from another jewel. |
| Removal/output probabilities for guaranteed crafts | Weighting and side-cap behaviour when a guaranteed side is full. Current output lists candidate mods and says exact probabilities are unavailable. |
| Quality increment per Whetstone, Scrap, Etcher, Bauble; resulting physical DPS/defence/recovery/skill values | Complete current item-level/rarity gain function and local stat recomputation. Current preview describes improvement and enforces the ordinary ceiling without fabricating a number. |
| Ordinary/refined Catalysts (26 definitions) | Type/amount and explicit maximum-quality mods are now parsed/modelled; per-use numeric increment and exact modifier recalculation remain unimplemented. Refined targets jewels; ordinary targets rings/amulets. |
| Augment sockets: Artificer's Orb | Total sockets are parsed. Hidden base/unique limits require explicit local simulation assumptions; no exact capacity inferred from old tables. Ancient Infuser is separately previewed as tablet corruption. |
| Runes, Soul Cores, Idols | Actual augment slots/content, Socket-Bound restrictions, per-item/character limits, target-specific effects and Bonded modifiers. Current market support does not simulate insertion/replacement. |
| Orb of Extraction | Occupied augments and Socket-Bound flags are unavailable; source states equipment is destroyed and only non-Socket-Bound augments returned. No return list is guessed. |
| Lesser/Greater/Perfect Jeweller's Orb, Gemcutter's Prism | Skill-gem identity, support sockets/current limit and gem quality need a dedicated parser/model. Equipment affix previews are not gem previews. |
| Vaal Armourer's/Blacksmith's/Arcanist's/Catalysing Infuser | Current excess-quality headroom, per-use random increase, corruption risk and item-specific maximum quality. No universal probability inferred. |
| Vaal Cultivation Orb, Vaal Siphoner, Crystallised Corruption, Core Destabiliser | Explicit current target/result/consumption restrictions plus parsed relevant state; economy names alone are insufficient. |
| Kamasa's/Kopec's/Yaomac's/Yugul's Orb of Sacrifice | Current sacrifice target/result rules and source/target item state. No transformation inferred from the item name. |
| Hinekora's Lock | In-game random future result is not derivable from copied item data. A description/price can be shown, but an offline exact result cannot be promised. |
| Mirror of Kalandra | A copied-result model with unique/corrupted/mirrored and special unmodifiable-item restrictions; no real duplication action is performed by this app. |
| Orb of Chance and Chance/Ancients omens | Complete current chanceable unique pool, excluded bases and chance weights. Existing selector remains disabled rather than presenting false results. |
| Architect's Orb | Current map/tablet target tier and transformations, not ordinary equipment-affix logic. |
| Verisium runeforging, Liquid Verisium, Exceptional Verisium, Starlit Ores, faction Crests | Bench/Remnant state, target defence conversion, unique upgrade paths and recipe costs. These are not all direct item-affix currencies. |
| Amulet/Raven-Touched instilling with three Liquid Emotions | Complete recipe-to-notable mapping, current instilled state and special-item limits. The new Emotion selector covers jewel replacement only. |
| Fragments, Expedition access items, Uncut/Lineage Gems | Encounter access, gem engraving/progression or recipes; not ordinary affix crafts. Require their own workflows to model. |
| Currency shards, Scroll of Wisdom, Cryptic Key | Shard aggregation, identification and access behaviour, rather than predictable changes to an already copied identified item's affixes. |

Recombination is not implemented: GGG 0.5.0 removed its omen and disabled its bench. Historical/raw presence does not justify adding it as a live craft. The four Chaotic Waystone omens and Vision Runes are reported discontinued in the current community 1.0 mirror; the official 1.0 page returned no readable body through the research tool, so this observation is not treated as independently verified official text.

## Provenance

- GGG 0.5.0 establishes Alloy replacement and Liquid Emotion jewel crafting: https://www.pathofexile.com/forum/view-thread/3932540
- Live extracted descriptions: https://repoe-fork.github.io/poe2/base_items.min.json (data version 1.0.0.5.3).
- Guaranteed target texts: individual item pages under https://poe2db.tw/us/Alloy and https://poe2db.tw/us/Liquid_Emotions . The generator refuses a replacement item for which no target is parsed.
- Quality targets and ceiling: https://poe2db.tw/Quality and https://www.poe2wiki.net/wiki/Quality . The latter is a community source, not GGG.

No implementation is justified solely by a poe.ninja listing. These limits are documented before adding speculative transformations.
