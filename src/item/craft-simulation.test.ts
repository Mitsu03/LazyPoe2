import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import magicSword from "./fixtures/magic-sword.txt?raw";
import { craftContext, craftMethods, methodStatus } from "./craft-catalogue";
import { currentState, newSession, startCraft, stepsCost, unrolled, type CraftStage, type CraftState } from "./craft-simulation";
import { affixSlots, maxAffixes, parseItem, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";

const data = modData as unknown as ModData;
const methods = craftMethods(data);
const gloves = parseItem(rareGloves)!;
const normal: ParsedItem = { ...gloves, rarity: "Normal", name: undefined, mods: [], isAdvancedCopy: true };
const stateOf = (item: ParsedItem): CraftState => newSession(item).start;
function start(name: string, state: CraftState, omens: string[] = []): CraftStage {
  const method = methods.find((m) => m.name === name)!;
  const ctx = craftContext(state.item, data, omens, state.assumptions);
  return startCraft(method, methodStatus(method, ctx), ctx, state);
}
/** Answers every question with its first valid choice (or the one picked). */
function finish(stage: CraftStage, pick: (s: CraftStage) => number = () => 0) {
  for (let i = 0; i < 20; i++) {
    if (stage.type === "done" || stage.type === "blocked") return stage;
    if (stage.type === "mods") {
      const open = stage.options.filter((o) => !o.blocked);
      stage = stage.next([open[Math.min(pick(stage), open.length - 1)].index]);
    } else if (stage.type === "family") {
      const all = [...stage.prefixes, ...stage.suffixes];
      const family = all[Math.min(pick(stage), all.length - 1)];
      stage = stage.next(family, family.tiers[0]);
    } else if (stage.type === "text") stage = stage.next(pick(stage));
    else if (stage.type === "number") stage = stage.next(stage.max, false);
    else stage = stage.next();
  }
  throw new Error("never ends");
}
function run(name: string, state: CraftState, omens: string[] = [], pick?: (s: CraftStage) => number) {
  const end = finish(start(name, state, omens), pick);
  if (end.type === "blocked") throw new Error(`${name}: ${end.reason}`);
  return end;
}

describe("a chain of simulated steps", () => {
  it("goes from a Normal item to a full Rare one, one modifier at a time", () => {
    let state = stateOf(normal);
    for (const [name, rarity, count] of [["Orb of Transmutation", "Magic", 1], ["Orb of Augmentation", "Magic", 2], ["Regal Orb", "Rare", 3], ["Exalted Orb", "Rare", 4], ["Exalted Orb", "Rare", 5], ["Exalted Orb", "Rare", 6]] as const) {
      state = run(name, state).state;
      expect([name, state.item.rarity, state.item.mods.length]).toEqual([name, rarity, count]);
    }
    expect(affixSlots(state.item)).toEqual({ prefixes: { used: 3, max: 3 }, suffixes: { used: 3, max: 3 } });
    expect(start("Exalted Orb", state)).toMatchObject({ type: "blocked" });
    // Its modifiers' sides are known, although a Normal item's copy never says any.
    expect(craftContext(state.item, data).unsure).toBeUndefined();
    // The copied item itself never changes.
    expect(normal.mods).toEqual([]);
  });
  it("never puts two modifiers of a family on the item", () => {
    for (let n = 0; n < 12; n++) {
      const { item } = run("Orb of Alchemy", stateOf(normal), [], () => n).state;
      const families = (item.mods as { family?: string }[]).map((m) => m.family);
      expect(item.mods).toHaveLength(4);
      expect(new Set(families).size).toBe(4);
      expect(affixSlots(item).prefixes.used).toBeLessThanOrEqual(maxAffixes(item));
    }
  });
  it("Chaos Orb: the new modifier goes on the side left free, of the level asked", () => {
    const stage = start("Perfect Chaos Orb", stateOf(gloves));
    if (stage.type !== "mods") throw new Error(stage.type);
    expect(stage.options).toHaveLength(6);
    expect(stage.chance).toBeCloseTo(1 / 6);
    const next = stage.next([0]);
    if (next.type !== "family") throw new Error(next.type);
    expect(next.suffixes).toEqual([]);
    expect(next.prefixes.length).toBeGreaterThan(0);
    expect(next.prefixes.flatMap((f) => f.tiers).every((t) => t.level >= 50)).toBe(true);
    expect(run("Perfect Chaos Orb", stateOf(gloves)).log.map((l) => l.text)).toEqual(["Removed: {mod}", "Added: {mod}"]);
  });
  it("never removes a Fractured modifier", () => {
    const { state } = run("Fracturing Orb", stateOf(gloves));
    expect(state.item.mods[0].qualifier).toBe("Fractured");
    const stage = start("Orb of Annulment", state);
    expect(stage.type === "mods" && stage.options.map((o) => o.index)).toEqual([1, 2, 3, 4, 5]);
  });
  it("omens change the step and are paid with it", () => {
    const state = stateOf({ ...gloves, mods: gloves.mods.slice(0, 1) });
    const end = run("Exalted Orb", state, ["Omen of Greater Exaltation"]);
    expect(end.state.item.mods).toHaveLength(3);
    expect(end.materials).toEqual([{ name: "Exalted Orb", count: 1 }, { name: "Omen of Greater Exaltation", count: 1 }]);
    const dextral = start("Exalted Orb", state, ["Omen of Dextral Exaltation"]);
    expect(dextral.type === "family" && [dextral.prefixes.length, dextral.suffixes.length > 0]).toEqual([0, true]);
    // An omen of another currency isn't used.
    expect(run("Orb of Annulment", state, ["Omen of Whittling"]).materials).toHaveLength(1);
  });
  it("a full item loses a modifier before it is desecrated, and is desecrated once", () => {
    const { state, log } = run("Preserved Rib", stateOf(gloves));
    expect(log.map((l) => l.text)).toEqual(["Removed: {mod}", "Desecrated: {mod}"]);
    expect(state.item.mods).toHaveLength(6);
    expect(start("Preserved Rib", state)).toMatchObject({ type: "blocked" });
    expect(run("Orb of Annulment", state, ["Omen of Light"]).state.item.mods.some((m) => m.qualifier)).toBe(false);
    // The side the omen asks for: removing from the other one leaves no result.
    const sided = start("Preserved Rib", stateOf(gloves), ["Omen of Sinistral Necromancy"]);
    expect(sided.type === "mods" && sided.options.map((o) => !!o.blocked)).toEqual([false, false, false, true, true, true]);
  });
  it("Forgemarks: one material a mark, each result Fractured and on its side", () => {
    const stage = start("Scarlet Hide", stateOf(gloves));
    if (stage.type !== "mods") throw new Error(stage.type);
    const end = finish(stage.next([0, 4]));
    if (end.type !== "done") throw new Error(end.type);
    expect(end.materials).toEqual([{ name: "Scarlet Hide", count: 2 }]);
    expect(affixSlots(end.state.item)).toMatchObject({ prefixes: { used: 3 }, suffixes: { used: 3 } });
    expect(end.state.item.mods.filter((m) => m.qualifier === "Fractured").map((m) => m.kind)).toEqual(["prefix", "suffix"]);
  });
  it("a guaranteed modifier only replaces one that makes room for it", () => {
    const usable = methods.filter((m) => m.engine.by === "guaranteed" && methodStatus(m, craftContext(gloves, data)).state === "yes");
    expect(usable.length).toBeGreaterThan(3);
    for (const m of usable) {
      const end = finish(start(m.name, stateOf(gloves)));
      if (end.type !== "done") continue;
      const slots = affixSlots(end.state.item);
      expect([m.name, slots.prefixes.used <= 3, slots.suffixes.used <= 3]).toEqual([m.name, true, true]);
    }
    const magic = parseItem(magicSword)!;
    const essence = methods.find((m) => m.engine.by === "guaranteed" && methodStatus(m, craftContext(magic, data)).state === "yes" && finish(start(m.name, stateOf(magic))).type === "done")!;
    expect(run(essence.name, stateOf(magic)).state.item.rarity).toBe("Rare");
  });
  it("Divine Orb shows ranges, not invented values, and Vaal Orb ends the crafting", () => {
    expect(unrolled("+36(33-41) to maximum Life")).toBe("+(33-41) to maximum Life");
    expect(unrolled("Leech 5.88(5-5.9)% of Physical Attack Damage as Mana")).toBe("Leech (5-5.9)% of Physical Attack Damage as Mana");
    expect(unrolled("-12(-15--10)% to Fire Resistance")).toBe("(-15--10)% to Fire Resistance");
    expect(run("Divine Orb", stateOf(gloves)).state.item.mods[0].lines[1]).toBe("+(33-41) to maximum Life");
    const { state } = run("Vaal Orb", stateOf(gloves));
    expect(state.item.corrupted).toBe(true);
    expect(start("Chaos Orb", state)).toMatchObject({ type: "blocked" });
  });
  it("sockets and augments follow the assumptions entered, never a guess", () => {
    const state = stateOf(gloves);
    expect(start("Artificer's Orb", state)).toMatchObject({ type: "blocked", reason: expect.stringMatching(/assumptions/) });
    const assumed = { ...state, assumptions: { socketLimit: 2, emptySockets: 1, augmentRestrictionsChecked: true } };
    const two = run("Artificer's Orb", assumed).state;
    expect([two.item.augmentSockets, two.assumptions.emptySockets]).toEqual([2, 2]);
    const filled = run("Adept Rune", two).state;
    expect([filled.item.runes.length, filled.assumptions.emptySockets]).toEqual([gloves.runes.length + 1, 1]);
  });
  it("every method either gives a result or says why it can't", () => {
    for (const item of [gloves, normal, parseItem(magicSword)!]) {
      for (const m of methods) {
        const stage = start(m.name, stateOf(item));
        if (stage.type === "blocked") expect([m.name, stage.reason]).toEqual([m.name, expect.stringMatching(/\w/)]);
        else expect(["done", "blocked"]).toContain(finish(stage).type);
      }
    }
  });
});

it("the running total adds what has a price and names what doesn't", () => {
  const steps = [run("Orb of Transmutation", stateOf(normal)), run("Exalted Orb", stateOf({ ...gloves, mods: [] }), ["Omen of Greater Exaltation"])];
  expect(stepsCost(steps, { "Orb of Transmutation": 2, "Exalted Orb": 5 })).toEqual({ total: 7, missing: ["Omen of Greater Exaltation"] });
  expect(stepsCost([], undefined)).toEqual({ total: 0, missing: [] });
  expect(currentState(newSession(gloves)).item).toBe(gloves);
});
