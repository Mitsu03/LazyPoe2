// Fork: Otherworldly modifiers (Altered Collarbone), essence-only modifiers and recipes that chain tricks.
import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import { parseItem } from "../item/parser";
import type { ModData } from "../item/possible-mods";
import { planCraft } from "./planner";
import { recipesFor } from "./recipes";
import { seededRng } from "./rng";
import { ALTERED_COLLARBONE, CannotApply, desecrate, essenceMod, simBase, type SimItem } from "./sim";
import { pickBlock, targetFromItem, type CraftTarget, type WantedMod } from "./target";

const data = modData as unknown as ModData;
const BELT = "Linen Belt";
const belt = simBase({ baseName: BELT, itemLevel: 79 }, data)!;
const SPLASH: WantedMod = { kind: "suffix", type: "MinionMeleeSplash", minTier: 1, source: "otherworldly" };

const regular = (base: NonNullable<ReturnType<typeof simBase>>, kind: "prefix" | "suffix", text: string, tier = 99): WantedMod => {
  const m = base.pool.find((p) => !p.source && p.weight && p.kind === kind && p.def.text.includes(text) && p.def.groups.length === 1);
  if (!m) throw new Error(`no ${kind} ${text}`);
  return { kind, type: m.def.type, minTier: tier };
};

/** A Rare belt with room on both sides (one regular prefix and suffix). */
function rareBelt(): SimItem {
  const p = belt.pool.find((m) => !m.source && m.weight && m.kind === "prefix")!;
  const s = belt.pool.find((m) => !m.source && m.weight && m.kind === "suffix")!;
  return { rarity: "Rare", mods: [{ mod: p }, { mod: s }] };
}

describe("Otherworldly modifiers (Altered Collarbone)", { timeout: 60000 }, () => {
  it("each class gets its own: 16 on belts and rings, 4 on amulets, none on gloves", () => {
    const count = (name: string) => simBase({ baseName: name, itemLevel: 82 }, data)!.pool.filter((m) => m.source === "otherworldly");
    const onBelt = count(BELT);
    expect(onBelt).toHaveLength(16);
    expect(onBelt.filter((m) => m.kind === "suffix")).toHaveLength(9);
    expect(onBelt.some((m) => m.def.type === "MinionMeleeSplash")).toBe(true);
    expect(onBelt.some((m) => m.def.type === "MaximumElementalInfusion")).toBe(false); // a ring's
    expect(count("Gold Ring")).toHaveLength(16);
    expect(count("Gold Amulet")).toHaveLength(4);
    expect(count("Utility Wraps")).toHaveLength(0);
  });

  it("only the Altered Collarbone offers them, and it offers no Abyssal modifier", () => {
    const rng = seededRng(3);
    for (let i = 0; i < 300; i++) {
      const preserved = desecrate(belt, rareBelt(), "suffix", rng, () => null);
      expect(preserved.some((m) => m.source === "otherworldly")).toBe(false);
      const altered = desecrate(belt, rareBelt(), "suffix", rng, () => null, [], "preserved", false, true);
      expect(altered.some((m) => m.source === "desecrated")).toBe(false);
    }
    const offered = Array.from({ length: 300 }, () => desecrate(belt, rareBelt(), "suffix", rng, () => null, [], "preserved", false, true)).flat();
    expect(offered.some((m) => m.source === "otherworldly")).toBe(true);
    expect(() => desecrate(belt, rareBelt(), "suffix", rng, () => null, ["Omen of the Liege"], "preserved", false, true)).toThrow(CannotApply);
  });

  it("the planner crafts an Otherworldly suffix with the Altered Collarbone, never a Preserved one", async () => {
    const t: CraftTarget = { baseName: BELT, itemLevel: 79, wanted: [regular(belt, "prefix", "to maximum Life"), SPLASH] };
    const plan = await planCraft(t, data, { trials: 600 });
    expect(plan.problems).toEqual([]);
    const ids = plan.results.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["finish", "abyss-light", "abyss-full"]));
    for (const r of plan.results) {
      expect(r.materials.some((m) => m.name === "Preserved Collarbone")).toBe(false);
      expect(r.assumption?.text).toMatch(/Otherworldly/);
    }
    const light = plan.results.find((r) => r.id === "abyss-light")!;
    expect(light.chance).toBeGreaterThan(0);
    expect(light.materials.some((m) => m.name === ALTERED_COLLARBONE)).toBe(true);
  });

  it("reads every modifier of a copied item, the Otherworldly one too", () => {
    // The belt from the game: Life T7, Mana T1, Cold T3, Lightning T2 and Minions' Strikes have Melee Splash.
    const tierOf = (kind: "prefix" | "suffix", text: string, tier: number) => {
      const m = belt.pool.find((p) => !p.source && p.kind === kind && p.def.text.includes(text) && p.def.groups.length === 1 && p.tier === tier)!;
      const line = m.def.text.replace(/\((\d+)-\d+\)/g, "$1");
      return [`{ ${kind === "prefix" ? "Prefix" : "Suffix"} Modifier "${m.def.name}" (Tier: ${tier}) }`, line];
    };
    const text = [
      "Item Class: Belts",
      "Rarity: Rare",
      "Sorrow Lock",
      "Linen Belt",
      "--------",
      "Item Level: 79",
      "--------",
      ...tierOf("prefix", "to maximum Life", 7),
      ...tierOf("prefix", "to maximum Mana", 1),
      ...tierOf("suffix", "to Cold Resistance", 3),
      ...tierOf("suffix", "to Lightning Resistance", 2),
      '{ Desecrated Suffix Modifier "of Ravaging" (Tier: 1) }',
      "Minions' Strikes have Melee Splash",
    ].join("\n");
    const t = targetFromItem(parseItem(text)!, data)!;
    expect(t.wanted).toEqual([
      { ...regular(belt, "prefix", "to maximum Life"), minTier: 7 },
      { ...regular(belt, "prefix", "to maximum Mana"), minTier: 1 },
      { ...regular(belt, "suffix", "to Cold Resistance"), minTier: 3 },
      { ...regular(belt, "suffix", "to Lightning Resistance"), minTier: 2 },
      SPLASH,
    ]);
  });

  it("one Desecrated or Otherworldly modifier per item", () => {
    expect(pickBlock({ kind: "suffix", source: "otherworldly", groups: ["A"] }, [{ kind: "prefix", source: "desecrated", groups: ["B"] }], 3)).toBe("one-desecrated");
  });
});

