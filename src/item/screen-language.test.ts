import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import screen from "../data/local/screen.json";
import { statKey } from "./french";
import { parseItem } from "./parser";
import { desecratedMods, type ModData, type ModFamily } from "./possible-mods";
import { poolKey } from "./screen-base";
import { readTiers } from "./screen-families";
import { matchPriced } from "./screen-language";
import { matchNames, type ScreenLine } from "./screen-read";

const data = modData as unknown as ModData;
type Lines = [string, string[], number[]?][];
const at = (text: string, y: number, height = 24): ScreenLine => ({ text, x: 640 - text.length * 6, y, width: text.length * 12, height });
const rare = (base: string) => parseItem(["Item Class: Unknown", "Rarity: Rare", "Screen Read", base, "--------", "Item Level: 100"].join("\n"))!;
const tiers = (lines: ScreenLine[], base: string | null) => readTiers(base ? rare(base) : null, lines, data).matches.map((m) => (m.unsure ? "?" : `T${m.rank}/${m.of} ${m.roll?.toFixed(2)} ${m.family.type}`));

/** A tier as shown in the game: its lowest values, then in the other language's words. */
const shown = (text: string) => text.replace(/\((-?[\d.]+)\s*[-–]\s*-?[\d.]+\)/g, "$1");
function local(english: string, language: "fr" | "es"): string | undefined {
  const entry = ((screen as never)[language] as { lines: Lines }).lines.find(([, all]) => all.includes(statKey(english)));
  if (!entry) return undefined;
  const values = english.match(/[+-]?\d+(?:\.\d+)?/g) ?? [];
  const order = entry[2];
  let i = 0;
  return entry[0].replace(/#/g, () => values[order ? order.indexOf(i++) : i++]!);
}

/** Text of a real tooltip (French client, Sidekick issue 414), as Windows' English OCR read it, slips included. */
const REAL_FRENCH: ScreenLine[] = [
  ["FORTERESSE DÉMONIAQUE", 715, 12], ["HABITS CUIRASSÉS INTERMÉDIAIRES", 670, 35], ["ARMURE", 798, 73], ["ARMUÅE: 217", 776, 90], ["BOUCLIER D'ÉNERGIE: 75", 736, 115],
  ["PRÉREQUIS: NIVEAU 59,", 680, 146], ["FOR, 67 INT", 895, 148], ["16% D'AUGMENTATION DE LIARMURE ET DU BOUCLIER D'ÉNERGIE", 574, 177], ["+121 DE YIE MAXIMALE", 742, 201],
  ["+11 D'INTELLIGENCE", 754, 221], ["+19% LA RESISTANCE AU FROID", 704, 243], ["+124 DE SEUIL D'ÉTOURDISSEMENT", 696, 264],
].map(([text, x, y]) => ({ text: text as string, x: x as number, y: y as number, width: (x as number) > 832 ? 90 : 2 * (832 - (x as number)), height: 18 }));
const SAME_ENGLISH = ["16% INCREASED ARMOUR AND ENERGY SHIELD", "+121 TO MAXIMUM LIFE", "+11 TO INTELLIGENCE", "+19% TO COLD RESISTANCE", "+124 TO STUN THRESHOLD"];

describe("modifiers on the screen of a French or Spanish game", () => {
  it("gives a real French tooltip the tiers of the same lines in English", () => {
    const read = readTiers(null, REAL_FRENCH, data);
    expect(read).toMatchObject({ language: "fr", target: { from: "screen", base: expect.any(String) } });
    expect(read.matches.map((m) => m.shown)).toContain("+19% LA RESISTANCE AU FROID");
    const english = readTiers(rare(read.target.base!), SAME_ENGLISH.map((text, i) => at(text, 177 + i * 22, 18)), data);
    expect(english.language).toBe("en");
    expect(read.matches.map((m) => [m.family.type, m.rank, m.of, m.roll])).toEqual(english.matches.map((m) => [m.family.type, m.rank, m.of, m.roll]));
  });

  // Built from the data, not read on a screen: every modifier of every kind of item.
  for (const language of ["fr", "es"] as const)
    it(`gives every modifier the tier of its English line (${language})`, () => {
      let checked = 0;
      const lost = new Set<string>();
      const done = new Set<string>();
      for (const base of new Map(Object.keys(data.bases).map((name) => [poolKey(name, data), name])).values()) {
        const pool = desecratedMods(rare(base), data);
        for (const family of pool ? [...pool.prefixes, ...pool.suffixes] : ([] as ModFamily[])) {
          const texts = family.allTiers.map((t) => shown(t.text));
          const key = texts.join("|");
          if (done.has(key)) continue;
          done.add(key);
          const text = texts[Math.floor(texts.length / 2)]!;
          const english = text.split("\n");
          const other = english.map((line) => local(line, language));
          if (other.some((line) => !line)) { lost.add(text); continue; }
          const place = (lines: string[]) => lines.map((line, i) => at(line, 100 + i * 30));
          const [mine, theirs] = [tiers(place(other as string[]), base), tiers(place(english), base)];
          // Never another tier; a doubtful line may stay out.
          if (!mine.length && theirs.length) lost.add(text);
          else expect(mine, `${base}: ${other.join(" / ")}`).toEqual(theirs);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(500);
      expect(lost.size).toBeLessThan(20);
    }, 120_000);
});


describe("doubtful or foreign lines", () => {
  const french = (...lines: string[]) => tiers([at("+121 DE VIE MAXIMALE", 0), at("+19% À LA RÉSISTANCE AU FROID", 100), ...lines.map((l, i) => at(l, 200 + i * 100))], "Cavalry Boots").slice(2);
  it("gives no tier to a line cut, misread or that could be two modifiers", () => {
    expect(french("+30% À LA RÉSISTANCE AU FEU")).toHaveLength(1);
    // "%" read as a digit: the value is wrong.
    expect(french("+198 LA RÉSISTANCE AU FEU")).toEqual([]);
    expect(french("+3096 LA RÉSISTANCE AU FEU")).toHaveLength(1);
    expect(french("+30% À LA RÉSISTANCE AU")).toEqual([]);
    expect(french("D'AUGMENTATION DU SCORE D'ÉVASION")).toEqual([]);
  });
  it("reads a modifier cut in two lines, and not its first line alone", () => {
    const vest = (second: string) => readTiers(rare("Ironclad Vestments"), [at("+121 DE VIE MAXIMALE", 0), at("30% D'AUGMENTATION DE L'ARMURE", 100), at(second, 126)], data).matches.map((m) => m.text);
    expect(vest("ET DU BOUCLIER D'ÉNERGIE")[1]).toBe("30% increased armour and energy shield");
    expect(vest("ET DU 8OVCL1ER XX")).toHaveLength(1);
  });
  it("gives no tier to half a modifier whose other line can't be read", () => {
    const vest = (first: string) => readTiers(rare("Ironclad Vestments"), [at("+19% À LA RÉSISTANCE AU FROID", 0), at(first, 100), at("+21 DE VIE MAXIMALE", 126)], data).matches.map((m) => m.family.type);
    expect(vest("24% D'AUGMENTATION DE L'ARMURE ET DU BOUCLIER D'ÉNERGIE")[1]).toBe("LocalIncreasedArmourAndEnergyShieldAndLife");
    expect(vest("D'AUGMENTATION DE L'ARMURE ET DU BOUCLIER D'ÉNERGIE")).toEqual(["ColdResistance"]);
    expect(vest("24X D'AUCMXNTATIOH DE")).toEqual(["ColdResistance"]);
  });
  it("keeps an English screen in English, whatever the chat says", () => {
    const english = ["42% INCREASED EVASION RATING", "+11 TO INTELLIGENCE", "+98 TO STUN THRESHOLD"].map((l, i) => at(l, i * 100));
    const chat = [at("+121 de Vie maximale", 900), at("salut tout le monde", 930)];
    expect(readTiers(null, [...english, ...chat], data).language).toBe("en");
  });
});

describe("prices of names in French and Spanish", () => {
  const names = Object.keys(data.exchange!);
  it("finds the item of each name, and no other", () => {
    for (const language of ["fr", "es"] as const) {
      const wrong: string[] = [];
      let found = 0;
      for (const english of names) {
        const name = data[language]!.names[english];
        if (!name) continue;
        const [match] = matchPriced([at(`3x ${name.toUpperCase()}`, 100)], names, data);
        if (match) found++;
        if (match && (match.name !== english || match.count !== 3)) wrong.push(`${name}: ${match.name}, not ${english}`);
      }
      expect(wrong).toEqual([]);
      expect(found).toBeGreaterThan(640);
    }
  }, 60_000);
  it("prices an English screen as before", () => {
    const screens = names.map((name, i) => at(`${1 + (i % 4)}x ${name.toUpperCase()}`, i * 40));
    for (let i = 0; i < screens.length; i += 12) {
      const lines = screens.slice(i, i + 12);
      expect(matchPriced(lines, names, data)).toEqual(matchNames(lines, names));
    }
  }, 60_000);
  it("gives no price to a longer name it doesn't know, nor to a skill", () => {
    const french = data.fr!.names["Exalted Orb"]!;
    const find = (text: string) => matchPriced([at(text, 100)], names, data);
    expect(find(french)).toMatchObject([{ name: "Exalted Orb" }]);
    expect(find(`${french} de Kalguur`)).toEqual([]);
    expect(find(`Aptitude: ${french}`)).toEqual([]);
  });
});
