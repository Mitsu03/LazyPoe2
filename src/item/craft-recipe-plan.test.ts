import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import uniqueBody from "./fixtures/unique-body.txt?raw";
import { craftContext, craftMethods, methodStatus, type SimulatedMod } from "./craft-catalogue";
import { goalChoices, wantedFamily } from "./craft-method-goal";
import { planRecipe, type RecipeAction, type RecipePlan } from "./craft-recipe-plan";
import { defaultGoal, keepRecipe, RECIPE_CREDIT, RECIPE_IDS, recipeBlocked, recipeFor, recipeOf, recipeProblems, recipeWarnings, type RecipeGoal, type RecipeId } from "./craft-recipes";
import { newSession, startCraft, type CraftStage, type CraftState } from "./craft-simulation";
import { parseItem, type ParsedItem } from "./parser";
import type { AffixKind, ModData } from "./possible-mods";

const data = modData as unknown as ModData;
const methods = new Map(craftMethods(data).map((m) => [m.name, m]));
const base = (label: string, name: string, level = 82) => parseItem(`Item Class: ${label}\nRarity: Normal\n${name}\n--------\nItem Level: ${level}`)!;
const BASES: Record<RecipeId, ParsedItem> = {
  ring: base("Rings", "Prismatic Ring"),
  helmet: base("Helmets", "Ancestral Tiara"),
  body: base("Body Armours", "Warlord Cuirass"),
};
const goals = Object.fromEntries(RECIPE_IDS.map((id) => [id, defaultGoal(id, BASES[id], data)])) as Record<RecipeId, RecipeGoal>;

type Short = [AffixKind, string, number?, string?];
function mod(id: RecipeId, [kind, type, tier = 1, qualifier]: Short): SimulatedMod {
  const found = wantedFamily({ kind, type }, goalChoices(BASES[id], data)!)!.allTiers.find((x) => x.tier === tier)!;
  return { kind, name: found.name, tier, tags: [], lines: found.text.split("\n"), family: type, qualifier };
}
const item = (id: RecipeId, rarity: string, ...mods: Short[]): ParsedItem => ({ ...BASES[id], rarity, isAdvancedCopy: true, mods: mods.map((m) => mod(id, m)) });
const HIDDEN: SimulatedMod = { kind: "prefix", tags: [], qualifier: "Desecrated", lines: ["Desecrated Prefix"] };
const plus = (x: ParsedItem, ...mods: SimulatedMod[]): ParsedItem => ({ ...x, mods: [...x.mods, ...mods] });
const next = (x: ParsedItem, id: RecipeId) => planRecipe(x, goals[id], data);
const name = (a: RecipeAction) => [a.method, ...a.omens.map((o) => o.replace("Omen of ", "")), ...(a.reveal ? ["reveal"] : [])].join(" + ");
const shape = (p: RecipePlan) => [p.state, p.step, p.action && name(p.action)];
const texts = (p: RecipePlan) => p.why.map((x) => x.text).join(" ");

const PHYS: Short = ["prefix", "PhysicalDamage"], LIFE: Short = ["prefix", "IncreasedLife"], FIRE: Short = ["prefix", "FireDamage"];
const RES: Short = ["suffix", "FireResistance"], ALLRES: Short = ["suffix", "AllResistances"], RARITY: Short = ["suffix", "ItemFoundRarityIncrease"];
const MANA: Short = ["prefix", "IncreasedMana"], ACC: Short = ["prefix", "IncreasedAccuracy"], INT: Short = ["suffix", "Intelligence"], REGEN: Short = ["suffix", "LifeRegeneration"];
const FLAT_ES: Short = ["prefix", "LocalEnergyShield"], ES: Short = ["prefix", "LocalEnergyShieldPercent"];
const ARMOUR: Short = ["prefix", "LocalPhysicalDamageReductionRatingPercent"], FLAT_ARMOUR: Short = ["prefix", "LocalPhysicalDamageReductionRating"], HYBRID: Short = ["prefix", "LocalIncreasedArmourAndBase"], APPLIES: Short = ["suffix", "ArmourAppliesToElementalDamage"];
const THORNS: Short = ["prefix", "ThornsPhysicalDamage"];
const COLD: Short = ["suffix", "ColdResistance"], LIGHTNING: Short = ["suffix", "LightningResistance"];
const fractured = ([kind, type, tier]: Short): Short => [kind, type, tier, "Fractured"];

