import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import { craftContext, craftMethods, methodStatus } from "./craft-catalogue";
import { newSession, NOT_RECALCULATED, startCraft, type CraftStage, type CraftState } from "./craft-simulation";
import { parseItem, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";
import { atQuality } from "./quality";
import { openCraft, packCraft, SAVED_VERSION } from "./saved-work";

const data = modData as unknown as ModData;
const methods = craftMethods(data);
const stateOf = (item: ParsedItem): CraftState => newSession(item).start;
function start(name: string, state: CraftState): CraftStage {
  const method = methods.find((m) => m.name === name)!;
  const ctx = craftContext(state.item, data, [], state.assumptions);
  return startCraft(method, methodStatus(method, ctx), ctx, state);
}
const done = (stage: CraftStage) => {
  if (stage.type !== "done") throw new Error(stage.type === "blocked" ? stage.reason : stage.type);
  return stage;
};
const quality = (name: string, state: CraftState, to: number) => {
  const stage = start(name, state);
  if (stage.type !== "number") throw new Error(stage.type);
  return done(stage.next(to, false)).state;
};
const gloves: ParsedItem = { ...parseItem(rareGloves)!, quality: 10, defences: { evasion: 220, energyShield: 110 }, properties: ["Quality: +10% (augmented)", "Evasion Rating: 220 (augmented)", "Energy Shield: 110 (augmented)"] };
const sword = parseItem(`Item Class: One Hand Swords
Rarity: Normal
Shortsword
--------
Physical Damage: 50-100
Fire Damage: 10-20 (fire)
Critical Hit Chance: 5.00%
Attacks per Second: 1.55
--------
Item Level: 60`)!;

describe("values after a quality change", () => {
  it("defences follow quality, which is its own multiplier", () => {
    const { item, notes } = quality("Armourer's Scrap", stateOf(gloves), 20);
    expect([item.quality, item.defences]).toEqual([20, { evasion: 240, energyShield: 120 }]);
    expect(item.properties).toEqual(["Quality: +10% (augmented)", "Evasion Rating: 240 (augmented)", "Energy Shield: 120 (augmented)"]);
    expect(notes).toEqual([expect.stringMatching(/recalculated for the new quality from/)]);
    expect(gloves.defences).toEqual({ evasion: 220, energyShield: 110 });
  });
  it("a weapon's physical damage does, nothing else of it", () => {
    const { item } = quality("Blacksmith's Whetstone", stateOf(sword), 20);
    expect(item.weapon).toEqual({ ...sword.weapon, physical: [60, 120] });
  });
  it("catalyst quality and items without these values keep the note", () => {
    expect(atQuality({ ...gloves, qualityType: "Life Modifiers" }, 20)).toBeUndefined();
    const { item, notes } = quality("Armourer's Scrap", stateOf({ ...gloves, defences: undefined }), 20);
    expect([item.quality, notes]).toEqual([20, [NOT_RECALCULATED]]);
  });
  it("values are dropped once a modifier changed: they aren't recalculated from there", () => {
    const annul = start("Orb of Annulment", stateOf(gloves));
    if (annul.type !== "mods") throw new Error(annul.type);
    const { state } = done(annul.next([0]));
    expect(state.item.defences).toBeUndefined();
    const after = quality("Armourer's Scrap", state, 20);
    expect([after.item.defences, after.notes]).toEqual([undefined, [NOT_RECALCULATED]]);
  });
  it("a craft saved by an earlier version opens without the values it left behind", () => {
    const session = newSession(gloves);
    const method = methods.find((m) => m.name === "Armourer's Scrap")!;
    const old = { ...session, steps: [{ method, omens: [], materials: [], log: [], state: { item: { ...gloves, quality: 20 }, assumptions: {}, notes: [NOT_RECALCULATED] } }] };
    const opened = openCraft(packCraft(old, { method: null, omens: [], marks: [] }), SAVED_VERSION, data)!;
    expect(opened.session.start.item.defences).toEqual(gloves.defences);
    expect([opened.session.steps[0]!.state.item.quality, opened.session.steps[0]!.state.item.defences]).toEqual([20, undefined]);
    // A recalculated one keeps them.
    const now = { ...session, steps: [{ ...old.steps[0]!, state: quality("Armourer's Scrap", stateOf(gloves), 20) }] };
    expect(openCraft(packCraft(now, { method: null, omens: [], marks: [] }), SAVED_VERSION, data)!.session.steps[0]!.state.item.defences).toEqual({ evasion: 240, energyShield: 120 });
  });
});

describe("resistance Fluxes", () => {
  const at = parseItem(rareGloves)!.mods.findIndex((m) => /Fire Resistance/.test(m.lines[0]!));
  const only = (item: ParsedItem, keep: RegExp) => ({ ...item, mods: item.mods.filter((m) => m.kind !== "suffix" || keep.test(m.lines[0]!)) });
  it("the user marks the resistance, then picks the tier among the known ones", () => {
    const stage = start("Void Flux", stateOf(gloves));
    if (stage.type !== "mods") throw new Error(stage.type);
    expect(stage.options.find((o) => o.index === at)!.blocked).toBeUndefined();
    expect(stage.options.filter((o) => gloves.mods[o.index]!.kind === "prefix").every((o) => o.blocked)).toBe(true);
    const tiers = stage.next([at]);
    if (tiers.type !== "family") throw new Error(tiers.type);
    expect([tiers.weighted, tiers.prefixes, tiers.suffixes.map((f) => [f.type, f.tiers.length])]).toEqual([false, [], [["ChaosResistance", 6]]]);
    const end = done(tiers.next(tiers.suffixes[0]!, tiers.suffixes[0]!.tiers[2]!));
    expect(end.state.item.mods).toHaveLength(gloves.mods.length);
    expect(end.state.item.mods[at]).toMatchObject({ kind: "suffix", lines: [tiers.suffixes[0]!.tiers[2]!.text] });
    expect(end.materials).toEqual([{ name: "Void Flux", count: 1 }]);
    expect(end.state.notes).toEqual([expect.stringMatching(/tier you chose/)]);
  });
  it("stops when the item already has that resistance, or none to transform", () => {
    expect(start("Blazing Flux", stateOf(only(gloves, /Fire Resistance/)))).toMatchObject({ type: "blocked", reason: expect.stringMatching(/No resistance modifier/) });
    const cold = { ...gloves.mods[at]!, name: "of the Yeti", lines: ["+23(21-25)% to Cold Resistance"] };
    const both = { ...only(gloves, /Fire Resistance/) };
    both.mods = [...both.mods, cold];
    expect(start("Blazing Flux", stateOf(both))).toMatchObject({ type: "blocked", reason: expect.stringMatching(/already has a modifier/) });
    expect(start("Void Flux", stateOf(both)).type).toBe("mods");
  });
  it("a Fractured resistance can't be marked", () => {
    const fractured = { ...gloves, mods: gloves.mods.map((m) => (/Resistance/.test(m.lines[0]!) ? { ...m, qualifier: "Fractured" } : m)) };
    expect(start("Void Flux", stateOf(fractured)).type).toBe("blocked");
  });
});
