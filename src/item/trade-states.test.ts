// Price check: the item's state (Corrupted, Mirrored, Sanctified, Fractured) and its enchantments.
import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import distorted from "./fixtures/distorted-amulet.txt?raw";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import { activeFilters, SECTIONS, searchFromQuery, startFromItem, startFromPriceCheck, STATS, statText } from "./advanced-trade";
import { compareEffects, compareTotals } from "./compare-effects";
import { INSTIL_PASSIVES } from "./instilling";
import { parseItem, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";
import { DEFAULT_TRADE_OPTIONS, ITEM_STATES, presetPicks, startStates, tradeQuery, tradeRows, tradeSearch, type TradeOptions } from "./trade";

const data = modData as unknown as ModData;
const gloves = parseItem(rareGloves)!;
const misc = (item: ParsedItem, options: Partial<TradeOptions> = {}) =>
  (tradeSearch(item, data, options).query as { query: { filters: { misc_filters?: { filters: object } } } }).query.filters.misc_filters?.filters;
const enchanted = (enchants: string[], extra: Partial<ParsedItem> = {}): ParsedItem => ({ ...gloves, enchants, corrupted: true, ...extra });
const rowsOf = (item: ParsedItem) => tradeRows(item, data).rows.filter((r) => r.group === "enchant");

describe("the state of the item searched", () => {
  const no = { option: "false" }, yes = { option: "true" };
  it("an ordinary item: no Corrupted, Mirrored or Sanctified ones; Fractured ones stay in", () => {
    expect(misc(gloves)).toEqual({ corrupted: no, mirrored: no, sanctified: no });
  });
  it("a special item is compared with others in the same state", () => {
    expect(misc({ ...gloves, mirrored: true })).toEqual({ corrupted: no, mirrored: yes, sanctified: no });
    expect(misc({ ...gloves, sanctified: true })).toEqual({ corrupted: no, mirrored: no, sanctified: yes });
    expect(misc({ ...gloves, corrupted: true })).toEqual({ corrupted: yes, mirrored: no, sanctified: no });
    const fractured = { ...gloves, mods: gloves.mods.map((m, i) => (i ? m : { ...m, qualifier: "Fractured" })) };
    expect(misc(fractured)).toEqual({ corrupted: no, mirrored: no, sanctified: no, fractured_item: yes });
  });
  it("the user's choice wins, and any asks nothing", () => {
    expect(misc({ ...gloves, mirrored: true }, { states: { ...startStates({ ...gloves, mirrored: true }), mirrored: "any" } })).toEqual({ corrupted: no, sanctified: no });
  });
  it("uses filters the site has", () => {
    const ids = SECTIONS.find((s) => s.id === "misc_filters")!.filters.map((f) => f.id);
    for (const s of ITEM_STATES) expect(ids).toContain(s.id);
  });
  it("Advanced Trading starts with the same ones, from the item and from the price check", () => {
    const item = { ...gloves, sanctified: true };
    expect(startFromItem(item, data).search.filters.misc_filters).toEqual(misc(item));
    const found = tradeRows(item, data);
    const opts = { ...DEFAULT_TRADE_OPTIONS, states: { ...startStates(item), sanctified: "any" as const } };
    const picks = presetPicks(found, "similar", opts);
    const start = startFromPriceCheck(item, found, picks, tradeQuery(found, picks, opts, item));
    expect(start.search.filters.misc_filters).toEqual({ corrupted: no, mirrored: no });
    expect(activeFilters(start.search).map((a) => a.key)).toContain("misc_filters.mirrored");
  });
});

describe("enchantments in the price check", () => {
  it("an instilled passive is a row with the site's own choice, in the three languages", () => {
    const p = INSTIL_PASSIVES.find((x) => x.name === "Succour")!;
    for (const line of [`Allocates ${p.name}`, `Attribue ${p.fr}`, `Asigna ${p.es}`]) {
      expect(rowsOf(enchanted([line]))).toMatchObject([{ key: "ench0", label: line, flag: true, target: { kind: "stat", id: `enchant.stat_2954116742|${p.skill}` } }]);
    }
    const amulet = parseItem(distorted)!;
    const found = tradeRows(amulet, data);
    expect(found.unknown).toEqual([]);
    expect(found.rows.filter((r) => r.group === "enchant")).toHaveLength(amulet.enchants.length);
  });
  it("two passives of the same name: either one", () => {
    const item = enchanted(["Allocates Devastation"]);
    const [row] = rowsOf(item);
    expect(row!.target).toEqual({ kind: "stat", id: expect.stringContaining("|"), alts: [expect.stringContaining("|")] });
    const found = tradeRows(item, data);
    const { query } = tradeQuery(found, { ench0: { checked: true } }, DEFAULT_TRADE_OPTIONS, item) as any;
    const either = query.stats[1];
    expect(either).toMatchObject({ type: "count", value: { min: 1 } });
    expect(either.filters.map((f: any) => [f.id, typeof f.value.option])).toEqual(Array(2).fill(["enchant.stat_2954116742", "number"]));
    // And back in Advanced Trading, as rows it knows.
    for (const r of searchFromQuery({ query }).stats[1]!.rows) expect(statText(r.id)).toBe("Allocates Devastation");
  });
  it("every enchantment a Vaal Orb can add is known", () => {
    const ids = new Set(STATS.map((s) => s.id));
    const texts = [...new Set(data.corruptions.map((c) => c.text))];
    expect(texts.length).toBeGreaterThan(80);
    for (const text of texts) {
      const found = tradeRows(enchanted([text]), data);
      expect([text, found.unknown]).toEqual([text, []]);
      for (const r of found.rows.filter((x) => x.group === "enchant" && x.target.kind === "stat"))
        for (const id of [r.target.id, ...(r.target.kind === "stat" ? r.target.alts ?? [] : [])]) expect([text, ids.has(id)]).toEqual([text, true]);
    }
  });
  it("takes the item's own (Local) stat on the item it is local to", () => {
    const id = (item: ParsedItem) => rowsOf(item)[0]!.target.id;
    expect(id(enchanted(["20(15-25)% increased Evasion Rating"]))).toBe("enchant.stat_124859000");
    const bow = parseItem("Item Class: Bows\nRarity: Rare\nX\nShortbow\n--------\nItem Level: 80")!;
    expect(id({ ...bow, enchants: ["7(6-8)% increased Attack Speed"] })).toBe("enchant.stat_210067635");
    expect(id({ ...bow, enchants: ["Bow Attacks fire an additional Arrow"] })).toBe("enchant.stat_3885405204");
  });
  it("reads French and Spanish enchantments, keeps the value, and says what it doesn't know", () => {
    const [row] = rowsOf(enchanted(["+12(10-15)% to Fire Resistance"]));
    expect(row).toMatchObject({ value: 12, target: { id: "enchant.stat_3372524247" } });
    for (const lang of ["fr", "es"] as const) {
      const local = Object.entries(data[lang]!.toEnglish).find(([, en]) => en === "#% to fire resistance")![0].replace("#", "12");
      expect(rowsOf(enchanted([local]))).toMatchObject([{ value: 12, target: { id: "enchant.stat_3372524247" } }]);
    }
    expect(tradeRows(enchanted(["Glows in the dark"]), data).unknown).toContain("Glows in the dark");
  });
  it("Exact ticks them, Similar leaves them to the user", () => {
    const found = tradeRows(enchanted(["+12(10-15)% to Fire Resistance"]), data);
    expect(presetPicks(found, "exact", DEFAULT_TRADE_OPTIONS).ench0!.checked).toBe(true);
    expect(presetPicks(found, "similar", DEFAULT_TRADE_OPTIONS).ench0!.checked).toBe(false);
    expect(presetPicks(found, "similar", DEFAULT_TRADE_OPTIONS).ench0!.min).toBe(12);
  });
  it("the gear comparison counts each once", () => {
    const here = enchanted(["+10 to maximum Life"]), mine = enchanted([]);
    expect(compareTotals(here, mine, data).find((r) => /Life/.test(r.label))!.diff).toBe(10);
    expect(compareEffects(here, mine, data).filter((e) => /maximum Life/.test(e.line))).toEqual([]);
    expect(compareEffects(enchanted(["Immune to Maim"]), mine, data).map((e) => e.line)).toEqual(["Immune to Maim"]);
  });
});
