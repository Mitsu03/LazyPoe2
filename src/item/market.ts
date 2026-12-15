// Currency, essences, fragments, soul cores, runes…: items bought and sold by name, priced on
// poe.ninja and traded on the trade site's exchange (the item search doesn't list them).
import type { ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";

const EXCHANGE_SITE = "https://www.pathofexile.com/trade2/exchange/poe2";

/**
 * The name the item is traded by, when it is one of those (no modifiers, a name poe.ninja
 * or the exchange knows); undefined for equipment and anything else.
 */
export function marketName(item: ParsedItem, data: ModData, prices: Record<string, number> = {}): string | undefined {
  if (item.mods.length || ["Magic", "Rare", "Unique"].includes(item.rarity)) return undefined;
  const names = [item.name, item.baseType].filter((n): n is string => !!n);
  return names.find((n) => n in prices || !!data.exchange?.[n]);
}

/** The trade site's exchange for an item, in a league, or undefined when it has no exchange id. */
export function exchangeUrl(name: string, data: ModData, league: string): string | undefined {
  const id = data.exchange?.[name];
  if (!id) return undefined;
  const q = { exchange: { status: { option: "online" }, want: [id] } };
  return `${EXCHANGE_SITE}/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(q))}`;
}