describe("essence-only modifiers", { timeout: 60000 }, () => {
  const gloves = simBase({ baseName: "Utility Wraps", itemLevel: 82 }, data)!;

  it("are in the pool of the classes their essence applies to", () => {
    const recoup = gloves.pool.find((m) => m.source === "essence" && m.def.type === "EssenceLightningRecoupLife");
    expect(recoup?.def.groups).toEqual(["LightningDamageTakenRecoupedAsLife"]);
    expect(essenceMod(gloves, data, "Perfect Essence of Grounding")).toBe(recoup);
    expect(belt.pool.some((m) => m.source === "essence" && m.def.type === "EssenceFireRecoupLife")).toBe(true);
    expect(belt.pool.some((m) => m.source === "essence" && m.def.type === "EssenceLightningRecoupLife")).toBe(false);
  });

  it("a wanted essence-only modifier gets only the recipes of its essence", async () => {
    const t: CraftTarget = {
      baseName: "Utility Wraps",
      itemLevel: 82,
      wanted: [regular(gloves, "prefix", "to maximum Life"), { kind: "suffix", type: "EssenceLightningRecoupLife", minTier: 1, source: "essence" }],
    };
    const plan = await planCraft(t, data, { trials: 600 });
    expect(plan.problems).toEqual([]);
    expect(plan.results.length).toBeGreaterThan(0);
    for (const r of plan.results) expect(r.materials.some((m) => m.name === "Perfect Essence of Grounding")).toBe(true);
    expect(plan.results.find((r) => r.id === "perfect-essence:Perfect Essence of Grounding")!.chance).toBeGreaterThan(0);
  });

  it("one essence-only modifier per item", () => {
    expect(pickBlock({ kind: "suffix", source: "essence", groups: ["A"] }, [{ kind: "prefix", source: "essence", groups: ["B"] }], 3)).toBe("one-essence");
  });
});

describe("recipes that chain tricks", { timeout: 60000 }, () => {
  it("an essence-only modifier and an Otherworldly one: Perfect essence, then the Altered Collarbone", async () => {
    const t: CraftTarget = { baseName: BELT, itemLevel: 79, wanted: [{ kind: "suffix", type: "EssenceFireRecoupLife", minTier: 1, source: "essence" }, SPLASH] };
    const plan = await planCraft(t, data, { trials: 600 });
    expect(plan.results.map((r) => r.id)).toEqual(["combo-perfect-bone:Perfect Essence of Insulation"]);
    const [combo] = plan.results;
    expect(combo.chance).toBeGreaterThan(0);
    expect(combo.materials.map((m) => m.name)).toEqual(expect.arrayContaining([ALTERED_COLLARBONE, "Perfect Essence of Insulation", "Omen of Light"]));
  });

  it("an essence first, then a bone retried with Omen of Light, for a Desecrated modifier", async () => {
    const gloves = simBase({ baseName: "Utility Wraps", itemLevel: 82 }, data)!;
    const abyssal = gloves.pool.find((m) => m.source === "desecrated")!;
    const t: CraftTarget = {
      baseName: "Utility Wraps",
      itemLevel: 82,
      wanted: [regular(gloves, "prefix", "to maximum Life"), { kind: abyssal.kind, type: abyssal.def.type, minTier: 99, source: "desecrated" }],
    };
    const plan = await planCraft(t, data, { trials: 600 });
    const combo = plan.results.find((r) => r.id.startsWith("combo-essence-bone:"))!;
    expect(combo.chance).toBeGreaterThan(0);
    expect(combo.materials.map((m) => m.name)).toEqual(expect.arrayContaining(["Omen of Light", "Orb of Transmutation"]));
  });

  it("Chaos then Forgemarks, for two or more regular modifiers", async () => {
    const gloves = simBase({ baseName: "Utility Wraps", itemLevel: 82 }, data)!;
    const two: CraftTarget = { baseName: "Utility Wraps", itemLevel: 82, wanted: [regular(gloves, "prefix", "to maximum Life"), regular(gloves, "suffix", "to Fire Resistance")] };
    expect(recipesFor({ ...two, wanted: two.wanted.slice(0, 1) }, gloves, data).some((r) => r.id === "combo-chaos-forgemark")).toBe(false);
    const plan = await planCraft(two, data, { trials: 600 });
    const combo = plan.results.find((r) => r.id === "combo-chaos-forgemark")!;
    expect(combo.chance).toBeGreaterThan(0);
    expect(combo.materials.map((m) => m.name)).toEqual(expect.arrayContaining(["Chaos Orb"]));
  });
});
