import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import { familyChances, familyKey } from "../item/chances";
import { parseItem } from "../item/parser";
import { possibleMods, type ModData } from "../item/possible-mods";
import { planCraft, sortResults, targetProblems, type PlanResult } from "./planner";
import { recipesFor } from "./recipes";
import { seededRng } from "./rng";
import { apply, CannotApply, essenceMod, newItem, simBase, toParsedItem, used, type SimItem } from "./sim";
import { targetFromItem, type CraftTarget } from "./target";

const data = modData as unknown as ModData;
const BASE = "Utility Wraps";
const base = simBase({ baseName: BASE, itemLevel: 82 }, data)!;

/** Family of a wanted mod on the base, by its text (e.g. "to maximum Life"). */
function family(kind: "prefix" | "suffix", text: string) {
  const m = base.pool.find((p) => p.kind === kind && p.def.text.includes(text) && p.def.groups.length === 1);
  if (!m) throw new Error(`no ${kind} ${text}`);
  return m.def.type;
}

describe("simulation", () => {
  it("one Exalted Orb rolls each family as often as the crafting tab's chances say", () => {
    const rare: SimItem = { rarity: "Rare", mods: [] };
    const expected = familyChances([...possibleMods(toParsedItem(base, rare), data)!.prefixes, ...possibleMods(toParsedItem(base, rare), data)!.suffixes])!;
    const rng = seededRng(42);
    const counts = new Map<string, number>();
    const N = 40000;
    for (let i = 0; i < N; i++) {
      const item: SimItem = { rarity: "Rare", mods: [] };
      apply(base, item, "exalted", rng);
      const key = familyKey({ kind: item.mods[0].mod.kind, type: item.mods[0].mod.def.type });
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (const [key, f] of expected.families) {
      if (f.chance === undefined) continue;
      expect(Math.abs((counts.get(key) ?? 0) / N - f.chance), key).toBeLessThan(0.01);
    }
  });

  it("keeps the crafting rules: affix limits and one mod per group", () => {
    const rng = seededRng(7);
    for (let i = 0; i < 2000; i++) {
      const item = newItem();
      apply(base, item, "alch", rng);
      for (let n = 0; n < 6; n++) {
        try {
          apply(base, item, rng() < 0.5 ? "exalted" : "chaos", rng);
        } catch (e) {
          if (!(e instanceof CannotApply)) throw e;
        }
      }
      expect(used(item, "prefix")).toBeLessThanOrEqual(3);
      expect(used(item, "suffix")).toBeLessThanOrEqual(3);
      const groups = item.mods.flatMap((m) => m.mod.def.groups);
      expect(new Set(groups).size).toBe(groups.length);
      expect(item.mods.every((m) => m.mod.def.level <= 82)).toBe(true);
    }
  });

  it("refuses what the rules refuse (Exalted Orb on a Normal item)", () => {
    expect(() => apply(base, newItem(), "exalted", seededRng(1))).toThrow(CannotApply);
  });

  it("aims with omens: Sinistral Exaltation only adds prefixes", () => {
    const rng = seededRng(3);
    for (let i = 0; i < 500; i++) {
      const item: SimItem = { rarity: "Rare", mods: [] };
      apply(base, item, "exalted", rng, ["Omen of Sinistral Exaltation"]);
      expect(item.mods[0].mod.kind).toBe("prefix");
    }
  });
});

describe("target", () => {
  it("reads the wanted mods from a copied item", () => {
    const t = targetFromItem(parseItem(rareGloves)!, data)!;
    expect(t.baseName).toBe(BASE);
    expect(t.itemLevel).toBe(71);
    expect(t.wanted.length).toBe(6);
    expect(t.wanted.filter((w) => w.kind === "prefix").length).toBe(3);
  });

  it("says why a target is impossible", () => {
    const tooMany: CraftTarget = {
      baseName: BASE,
      itemLevel: 82,
      wanted: [1, 2, 3, 4].map((i) => ({ kind: "prefix" as const, type: `X${i}`, minTier: 1 })),
    };
    expect(targetProblems(tooMany, base).length).toBeGreaterThan(0);
    expect(targetProblems({ baseName: "Nope", itemLevel: 1, wanted: [] }, undefined)[0].text).toContain("Unknown base");
  });
});

describe("planner", () => {
  const life = family("prefix", "to maximum Life");
  const fire = family("suffix", "to Fire Resistance");
  const easy: CraftTarget = { baseName: BASE, itemLevel: 82, wanted: [{ kind: "prefix", type: life, minTier: 99 }, { kind: "suffix", type: fire, minTier: 99 }] };

  it("finds every recipe a target can use, with materials and a chance", async () => {
    const plan = await planCraft(easy, data, { trials: 1500, priceOf: (n) => (n === "Exalted Orb" ? 1 : n === "Orb of Alchemy" ? 0.5 : undefined) });
    expect(plan.problems).toEqual([]);
    const ids = plan.results.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["magic-regal-exalt", "alch-exalt", "alch-chaos", "omens"]));
    expect(ids.some((id) => id.startsWith("essence:"))).toBe(true); // Essence of the Body: life on gloves
    for (const r of plan.results) {
      expect(r.chance).toBeGreaterThan(0);
      expect(r.materials.find((m) => m.name === "Base item")!.amount).toBeGreaterThanOrEqual(1);
    }
    const alch = plan.results.find((r) => r.id === "alch-exalt")!;
    expect(alch.cost).toBeGreaterThan(0);
    expect(alch.unpriced).toEqual([]);
  });

  it("is repeatable with the same seed", async () => {
    const a = await planCraft(easy, data, { trials: 300, seed: 9, budgetMs: 1e9 });
    const b = await planCraft(easy, data, { trials: 300, seed: 9, budgetMs: 1e9 });
    expect(a.results.map((r) => r.successes)).toEqual(b.results.map((r) => r.successes));
  });

  it("a harder target (best tiers) is less likely than an easy one", async () => {
    const hard: CraftTarget = { ...easy, wanted: easy.wanted.map((w) => ({ ...w, minTier: 1 })) };
    const e = await planCraft(easy, data, { trials: 1500 });
    const h = await planCraft(hard, data, { trials: 1500 });
    const chance = (p: { results: PlanResult[] }) => p.results.find((r) => r.id === "alch-exalt")!.chance;
    expect(chance(h)).toBeLessThan(chance(e));
  });

  it("sorts by cost or by chance, failures last", () => {
    const r = (id: string, chance: number, cost?: number) =>
      ({ id, name: id, steps: [], trials: 100, successes: Math.round(chance * 100), chance, materials: [], cost, unpriced: [] }) as PlanResult;
    const list = [r("cheap", 0.1, 5), r("likely", 0.9, 50), r("never", 0), r("unpriced", 0.5)];
    expect(sortResults(list, "cost").map((x) => x.id)).toEqual(["cheap", "likely", "unpriced", "never"]);
    expect(sortResults(list, "chance").map((x) => x.id)).toEqual(["likely", "unpriced", "cheap", "never"]);
  });

  it("only offers essences that guarantee a wanted mod", () => {
    const names = recipesFor(easy, base, data).flatMap((r) => (r.id.startsWith("essence:") ? [r.nameVars!.essence] : []));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const mod = essenceMod(base, data, name)!;
      expect(easy.wanted.some((w) => w.kind === mod.kind && w.type === mod.def.type)).toBe(true);
    }
  });
});
