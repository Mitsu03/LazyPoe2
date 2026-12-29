// Heart of the Well at the Well of Souls: its own modifiers, one range each, whatever was checked before.
import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import { parseItem } from "./parser";
import type { ModData } from "./possible-mods";
import { readTiers, wellFamilies, wellUniqueOf } from "./screen-families";
import { ranges, type ScreenLine } from "./screen-read";

const data = modData as unknown as ModData;
const HEART = "Heart of the Well";
const line = ([text, x, y, width, height]: [string, number, number, number, number]): ScreenLine => ({ text, x, y, width, height });
/** The user's screenshot (29 December 2026) as Windows' OCR read it, the overlay's own lines left out. */
const NOISE = ([[", 0000", 778, 24, 147, 28], ["LStas17", 1213, 288, 31, 16], ["JRE", 0, 689, 31, 15], ["CONFIRM", 651, 999, 104, 14], ["S KOI", 1205, 1023, 39, 15], ["Take", 1204, 1045, 40, 16], ["2341/2341", 33, 1082, 96, 23]] as [string, number, number, number, number][]).map(line);
const OPTIONS = ([
  ["57% INCREASED ENERGY SHIELD FROM EQUIPPED BODY", 420, 676, 570, 21],
  ["ARMOUR", 656, 705, 94, 18],
  ["REGENERATE 1.2% OF MAXIMUM LIFE PER SECOND IF YOU'VE", 392, 782, 625, 20],
  ["USED A LIFE FLASK IN THE PAST 10 SECONDS", 481, 813, 448, 18],
  ["15% INCREASED MANA COST EFFICIENCY", 496, 907, 419, 19],
] as [string, number, number, number, number][]).map(line);
const SCREEN = [...NOISE, ...OPTIONS];
const TITLE = line(["THE WELL OF SOULS", 610, 280, 190, 20]);
/** An option of the Well's list, centred as there. */
const option = (text: string, i: number): ScreenLine => ({ text: text.toUpperCase(), x: 705 - text.length * 6, y: 676 + i * 110, width: text.length * 12, height: 20 });

const item = (itemClass: string, rarity: string, name: string, base: string) => parseItem([`Item Class: ${itemClass}`, `Rarity: ${rarity}`, name, base, "--------", "Item Level: 81"].join("\n"))!;
const coat = item("Body Armours", "Rare", "Torment Coat", "Swiftstalker Coat");
const amulet = item("Amulets", "Rare", "Dusk Charm", "Gold Amulet");
const diamond = item("Jewels", "Rare", "Dusk Shard", "Diamond");
const heart = item("Jewels", "Unique", HEART, "Diamond");
const target = (checked: typeof coat | null, lines: ScreenLine[]) => readTiers(checked, lines, data).target;

describe("the options of the user's screenshot", () => {
  it("are Heart of the Well's, whatever was checked before", () => {
    for (const checked of [coat, amulet, diamond, heart, null]) {
      const read = readTiers(checked, SCREEN, data);
      expect(read.target).toMatchObject({ from: "screen", unique: HEART, base: "Diamond" });
      expect(read.target.item).toBe(checked === heart ? heart : undefined);
      expect(read.matches.map((m) => [m.tier?.text, m.roll?.toFixed(2)])).toEqual([
        ["(40-60)% increased Energy Shield from Equipped Body Armour", "0.85"],
        ["Regenerate (1-1.5)% of maximum Life per Second if you've used a Life Flask in the past 10 seconds", "0.40"],
        ["(8-16)% increased Mana Cost Efficiency", "0.88"],
      ]);
      // One range: no tier to show.
      expect(read.matches.every((m) => m.range && m.rank === undefined && m.of === undefined && m.family.kind === "prefix")).toBe(true);
    }
  });
});

