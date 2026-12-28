// Sorting the listings by a clicked line: the cycle of clicks, which lines can be clicked (from real
// answers of the trade site, 27 December 2026, sellers removed), and the orders Advanced Trading keeps.
import { afterEach, describe, expect, it, vi } from "vitest";
import answers from "./fixtures/trade-sort-listings.json";
import { listingItem } from "./listing-item";
import { nextSort, propertySortKey, recentAnswers, REUSE_MS, sortOf, statSortKey, withSort, type ListingSort } from "./listing-sort";
import { buildQuery, checkSort, emptySearch, newGroup, sortByListing, sortChoices } from "./advanced-trade";
import { openTrade, packTrade } from "./saved-work";
import { emptyExchange } from "./advanced-trade";

const FIRE = "stat.explicit.stat_709508406";

it("three clicks on a line: highest first, lowest first, then by price; another line starts at highest first", () => {
  let sort: ListingSort = null;
  const seen: ListingSort[] = [];
  for (let i = 0; i < 4; i++) seen.push((sort = nextSort(sort, FIRE)));
  expect(seen).toEqual([{ key: FIRE, dir: "desc" }, { key: FIRE, dir: "asc" }, null, { key: FIRE, dir: "desc" }]);
  expect(nextSort({ key: FIRE, dir: "asc" }, "pdps")).toEqual({ key: "pdps", dir: "desc" });
});

it("the order goes into the search; a price search is the one the price check always sent", () => {
  const q = { query: { status: { option: "securable" } }, sort: { price: "asc" } };
  expect(withSort(q, { key: FIRE, dir: "desc" }).sort).toEqual({ [FIRE]: "desc" });
  expect(withSort(q, null)).toEqual(q);
  expect(sortOf(JSON.stringify(withSort(q, { key: "aps", dir: "asc" })))).toEqual({ key: "aps", dir: "asc" });
  expect(sortOf(q)).toBeNull();
  expect(sortOf({ query: {} })).toBeNull();
});

describe("which lines can be clicked", () => {
  const [oro, , robe] = answers.map((a) => listingItem(a.item)!);
  const lines = (item: typeof oro) => item!.sections.flatMap((s) => s.lines);

  it("a modifier with a value: the site's own id for it", () => {
    const fire = lines(oro).find((l) => l.text.startsWith("Adds"))!;
    expect(fire).toMatchObject({ text: "Adds 234 to 399 Fire Damage", sort: FIRE });
    expect(lines(oro).find((l) => l.text.startsWith("14% increased Attack Speed"))!.sort).toBe("stat.explicit.stat_210067635");
  });
  it("a line without a value (No Physical Damage, an always-on effect) can't be clicked, though the site gives it an id", () => {
    expect(lines(oro).find((l) => l.text === "No Physical Damage")!.sort).toBeUndefined();
    expect(lines(oro).find((l) => /always Ignite/.test(l.text))!.sort).toBeUndefined();
  });
  it("no id, an id of another kind, a group the site wasn't seen to sort, two lines in one: not clickable", () => {
    expect(statSortKey(undefined, "+10 to Strength")).toBeUndefined();
    expect(statSortKey("explicit.stat_1", "+10 to Strength")).toBeUndefined();
    expect(statSortKey("stat.explicit.stat_2954116742|12", "Allocates 12")).toBeUndefined();
    expect(statSortKey("stat.implicit.stat_1", "+10 to Strength")).toBeUndefined();
    expect(statSortKey("stat.explicit.stat_1", "+10 to Strength\n+10 to Dexterity")).toBeUndefined();
    expect(statSortKey("stat.explicit.stat_1", "+10 to Strength")).toBe("stat.explicit.stat_1");
    // A copy written as plain text (older answers) has no id at all.
    expect(listingItem({ typeLine: "Gold Ring", explicitMods: ["+10 to Strength"] })!.sections[0]!.lines[0]!.sort).toBeUndefined();
    // The implicit of the real answer: not offered.
    expect(oro!.sections.find((s) => s.kind === "implicit")!.lines.every((l) => !l.sort)).toBe(true);
  });
  it("the lines above the modifiers the site sorts by; the others (class, quality) can't be clicked", () => {
    expect(oro!.properties).toEqual(["Two Hand Sword", "Fire Damage: 234-399", "Critical Hit Chance: 5.00%", "Attacks per Second: 1.43"]);
    expect(oro!.propertySorts).toEqual([undefined, "edps", "crit", "aps"]);
    expect(oro!.sortValues).toEqual({ pdps: 0, edps: 452.59 });
    expect(robe!.propertySorts).toEqual([undefined, undefined, "es"]);
    expect(robe!.sortValues.es).toBe(819);
    expect(propertySortKey("Armour", true)).toBeUndefined();
    expect(propertySortKey("Physical Damage", false)).toBeUndefined();
    expect(propertySortKey("Physical Damage", true)).toBe("pdps");
  });
});

describe("answers shown again without a request", () => {
  afterEach(() => vi.useRealTimers());
  it("for 2 minutes after the site's answer, as trade_cache.rs keeps a search", () => {
    vi.useFakeTimers();
    const kept = recentAnswers<{ at: number }>();
    kept.put("a", { at: Date.now() });
    vi.advanceTimersByTime(REUSE_MS - 1);
    expect(kept.get("a")).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(kept.get("a")).toBeUndefined();
    kept.put("b", { at: Date.now() });
    kept.clear();
    expect(kept.get("b")).toBeUndefined();
  });
});

describe("Advanced Trading", () => {
  it("a modifier of a listing without a filter on it is an order of the menu, kept when rows are removed", () => {
    const s = emptySearch();
    sortByListing(s, { key: FIRE, dir: "desc" });
    expect(s.sort).toEqual({ key: FIRE, dir: "desc", listed: true });
    expect(sortChoices(s).map((c) => c.key)).toContain(FIRE);
    expect(buildQuery(s).sort).toEqual({ [FIRE]: "desc" });
    s.stats = [newGroup()];
    checkSort(s);
    expect(s.sort.key).toBe(FIRE);
    sortByListing(s, null);
    expect(s.sort).toEqual({ key: "price", dir: "asc" });
    expect(sortChoices(s).map((c) => c.key)).not.toContain(FIRE);
  });
  it("a modifier the search already has, or a property, isn't marked as from a listing", () => {
    const s = emptySearch();
    s.stats[0]!.rows.push({ id: FIRE.slice(5) });
    sortByListing(s, { key: FIRE, dir: "asc" });
    expect(s.sort).toEqual({ key: FIRE, dir: "asc" });
    sortByListing(s, { key: "pdps", dir: "desc" });
    expect(s.sort).toEqual({ key: "pdps", dir: "desc" });
  });
  it("a saved trade keeps it", () => {
    const search = emptySearch();
    sortByListing(search, { key: FIRE, dir: "asc" });
    const form = { tab: "items" as const, search, exchange: emptyExchange(), league: "" };
    const read = openTrade(JSON.parse(JSON.stringify(packTrade(form))), undefined, "securable")!;
    expect(read.form.search.sort).toEqual({ key: FIRE, dir: "asc", listed: true });
    expect(read.problems).toEqual([]);
    // Not from a listing and no filter on it: as before, by price, said.
    const bare = JSON.parse(JSON.stringify(packTrade(form)));
    delete bare.search.sort.listed;
    const again = openTrade(bare, undefined, "securable")!;
    expect(again.form.search.sort).toEqual({ key: "price", dir: "asc" });
    expect(again.problems.map((p) => p.text)).toEqual(["Its sort order can no longer be used: sorted by price."]);
  });
});