describe("which item a recipe suits", () => {
  it("by its base alone", () => {
    const of = (label: string, name: string) => recipeFor(base(label, name), data);
    expect(["Prismatic Ring", "Gold Ring", "Sapphire Ring", "Ruby Ring", "Topaz Ring"].map((r) => of("Rings", r))).toEqual(Array(5).fill("ring"));
    expect([of("Helmets", "Ancestral Tiara"), of("Body Armours", "Warlord Cuirass"), of("Body Armours", "Slipstrike Vest"), of("Body Armours", "Corsair Coat")]).toEqual(["helmet", "body", "body", "body"]);
    // Two defences, another defence, another class.
    const hybrid = Object.entries(data.bases).find(([, b]) => b.itemClass === "Body Armour" && b.props.armour && b.props.evasion)![0];
    const robe = Object.entries(data.bases).find(([, b]) => b.itemClass === "Body Armour" && b.props.energyShield && !b.props.armour && !b.props.evasion)![0];
    expect([of("Body Armours", hybrid), of("Body Armours", robe), of("Amulets", "Gold Amulet"), recipeFor(parseItem(rareGloves)!, data)]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it("says why an item can't be guided", () => {
    const why = (x: ParsedItem) => recipeBlocked(x, data)?.text;
    expect(why(parseItem(rareGloves)!)).toMatch(/No recipe suits/);
    expect(why({ ...BASES.ring, corrupted: true })).toMatch(/Corrupted/);
    expect(why({ ...BASES.ring, mirrored: true })).toMatch(/Mirrored/);
    expect(why({ ...BASES.ring, rarity: "Unique", isAdvancedCopy: true })).toMatch(/Normal, Magic or Rare/);
    expect(why(parseItem(uniqueBody)!)).toBeTruthy();
    expect(planRecipe(BASES.ring, goals.body, data)).toMatchObject({ state: "stuck", why: [{ text: expect.stringContaining("isn't for this item") }] });
  });
  it("proposes only what the base can have, and refuses a goal without the heart of the recipe", () => {
    for (const id of RECIPE_IDS) expect(recipeProblems(goals[id], BASES[id], data)).toEqual([]);
    const types = (g: RecipeGoal) => g.wanted.map((w) => w.type);
    expect(types(goals.body)).not.toContain("LocalEvasionRating");
    expect(types(defaultGoal("body", base("Body Armours", "Slipstrike Vest"), data))).toEqual(expect.arrayContaining(["LocalEvasionRating", "EvasionAppliesToDeflection"]));
    expect(types(goals.body)).not.toContain("ItemFoundRarityIncrease");
    const without = (id: RecipeId, re: RegExp) => recipeProblems({ ...goals[id], wanted: goals[id].wanted.filter((w) => !re.test(w.type)) }, BASES[id], data).map((p) => p.text).join();
    expect(without("ring", /Damage$|Life/)).toMatch(/Tick at least one flat damage/);
    expect(without("helmet", /EnergyShield/)).toMatch(/Tick at least one Energy Shield/);
    expect(without("body", /Applies/)).toMatch(/Tick the suffix/);
  });
  it("keeps to the item's level", () => {
    const low = base("Body Armours", "Warlord Cuirass", 80);
    const strict: RecipeGoal = { recipe: "body", wanted: goals.body.wanted.map((w) => ({ ...w, tier: 1 })) };
    expect(recipeProblems(strict, low, data)[0]).toMatchObject({ vars: { n: 5 } }); // 4 resistances and the Armour suffix
    expect(recipeWarnings(goals.body, low, data)[0]!.vars).toEqual({ level: 80, n: 5, need: 82 });
    expect(recipeProblems(defaultGoal("body", low, data), low, data)).toEqual([]);
  });
  it("follows the next copy, and names no author until one is given", () => {
    const x = item("ring", "Magic", PHYS);
    keepRecipe(x, goals.ring, data);
    expect(recipeOf(x, data)).toEqual({ goal: goals.ring, carried: false });
    expect(recipeOf(item("ring", "Rare", PHYS), data)).toMatchObject({ carried: true });
    keepRecipe(x, undefined, data);
    expect(recipeOf(x, data)).toBeUndefined();
    expect(!RECIPE_CREDIT.url || /^https:\/\/(www\.|old\.)?reddit\.com\//.test(RECIPE_CREDIT.url)).toBe(true);
  });
});

describe("the Magic base", () => {
  it("is looked for, a good modifier never at risk in the first advice", () => {
    for (const id of RECIPE_IDS) expect(shape(next(BASES[id], id))[1]).toBe(1);
    expect(shape(next(BASES.ring, "ring"))[2]).toMatch(/Orb of Transmutation$/);
    expect(shape(next(item("ring", "Magic", PHYS), "ring"))[2]).toMatch(/Orb of Augmentation$/);
    const wrong = next(item("ring", "Magic", PHYS, REGEN), "ring");
    expect(shape(wrong)).toEqual(["guide", 1, "Orb of Annulment + Dextral Annulment"]);
    expect(wrong.action!.risk).toBeUndefined();
    expect(wrong.others[0]!.risk).toEqual({ slots: [0], of: 2, chance: 0.5 });
    expect(shape(next(item("ring", "Magic", MANA), "ring"))).toEqual(["guide", 1, "Orb of Annulment"]);
    // Life is accepted, but the ring begins with flat damage; the body armour with its own suffix.
    expect(shape(next(item("ring", "Magic", LIFE, RES), "ring"))[2]).toBe("Orb of Annulment + Sinistral Annulment");
    expect(shape(next(item("body", "Magic", ARMOUR, RES), "body"))[2]).toBe("Orb of Annulment + Dextral Annulment");
    expect(next(item("ring", "Magic", fractured(MANA)), "ring").state).toBe("restart");
  });
  it("takes Rarity from the Essence, a resistance when Rarity is there or can't be", () => {
    const essence = (id: RecipeId, ...mods: Short[]) => shape(next(item(id, "Magic", ...mods), id));
    expect(essence("ring", PHYS, RES)).toEqual(["guide", 2, "Greater Essence of Opulence"]);
    expect(essence("helmet", ES, RES)).toEqual(["guide", 2, "Greater Essence of Opulence"]);
    expect(essence("ring", PHYS, RARITY)[2]).toBe("Greater Essence of Insulation");
    expect(essence("ring", PHYS, ["suffix", "FireResistance"])[2]).toBe("Greater Essence of Opulence");
    expect(essence("body", ARMOUR, APPLIES)[2]).toBe("Greater Essence of Insulation");
    // No Essence reaches T1: a Regal Orb.
    const strict: RecipeGoal = { recipe: "body", wanted: goals.body.wanted.map((w) => ({ ...w, tier: 1 })) };
    expect(shape(planRecipe(item("body", "Magic", ARMOUR, APPLIES), strict, data))[2]).toMatch(/Regal Orb$/);
  });
});

describe("the ring", () => {
  const ring = (...mods: Short[]) => item("ring", "Rare", ...mods);
  const quality = (x: ParsedItem, type: string, n = 20): ParsedItem => ({ ...x, quality: n, qualityType: type });
  it("looks for Life with its catalyst, and can do without", () => {
    const plan = next(ring(PHYS, RES, RARITY), "ring");
    expect(shape(plan)).toEqual(["guide", 3, "Flesh Catalyst"]);
    expect(plan.others.map(name)).toEqual(["Greater Exalted Orb + Sinistral Exaltation"]);
    expect(shape(next(quality(ring(PHYS, RES, RARITY), "Life Modifiers", 12), "ring"))[2]).toBe("Flesh Catalyst");
    const spend = next(quality(ring(PHYS, RES, RARITY), "Life Modifiers"), "ring");
    expect(shape(spend)).toEqual(["guide", 3, "Greater Exalted Orb + Catalysing Exaltation + Sinistral Exaltation"]);
    expect(texts(spend)).toContain("isn't established");
    // The Perfect orb is an option, and says what it can't give (Rarity, at level 47).
    expect(spend.others[0]).toMatchObject({ method: "Perfect Exalted Orb", note: { vars: { min: 50, n: 1 } } });
  });
  it("4a, Life hit: fire, one side at a time; both at once is only an unconfirmed option", () => {
    const x = ring(PHYS, LIFE, RES, RARITY);
    expect(shape(next(quality(x, "Life Modifiers", 5), "ring"))).toEqual(["guide", 4, "Xoph's Catalyst"]);
    const spend = next(quality(x, "Fire Modifiers"), "ring");
    expect(shape(spend)).toEqual(["guide", 4, "Greater Exalted Orb + Catalysing Exaltation + Sinistral Exaltation"]);
    expect(spend.action!.unconfirmed).toBeUndefined();
    const both = spend.others.find((o) => o.omens.includes("Omen of Greater Exaltation"))!;
    expect(both.unconfirmed!.text).toContain("Not confirmed");
  });
  it("4b, another prefix: again", () => {
    expect(shape(next(ring(PHYS, FIRE, RES, RARITY), "ring"))).toEqual(["guide", 3, "Flesh Catalyst"]);
    expect(shape(next(ring(PHYS, ACC, RES, RARITY), "ring"))).toEqual(["guide", 3, "Flesh Catalyst"]);
  });
  it("5, a free suffix: a catalyst that isn't cold, or a bone", () => {
    const plan = next(ring(PHYS, LIFE, FIRE, COLD, RARITY), "ring");
    expect(shape(plan)).toEqual(["guide", 5, "Xoph's Catalyst"]);
    expect(plan.others.map(name)).toContain("Preserved Collarbone + Dextral Necromancy");
    expect(shape(next(ring(PHYS, LIFE, FIRE, RES, RARITY), "ring"))[2]).toBe("Esh's Catalyst");
    expect(shape(next(ring(PHYS, LIFE, FIRE, RES, LIGHTNING), "ring"))[2]).toBe("Greater Exalted Orb"); // only cold is left
    expect(shape(next(plus(ring(PHYS, LIFE, FIRE, RES, RARITY), { ...HIDDEN, kind: "suffix", lines: ["Desecrated Suffix"] }), "ring"))).toEqual(["guide", 5, "Preserved Collarbone + reveal"]);
  });
  it("6, one pass for every bad modifier, then it is over", () => {
    const plan = next(ring(PHYS, LIFE, MANA, RES, RARITY, REGEN), "ring");
    expect(shape(plan)).toEqual(["guide", 6, "Auric Gold"]);
    expect([plan.marks, plan.action!.count, plan.others.map(name)]).toEqual([[2, 5], 2, ["Eternal Gold", "Vermilion Gold"]]);
    expect(texts(plan)).toMatch(/your choice.*can't be marked again/);
    const after = next(ring(PHYS, LIFE, fractured(MANA), RES, RARITY, fractured(ALLRES)), "ring");
    expect(after).toMatchObject({ state: "done", step: 7 });
    expect(texts(after)).toContain("aren't ones you asked for");
  });
  it("7, the catalyst that helps the most, then the end", () => {
    const plan = next(ring(PHYS, LIFE, FIRE, RES, RARITY, ALLRES), "ring");
    expect(plan).toMatchObject({ state: "done", step: 7, got: [0, 1, 2, 3, 4, 5] });
    expect(plan.others[0]).toMatchObject({ method: "Xoph's Catalyst", note: { vars: { n: 2 } } });
  });
  it("lost: nothing it is built around, and nothing left to change", () => {
    expect(next(ring(fractured(MANA), fractured(ACC), fractured(["prefix", "EvasionRating"]), RES, RARITY, ALLRES), "ring")).toMatchObject({ state: "restart" });
    expect(texts(next(ring(MANA, ACC, ["prefix", "EvasionRating"], RES, RARITY, ALLRES), "ring"))).toContain("last chance");
  });
});

describe("the helmet", () => {
  const helmet = (...mods: Short[]) => item("helmet", "Rare", ...mods);
  it("3 and 4: a bone on the prefixes only, then one orb for both sides", () => {
    const bone = next(helmet(ES, RES, RARITY), "helmet");
    expect(shape(bone)).toEqual(["guide", 3, "Preserved Rib + Sinistral Necromancy"]);
    expect(bone.others.map(name)).toEqual(["Ancient Rib + Sinistral Necromancy"]);
    const orb = next(plus(helmet(ES, RES, RARITY), HIDDEN), "helmet");
    expect(shape(orb)).toEqual(["guide", 4, "Greater Exalted Orb + Greater Exaltation"]);
    expect(orb.hidden).toEqual([3]);
    expect(orb.others.map(name)).toEqual(["Perfect Exalted Orb + Greater Exaltation", "Preserved Rib + reveal"]);
  });
  it("5: the reveal, Echoes as an option, and no mark before it", () => {
    const good = next(plus(helmet(ES, ["prefix", "ItemFoundRarityIncreasePrefix"], RES, RARITY, COLD), HIDDEN), "helmet");
    expect(shape(good)).toEqual(["guide", 5, "Preserved Rib + reveal"]);
    expect(good.others[0]).toMatchObject({ omens: ["Omen of Abyssal Echoes"], note: { text: expect.stringContaining("worth the most") } });
    const poor = next(plus(helmet(ES, MANA, RES, RARITY, INT), HIDDEN), "helmet");
    expect(shape(poor)).toEqual(["guide", 5, "Preserved Rib + reveal"]);
    expect(poor.others[0]!.note!.text).toContain("weigh the price");
    expect(texts(poor)).toContain("isn't confirmed");
    const marks = next(helmet(ES, MANA, ["prefix", "LocalEnergyShield", 1, "Desecrated"], RES, RARITY, INT), "helmet");
    expect([shape(marks), marks.marks]).toEqual([["guide", 5, "Incurable Hide"], [1, 5]]);
  });
  it("a bad revealed modifier can also go with Omen of Light", () => {
    const plan = next(helmet(ES, FLAT_ES, ["prefix", "IncreasedMana", 1, "Desecrated"], RES, RARITY, COLD), "helmet");
    const light = plan.others.find((o) => o.omens.includes("Omen of Light"))!;
    expect([light.method, light.risk]).toEqual(["Orb of Annulment", undefined]);
  });
  it("6: quality, rune, and the Infuser last", () => {
    const full = helmet(ES, FLAT_ES, ["prefix", "ItemFoundRarityIncreasePrefix"], RES, RARITY, COLD);
    expect(next({ ...full, augmentSockets: 1 }, "helmet").others.map(name)).toEqual(["Armourer's Scrap", "Iron Rune"]);
    const last = next({ ...full, quality: 20 }, "helmet");
    expect(last).toMatchObject({ state: "done", step: 6 });
    expect(last.others[0]).toMatchObject({ method: "Vaal Armourer's Infuser", note: { text: expect.stringContaining("Corrupt") } });
  });
});

describe("the body armour", () => {
  const body = (...mods: Short[]) => item("body", "Rare", ...mods);
  it("bone, reveal at once, orb, one pass, end", () => {
    expect(shape(next(body(ARMOUR, APPLIES, RES), "body"))).toEqual(["guide", 3, "Ancient Rib + Sinistral Necromancy"]);
    const reveal = next(plus(body(ARMOUR, APPLIES, RES), HIDDEN), "body");
    expect([shape(reveal), reveal.others.map(name)]).toEqual([["guide", 3, "Preserved Rib + reveal"], ["Preserved Rib + Abyssal Echoes + reveal"]]);
    const flat: Short = ["prefix", "LocalPhysicalDamageReductionRating", 1, "Desecrated"];
    expect(shape(next(body(ARMOUR, flat, APPLIES, RES), "body"))).toEqual(["guide", 4, "Greater Exalted Orb + Greater Exaltation"]);
    const marks = next(body(ARMOUR, flat, THORNS, APPLIES, RES, REGEN), "body");
    expect([shape(marks), marks.marks]).toEqual([["guide", 5, "Incurable Hide"], [2, 5]]);
    expect(next(body(ARMOUR, flat, HYBRID, APPLIES, RES, COLD), "body")).toMatchObject({ state: "done", step: 6 });
  });
  it("is lost without the suffix it is built around", () => {
    expect(next(body(ARMOUR, FLAT_ARMOUR, HYBRID, fractured(REGEN), RES, COLD), "body").state).toBe("restart");
  });
});

it("doesn't spend anything on an item whose Fractured modifier shuts out the heart of the recipe", () => {
  // Too low a tier of the one suffix the body armour is built around: nothing can bring a better one.
  expect(next(item("body", "Rare", ARMOUR, ["suffix", "ArmourAppliesToElementalDamage", 5, "Fractured"]), "body")).toMatchObject({ state: "restart" });
  expect(next(item("body", "Rare", ARMOUR, fractured(APPLIES)), "body").state).toBe("guide");
  expect(next(item("body", "Rare", ARMOUR, fractured(RES)), "body").state).toBe("guide");
});

it("keeps an orb off a side where nothing is wanted, and stops when all that was asked for is there", () => {
  const few: RecipeGoal = { recipe: "helmet", wanted: goals.helmet.wanted.filter((w) => ["LocalEnergyShield", "LocalEnergyShieldPercent", "FireResistance"].includes(w.type)) };
  expect(shape(planRecipe(item("helmet", "Rare", ES, ["prefix", "LocalEnergyShield"], RES), few, data))).toEqual(["done", 6, undefined]);
  expect(shape(planRecipe(item("helmet", "Rare", ES, FLAT_ES), few, data))[2]).toBe("Greater Exalted Orb + Dextral Exaltation");
});

it("reads a ring copied from the game, its Essence modifier included", () => {
  const ring = parseItem(`Item Class: Rings
Rarity: Rare
Storm Loop
Prismatic Ring
--------
Quality (Life Modifiers): +20% (augmented)
--------
Requires: Level 60
--------
Item Level: 81
--------
{ Implicit Modifier — Elemental, Fire, Cold, Lightning, Resistance }
+8(7-10)% to all Elemental Resistances
--------
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 14(12-19) to 25(22-32) Physical Damage to Attacks
{ Suffix Modifier "of Tzteosh" (Tier: 2) — Elemental, Fire, Resistance }
+38(36-40)% to Fire Resistance
{ Crafted Suffix Modifier "of the Essence" (Tier: 1) }
17(15-18)% increased Rarity of Items found`)!;
  const goal = defaultGoal("ring", ring, data);
  const plan = planRecipe(ring, goal, data);
  const [first, ...others] = ring.mods.flatMap((m, i) => (m.kind === "prefix" || m.kind === "suffix" ? [i] : []));
  expect(plan.got).toContain(first);
  expect(plan.got).toContain(others[1]);
  expect(shape(plan)).toEqual(["guide", 3, "Greater Exalted Orb + Catalysing Exaltation + Sinistral Exaltation"]);
  // Unknown to the data: never said to be bad, never marked.
  const odd = { ...ring, mods: ring.mods.map((m, i) => (i === others[1] ? { ...m, lines: ["Something new"] } : m)) };
  expect(planRecipe(odd, goal, data)).toMatchObject({ unread: [others[1]] });
});

// --- Whole crafts, played with the simulation of Advanced Crafting ---------------------------------

/** Plays an advice: it has to work in the simulation as it is given. */
function play(action: RecipeAction, state: CraftState, pick: (stage: CraftStage) => CraftStage): CraftState {
  const method = methods.get(action.method)!;
  const ctx = craftContext(state.item, data, action.omens, state.assumptions);
  let stage = startCraft(method, methodStatus(method, ctx), ctx, state);
  for (let i = 0; i < 12 && stage.type !== "done"; i++) {
    if (stage.type === "blocked") throw new Error(`${name(action)}: ${stage.reason}`);
    stage = pick(stage);
  }
  if (stage.type !== "done") throw new Error("never ends");
  return stage.state;
}
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Random results, an accepted modifier as often as `luck` says; the marks are the plan's. */
function player(goal: RecipeGoal, luck: number, random: () => number, marks?: number[]) {
  const one = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
  return (stage: CraftStage): CraftStage => {
    if (stage.type === "mods") {
      const open = stage.options.filter((o) => !o.blocked).map((o) => o.index);
      if (stage.multiple) expect(open).toEqual(expect.arrayContaining(marks!));
      return stage.next(stage.multiple ? marks! : [one(open)]);
    }
    if (stage.type === "confirm") return stage.next();
    if (stage.type === "number") return stage.next(stage.max, false);
    if (stage.type !== "family") throw new Error(stage.type);
    const all = [...stage.prefixes, ...stage.suffixes];
    const hits = all.flatMap((f) => goal.wanted.filter((w) => w.type === f.type && w.kind === f.kind).flatMap((w) => f.tiers.filter((x) => x.tier <= w.tier).map((x) => [f, x] as const)));
    if (hits.length && random() < luck) return stage.next(...one(hits));
    const f = one(all);
    return stage.next(f, one(f.tiers));
  };
}

it.each([["ring", [1, 2, 3, 4, 5, 7]], ["helmet", [1, 2, 3, 4, 6]], ["body", [1, 2, 3, 4, 6]]] as [RecipeId, number[]][])("a lucky %s goes through the recipe, from a Normal item to the end", (id, expected) => {
  const goal = goals[id];
  // The heart of the recipe comes first, so that the base is the one it begins with.
  const pick = (stage: CraftStage): CraftStage => {
    if (stage.type !== "family") return player(goal, 1, () => 0)(stage);
    const order = { ring: ["PhysicalDamage", "IncreasedLife", "FireDamage"], helmet: ["LocalEnergyShieldPercent", "LocalEnergyShield"], body: ["LocalPhysicalDamageReductionRatingPercent", "ArmourAppliesToElementalDamage"] }[id];
    const all = [...stage.prefixes, ...stage.suffixes];
    const f = [...order, ...goal.wanted.map((w) => w.type)].flatMap((type) => all.find((x) => x.type === type) ?? [])[0]!;
    return stage.next(f, f.tiers[0]!);
  };
  let state = newSession(BASES[id]).start;
  const steps: number[] = [];
  for (let i = 0; i < 25; i++) {
    const plan = next(state.item, id);
    if (steps[steps.length - 1] !== plan.step) steps.push(plan.step);
    if (plan.state !== "guide") break;
    state = play(plan.action!, state, pick);
  }
  const end = next(state.item, id);
  expect([steps, end.state, end.got.length]).toEqual([expected, "done", 6]);
});

it("a helmet copied with its modifier still hidden: the orb, the reveal, then the end", () => {
  let state = newSession(plus(item("helmet", "Rare", ES, RES, RARITY), HIDDEN)).start;
  const steps: number[] = [];
  for (let i = 0; i < 5; i++) {
    const plan = next(state.item, "helmet");
    steps.push(plan.step);
    if (plan.state !== "guide") break;
    state = play(plan.action!, state, player(goals.helmet, 1, () => 0));
  }
  expect(steps).toEqual([4, 5, 6]);
});

it.each(RECIPE_IDS)("random %s crafts always have a usable next step, lose nothing accepted without a warning, and end", (id) => {
  const goal = goals[id];
  const ends = { done: 0, restart: 0 };
  for (let seed = 1; seed <= 25; seed++) {
    const random = seeded(seed * 7919);
    let state = newSession(BASES[id]).start;
    let ended = false;
    for (let i = 0; i < 400 && !ended; i++) {
      const plan = next(state.item, id);
      const pick = player(goal, seed % 3 ? 0.4 : 0.1, random, plan.marks);
      const options = plan.others.filter((o) => o.method !== "Iron Rune");
      const after = plan.action && play(plan.action, state, pick);
      // Every other advice can be opened too, and any may be followed.
      const played = options.map((o) => [o, play(o, state, pick)] as const);
      if (plan.state === "done" || plan.state === "restart") { ends[plan.state]++; ended = true; break; }
      expect([plan.state, state.item.mods.map((m) => `${m.kind} ${m.name} ${m.qualifier ?? ""}`)]).toEqual(["guide", expect.anything()]);
      const [action, result] = played.length && random() < 0.25 ? played[Math.floor(random() * played.length)]! : [plan.action!, after!];
      for (const index of plan.got) {
        const kept = result.item.mods.some((m) => m.kind === state.item.mods[index]!.kind && m.lines.join() === state.item.mods[index]!.lines.join());
        if (!kept) expect(action.risk?.slots).toContain(index);
      }
      state = result;
    }
    expect(ended).toBe(true);
  }
  expect(ends.done).toBeGreaterThan(8);
}, 120_000);