describe("small values, which the OCR often loses or misreads", () => {
  // Windows' OCR on "3% INCREASED ATTACK SPEED" and the like, white on black.
  const [attack, crit, move] = ["increased Attack Speed", "8% increased Critical Spell Damage Bonus", "20/0 increased Movement Speed"].map(option);
  it("still tell Heart of the Well, without inventing the value", () => {
    const read = readTiers(coat, [attack, crit, move], data);
    expect(read.target.unique).toBe(HEART);
    expect(read.matches.map((m) => [m.family.allTiers[0].text, !!m.tier, m.roll?.toFixed(2)])).toEqual([
      ["(2-3)% increased Attack Speed", false, undefined],
      ["(6-12)% increased Critical Spell Damage Bonus", true, "0.33"],
      ["(1-2)% increased Movement Speed", true, "1.00"],
    ]);
  });
  it("prove nothing when none was read, or when an ordinary item could be offered the same", () => {
    const bare = ["increased Attack Speed", "increased Critical Spell Damage Bonus", "increased Movement Speed"].map(option);
    expect(target(coat, bare).unique).toBeUndefined();
    const diamonds = ["increased Attack Speed", "3% increased Cast Speed", "increased Skill Effect Duration"].map(option);
    expect(target(null, diamonds).unique).toBeUndefined();
  });
});

describe("Heart of the Well is only named when the lines prove it", () => {
  const named = (lines: ScreenLine[], checked: typeof coat | null = coat) => target(checked, lines).unique;
  it("needs values it can have, on each option", () => {
    const with3 = (third: string) => [...NOISE, ...OPTIONS.slice(0, 4), option(third, 2)];
    expect(named(with3("15% increased Mana Cost Efficiency"))).toBe(HEART);
    expect(named(with3("25% increased Mana Cost Efficiency"))).toBeUndefined();
    // Not of its list, not understood, or of its other side.
    expect(named(with3("+45 to Intelligence"))).toBeUndefined();
    expect(named(with3("1X% INCRXXXXD MXXX CXXX"))).toBeUndefined();
    expect(named(with3("7% increased Attack Speed"))).toBeUndefined();
  });
  it("needs three of them, or two on the Well's own screen", () => {
    const two = [...NOISE, ...OPTIONS.slice(0, 4)];
    expect(named(two)).toBeUndefined();
    expect(named([TITLE, ...two])).toBe(HEART);
    expect(named([TITLE, ...OPTIONS.slice(0, 2)])).toBeUndefined();
  });
  it("isn't taken for an item that could be offered the same", () => {
    // The Abyssal lords' on an amulet: (35-50)%.
    const lords = (value: number) => ["Energy Shield", "Evasion Rating", "Armour"].map((what, i) => option(`${value}% increased ${what} from Equipped Body Armour`, i));
    const read = readTiers(amulet, [TITLE, ...lords(45)], data);
    expect(read.target).toMatchObject({ from: "last", base: "Gold Amulet" });
    expect(read.matches.map((m) => [m.rank, m.of])).toEqual([[1, 1], [1, 1], [1, 1]]);
    expect(target(coat, [TITLE, ...lords(45)])).toEqual({ from: "unknown" });
    expect(named([TITLE, ...lords(57)], amulet)).toBe(HEART);
    // Any Diamond could be offered these.
    const suffixes = ["3% increased Attack Speed", "3% increased Cast Speed", "7% increased Skill Effect Duration"].map(option);
    expect(target(null, [TITLE, ...suffixes]).unique).toBeUndefined();
    // Nor given an ordinary item's tier when it could be one of its own.
    expect(readTiers(null, suffixes, data).matches.every((m) => m.unsure)).toBe(true);
    // Checked, it is the one.
    expect(target(heart, [TITLE, ...suffixes])).toMatchObject({ from: "last", unique: HEART, item: heart });
  });
  it("is known by its name on screen, not by its base alone", () => {
    const tooltip = (name: string) => [name, "DIAMOND", "JEWELS", "LIMITED TO: 1"].map((text, i) => ({ ...option(text, 0), y: 100 + 30 * i }));
    const one = [option("3% increased Attack Speed", 0)];
    expect(target(coat, [...tooltip("HEART OF THE WELI"), ...one])).toMatchObject({ from: "screen", unique: HEART });
    const other = target(coat, [...tooltip("DUSK SHARD"), ...one]);
    expect(other.base).toBe("Diamond");
    expect(other.unique).toBeUndefined();
  });
});

