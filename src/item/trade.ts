// "Search on the trade site": builds an official trade site search for an item (its base and
// its modifiers with their values) and the address that opens it in the browser.
// Only a link: the browser runs the search, so no request is made by LazyPoe2 itself.

import { statKey } from "./french";
import type { ParsedItem } from "./parser";
import { findBaseName, type ModData, type TradeStatIds } from "./possible-mods";
import type { SaleType } from "../settings";

export const TRADE_SITE = "https://www.pathofexile.com/trade2/search/poe2";

/** One modifier line, as a trade filter (or why it couldn't be). */
export interface TradeStat {
  /** The line as copied from the game. */
  line: string;
  kind: "explicit" | "implicit";
  /** Trade stat id, e.g. "explicit.stat_3299347043"; undefined when the line isn't known. */
  id?: string;
  /** The line's value (the average for "Adds X to Y"), negated for a "reduced" line. */
  value?: number;
  /** Lowest value searched. */
  min?: number;
}

export interface TradeSearch {
  query: object;
  stats: TradeStat[];
}

/** The search options (Options → Price check). */
export interface TradeOptions {
  /** Only the item's base, or any item of its kind ("Body Armour"…). */
  sameBase: boolean;
  /** Each value is searched from this share of the item's, in percent: 100 = the exact value. */
  minPercent: number;
  /** Which listings (the trade site's "status"); Instant Buyout by default. */
  saleType: SaleType;
}

export const DEFAULT_TRADE_OPTIONS: TradeOptions = { sameBase: false, minPercent: 90, saleType: "securable" };

/** The listing types, in the trade site's order, with its names. */
export const SALE_TYPES: { id: SaleType; label: string }[] = [
  { id: "available", label: "Instant Buyout and In Person" },
  { id: "securable", label: "Instant Buyout" },
  { id: "onlineleague", label: "In Person (Online in League)" },
  { id: "online", label: "In Person (Online)" },
  { id: "any", label: "Any" },
];

/** Trade site category of each item class (the mod data's classes). */
const CATEGORIES: Record<string, string> = {
  "One Hand Sword": "weapon.onesword",
  "Two Hand Sword": "weapon.twosword",
  "One Hand Axe": "weapon.oneaxe",
  "Two Hand Axe": "weapon.twoaxe",
  "One Hand Mace": "weapon.onemace",
  "Two Hand Mace": "weapon.twomace",
  Spear: "weapon.spear",
  Claw: "weapon.claw",
  Dagger: "weapon.dagger",
  Warstaff: "weapon.warstaff",
  Flail: "weapon.flail",
  Wand: "weapon.wand",
  Staff: "weapon.staff",
  Bow: "weapon.bow",
  Crossbow: "weapon.crossbow",
  Sceptre: "weapon.sceptre",
  TrapTool: "weapon.trap",
  Talisman: "weapon.talisman",
  "Body Armour": "armour.chest",
  Helmet: "armour.helmet",
  Gloves: "armour.gloves",
  Boots: "armour.boots",
  TowerShield: "armour.shield",
  Targe: "armour.shield",
  CrestShield: "armour.shield",
  Buckler: "armour.buckler",
  Focus: "armour.focus",
  Quiver: "armour.quiver",
  Amulet: "accessory.amulet",
  Ring: "accessory.ring",
  Belt: "accessory.belt",
  Jewel: "jewel",
  LifeFlask: "flask.life",
  ManaFlask: "flask.mana",
  UtilityFlask: "flask.charm",
  Map: "map.waystone",
  TowerAugmentation: "map.tablet",
};

/** Numbers of a line, without the advanced copy's "(min-max)" ranges. */
function numbers(line: string): number[] {
  return (line.replace(/\([^)]*\)/g, "").match(/[+-]?\d+(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replace(",", ".")));
}

/** The value the trade site compares: the only number, or the average of "Adds X to Y". */
function lineValue(line: string): number | undefined {
  const n = numbers(line).map(Math.abs);
  if (!n.length) return undefined;
  return n.length >= 2 && /\bto\b|à/i.test(line) && /adds|ajoute/i.test(line) ? (n[0] + n[1]) / 2 : n[0];
}

