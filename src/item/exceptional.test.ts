import { describe, expect, it } from "vitest";
import official from "./fixtures/trade-filters-official.json";
import { modData, readItem } from "../mod-data";
import { startFromItem, startFromPriceCheck, buildQuery } from "./advanced-trade";
import { normalSockets } from "./exceptional";
import { DEFAULT_TRADE_OPTIONS, presetPicks, startItemLevel, startOptions, tradeQuery, tradeRows, tradeSearch, type Preset, type TradeOptions } from "./trade";
import rareBoots from "./fixtures/rare-boots.txt?raw";

interface Of { cls?: string; rarity?: string; name?: string; base?: string; quality?: number; sockets?: number; level?: number; after?: string[] }
const copy = ({ cls = "Body Armours", rarity = "Normal", name, base = "Rusted Cuirass", quality, sockets, level = 82, after = [] }: Of = {}) =>
  readItem([
    `Item Class: ${cls}`, `Rarity: ${rarity}`, ...(name ? [name] : []), base, "--------",
    ...(quality ? [`Quality: +${quality}% (augmented)`] : []), "Armour: 45", "--------",
    ...(sockets ? [`Sockets: ${"S ".repeat(sockets)}`, "--------"] : []), `Item Level: ${level}`, ...after.flatMap((l) => ["--------", l]),
  ].join("\n"))!;
/** What the search asks at first for the base: item level, quality, sockets. */
function asked(item: ReturnType<typeof copy>, options: Partial<TradeOptions> = {}) {
  const f = (tradeSearch(item, modData, options).query as any).query.filters;
  return { ilvl: f.type_filters.filters.ilvl?.min, quality: f.type_filters.filters.quality?.min, sockets: f.equipment_filters?.filters.rune_sockets?.min, total: f.equipment_filters?.filters.total_augment_sockets?.min };
}
const marked = (item: ReturnType<typeof copy>) => tradeRows(item, modData).rows.filter((r) => r.usual !== undefined).map((r) => [r.target.id, r.value, r.usual]);
const none = { ilvl: undefined, quality: undefined, sockets: undefined, total: undefined };

describe("a base still to be crafted", () => {
  it("ordinary: its item level alone", () => {
    for (const item of [copy(), copy({ quality: 20, sockets: 2 }), copy({ quality: 12, sockets: 1 })]) {
      expect(asked(item)).toEqual({ ...none, ilvl: 82 });
      expect(marked(item)).toEqual([]);
    }
  });
  it("above 20% quality, or with one more socket: those too, from the item's own value", () => {
    expect(asked(copy({ quality: 21 }), { minPercent: 80 })).toEqual({ ...none, ilvl: 82, quality: 21 });
    expect(asked(copy({ quality: 20, sockets: 3 }))).toEqual({ ...none, ilvl: 82, sockets: 3 });
    expect(asked(copy({ name: undefined, base: "Exceptional Rusted Cuirass", quality: 27, sockets: 3 }))).toEqual({ ...none, ilvl: 82, quality: 27, sockets: 3 });
    expect(marked(copy({ quality: 27, sockets: 3 }))).toEqual([["quality", 27, 20], ["rune_sockets", 3, 2]]);
  });
  it("magic, identified or not: the same", () => {
    const magic = { rarity: "Magic", base: "Beetle's Rusted Cuirass", quality: 25, sockets: 3 };
    expect(asked(copy(magic))).toEqual({ ...none, ilvl: 82, quality: 25, sockets: 3 });
    expect(asked(copy({ ...magic, base: "Rusted Cuirass", after: ["Unidentified"] }))).toEqual({ ...none, ilvl: 82, quality: 25, sockets: 3 });
  });
  it("the presets and the options: Base only ticks no row, None nothing at all", () => {
    const item = copy({ quality: 25, sockets: 3 }), found = tradeRows(item, modData);
    const ticked = (preset: Preset, startTicks: TradeOptions["startTicks"]) => {
      const picks = presetPicks(found, preset, { ...DEFAULT_TRADE_OPTIONS, startTicks });
      return found.rows.filter((r) => r.group === "socket" && picks[r.key]!.checked).map((r) => r.target.id);
    };
    for (const preset of ["similar", "exact"] as const) for (const ticks of ["settings", "all"] as const) expect(ticked(preset, ticks)).toEqual(["quality", "rune_sockets"]);
    expect([ticked("base", "settings"), ticked("similar", "none")]).toEqual([[], []]);
    expect(asked(item, { startTicks: "none" })).toEqual(none);
  });
});

describe("a finished item", () => {
  it.each([["Corrupted"], ["Mirrored"], ["Sanctified"]])("%s: marked, nothing ticked", (state) => {
    const item = copy({ quality: 25, sockets: 3, after: [state] });
    expect(asked(item)).toEqual(none);
    expect(marked(item)).toEqual([["quality", 25, 20], ["rune_sockets", 3, 2]]);
  });
  it.each([["Rare", "Grim Shell"], ["Unique", "Bramblejack"]])("%s: marked, nothing ticked", (rarity, name) => {
    const item = copy({ rarity, name, quality: 25, sockets: 3 });
    expect(asked(item)).toEqual(none);
    expect(marked(item)).toEqual([["quality", 25, 20], ["rune_sockets", 3, 2]]);
  });
  it("ordinary quality: no row, as before", () => {
    expect(tradeRows(readItem(rareBoots)!, modData).rows.some((r) => r.target.id === "quality")).toBe(false);
  });
  it("a unique made with its own number of sockets, or not known yet: its sockets aren't judged", () => {
    expect(marked(copy({ rarity: "Unique", name: "Morior Invictus", base: "Grand Regalia", sockets: 4 }))).toEqual([]);
    expect(marked(copy({ rarity: "Unique", sockets: 3, after: ["Unidentified"] }))).toEqual([]);
  });
});

