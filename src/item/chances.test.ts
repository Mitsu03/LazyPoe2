import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import { parseItem } from "./parser";
import { possibleMods, type ModData, type ModFamily } from "./possible-mods";
import { chaosChances, familyChances, familyKey, formatChance, tierShares } from "./chances";

const fam = (type: string, kind: "prefix" | "suffix", weights: (number | undefined)[]): ModFamily => {
  const tiers = weights.map((weight, i) => ({ tier: i + 1, name: "", level: 1, text: "", weight }));
  return { type, kind, tiers, allTiers: tiers };
};

describe("chances", () => {
  it("divides each family's weight by the total", () => {
    const c = familyChances([fam("Life", "prefix", [500, 500]), fam("Mana", "suffix", [1000, 1000])])!;
    expect(c.families.get("prefix:Life")!.chance).toBeCloseTo(1 / 3);
    expect(c.families.get("suffix:Mana")!.chance).toBeCloseTo(2 / 3);
    expect(c.incomplete).toBe(false);
  });

  it("leaves unknown weights out and says so", () => {
    const c = familyChances([fam("Life", "prefix", [1000]), fam("Odd", "prefix", [undefined])])!;
    expect(c.families.get("prefix:Life")!.chance).toBe(1);
    expect(c.families.get("prefix:Odd")!.chance).toBeUndefined();
    expect(c.incomplete).toBe(true);
    expect(familyChances([fam("Odd", "prefix", [undefined])])).toBeNull();
  });

  it("gives tier shares and readable percentages", () => {
    expect(tierShares(fam("Life", "prefix", [250, 750])).get(2)).toBe(0.75);
    expect(formatChance(0.1234)).toBe("12 %");
    expect(formatChance(0.0456)).toBe("4.6 %");
    expect(formatChance(0.0004)).toBe("< 0.1 %");
  });

  it("uses the poe2db weights of real items, summing to 100 %", () => {
    const possible = possibleMods(parseItem(rareGloves)!, modData as unknown as ModData)!;
    const families = [...possible.prefixes, ...possible.suffixes];
    const c = familyChances(families)!;
    expect(c).not.toBeNull();
    const sum = families.reduce((s, f) => s + (c.families.get(familyKey(f))!.chance ?? 0), 0);
    expect(sum).toBeCloseTo(1);
  });
});

describe("item classes poe2db has no weights for", () => {
  it("estimates the chances from the same mods on other items", async () => {
    const { weightsEstimated } = await import("./possible-mods");
    const text = (await import("./fixtures/magic-sword.txt?raw")).default;
    const data = modData as unknown as ModData;
    const possible = possibleMods(parseItem(text)!, data)!;
    expect(weightsEstimated(possible.baseName, data)).toBe(true);
    expect(familyChances([...possible.prefixes, ...possible.suffixes])).not.toBeNull();
  });
});

describe("chaos orb chances", () => {
  const side = (families: ModFamily[], used: number, removable = used) => ({ families, used, max: 3, removable });

  it("adds only on the side that has room after the removal", () => {
    // Prefixes full (3), suffixes 2/3: a removed prefix opens both sides, a removed suffix only suffixes.
    const life = fam("Life", "prefix", [1000]);
    const speed = fam("Speed", "suffix", [1000]);
    const c = chaosChances({ prefix: side([life], 3), suffix: side([speed], 2) })!;
    // Life: 3/5 x 1/2. Speed: 3/5 x 1/2 + 2/5 x 1 (a removed suffix leaves only the suffixes open).
    expect(c.families.get("prefix:Life")!.chance).toBeCloseTo(0.3);
    expect(c.families.get("suffix:Speed")!.chance).toBeCloseTo(0.7);
  });

  it("reports only the asked sides and skips fractured mods", () => {
    const life = fam("Life", "prefix", [1000]);
    const speed = fam("Speed", "suffix", [1000]);
    const c = chaosChances({ prefix: side([life], 3, 0), suffix: side([speed], 3) }, ["suffix"])!;
    expect(c.families.has("prefix:Life")).toBe(false);
    expect(c.families.get("suffix:Speed")!.chance).toBe(1);
  });
});
