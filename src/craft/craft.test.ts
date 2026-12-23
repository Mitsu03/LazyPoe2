import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import { familyChances, familyKey } from "../item/chances";
import { parseItem } from "../item/parser";
import { possibleMods, type ModData } from "../item/possible-mods";
import { planCraft, sortResults, targetProblems, type PlanResult } from "./planner";
import { recipesFor } from "./recipes";
import { seededRng } from "./rng";
import {
  allowed,
  apply,
  applyAbyssEssence,
  applyEmotion,
  applyEssence,
  applyPerfectEssence,
  bloodmark,
  CannotApply,
  desecrate,
  cap,
  emotionMods,
  essenceMod,
  forgemark,
  isMark,
  newItem,
  simBase,
  socketAstrid,
  toParsedItem,
  upgradeMarks,
  used,
  WELL_OPTIONS,
  type SimItem,
} from "./sim";
import { pickBlock, targetFromItem, type CraftTarget } from "./target";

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

describe("planner", { timeout: 60000 }, () => {
  const life = family("prefix", "to maximum Life");
  const fire = family("suffix", "to Fire Resistance");
  const easy: CraftTarget = { baseName: BASE, itemLevel: 82, wanted: [{ kind: "prefix", type: life, minTier: 99 }, { kind: "suffix", type: fire, minTier: 99 }] };

  it("finds every recipe a target can use, with materials and a chance", async () => {
    const plan = await planCraft(easy, data, { trials: 1500, priceOf: (n) => (n === "Exalted Orb" ? 1 : n === "Orb of Alchemy" ? 0.5 : undefined) });
    expect(plan.problems).toEqual([]);
    const ids = plan.results.map((r) => r.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "magic-regal-exalt:normal",
        "magic-regal-exalt:greater",
        "omens:normal",
        "alch-exalt",
        "alch-chaos",
        "alch-chaos-whittling",
        "forgemark:normal",
        "forgemark:perfect",
        "fracture",
        "finish",
      ]),
    );
    expect(ids.some((id) => id.startsWith("essence:"))).toBe(true); // Essence of the Body: life on gloves
    expect(ids).not.toContain("upgrading"); // item level 82: no Upgrading Forgemarks
    for (const r of plan.results) expect(r.materials.find((m) => m.name === "Base item")!.amount).toBeGreaterThanOrEqual(1);
    for (const id of ["omens:normal", "alch-exalt", "alch-chaos", "forgemark:normal", "fracture", "finish"])
      expect(plan.results.find((r) => r.id === id)!.chance, id).toBeGreaterThan(0);
    expect(plan.results.find((r) => r.id === "forgemark:normal")!.materials.some((m) => m.name === "Scarlet Hide")).toBe(true);
    expect(plan.results.find((r) => r.id === "finish")!.assumption).toBeDefined();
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

describe("league and Abyss mechanics", { timeout: 60000 }, () => {
  const rareFull = (seed: number) => {
    const rng = seededRng(seed);
    const item = newItem();
    apply(base, item, "alch", rng);
    while (used(item, "prefix") + used(item, "suffix") < 6) apply(base, item, "exalted", rng);
    return { item, rng };
  };

  it("Forgemarks turn the marked modifiers into Fractured ones of the same kind (Perfect: level 50+)", () => {
    for (let i = 0; i < 300; i++) {
      const { item, rng } = rareFull(i);
      const marked = item.mods.slice(0, 2);
      const kinds = marked.map((m) => m.mod.kind).sort();
      forgemark(base, item, marked, "perfect", rng);
      const fresh = item.mods.filter((m) => m.fractured);
      expect(fresh.map((m) => m.mod.kind).sort()).toEqual(kinds);
      expect(fresh.every((m) => m.mod.def.level >= 50)).toBe(true);
      expect(() => forgemark(base, item, item.mods.slice(0, 1), "normal", rng)).toThrow(CannotApply); // Fractured: no more marks
    }
  });

  it("Upgrading marks need an item of level 35 or less and raise one tier", () => {
    const low = simBase({ baseName: BASE, itemLevel: 30 }, data)!;
    const rng = seededRng(5);
    const item = newItem();
    apply(low, item, "alch", rng);
    const worse = item.mods.find((m) => m.mod.tier > 1 && low.pool.some((p) => p.def.type === m.mod.def.type && p.tier === m.mod.tier - 1));
    if (worse) {
      const tier = worse.mod.tier;
      upgradeMarks(low, item, [worse]);
      expect(worse.mod.tier).toBe(tier - 1);
      expect(worse.fractured).toBe(true);
    }
    const { item: high } = rareFull(1);
    expect(() => upgradeMarks(base, high, high.mods.slice(0, 1))).toThrow(CannotApply);
  });

  it("Omen of Whittling makes Chaos remove the lowest level modifier", () => {
    for (let i = 0; i < 200; i++) {
      const { item, rng } = rareFull(i);
      const lowest = Math.min(...item.mods.map((m) => m.mod.def.level));
      const before = item.mods.filter((m) => m.mod.def.level === lowest).length;
      const kept = item.mods.filter((m) => m.mod.def.level > lowest);
      apply(base, item, "chaos", rng, ["Omen of Whittling"]);
      for (const m of kept) expect(item.mods).toContain(m);
      expect(item.mods.filter((m) => m.mod.def.level === lowest).length).toBeLessThanOrEqual(before);
    }
  });

  it("an Abyssal bone adds one Desecrated modifier on the aimed side, picked among the Well's options", () => {
    const rng = seededRng(11);
    for (let i = 0; i < 200; i++) {
      const item = newItem();
      apply(base, item, "alch", rng, ["Omen of Dextral Alchemy"]);
      while (used(item, "prefix") > 2) item.mods.splice(item.mods.findIndex((m) => m.mod.kind === "prefix"), 1);
      const options = desecrate(base, item, "prefix", rng, () => null, ["Omen of Sinistral Necromancy"]);
      expect(options.length).toBeLessThanOrEqual(WELL_OPTIONS);
      expect(options.every((o) => o.kind === "prefix")).toBe(true);
      const added = item.mods.filter((m) => m.desecrated);
      expect(added.length).toBe(1);
      expect(() => desecrate(base, item, "suffix", rng, () => null)).toThrow(CannotApply); // only once per item
    }
  });

  it("a Bloodmark turns a suffix into a Bloodforged one, Fractured", () => {
    for (let i = 0; i < 100; i++) {
      const { item, rng } = rareFull(i);
      const suffix = item.mods.find((m) => m.mod.kind === "suffix")!;
      bloodmark(base, item, suffix, rng);
      expect(suffix.mod.source).toBe("bloodforged");
      expect(suffix.fractured).toBe(true);
    }
  });

  it("a target with an Abyssal modifier only gets the Abyssal recipes, with their assumption", async () => {
    const abyssal = base.pool.find((m) => m.source === "desecrated")!; // gloves: Abyssal suffixes only
    const t: CraftTarget = { baseName: BASE, itemLevel: 82, wanted: [{ kind: abyssal.kind, type: abyssal.def.type, minTier: 99, source: "desecrated" }] };
    const plan = await planCraft(t, data, { trials: 800 });
    expect(plan.problems).toEqual([]);
    expect(plan.results.map((r) => r.id).sort()).toEqual(["abyss-essence", "abyss-full", "abyss-light", "finish", "forgemark-abyss:greater", "forgemark-abyss:normal", "forgemark-abyss:perfect"]);
    for (const r of plan.results) expect(r.assumption).toBeDefined();
    const finish = plan.results.find((r) => r.id === "finish")!;
    expect(finish.chance).toBeGreaterThan(0);
    expect(finish.materials.some((m) => /Rib$/.test(m.name))).toBe(true);
    const light = plan.results.find((r) => r.id === "abyss-light")!;
    expect(light.chance).toBeGreaterThan(finish.chance);
    expect(light.materials.map((m) => m.name)).toEqual(expect.arrayContaining(["Omen of Light", "Omen of Abyssal Echoes"]));
  });

  it("Essence of the Abyss: Crystallisation picks the side, and the next bone replaces exactly the Mark", () => {
    for (let i = 0; i < 200; i++) {
      const { item, rng } = rareFull(100 + i);
      const suffixes = item.mods.filter((m) => m.mod.kind === "suffix");
      const gone = applyAbyssEssence(item, rng, ["Omen of Sinistral Crystallisation"]);
      expect(gone.mod.kind).toBe("prefix");
      expect(item.mods.filter((m) => m.mod.kind === "suffix")).toEqual(suffixes);
      const mark = item.mods.find(isMark)!;
      expect(mark.mod.kind).toBe("prefix");
      expect(mark.crafted).toBe(true);
      expect(() => desecrate(base, item, "prefix", rng, () => null, ["Omen of Sinistral Necromancy"])).toThrow(CannotApply); // no omens on that bone
      const before = item.mods.filter((m) => !isMark(m));
      desecrate(base, item, "suffix", rng, () => null);
      expect(item.mods.some(isMark)).toBe(false);
      expect(item.mods.filter((m) => !m.desecrated)).toEqual(before);
      expect(item.mods.find((m) => m.desecrated)!.mod.kind).toBe("prefix");
      expect(used(item, "prefix")).toBe(3);
    }
  });

  it("a bone on a full item replaces one line, from the side a Necromancy omen names", () => {
    for (let i = 0; i < 200; i++) {
      const { item, rng } = rareFull(400 + i);
      const prefixes = item.mods.filter((m) => m.mod.kind === "prefix");
      desecrate(base, item, "suffix", rng, () => null, ["Omen of Dextral Necromancy"]);
      expect(item.mods.length).toBe(6);
      expect(item.mods.filter((m) => m.mod.kind === "prefix")).toEqual(prefixes);
      expect(item.mods.find((m) => m.desecrated)!.mod.kind).toBe("suffix");
    }
  });

  it("Omen of Light makes an Annulment remove only the Desecrated modifier", () => {
    for (let i = 0; i < 100; i++) {
      const { item, rng } = rareFull(700 + i);
      desecrate(base, item, "suffix", rng, () => null);
      const kept = item.mods.filter((m) => !m.desecrated);
      apply(base, item, "annul", rng, ["Omen of Light"]);
      expect(item.mods).toEqual(kept);
      expect(() => apply(base, item, "annul", rng, ["Omen of Light"])).toThrow(CannotApply);
    }
  });

  it("a Perfect essence with Crystallisation removes a line of that side only; one crafted modifier per item", () => {
    // Any suffix stands in for the essence's modifier (gloves' Perfect essences add essence-only families).
    const perfect = base.pool.find((m) => !m.source && m.kind === "suffix" && m.weight)!;
    for (let i = 0; i < 100; i++) {
      const { item, rng } = rareFull(900 + i);
      item.mods = item.mods.filter((m) => !m.mod.def.groups.some((g) => perfect.def.groups.includes(g)));
      while (used(item, "suffix") < 3) apply(base, item, "exalted", rng, ["Omen of Dextral Exaltation"]);
      if (item.mods.some((m) => m.mod.def.groups.some((g) => perfect.def.groups.includes(g)))) continue;
      const prefixes = item.mods.filter((m) => m.mod.kind === "prefix");
      const gone = applyPerfectEssence(base, item, perfect, rng, ["Omen of Dextral Crystallisation"]);
      expect(gone.mod.kind).toBe("suffix");
      expect(item.mods.filter((m) => m.mod.kind === "prefix")).toEqual(prefixes);
      expect(item.mods.filter((m) => m.crafted).length).toBe(1);
      expect(() => applyAbyssEssence(item, rng)).toThrow(CannotApply); // already one crafted modifier
    }
    const magic: SimItem = { rarity: "Magic", mods: [] };
    applyEssence(magic, perfect);
    expect(() => applyPerfectEssence(base, magic, perfect, seededRng(1))).toThrow(CannotApply);
  });

  it("refuses two Desecrated or two Bloodforged modifiers", () => {
    const two = base.pool.filter((m) => m.source === "desecrated").slice(0, 2);
    const t: CraftTarget = { baseName: BASE, itemLevel: 82, wanted: two.map((m) => ({ kind: m.kind, type: m.def.type, minTier: 99, source: "desecrated" as const })) };
    expect(targetProblems(t, base).some((p) => p.text.includes("Only one Desecrated"))).toBe(true);
  });
});

describe("Astrid's Creativity and jewels", { timeout: 60000 }, () => {
  it("Astrid's Creativity allows a second crafted modifier, on equipment with augment sockets only", () => {
    const [a, b] = base.pool.filter((m) => !m.source && m.weight && m.kind === "suffix").filter((m, i, all) => all.findIndex((x) => x.def.type === m.def.type) === i);
    const item: SimItem = { rarity: "Magic", mods: [] };
    applyEssence(item, a);
    expect(() => applyPerfectEssence(base, { ...item, mods: [...item.mods, ...[]] }, b, seededRng(1))).toThrow(CannotApply);
    socketAstrid(base, data, item);
    item.mods.push({ mod: base.pool.find((m) => !m.source && m.weight && m.kind === "prefix")! });
    applyPerfectEssence(base, item, b, seededRng(1), ["Omen of Sinistral Crystallisation"]);
    expect(item.mods.filter((m) => m.crafted).length).toBe(2);
    const ring = simBase({ baseName: "Iron Ring", itemLevel: 82 }, data)!;
    expect(() => socketAstrid(ring, data, { rarity: "Rare", mods: [] })).toThrow(CannotApply);
  });

  it("jewels: equal weights, and a Liquid Emotion adds its colour's modifier in place of a random one", async () => {
    const ruby = simBase({ baseName: "Ruby", itemLevel: 82 }, data)!;
    expect(ruby.rareMax).toBe(2);
    expect(ruby.equalWeights).toBe(true);
    expect(emotionMods(ruby, data, "Diluted Liquid Guilt").map((m) => m.def.type)).toEqual(["FireDamagePercentage"]);
    const diamond = simBase({ baseName: "Diamond", itemLevel: 82 }, data)!;
    expect(emotionMods(diamond, data, "Diluted Liquid Guilt")).toHaveLength(3);
    const rng = seededRng(5);
    const fire = emotionMods(ruby, data, "Diluted Liquid Guilt");
    for (let i = 0; i < 100; i++) {
      const item = newItem();
      apply(ruby, item, "alch", rng);
      if (item.mods.some((m) => m.mod.def.type === "FireDamagePercentage")) continue;
      applyEmotion(ruby, item, fire, rng);
      expect(item.mods.length).toBe(4);
      expect(item.mods.some((m) => m.mod.def.type === "FireDamagePercentage")).toBe(true);
    }
    const t: CraftTarget = { baseName: "Ruby", itemLevel: 82, wanted: [{ kind: fire[0].kind, type: fire[0].def.type, minTier: 99 }] };
    const plan = await planCraft(t, data, { trials: 300 });
    const ids = plan.results.map((r) => r.id);
    expect(ids).toContain("emotion:Diluted Liquid Guilt");
    expect(ids.some((id) => id.endsWith(":greater"))).toBe(false); // jewel mods are too low for Greater orbs
    for (const r of plan.results) expect(r.assumption).toBeDefined();
  });
});

describe("Potent and Ancient Liquid Emotions", { timeout: 60000 }, () => {
  const ruby = simBase({ baseName: "Ruby", itemLevel: 82 }, data)!;
  const timeLost = simBase({ baseName: "Time-Lost Ruby", itemLevel: 82 }, data)!;

  it("each jewel gets its Emotions: regular ones on regular jewels, Ancient ones on Time-Lost jewels", () => {
    expect(emotionMods(ruby, data, "Ancient Diluted Liquid Guilt")).toEqual([]);
    expect(emotionMods(timeLost, data, "Diluted Liquid Guilt")).toEqual([]);
    expect(emotionMods(timeLost, data, "Ancient Diluted Liquid Guilt").map((m) => m.def.type)).toEqual(["FireDamagePercentage"]);
    expect(emotionMods(ruby, data, "Potent Liquid Melancholy").map((m) => m.source)).toEqual(["emotion"]);
    expect(emotionMods(ruby, data, "Liquid Despair").map((m) => m.def.type)).toEqual(["RageOnHit"]);
  });

  it("Potent Liquid Contempt: a Fractured crafted line of the removed side, one more modifier on the other side", () => {
    const contempt = emotionMods(ruby, data, "Potent Liquid Contempt");
    const rng = seededRng(3);
    for (let i = 0; i < 100; i++) {
      const item = newItem();
      apply(ruby, item, "alch", rng);
      const added = applyEmotion(ruby, item, contempt, rng);
      const line = item.mods.find((m) => m.mod === added)!;
      expect(line.fractured && line.crafted).toBe(true);
      const other = added.allows!;
      expect(other).not.toBe(added.kind);
      expect(cap(ruby, item, other)).toBe(3);
      expect(cap(ruby, item, added.kind)).toBe(2);
      while (used(item, other) < 3) apply(ruby, item, "exalted", rng, [other === "prefix" ? "Omen of Sinistral Exaltation" : "Omen of Dextral Exaltation"]);
      expect(used(item, other)).toBe(3);
      // Three at most, not four: the rules count the "+1 modifier allowed" line once.
      expect(allowed(ruby, item, "exalted")?.[other] ?? false).toBe(false);
      expect(() => applyEmotion(ruby, item, emotionMods(ruby, data, "Diluted Liquid Guilt"), rng)).toThrow(CannotApply); // one crafted modifier
    }
  });

  it("the picker and the planner allow a third modifier on the side Contempt opens", async () => {
    const extra = ruby.pool.find((m) => m.def.type === "EmotionExtraPrefix")!;
    const prefixes = ruby.pool.filter((m) => !m.source && m.weight && m.kind === "prefix").filter((m, i, all) => all.findIndex((x) => x.def.groups.some((g) => m.def.groups.includes(g))) === i).slice(0, 3);
    const fam = (m: typeof extra) => ({ kind: m.kind, source: m.source, groups: m.def.groups });
    const max = (kind: "prefix" | "suffix") => 2 + (kind === extra.allows ? 1 : 0);
    expect(pickBlock(fam(prefixes[2]), [fam(extra), fam(prefixes[0]), fam(prefixes[1])], max)).toBeUndefined();
    expect(pickBlock(fam(prefixes[2]), [fam(prefixes[0]), fam(prefixes[1])], 2)).toBe("side-full");
    expect(pickBlock(fam(ruby.pool.find((m) => m.def.type === "EmotionDebilitateOnHit")!), [fam(extra)], max)).toBe("one-emotion");
    const t: CraftTarget = { baseName: "Ruby", itemLevel: 82, wanted: [...prefixes, extra].map((m) => ({ kind: m.kind, type: m.def.type, minTier: 99, ...(m.source ? { source: m.source } : {}) })) };
    const plan = await planCraft(t, data, { trials: 200 });
    expect(plan.problems).toEqual([]);
    expect(plan.results.map((r) => r.id)).toEqual(["emotion:Potent Liquid Contempt"]);
  });
});

describe("target picker rules", () => {
  const fam = (kind: "prefix" | "suffix", groups: string[], source?: "desecrated" | "bloodforged") => ({ kind, groups, source });

  it("stops at 3 prefixes and 3 suffixes (2 on jewels)", () => {
    const three = [fam("prefix", ["A"]), fam("prefix", ["B"]), fam("prefix", ["C"])];
    expect(pickBlock(fam("prefix", ["D"]), three, 3)).toBe("side-full");
    expect(pickBlock(fam("suffix", ["D"]), three, 3)).toBeUndefined();
    expect(pickBlock(fam("prefix", ["D"]), three.slice(0, 2), 2)).toBe("side-full");
  });

  it("refuses two modifiers sharing a group, a second Desecrated or a second Bloodforged", () => {
    expect(pickBlock(fam("prefix", ["Life"]), [fam("prefix", ["Life", "Evasion"])], 3)).toBe("same-group");
    expect(pickBlock(fam("suffix", ["X"], "desecrated"), [fam("prefix", ["Y"], "desecrated")], 3)).toBe("one-desecrated");
    expect(pickBlock(fam("suffix", ["X"], "bloodforged"), [fam("suffix", ["Y"], "bloodforged")], 3)).toBe("one-bloodforged");
    expect(pickBlock(fam("suffix", ["X"], "bloodforged"), [fam("prefix", ["Y"], "desecrated")], 3)).toBeUndefined();
  });

  it("matches the engine: a target picked within the rules has no limit problem", () => {
    const rows = new Map<string, { kind: "prefix" | "suffix"; type: string; groups: string[] }>();
    for (const m of base.pool) {
      if (m.source || !m.weight) continue;
      const key = `${m.kind}|${m.def.type}`;
      const row = rows.get(key) ?? { kind: m.kind, type: m.def.type, groups: [] };
      row.groups = [...new Set([...row.groups, ...m.def.groups])];
      rows.set(key, row);
    }
    const picked: { kind: "prefix" | "suffix"; type: string; groups: string[] }[] = [];
    for (const row of rows.values()) if (!pickBlock(row, picked, base.rareMax)) picked.push(row);
    expect(picked.filter((p) => p.kind === "prefix").length).toBe(3);
    expect(picked.filter((p) => p.kind === "suffix").length).toBe(3);
    const target: CraftTarget = { baseName: BASE, itemLevel: 82, wanted: picked.map((p) => ({ kind: p.kind, type: p.type, minTier: 99 })) };
    expect(targetProblems(target, base)).toEqual([]);
  });
});