/** Lowest value to search: the item's, or a share of it (whole numbers unless the value is small). */
function minimum(value: number, percent: number): number {
  if (percent >= 100 || Math.abs(value) < 10) return value;
  return Math.floor(value * (percent / 100));
}

/** The item's own damage/defence stats are "(Local)" on weapons and armour. */
function hasLocalStats(item: ParsedItem, data: ModData): boolean {
  const base = findBaseName(item, data);
  const tags = base ? data.bases[base]?.tags ?? [] : [];
  return tags.includes("weapon") || tags.includes("armour");
}

function statFor(line: string, kind: "explicit" | "implicit", local: boolean, data: ModData, percent: number): TradeStat {
  const trade = data.trade ?? {};
  const english = data.fr?.toEnglish[statKey(line)] ?? statKey(line);
  let ids: TradeStatIds | undefined = trade[english];
  let sign = 1;
  if (!ids) {
    // The trade site lists "#% increased X" only: a "reduced" line is a negative "increased".
    const opposite = english.replace(/\breduced\b/, "increased").replace(/\bless\b/, "more");
    if (opposite !== english && trade[opposite]) {
      ids = trade[opposite];
      sign = -1;
    }
  }
  const raw = lineValue(line);
  const value = raw === undefined ? undefined : raw * sign;
  const short = kind === "explicit" ? (local && ids?.el) || ids?.e : (local && ids?.il) || ids?.i;
  const id = short ? (short.includes(".") ? short : `${kind}.stat_${short}`) : undefined;
  return { line, kind, id, value, min: value === undefined ? undefined : minimum(value, percent) };
}

/**
 * The trade search for an item: any item of its kind or the same base (the same unique), its
 * explicit modifiers from their value or a share of it, cheapest first. Implicits are listed but not searched (they come with
 * the base). Lines the trade site doesn't know are left out (and listed in `stats`).
 */
export function tradeSearch(item: ParsedItem, data: ModData, options: TradeOptions = DEFAULT_TRADE_OPTIONS): TradeSearch {
  const percent = Math.min(100, Math.max(1, options.minPercent));
  const local = hasLocalStats(item, data);
  const stats: TradeStat[] = [];
  for (const mod of item.mods) {
    const kind = mod.kind === "implicit" ? "implicit" : mod.kind === "prefix" || mod.kind === "suffix" ? "explicit" : undefined;
    if (!kind) continue;
    for (const line of mod.lines) stats.push(statFor(line, kind, local, data, percent));
  }
  const unique = item.rarity === "Unique";
  const base = findBaseName(item, data) ?? item.baseType;
  // The trade site adds up a stat found on several modifiers (a hybrid and a pure one…):
  // one filter per stat, on the total.
  const totals = new Map<string, number | undefined>();
  for (const st of stats) {
    if (st.kind !== "explicit" || !st.id || unique) continue;
    const before = totals.get(st.id);
    totals.set(st.id, totals.has(st.id) && before !== undefined && st.value !== undefined ? before + st.value : st.value);
  }
  const filters = [...totals].map(([id, total]) => {
    const min = total === undefined ? undefined : minimum(Math.round(total * 100) / 100, percent);
    return { id, value: min === undefined ? {} : min < 0 ? { max: min } : { min }, disabled: false };
  });
  const category = CATEGORIES[data.bases[base]?.itemClass ?? ""];
  const byCategory = !unique && !options.sameBase && !!category;
  const typeFilters: Record<string, unknown> = { rarity: { option: unique ? "unique" : "nonunique" } };
  if (byCategory) typeFilters.category = { option: category };
  const query: Record<string, unknown> = {
    status: { option: SALE_TYPES.some((s) => s.id === options.saleType) ? options.saleType : DEFAULT_TRADE_OPTIONS.saleType },
    stats: [{ type: "and", filters }],
    filters: {
      type_filters: { filters: typeFilters },
      // Corruption changes what an item can still become: search the same state.
      misc_filters: { filters: { corrupted: { option: item.corrupted ? "true" : "false" } } },
    },
  };
  if (!byCategory) query.type = base;
  if (unique && item.name) query.name = item.name;
  return { query: { query, sort: { price: "asc" } }, stats };
}

/** Address opening the search on the official trade site, for a league ("Standard"…). */
export function tradeUrl(search: TradeSearch, league: string): string {
  return `${TRADE_SITE}/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(search.query))}`;
}
