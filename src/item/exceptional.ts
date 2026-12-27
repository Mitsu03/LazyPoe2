// What makes a base worth more before any modifier: the game's own words, "Exceptional Items have
// Quality over maximum or an additional Augment Socket".

import { knownStat, statKey } from "./french";
import { bareLine } from "./game-words";
import type { ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";
import { maximumQuality, usualSockets } from "./utility-crafting";

/** Quality an item normally stops at. */
export const USUAL_QUALITY = 20;
/** Bases with +20% to Maximum Quality of their own: 40% is ordinary on them, whatever the copy shows. */
const BASE_QUALITY: Record<string, number> = { Greatbow: 40, Warbow: 40 };

/** The types the guides behind usualSockets don't settle. Path of Building's data (its limit is this number and two
 *  more, an Exceptional item's and a corruption's, on every type) and Exiled Exchange 2's agree on them
 *  (28 December 2026). Not in usualSockets: that one is about what an Artificer's Orb can do. */
const MORE_SOCKETS: Record<string, number> = { Staff: 2, Talisman: 2, TrapTool: 2, Wand: 1, Sceptre: 1, Focus: 1, Buckler: 1, Targe: 1 };
/** Bases whose own implicit changes their sockets (Path of Building, same day): their usual number isn't established. */
const OWN_SOCKETS = new Set([
  "Runic Shortsword", "Kalguuran Shortsword", "Kalguuran Forgehammer", "Runeforged Kalguuran Forgehammer",
  "Runemastered Spiritbone Crown", "Twilight Longsword", "Ornate Longsword", "Primordial Blade",
]);
/** Uniques made with their own number of sockets. */
const UNIQUE_SOCKETS = new Set([
  "Atziri's Splendour", "Runeseeker's Call", "Greymake", "Morior Invictus", "The Bringer of Rain", "Serle's Grit",
  "Darkness Enthroned", "Mahuxotl's Machination", "Tabula Rasa",
]);
/** The same said by a line of the item: "Bejewelled", "+1 to maximum Sockets", "Has 3 Sockets". */
const SOCKET_LINE = /^(?:bejewelled|# to maximum sockets|has # (?:augment )?sockets?)$/;

/** Augment Sockets this item normally stops at; undefined when that isn't established. */
export function normalSockets(item: ParsedItem, base: string, data: ModData): number | undefined {
  const def = data.bases[base];
  if (!def || OWN_SOCKETS.has(base)) return undefined;
  if (item.rarity === "Unique") {
    // An unidentified one may be any of them.
    const name = item.englishName ?? item.name;
    if (item.unidentified || !name || UNIQUE_SOCKETS.has(name)) return undefined;
  }
  const own = item.mods.flatMap((m) => m.lines).some((line) => {
    const bare = bareLine(line);
    return SOCKET_LINE.test(knownStat(bare, data, item) ?? statKey(bare));
  });
  return own ? undefined : usualSockets(def) ?? MORE_SOCKETS[def.itemClass];
}

/** Quality this weapon or armour normally stops at, its own lines included; undefined for one LazyPoe2 can't read. */
export function normalQuality(item: ParsedItem, base: string): number | undefined {
  const cap = maximumQuality(item);
  return cap === undefined ? undefined : Math.max(USUAL_QUALITY, cap, BASE_QUALITY[base] ?? 0);
}

/** A Normal or Magic item that can still be crafted: its worth is its base's. */
export const isCraftingBase = (item: ParsedItem) =>
  (item.rarity === "Normal" || item.rarity === "Magic") && !item.corrupted && !item.mirrored && !item.sanctified;
