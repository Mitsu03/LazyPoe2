// Sorting the listings by a line of an opened listing, as on the trade site: a first click puts the
// highest value first, a second one the lowest, a third one goes back to the price. Each order is a
// new search of the trade site (its whole result is sorted, not the 10 or 20 shown).
//
// What the site sorts by was checked against its answers on 27 December 2026 (league Conquerors of
// Wraeclast, without login): a modifier by "stat.<id>", the id being the `hash` the site gives on
// each of its modifier lines ("stat.explicit.stat_709508406"), both ways, even when the search has no
// filter on it (items without the modifier don't come first); and the lines above the modifiers by
// "pdps", "edps", "aps", "crit", "ev" and "es" (highest first; pdps, ev and es counted at 20% quality).
// Nothing else is offered: a line without one of these keys can't be clicked.

/** Marks a text shown through t(). */
const say = (text: string) => text;

export type SortDir = "asc" | "desc";
/** The order of the listings; null: by price, cheapest first. */
export type ListingSort = { key: string; dir: SortDir } | null;

/** The next order after a click on the line sorted by `key`: highest first, lowest first, then by price. */
export function nextSort(current: ListingSort, key: string): ListingSort {
  if (current?.key !== key) return { key, dir: "desc" };
  return current.dir === "desc" ? { key, dir: "asc" } : null;
}

/** The modifier groups whose sort the site was seen to accept. */
const SORTED_DOMAINS = new Set(["explicit"]);
/** A modifier line's sort key: the site's own id for it, only when it has a value to sort by. */
export function statSortKey(hash: unknown, text: string): string | undefined {
  if (typeof hash !== "string" || !/\d/.test(text) || text.includes("\n")) return undefined;
  const m = /^stat\.([a-z]+)\.stat_\d+$/.exec(hash);
  return m && SORTED_DOMAINS.has(m[1]!) ? hash : undefined;
}

/** The lines above the modifiers, by their name in the site's answer, and what the site sorts them by. */
const PROPERTY_SORTS: Record<string, string> = {
  "Physical Damage": "pdps",
  "Fire Damage": "edps",
  "Cold Damage": "edps",
  "Lightning Damage": "edps",
  "Elemental Damage": "edps",
  "Critical Hit Chance": "crit",
  "Attacks per Second": "aps",
  "Evasion Rating": "ev",
  "Energy Shield": "es",
};
/** A property line's sort key (undefined: not one the site was seen to sort by, or no value). */
export const propertySortKey = (name: string, hasValue: boolean): string | undefined => (hasValue ? PROPERTY_SORTS[name] : undefined);

/** What a property sort counts, as said to the user. */
export const PROPERTY_SORT_NAMES: Record<string, string> = {
  pdps: say("Physical DPS at 20% quality"),
  edps: say("Elemental DPS"),
  crit: say("Critical Hit Chance"),
  aps: say("Attacks per Second"),
  ev: say("Evasion Rating at 20% quality"),
  es: say("Energy Shield at 20% quality"),
};
/** The value the site sorts a property by, from the listing's own answer (`extended`), when it gives it. */
export const EXTENDED_VALUES = ["pdps", "edps", "ev", "es"] as const;

/** The same search in another order (by price when `sort` is null). */
export function withSort<T extends object>(query: T, sort: ListingSort): T & { sort: Record<string, SortDir> } {
  return { ...query, sort: sort ? { [sort.key]: sort.dir } : { price: "asc" } };
}
/** The order a search asks for (null: by price, cheapest first). */
export function sortOf(query: string | object): ListingSort {
  const q = typeof query === "string" ? (JSON.parse(query) as { sort?: Record<string, SortDir> }) : (query as { sort?: Record<string, SortDir> });
  const [key, dir] = Object.entries(q.sort ?? {})[0] ?? ["price", "asc"];
  return key === "price" && dir === "asc" ? null : { key, dir: dir === "asc" ? "asc" : "desc" };
}

/** How long an answer shown again without a request stays valid: as long as trade_cache.rs keeps a search. */
export const REUSE_MS = 120_000;
/** The answers of the last searches of one item, by search: an order clicked again within REUSE_MS sends nothing. */
export function recentAnswers<T extends { at: number }>() {
  const kept = new Map<string, T>();
  return {
    get(key: string): T | undefined {
      const answer = kept.get(key);
      return answer && Date.now() - answer.at < REUSE_MS ? answer : undefined;
    },
    put(key: string, answer: T) { kept.set(key, answer); },
    clear() { kept.clear(); },
  };
}