it("reads them in French and Spanish too, cut in two as in the game", () => {
  const screens = {
    fr: ["57% D'AUGMENTATION DU BOUCLIER D'ÉNERGIE OCTROYÉ", "PAR L'ARMURE DE TORSE ÉQUIPÉE", "VOUS RÉGÉNÉREZ 1.2% DE VIE PAR SECONDE SI VOUS AVEZ", "UTILISÉ UN FLACON DE VIE AU COURS DES 10 DERNIÈRES SECONDES", "15% D'AUGMENTATION DE L'EFFICACITÉ DES COÛTS EN MANA"],
    es: ["ESCUDO DE ENERGÍA DE LA ARMADURA EQUIPADA", "AUMENTADO UN 57%", "REGENERAS UN 1.2% DE VIDA POR SEGUNDO SI HAS USADO UN", "FRASCO DE VIDA EN LOS ÚLTIMOS 10 SEGUNDOS", "EFICIENCIA DEL COSTO DE MANÁ AUMENTADA UN 15%"],
  };
  for (const [language, texts] of Object.entries(screens)) {
    const read = readTiers(coat, texts.map((text, i) => ({ ...option(text, 0), y: OPTIONS[i].y })), data);
    expect(read).toMatchObject({ language, target: { unique: HEART } });
    expect(read.matches.map((m) => m.roll?.toFixed(2))).toEqual(["0.85", "0.40", "0.88"]);
  }
});

it("an item checked that nothing on screen can be isn't named", () => {
  const read = readTiers(coat, NOISE, data);
  expect(read).toMatchObject({ target: { from: "unknown" }, matches: [] });
  expect(target(heart, NOISE)).toEqual({ from: "unknown" });
});

describe("its list", () => {
  const all = wellFamilies(HEART, data);
  it("has both sides, ranges from the lowest value, and every text in French and Spanish", () => {
    expect([...new Set(all.map((f) => f.kind))].sort()).toEqual(["prefix", "suffix"]);
    expect(all.length).toBeGreaterThan(50);
    for (const f of all) {
      expect(ranges(f.allTiers[0].text).every(([lo, hi]) => lo <= hi)).toBe(true);
      expect(Object.keys(f.well!.local)).toEqual(["fr", "es"]);
    }
    expect(all.find((f) => f.type === "UniqueHeartSuffixSlowPotency")?.allTiers[0].text).toBe("(5-10)% reduced Slowing Potency of Debuffs on You");
  });
  it("finds each of its modifiers, with the value read, in each language of the screen read", () => {
    const wrong: string[] = [];
    for (const f of all) for (const [language, text] of [["en", f.allTiers[0].text], ...Object.entries(f.well!.local)]) {
      const lowest = text.replace(/\((\d[\d.]*)-[\d.]+\)/g, "$1");
      // The language is told by the whole screen.
      const others = all.filter((o) => o.kind === f.kind && o !== f).slice(0, 2).map((o) => (language === "en" ? o.allTiers[0].text : o.well!.local[language]).replace(/\((\d[\d.]*)-[\d.]+\)/g, "$1"));
      const read = readTiers(heart, [lowest, ...others].map(option), data);
      const [first] = read.matches;
      if (read.language !== language || first?.family.type !== f.type || !first.tier || (first.roll ?? 0) !== 0) wrong.push(`${language} ${lowest}: ${read.language} ${first?.family.type} ${first?.text}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);
  it("knows the item checked in English, French and Spanish", () => {
    for (const name of [HEART, "Le Cœur du Puits", "Corazón del pozo"]) expect(wellUniqueOf(item("Jewels", "Unique", name, "Diamond"), data)).toBe(HEART);
    expect(wellUniqueOf(item("Jewels", "Unique", "The Adorned", "Diamond"), data)).toBeUndefined();
    expect(wellUniqueOf(item("Jewels", "Rare", HEART, "Diamond"), data)).toBeUndefined();
  });
});
