import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import { parseItem } from "./parser";
import type { ModData } from "./possible-mods";
import { tradeSearch, tradeUrl } from "./trade";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import rareCrossbow from "./fixtures/rare-crossbow.txt?raw";

const data = modData as unknown as ModData;

describe("tradeSearch", () => {
  it("searches the gloves' base and every explicit modifier, a bit lowered", () => {
    const search = tradeSearch(parseItem(rareGloves)!, data, { sameBase: true, minPercent: 90, saleType: "securable" });
    const q = (search.query as { query: Record<string, any> }).query;
    expect(q.type).toBe("Utility Wraps");
    expect(q.filters.type_filters.filters.rarity.option).toBe("nonunique");
    const filters = q.stats[0].filters as { id: string; value: { min?: number } }[];
    // 8 lines over 6 modifiers (2 hybrids), all known to the trade site.
    expect(search.stats.filter((s) => s.kind === "explicit")).toHaveLength(8);
    expect(search.stats.filter((s) => s.kind === "explicit" && !s.id)).toEqual([]);
    // Two modifiers give "% increased Evasion and Energy Shield" (37 + 88): one filter on the total.
    expect(filters).toHaveLength(7);
    expect(filters).toContainEqual({ id: "explicit.stat_1999113824", value: { min: 112 }, disabled: false });
    // +36 to maximum Life: global; +72 to Evasion Rating on gloves: the local stat.
    expect(filters).toContainEqual({ id: "explicit.stat_3299347043", value: { min: 32 }, disabled: false });
    expect(filters).toContainEqual({ id: "explicit.stat_53045048", value: { min: 64 }, disabled: false });
    // Small values are kept as they are: 5.88% leech.
    expect(filters).toContainEqual({ id: "explicit.stat_707457662", value: { min: 5.88 }, disabled: false });
  });

  it("uses the average of 'Adds X to Y' on a weapon", () => {
    const item = parseItem(rareCrossbow)!;
    const search = tradeSearch(item, data);
    const adds = search.stats.find((s) => /^Adds \d+/.test(s.line));
    if (adds) {
      const [a, b] = adds.line.replace(/\([^)]*\)/g, "").match(/\d+/g)!.map(Number);
      expect(adds.value).toBe((a + b) / 2);
      expect(adds.id).toBeDefined();
    }
    expect(search.stats.filter((s) => s.kind === "explicit" && !s.id)).toEqual([]);
  });

  it("opens the search on the trade site for the league", () => {
    const url = tradeUrl(tradeSearch(parseItem(rareGloves)!, data), "Conquerors of Wraeclast");
    expect(url.startsWith("https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast?q=")).toBe(true);
    expect(JSON.parse(decodeURIComponent(url.split("?q=")[1])).query.status.option).toBe("securable");
  });

  it("searches any gloves by default, and exact values at 100%", () => {
    const item = parseItem(rareGloves)!;
    const q = (tradeSearch(item, data).query as { query: Record<string, any> }).query;
    expect(q.type).toBeUndefined();
    expect(q.filters.type_filters.filters.category.option).toBe("armour.gloves");
    const exact = (tradeSearch(item, data, { sameBase: false, minPercent: 100, saleType: "any" }).query as { query: Record<string, any> }).query;
    expect(exact.status.option).toBe("any");
    expect(exact.stats[0].filters).toContainEqual({ id: "explicit.stat_3299347043", value: { min: 36 }, disabled: false });
  });
});
