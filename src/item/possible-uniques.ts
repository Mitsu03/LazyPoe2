// The uniques an unidentified unique can be: those the trade site's own list names on its base
// (src/data/trade-data.json, scripts/build-trade-data.mjs). Which one it is stays hidden in the game.
import tradeData from "../data/trade-data.json";
import type { ParsedItem } from "./parser";
import type { TradeRows } from "./trade";

export interface PossibleUnique {
  /** English, as the trade site takes it. */
  name: string;
  /** The site's own mark for a version of the name: "legacy", an old one. */
  disc?: string;
}
/** The day the site's list was read ("2026-12-23"). */
export const UNIQUES_READ_ON: string = tradeData.fetchedAt;

/** On 29 weapon bases the site's list has a unique of this name: an unfinished one, left out.
 * A few copies are listed, at 999 Divine Orbs and more (27 December 2026). */
const NOT_LISTED = "INCOMPLETE";

let byBase: Map<string, PossibleUnique[]> | undefined;
function readUniques() {
  const found = new Map<string, PossibleUnique[]>();
  for (const [base, name, disc] of (tradeData.items as { entries: string[][] }[]).flatMap((g) => g.entries)) {
    if (!name || name === NOT_LISTED) continue;
    const list = found.get(base!) ?? found.set(base!, []).get(base!)!;
    if (!list.some((u) => u.name === name && u.disc === disc)) list.push({ name, ...(disc ? { disc } : {}) });
  }
  // By name, the old versions last.
  for (const list of found.values()) list.sort((a, b) => Number(!!a.disc) - Number(!!b.disc) || a.name.localeCompare(b.name, "en"));
  return found;
}
/** Empty when the item isn't an unidentified unique, or when no unique is known on its base. */
export function possibleUniques(item: ParsedItem, found: TradeRows): readonly PossibleUnique[] {
  if (!item.unidentified || item.rarity !== "Unique" || !found.resolved) return [];
  return (byBase ??= readUniques()).get(found.base) ?? [];
}
