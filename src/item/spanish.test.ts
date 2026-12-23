import { expect, it } from "vitest";
import raw from "./fixtures/rare-dagger-es.txt?raw";
import bundled from "../data/mod-data.json";
import type { ModData } from "./possible-mods";
import { parseItem, isDesecrated } from "./parser";
import { resolveFrench } from "./french";
import { readItem } from "../mod-data";
import { tradeRows, tradeSearch } from "./trade";
const data = bundled as unknown as ModData;
it("reads the exact Spanish advanced clipboard and generates canonical trade filters", () => {
  const item = resolveFrench(parseItem(raw)!, data);
  expect(readItem(raw)?.baseType).toBe("Ritual Dagger");
  expect(item.language).toBe("es");
  expect(item.baseType).toBe("Ritual Dagger");
  expect(item.itemClass).toBe("Daggers");
  expect(item.rarity).toBe("Rare");
  expect(item.itemLevel).toBe(81);
  expect(item.requiredLevel).toBe(78);
  expect(item.quality).toBe(20);
  expect(item.augmentSockets).toBe(1);
  expect(item.weapon).toMatchObject({ physical: [88,202], elemental: [[50,94]], elements: ["fire"], attacksPerSecond: 1.7 });
  expect(item.mods).toHaveLength(7);
  expect(item.mods[0].lines).toHaveLength(2);
  expect(item.mods.slice(1).map(m=>m.tier)).toEqual([4,1,3,1,1,1]);
  expect(isDesecrated(item.mods[5])).toBe(true);
  expect(item.mods[6].qualifier).toBe("Crafted");
  expect(item.runes).toHaveLength(1);
  const found = tradeRows(item, data);
  const expected = [
    ["m0l0", "implicit.stat_435806025", 29, [21,37]],
    ["m1l0", "explicit.stat_1509134228", 50, [45,54]],
    ["m1l1", "explicit.stat_691932474", 114, [98,123]],
    ["m2l0", "explicit.stat_1940865751", 44, [35,52.5]],
    ["m3l0", "explicit.stat_709508406", 72, [60.5,78]],
    ["m4l0", "explicit.stat_791928121", 77, [71,80]],
    ["m5l0", "explicit.stat_3379340589", 23, [20,30]],
    ["m6l0", "explicit.stat_3035140377", 2, undefined],
    ["rune0", "rune.stat_2487305362", 25, undefined],
  ] as const;
  for (const [key,id,value,range] of expected) {
    expect(found.rows.find(r => r.key === key)).toMatchObject({ target: { kind: "stat", id }, value, ...(range ? { range } : {}) });
  }
  expect(found.unknown).toEqual([]);
  const result = tradeSearch(item, data, { startTicks: "all", sameBase: true });
  expect(JSON.stringify(result.query)).toContain("Ritual Dagger");
  const query = result.query as { query: { stats: { filters: { id: string; value: { min?: number } }[] }[] } };
  for (const [,id,value] of expected) {
    expect(query.query.stats.flatMap(s=>s.filters).find(f=>f.id===id)).toMatchObject({ id, value: { min: value } });
  }
});