describe("the usual number of sockets", () => {
  const usual = (cls: string, base: string, after: string[] = []) => normalSockets(copy({ cls, base, after }), base, modData);
  it("is known for every type of weapon and armour, and for nothing else", () => {
    const two = ["Body Armour", "Two Hand Sword", "Two Hand Axe", "Two Hand Mace", "Warstaff", "Bow", "Crossbow", "Staff", "Talisman", "TrapTool"];
    const one = ["Helmet", "Gloves", "Boots", "TowerShield", "CrestShield", "Targe", "Buckler", "Focus", "One Hand Sword", "One Hand Axe", "One Hand Mace", "Claw", "Dagger", "Spear", "Flail", "Wand", "Sceptre"];
    for (const [name, base] of Object.entries(modData.bases)) {
      const found = normalSockets(copy({ base: name }), name, modData);
      const wanted = two.includes(base.itemClass) ? 2 : one.includes(base.itemClass) ? 1 : undefined;
      if (found !== wanted) expect(["Runic Shortsword", "Kalguuran Shortsword", "Kalguuran Forgehammer", "Runemastered Spiritbone Crown", "Twilight Longsword", "Ornate Longsword", "Primordial Blade"].some((n) => name.includes(n)), name).toBe(true);
    }
  });
  it("isn't guessed: a base LazyPoe2 doesn't know, or whose own line changes its sockets", () => {
    expect(marked(copy({ base: "Quite New Plate", sockets: 4 }))).toEqual([]);
    // The game's own word before the name isn't part of the base.
    expect(tradeRows(copy({ base: "Exceptional Quite New Plate" }), modData).base).toBe("Quite New Plate");
    expect(asked(copy({ base: "Quite New Plate", sockets: 4 }))).toEqual({ ...none, ilvl: 82 });
    expect(usual("One Hand Swords", "Runic Shortsword")).toBeUndefined();
    expect([usual("Two Hand Swords", "Montante"), usual("Two Hand Swords", "Montante", ["{ Implicit Modifier }\nBejewelled"])]).toEqual([2, undefined]);
  });
  it("quality: a base with a higher maximum of its own is ordinary up to it", () => {
    const bow = (quality: number) => copy({ cls: "Bows", base: "Warbow", quality });
    expect([marked(bow(40)), marked(bow(41))]).toEqual([[], [["quality", 41, 40]]]);
  });
});

describe("the other kinds of items", () => {
  it("jewellery, quivers, flasks and charms: item level only; jewels, waystones and tablets: as before", () => {
    const level = (cls: string, base: string) => asked(copy({ cls, base, quality: 25 }));
    for (const [cls, base] of [["Rings", "Ruby Ring"], ["Belts", "Rawhide Belt"], ["Quivers", "Broadhead Quiver"], ["Life Flasks", "Ultimate Life Flask"], ["Charms", "Ruby Charm"]]) expect([cls, level(cls!, base!)]).toEqual([cls, { ...none, ilvl: 82 }]);
    for (const [cls, base] of [["Jewels", "Ruby"], ["Waystones", "Waystone (Tier 15)"], ["Tablet", "Breach Tablet"], ["Stackable Currency", "Chaos Orb"]]) expect([cls, level(cls!, base!)]).toEqual([cls, none]);
  });
  it("those left out have every modifier open from item level 1, in the game's data", () => {
    for (const cls of ["Jewel", "Map", "TowerAugmentation"]) {
      const bases = Object.values(modData.bases).filter((b) => b.itemClass === cls);
      const mods = modData.mods.filter((d) => bases.some((b) => b.domain === d.domain && (d.spawn.find(([tag]) => b.tags.includes(tag))?.[1] ?? 0) > 0));
      expect([cls, mods.length > 50, mods.every((d) => d.level <= 1)]).toEqual([cls, true, true]);
    }
  });
});

it("the filters are the site's own, and Advanced Trading gets them as they are", () => {
  const types = (official.result as any[]).find((g) => g.id === "type_filters").filters;
  expect(types.find((f: any) => f.id === "quality").minMax).toBe(true);
  const item = copy({ quality: 25, sockets: 3 }), found = tradeRows(item, modData), options = startOptions(item);
  const query = tradeQuery(found, presetPicks(found, "similar", options), options, item);
  for (const start of [startFromPriceCheck(item, found, presetPicks(found, "similar", options), query), startFromItem(item, modData)]) {
    expect((buildQuery(start.search) as any).query.filters).toEqual((query as any).query.filters);
    expect([start.hints["type_filters.quality"], start.sliders["type_filters.quality"]!.length]).toEqual([25, 1]);
  }
  expect(startItemLevel(item)).toBe(82);
});
