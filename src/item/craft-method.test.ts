import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import uniqueBelt from "./fixtures/unique-belt.txt?raw";
import magicRelic from "./fixtures/magic-relic.txt?raw";
import { craftContext, craftMethods, familiesClash, methodStatus, type SimulatedMod } from "./craft-catalogue";
import { FRACTURE_CHANGE, planMethod, type MethodPlan, type PlanAction } from "./craft-method";
import { atHighest, firstChoice, GOAL_SLOTS, goalChoices, goalOf, goalProblems, goalRules, goalWarnings, keepGoal, slotProblem, wantedFamily, type GoalSlot, type MethodGoal } from "./craft-method-goal";
import { newSession, startCraft, type CraftStage, type CraftState } from "./craft-simulation";
import { parseItem, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";

const data = modData as unknown as ModData;
const methods = new Map(craftMethods(data).map((m) => [m.name, m]));
const amulet = parseItem(`Item Class: Amulets
Rarity: Normal
Gold Amulet
--------
Item Level: 82`)!;
const choices = goalChoices(amulet, data)!;

/** Three prefixes and three suffixes, FINAL MOD a suffix only a bone gives. */
const goal: MethodGoal = {
  big1: { kind: "suffix", type: "GlobalIncreaseSpellSkillGemLevel", tier: 1 },
  big2: { kind: "prefix", type: "MaximumLifeIncreasePercent", tier: 1 },
  nice3: { kind: "prefix", type: "SpellDamage", tier: 2 },
  nice4: { kind: "suffix", type: "AllResistances", tier: 2 },
  nice5: { kind: "prefix", type: "GlobalEnergyShieldPercent", tier: 2 },
  final: { kind: "suffix", type: "ColdAndChaosDamageResistance", tier: 1 },
};
const { final: _, ...noFinal } = goal;

/** A modifier of the simulated amulet. */
function mod(kind: "prefix" | "suffix", type: string, tier = 1, qualifier?: string): SimulatedMod {
  const found = wantedFamily({ kind, type }, choices)!.allTiers.find((x) => x.tier === tier)!;
  return { kind, name: found.name, tier, tags: [], lines: found.text.split("\n"), family: type, qualifier };
}
const wanted = (slot: GoalSlot, qualifier?: string) => mod(goal[slot]!.kind, goal[slot]!.type, 1, qualifier);
const rare = (...mods: SimulatedMod[]): ParsedItem => ({ ...amulet, rarity: "Rare", isAdvancedCopy: true, mods });
const magic = (...mods: SimulatedMod[]): ParsedItem => ({ ...rare(...mods), rarity: "Magic" });
const LOW = () => mod("prefix", "IncreasedAccuracy", 3); // level 48
const LIFE = () => mod("prefix", "IncreasedLife", 1); // level 60
const MANA = () => mod("prefix", "IncreasedMana", 1); // level 82
const REGEN = () => mod("suffix", "LifeRegeneration", 1); // level 75
const LOCK = () => mod("suffix", "FireResistance", 1, "Desecrated"); // level 82
const BIG1 = () => wanted("big1", "Fractured");

const next = (item: ParsedItem, g: MethodGoal = goal) => planMethod(item, g, data);
const shape = (p: MethodPlan) => [p.state, p.step, p.action?.method, ...(p.action?.omens ?? [])];
const texts = (p: MethodPlan) => p.why.map((x) => x.text).join(" ");

describe("the goal", () => {
  it("accepts six modifiers this base can have, the Desecrated-only one as FINAL MOD", () => {
    expect(goalProblems(goal, amulet, data)).toEqual([]);
    expect(wantedFamily(goal.final!, choices)!.abyssal).toBe(true);
  });
  const refused = (g: MethodGoal, item: ParsedItem, text: RegExp) => expect(goalProblems(g, item, data).map((p) => p.text).join("\n")).toMatch(text);
  it("refuses an impossible one, and says why", () => {
    refused({ big1: goal.big1 }, amulet, /Choose BIG MOD 1 and BIG MOD 2/);
    refused({ ...noFinal, final: { kind: "prefix", type: "IncreasedLife", tier: 1 } }, amulet, /Prefixes full/);
    refused({ ...goal, nice3: { kind: "suffix", type: "Strength", tier: 1 } }, amulet, /Suffixes full/);
    refused({ ...goal, nice3: { ...goal.big2! } }, amulet, /Already {slot}/);
    refused({ ...goal, big2: { kind: "prefix", type: "LocalPhysicalDamagePercent", tier: 1 } }, amulet, /Not on this base/);
    refused({ ...goal, nice4: goal.final, final: undefined }, amulet, /FINAL MOD only/);
    expect(goalProblems(goal, { ...amulet, itemLevel: 70 }, data)).toContainEqual({ slot: "big1", text: "Needs item level {need}", vars: { need: 75 } });
  });
  it("refuses an item that can't be guided", () => {
    refused(goal, { ...amulet, corrupted: true }, /Corrupted/);
    refused(goal, { ...amulet, mirrored: true }, /Mirrored/);
    refused(goal, { ...amulet, sanctified: true }, /Sanctified/);
    refused(goal, { ...rare(LIFE()), unidentified: true }, /unidentified/);
    refused(goal, parseItem(uniqueBelt)!, /Method 1 needs/);
    refused(goal, parseItem(magicRelic)!, /relics/);
    refused(goal, { ...rare(LIFE()), isAdvancedCopy: false }, /doesn't say which modifiers/);
    expect(next({ ...amulet, corrupted: true })).toMatchObject({ state: "stuck" });
  });
  it("says which accepted tiers the Perfect orbs leave out", () => {
    const warnings = goalWarnings({ ...goal, big1: { ...goal.big1!, tier: 2 }, nice4: { ...goal.nice4!, tier: 4 }, nice5: { kind: "suffix", type: "ItemFoundRarityIncrease", tier: 1 } }, amulet, data);
    expect(warnings.map((w) => [w.vars!.slot, w.vars!.min, w.vars!.tiers, /none of the tiers/.test(w.text)])).toEqual([
      ["BIG MOD 1", 70, "T2", false], ["BIG MOD 1", 50, "T2", false], ["NICE MOD 4", 50, "T4", false], ["NICE MOD 5", 50, "T1", true],
    ]);
  });
  it("follows the next copy of the same item, not another base", () => {
    const item = rare(LIFE());
    keepGoal(item, goal, data);
    expect(goalOf(item, data)).toEqual({ goal, carried: false });
    expect(goalOf(rare(LIFE(), REGEN()), data)).toEqual({ goal, carried: true });
    expect(goalOf({ ...item, itemLevel: 70 }, data)).toBeUndefined();
    expect(goalOf(parseItem(rareGloves)!, data)).toBeUndefined();
    keepGoal(item, undefined, data);
    expect(goalOf(item, data)).toBeUndefined();
  });
  it("knows a value at its highest, one that isn't, and one it can't know", () => {
    expect(atHighest(["+41(33-41) to maximum Life"])).toBe(true);
    expect(atHighest(["+41(33-41) to maximum Life", "36(33-38)% increased Evasion Rating"])).toBe(false);
    expect(atHighest(["+(33-41) to maximum Life"])).toBeUndefined();
    expect(atHighest(["+3 to Level of all Spell Skills"])).toBe(true);
  });
});

describe("a goal that can't be filled wrong", () => {
  const why = (g: MethodGoal, slot: GoalSlot, kind: "prefix" | "suffix", type: string, item: ParsedItem = amulet, tier?: number) => {
    const rules = goalRules(item, data)!;
    const first = firstChoice(wantedFamily({ kind, type }, rules.choices)!, rules);
    const p = slotProblem(g, slot, { ...first, tier: tier ?? first.tier }, rules);
    return p && [p.text.replace(/\{(\w+)\}/g, (_, k: string) => String(p.vars![k])), !!p.fixed];
  };
  const { big1, big2, nice3, nice4, nice5 } = goal;
  it("refuses the same modifier twice, and says where it already is", () => {
    for (const slot of ["big2", "nice3", "final"] as const) expect(why({ big1 }, slot, "suffix", big1!.type)).toEqual(["Already BIG MOD 1", false]);
    expect(why({ big1 }, "big1", "suffix", big1!.type)).toBeUndefined(); // its own slot
  });
  it("refuses one excluded by another, whatever the names", () => {
    // Two families of one group: the hybrid defence of a body armour, and a level of all skills beside one kind.
    const all = [...choices.final.prefixes, ...choices.final.suffixes];
    const pairs = all.flatMap((a) => all.filter((b) => a !== b && a.type !== b.type && familiesClash(a.type, b.type, data)).map((b) => [a, b] as const));
    expect(pairs.length).toBeGreaterThan(0);
    for (const [a, b] of pairs) {
      const at = { kind: a.kind as "prefix", type: a.type, tier: 1 };
      expect(slotProblem({ nice3: at }, "final", { kind: b.kind as "prefix", type: b.type, tier: 9 }, goalRules(amulet, data)!)).toMatchObject({ text: "Excluded by {slot}", vars: { slot: "NICE MOD 3" } });
    }
  });
  it("refuses a fourth prefix, and frees the lists as soon as a choice changes", () => {
    const full = { big2, nice3, nice5 };
    expect(why(full, "nice4", "prefix", "IncreasedLife")).toEqual(["Prefixes full: 3 at most", false]);
    expect(why(full, "nice4", "suffix", nice4!.type)).toBeUndefined();
    expect(why(full, "nice3", "prefix", "IncreasedLife")).toBeUndefined(); // in place of one of them
    expect(why({ ...full, nice5: undefined }, "nice4", "prefix", "IncreasedLife")).toBeUndefined();
    expect(why({ ...full, nice3: big1 }, "nice4", "prefix", nice3!.type)).toBeUndefined();
  });
  it("counts two of each on a jewel", () => {
    const jewel = parseItem("Item Class: Jewels\nRarity: Normal\nRuby\n--------\nItem Level: 82")!;
    const [a, b, c] = goalChoices(jewel, data)!.usual.prefixes.filter((f, i, l) => l.slice(0, i).every((x) => !familiesClash(x.type, f.type, data)));
    const at = (f: typeof a) => ({ kind: "prefix" as const, type: f!.type, tier: 1 });
    expect(why({ big1: at(a), big2: at(b) }, "nice3", "prefix", c!.type, jewel)).toEqual(["Prefixes full: 2 at most", false]);
  });
  it("says the item level a modifier needs, and never starts on a tier out of reach", () => {
    const low = { ...amulet, itemLevel: 20 };
    expect(why({}, "big1", "suffix", big1!.type, { ...amulet, itemLevel: 1 })![0]).toMatch(/Needs item level \d+/);
    for (const f of choices.usual.prefixes) {
      const first = firstChoice(f, goalRules(low, data)!), tier = f.allTiers.find((x) => x.tier === first.tier)!;
      expect(tier.level <= 20 || !f.allTiers.some((x) => x.level <= 20)).toBe(true);
    }
  });
  it("counts the item's Fractured modifiers: their place, what they exclude, their tier", () => {
    const item = rare({ ...LIFE(), qualifier: "Fractured" }, MANA());
    expect(why({ big2, nice3 }, "nice5", "prefix", nice5!.type, item)).toEqual(["Prefixes full: the item's Fractured one takes a place", true]);
    expect(why({ big2, nice3 }, "nice5", "prefix", "IncreasedLife", item)).toBeUndefined(); // it is that one
    expect(why({ big2, nice3 }, "nice5", "suffix", nice4!.type, item)).toBeUndefined();
    const lower = rare(mod("suffix", nice4!.type, 3, "Fractured"));
    expect(why({}, "big1", "suffix", nice4!.type, lower, 2)).toEqual(["The item's Fractured one is T3", true]);
    expect(firstChoice(wantedFamily(nice4!, choices)!, goalRules(lower, data)!).tier).toBe(3);
    expect(next(item)).toMatchObject({ state: "restart" });
    expect(next(lower)).toMatchObject({ state: "restart" });
  });
  it("points at the slot of a kept goal the item can't have any more", () => {
    const gloves = { ...parseItem(rareGloves)!, mods: [] };
    const problems = goalProblems(goal, gloves, data);
    expect(problems.find((p) => p.slot === "big2")?.text).toBe("Not on this base");
    expect(problems.every((p) => p.slot)).toBe(true);
    expect(planMethod(gloves, goal, data)).toMatchObject({ state: "stuck" });
  });
  it("takes a modifier that also has a Desecrated-only version as BIG MOD, its tiers numbered without it", () => {
    const mace = parseItem("Item Class: One Hand Maces\nRarity: Normal\nWooden Club\n--------\nItem Level: 82")!;
    const g: MethodGoal = { big1: { kind: "suffix", type: "AdditionalFissureChance", tier: 1 }, big2: { kind: "prefix", type: "LocalPhysicalDamagePercent", tier: 1 } };
    expect(goalProblems(g, mace, data)).toEqual([]);
    const fissure = (name: string, lines: string[]): ParsedItem => ({ ...mace, rarity: "Rare", isAdvancedCopy: true, mods: [{ kind: "suffix", name, tier: 1, tags: [], lines }] });
    expect(planMethod(fissure("of Earthshattering", ["Skills which create Fissures have a 50(40-60)% chance to create an additional Fissure"]), g, data).got.big1).toBe(0);
    expect(planMethod(fissure("of Amanamu", ["Skills which create Fissures have a 20(15-25)% chance to create an additional Fissure"]), g, data).got.big1).toBeUndefined();
  });
  it("random allowed choices never give an impossible goal, on many bases, Fractured or not", () => {
    const random = seeded(4242);
    const one = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
    const names = Object.keys(data.bases).filter((n) => !goalProblems({}, { ...amulet, itemClass: data.bases[n]!.itemClass, baseType: n }, data).some((p) => /Method 1 needs|relics/.test(p.text)));
    const classes = [...new Set(names.map((n) => data.bases[n]!.itemClass))];
    expect(classes.length).toBeGreaterThan(20);
    let checked = 0;
    for (const itemClass of classes) for (let run = 0; run < 4; run++) {
      const base: ParsedItem = { ...amulet, itemClass, baseType: one(names.filter((n) => data.bases[n]!.itemClass === itemClass)), itemLevel: one([12, 45, 68, 82]) };
      const list = goalChoices(base, data)!;
      const usual = [...list.usual.prefixes, ...list.usual.suffixes], final = [...list.final.prefixes, ...list.final.suffixes];
      if (!usual.length) continue;
      const f = one(usual), tier = one(f.allTiers);
      const item: ParsedItem = run % 2 ? { ...base, rarity: "Rare", isAdvancedCopy: true, mods: [{ kind: f.kind as "prefix", name: tier.name, tier: tier.tier, tags: [], lines: tier.text.split("\n"), family: f.type, qualifier: "Fractured" } as SimulatedMod] } : base;
      const rules = goalRules(item, data)!;
      let g: MethodGoal = {};
      for (let i = 0; i < 25; i++) {
        const slot = one([...GOAL_SLOTS]);
        if (random() < 0.2) { const { [slot]: _gone, ...rest } = g; g = rest; }
        else {
          const open = (slot === "final" ? final : usual).map((x) => firstChoice(x, rules)).filter((w) => !slotProblem(g, slot, w, rules));
          if (open.length) {
            const w = one(open);
            const tiers = wantedFamily(w, rules.choices)!.allTiers.map((x) => ({ ...w, tier: x.tier })).filter((x) => !slotProblem(g, slot, x, rules));
            g = { ...g, [slot]: one(tiers) };
          }
        }
        expect(goalProblems(g, item, data).filter((p) => !/Choose BIG MOD/.test(p.text)), `${item.baseType} ${JSON.stringify(g)}`).toEqual([]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2000);
  }, 120_000);
});

describe("an Essence's modifier, copied from the game", () => {
  const ring = (essence: string, qualifier = "Crafted ") => parseItem(`Item Class: Rings
Rarity: Rare
Storm Loop
Prismatic Ring
--------
Item Level: 81
--------
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 14(12-19) to 25(22-32) Physical Damage to Attacks
{ ${qualifier}Suffix Modifier "of the Essence" (Tier: 1) }
${essence}`)!;
  const RARITY = "17(15-18)% increased Rarity of Items found";
  const g: MethodGoal = { big1: { kind: "prefix", type: "PhysicalDamage", tier: 1 }, big2: { kind: "suffix", type: "ItemFoundRarityIncrease", tier: 1 } };
  it("is known by its text and range, tier included", () => {
    const tier = wantedFamily(g.big2!, goalChoices(ring(RARITY), data)!)!.allTiers.find((x) => x.text.startsWith("(15-18)%"))!.tier;
    const at = (n: number): MethodGoal => ({ ...g, big2: { ...g.big2!, tier: n } });
    for (const q of ["Crafted ", "", "Fractured Crafted "]) expect(planMethod(ring(RARITY, q), at(tier), data)).toMatchObject({ state: "done", got: { big2: 1 } });
    if (tier > 1) expect(planMethod(ring(RARITY), at(tier - 1), data).got.big2).toBeUndefined();
  });
  it("is said to be unknown when its text doesn't tell, and never removed as unwanted", () => {
    const plan = planMethod(ring("Something new"), g, data);
    expect(plan.why[0]).toEqual({ text: "LazyPoe2 can't read {n} of the modifiers: check them yourself.", vars: { n: 1 } });
    // Fractured and unknown: neither "start again" nor a plan.
    expect(planMethod(ring("Something new", "Fractured Crafted "), g, data)).toMatchObject({ state: "stuck" });
    // On a side where nothing is missing, it is one more unwanted modifier.
    expect(planMethod(ring("Something new"), { ...g, big2: { kind: "prefix", type: "IncreasedLife", tier: 1 } }, data).why.map((w) => w.text).join()).not.toContain("can't read");
  });
});

describe("before the fracture", () => {
  it("goes from Normal to BIG MOD 1 on a Magic item", () => {
    expect(shape(next(amulet))).toEqual(["guide", 2, "Perfect Orb of Transmutation"]);
    expect(shape(next(magic(LIFE())))).toEqual(["guide", 2, "Perfect Orb of Augmentation"]); // its side is free
    const taken = next(magic(LIFE(), REGEN()));
    expect(shape(taken)).toEqual(["guide", 2, "Orb of Annulment"]);
    expect(taken.others.map((o) => o.omens)).toEqual([["Omen of Dextral Annulment"]]);
    // BIG MOD 2 already there could go with it: said.
    expect(next(magic(wanted("big2"), REGEN())).action!.risk).toEqual({ slots: ["big2"], of: 2, chance: 0.5 });
  });
  it("takes a lower orb when a Perfect one can't give the tiers accepted", () => {
    const low = { ...noFinal, big1: { kind: "prefix", type: "IncreasedLife", tier: 1 }, nice3: undefined } as MethodGoal; // level 60, under 70
    expect(shape(next(amulet, low))).toEqual(["guide", 2, "Greater Orb of Transmutation"]);
  });
  it("then a Regal Orb and fillers up to four, and the Divine Orb is advised before the fracture", () => {
    const regal = next(magic(wanted("big1")));
    expect(shape(regal)).toEqual(["guide", 3, "Perfect Regal Orb"]);
    expect(texts(regal)).toContain(FRACTURE_CHANGE);
    const life: MethodGoal = { ...goal, big1: goal.big2, big2: goal.big1 };
    const rolled = { ...wanted("big2"), lines: ["8(7-10)% increased maximum Life"] };
    expect(next(rare(rolled), life).before).toMatchObject({ method: "Divine Orb", note: { text: expect.stringContaining("isn't at its highest") } });
    expect(next(rare({ ...rolled, lines: ["10(7-10)% increased maximum Life"] }), life).before).toBeUndefined();
    for (const mods of [[], [LIFE()], [LIFE(), REGEN()]]) expect(shape(next(rare(wanted("big1"), ...mods)))).toEqual(["guide", 3, "Perfect Exalted Orb"]);
    // A hidden Desecrated modifier isn't one of the four.
    expect(shape(next(rare(wanted("big1"), LIFE(), MANA(), { kind: "suffix", tags: [], qualifier: "Desecrated", lines: ["Desecrated Suffix"] })))).toEqual(["guide", 3, "Perfect Exalted Orb"]);
    const fracture = next(rare(wanted("big1"), LIFE(), MANA(), REGEN()));
    expect([...shape(fracture), fracture.chance]).toEqual(["guide", 5, "Fracturing Orb", 0.25]);
  });
  it("uses Chaos Orbs on a Rare item without BIG MOD 1, but doesn't risk a wanted modifier while a slot is free", () => {
    expect(shape(next(rare(LIFE(), REGEN())))).toEqual(["guide", 2, "Perfect Chaos Orb"]);
    expect(shape(next(rare(wanted("nice3"), REGEN())))).toEqual(["guide", 2, "Perfect Exalted Orb"]);
  });
  it("doesn't fracture a Desecrated BIG MOD 1", () => {
    expect(shape(next(rare(wanted("big1", "Desecrated"), LIFE(), MANA(), LOW(), REGEN())))).toEqual(["guide", 2, "Orb of Annulment", "Omen of Light"]);
  });
});

describe("once Fractured", () => {
  it("starts again when the fracture missed, or goes on from another wanted modifier", () => {
    expect(next(rare(wanted("big1"), { ...LIFE(), qualifier: "Fractured" }, MANA(), REGEN()))).toMatchObject({ state: "restart", step: 1 });
    // The right family, but too low a tier.
    expect(next(rare(mod("suffix", goal.big1!.type, 2, "Fractured")))).toMatchObject({ state: "restart" });
    const other = next(rare(wanted("nice3", "Fractured"), LIFE(), REGEN()));
    expect(shape(other)).toEqual(["guide", 6, "Orb of Annulment"]);
    expect(other.why[0]).toMatchObject({ vars: { slots: "NICE MOD 3" } });
  });
  it("empties the item, then looks for BIG MOD 2", () => {
    expect(shape(next(rare(BIG1(), LIFE(), MANA(), REGEN())))).toEqual(["guide", 6, "Orb of Annulment"]);
    expect(next(rare(BIG1(), LIFE(), MANA())).action!.risk).toBeUndefined();
    expect(shape(next(rare(BIG1())))).toEqual(["guide", 7, "Perfect Exalted Orb"]);
    const tried = next(rare(BIG1(), LIFE()));
    expect([...shape(tried), tried.others[0]!.method]).toEqual(["guide", 7, "Orb of Annulment", "Perfect Chaos Orb"]);
  });
  it("doesn't empty an item that has another wanted modifier", () => {
    const plan = next(rare(BIG1(), wanted("nice3"), LIFE()));
    expect(shape(plan)).toEqual(["guide", 7, "Perfect Exalted Orb"]);
    expect(texts(plan)).toContain("avoids emptying");
  });
  it("sets the lock on the side of FINAL MOD, and only when there is one", () => {
    expect(shape(next(rare(BIG1(), wanted("big2"))))).toEqual(["guide", 8, "Ancient Collarbone", "Omen of Dextral Necromancy"]);
    expect(shape(next(rare(BIG1(), wanted("big2")), noFinal))).toEqual(["guide", 9, "Perfect Exalted Orb"]);
    expect(next(rare(BIG1(), wanted("big2"), { kind: "suffix", tags: [], qualifier: "Desecrated", lines: ["Desecrated Suffix"] })).why[0]!.text).toContain("isn't revealed yet");
  });
  it("removes a bad lock with Omen of Light, and keeps a good one", () => {
    const light = ["guide", 8, "Orb of Annulment", "Omen of Light"];
    const lock = (m: SimulatedMod) => next(rare(BIG1(), wanted("big2"), m));
    expect(shape(lock(LOCK()))).toEqual(["guide", 9, "Perfect Exalted Orb"]);
    expect(shape(lock(mod("suffix", "FireResistance", 2, "Desecrated")))).toEqual(light);
    expect(texts(lock(mod("suffix", "ItemFoundRarityIncrease", 1, "Desecrated")))).toContain("too low");
    expect(texts(lock(mod("prefix", "IncreasedMana", 1, "Desecrated")))).toContain("isn't on the side");
    expect(texts(lock(mod("suffix", "AllResistances", 3, "Desecrated")))).toContain("keeps {slot} from being added");
    expect(texts(lock(mod("suffix", "GlobalCooldownRecovery", 1, "Desecrated")))).toContain("can't compare the level");
    // NICE MOD 4 from the bone would keep the only place FINAL MOD can come from.
    expect(shape(lock(wanted("nice4", "Desecrated")))).toEqual(light);
  });
});

describe("the NICE MODS", () => {
  const full = (...mods: SimulatedMod[]) => rare(BIG1(), wanted("big2"), LOCK(), ...mods);
  it("fills, then replaces with Whittling when what goes isn't wanted", () => {
    expect(shape(next(full(LOW(), LIFE())))).toEqual(["guide", 9, "Perfect Exalted Orb"]); // a suffix is free
    const plan = next(full(LOW(), wanted("nice3"), wanted("nice4")));
    expect(shape(plan)).toEqual(["guide", 9, "Perfect Chaos Orb", "Omen of Whittling"]);
    expect(plan.action!.risk).toBeUndefined();
    expect(plan.action!.unconfirmed).toBeUndefined();
  });
  it("keeps Whittling to one side when a wanted modifier is the lowest on the other, not confirmed", () => {
    // NICE MOD 4 at level 54 is the lowest; LIFE (60) is the lowest prefix, and in the way.
    const plan = next(full(LIFE(), wanted("nice3"), mod("suffix", "AllResistances", 3)), { ...goal, nice4: { ...goal.nice4!, tier: 3 } });
    expect(shape(plan)).toEqual(["guide", 9, "Perfect Chaos Orb", "Omen of Whittling", "Omen of Sinistral Erasure"]);
    expect(plan.action!.unconfirmed!.text).toContain("Not confirmed");
    expect(texts(plan)).toContain("could remove {slots}");
  });
  it("on a tie with a wanted modifier of the same side, falls back on the Annulment with the best odds", () => {
    // Prefixes: BIG MOD 2 (75), NICE MOD 3 (75) and one more at 75.
    const plan = next(full(wanted("nice3"), mod("prefix", "GlobalPhysicalDamageReductionRatingPercent", 1), wanted("nice4")));
    expect(shape(plan)).toEqual(["guide", 10, "Orb of Annulment", "Omen of Sinistral Annulment"]);
    expect(plan.action!.risk).toMatchObject({ slots: ["big2", "nice3"], of: 3 });
    expect(plan.action!.risk!.chance).toBeCloseTo(2 / 3);
    expect(plan.others.map((o) => [o.method, ...o.omens])).toEqual([["Orb of Annulment"], ["Perfect Chaos Orb", "Omen of Whittling"]]);
    expect(plan.others[1]!.unconfirmed!.text).toContain("isn't confirmed");
  });
});

describe("the end", () => {
  const five = () => [BIG1(), wanted("big2"), wanted("nice3"), wanted("nice4"), wanted("nice5")];
  it("removes the lock, then looks for FINAL MOD with its lord's omen", () => {
    expect(shape(next(rare(...five(), LOCK())))).toEqual(["guide", 11, "Orb of Annulment", "Omen of Light"]);
    expect(next(rare(...five(), LOCK())).action!.risk).toBeUndefined();
    expect(shape(next(rare(...five())))).toEqual(["guide", 11, "Ancient Collarbone", "Omen of Dextral Necromancy", "Omen of the Blackblooded"]);
    const inTheWay = next(rare(...five(), REGEN()));
    expect(shape(inTheWay)).toEqual(["guide", 11, "Orb of Annulment", "Omen of Dextral Annulment"]);
    expect(inTheWay.action!.risk).toEqual({ slots: ["nice4"], of: 2, chance: 0.5 });
  });
  it("says when the goal is reached, with or without a FINAL MOD, Fractured or not", () => {
    expect(next(rare(...five(), wanted("final", "Desecrated")))).toMatchObject({ state: "done", step: 12, others: [] });
    expect(next(rare(...five()), noFinal)).toMatchObject({ state: "done", step: 12 });
    expect(next(rare(...five(), LOCK()), noFinal).others[0]).toMatchObject({ method: "Orb of Annulment", omens: ["Omen of Light"] });
    expect(next(rare(wanted("big1"), wanted("big2")), { big1: goal.big1, big2: goal.big2 }).state).toBe("done");
  });
  it("doesn't fracture an item that only misses FINAL MOD", () => {
    expect(next(rare(...five().map((m) => ({ ...m, qualifier: undefined })))).step).toBe(11);
  });
});

it("reads a copied item already begun, in the game's own words", () => {
  const gloves = parseItem(rareGloves)!;
  const g: MethodGoal = {
    big1: { kind: "prefix", type: "LocalEvasionAndEnergyShield", tier: 2 },
    big2: { kind: "suffix", type: "FireResistance", tier: 5 },
    nice3: { kind: "suffix", type: "IncreasedAttackSpeed", tier: 3 },
  };
  expect(goalProblems(g, gloves, data)).toEqual([]);
  const plan = next(gloves, g);
  expect(plan.got).toEqual({ big1: 1, big2: 3 });
  expect([...shape(plan), plan.chance]).toEqual(["guide", 5, "Fracturing Orb", 1 / 6]);
  expect(plan.before!.method).toBe("Divine Orb"); // 88(80-91)
  // The same item, its BIG MOD 1 Fractured in the game and copied again.
  const again = parseItem(rareGloves.replace('{ Prefix Modifier "Unreal"', '{ Fractured Prefix Modifier "Unreal"'))!;
  expect(next(again, g)).toMatchObject({ step: 9, action: { method: "Perfect Chaos Orb", omens: ["Omen of Whittling"] } });
});
it("tells apart Abyssal modifiers of the same name by their text", () => {
  const of = (type: string) => { const { family: _f, change: _c, ...copied } = mod("suffix", type, 1, "Desecrated"); return copied; };
  expect(next(rare(BIG1(), of("ColdAndChaosDamageResistance"))).got.final).toBe(1);
  expect(next(rare(BIG1(), of("GlobalCooldownRecovery"))).got.final).toBeUndefined();
});

// --- Whole crafts, played with the simulation of Advanced Crafting ---------------------------------

/** Plays an advice; `pick` answers each question. Every advice has to work in the simulation as it is given. */
function play(action: PlanAction, state: CraftState, pick: (stage: CraftStage) => CraftStage): CraftState {
  const method = methods.get(action.method)!;
  const ctx = craftContext(state.item, data, action.omens, state.assumptions);
  let stage = startCraft(method, methodStatus(method, ctx), ctx, state);
  for (let i = 0; i < 10 && stage.type !== "done"; i++) {
    if (stage.type === "blocked") throw new Error(`${action.method}: ${stage.reason}`);
    stage = pick(stage);
  }
  if (stage.type !== "done") throw new Error("never ends");
  return stage.state;
}
/** Random results, a wanted modifier as often as `luck` says. */
function player(g: MethodGoal, luck: number, random: () => number) {
  const one = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
  return (stage: CraftStage): CraftStage => {
    if (stage.type === "mods") return stage.next([one(stage.options.filter((o) => !o.blocked)).index]);
    if (stage.type === "confirm") return stage.next();
    if (stage.type !== "family") throw new Error(stage.type);
    const all = [...stage.prefixes, ...stage.suffixes];
    const hits = all.flatMap((f) => Object.values(g).filter((w) => w.type === f.type && w.kind === f.kind).flatMap((w) => f.tiers.filter((x) => x.tier <= w.tier).map((x) => [f, x] as const)));
    if (hits.length && random() < luck) return stage.next(...one(hits));
    const f = one(all);
    return stage.next(f, one(f.tiers));
  };
}
/** Reproducible: the same crafts at each run. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

it("a lucky craft goes through the chart's steps, from a Normal item to the goal", () => {
  let state = newSession(amulet).start;
  const steps: number[] = [];
  const results: [("prefix" | "suffix"), string, number][] = [
    ["suffix", goal.big1!.type, 1], ["prefix", "IncreasedLife", 1], ["prefix", "IncreasedMana", 1], ["suffix", "LifeRegeneration", 1], // 2, 3
    ["prefix", goal.big2!.type, 1], ["suffix", "FireResistance", 1], // 7, 8
    ["prefix", "SpellDamage", 1], ["prefix", "IncreasedLife", 1], ["suffix", "AllResistances", 1], ["prefix", "GlobalEnergyShieldPercent", 1], // 9
    ["suffix", goal.final!.type, 1], // 11
  ];
  for (let i = 0; i < 40; i++) {
    const plan = next(state.item);
    if (steps[steps.length - 1] !== plan.step) steps.push(plan.step);
    if (plan.state !== "guide") break;
    state = play(plan.action!, state, (stage) => {
      if (stage.type === "mods") {
        const open = stage.options.filter((o) => !o.blocked).map((o) => o.index);
        return stage.next([plan.step === 5 ? plan.got.big1! : open.find((x) => !Object.values(plan.got).includes(x))!]);
      }
      if (stage.type !== "family") throw new Error(stage.type);
      const [kind, type, tier] = results.shift()!;
      const f = (kind === "prefix" ? stage.prefixes : stage.suffixes).find((x) => x.type === type)!;
      return stage.next(f, f.tiers.find((x) => x.tier === tier)!);
    });
  }
  expect(steps).toEqual([2, 3, 5, 6, 7, 8, 9, 11, 12]);
  expect(next(state.item).state).toBe("done");
});

it.each([["an amulet with a Desecrated-only FINAL MOD", goal], ["without FINAL MOD", noFinal], ["with an ordinary FINAL MOD", { ...goal, final: { kind: "suffix", type: "ChaosResistance", tier: 2 } }]] as [string, MethodGoal][])(
  "random crafts always have a next step, lose nothing without a warning, and get there: %s", (_name, g) => {
    let done = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const random = seeded(seed * 7919);
      const pick = player(g, 0.5, random);
      let state = newSession(amulet).start;
      for (let i = 0; i < 120; i++) {
        const plan = next(state.item, g);
        if (plan.state === "restart") { state = newSession(amulet).start; continue; }
        if (plan.state === "done") { done++; break; }
        expect([plan.state, state.item.mods.map((m) => `${m.kind} ${m.name} ${m.qualifier ?? ""}`)]).toEqual(["guide", expect.anything()]);
        const before = state.item.mods;
        const after = play(plan.action!, state, pick);
        for (const slot of Object.keys(plan.got) as GoalSlot[]) {
          const kept = after.item.mods.some((m) => m.name === before[plan.got[slot]!]!.name && m.kind === before[plan.got[slot]!]!.kind);
          if (!kept) expect(plan.action!.risk?.slots).toContain(slot);
        }
        // The other advices can be opened too.
        for (const other of [...plan.others, ...(plan.before ? [plan.before] : [])]) play(other, state, pick);
        state = after;
      }
    }
    expect(done).toBeGreaterThan(8);
  }, 120_000);
