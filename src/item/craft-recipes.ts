// The guided recipes of Advanced Crafting (experimental): ring, Energy Shield helmet, body armour.
// What each one is for, the modifiers accepted, and why an item doesn't suit it. The next thing to
// do is in craft-recipe-plan.ts. Which modifiers and tiers exist comes from the game data.

import { acceptedTiers, goalChoices, goalMemory, itemBlocked, said, tierInReach, wantedFamily, type Said, type WantedMod } from "./craft-method-goal";
import type { ParsedItem } from "./parser";
import { findBaseName, type AffixKind, type ModData, type ModFamily } from "./possible-mods";

/** Marks the texts shown through t(): i18n-sources.test.ts reads them. */
const say = (text: string) => text;

/** Whose post the recipes come from. Only what is known is shown: fill both in here, nowhere else. */
export const RECIPE_CREDIT: { author?: string; url?: string } = {};

export const RECIPE_IDS = ["ring", "helmet", "body"] as const;
export type RecipeId = (typeof RECIPE_IDS)[number];

export interface Recipe {
  name: string;
  /** The items it suits. */
  needs: string;
  /** Number of its last step: the finishing touches. */
  steps: number;
  /** Modifiers proposed (families of the game data): those this base can't have are left out. */
  prefixes: string[];
  suffixes: string[];
  /** The Magic item to begin with has one of each; a side without a list takes any accepted modifier. */
  start: { prefix: string[]; suffix?: string[] };
  /** The item isn't worth finishing without one of each. */
  core: string[][];
  bone: "Preserved" | "Ancient";
}

const RESISTANCES = ["FireResistance", "ColdResistance", "LightningResistance", "ChaosResistance"];
/** Only a bone gives these. */
const BONE_RESISTANCES = ["FireAndChaosDamageResistance", "ColdAndChaosDamageResistance", "LightningAndChaosDamageResistance"];
const FLAT_DAMAGE = ["PhysicalDamage", "FireDamage", "ColdDamage", "LightningDamage"];
const ES = ["LocalEnergyShield", "LocalEnergyShieldPercent"];
const PERCENT_DEFENCE = ["LocalPhysicalDamageReductionRatingPercent", "LocalEvasionRatingIncreasePercent"];
const DEFENCE = [...PERCENT_DEFENCE, "LocalPhysicalDamageReductionRating", "LocalEvasionRating", "LocalIncreasedArmourAndBase", "LocalIncreasedEvasionAndBase"];
/** What makes the item's own Armour or Evasion worth more. */
const BASE_SUFFIX = ["ArmourAppliesToElementalDamage", "EvasionAppliesToDeflection"];

export const RECIPES: Record<RecipeId, Recipe> = {
  ring: {
    name: say("Ring"), needs: say("any ring"), steps: 7, bone: "Preserved",
    prefixes: [...FLAT_DAMAGE, "IncreasedLife", "ItemFoundRarityIncreasePrefix", "FireDamagePercentage"],
    suffixes: ["AllResistances", ...RESISTANCES, "ItemFoundRarityIncrease", "Strength", "Dexterity", ...BONE_RESISTANCES],
    start: { prefix: FLAT_DAMAGE },
    core: [[...FLAT_DAMAGE, "IncreasedLife"]],
  },
  helmet: {
    name: say("Energy Shield helmet"), needs: say("a helmet with Energy Shield only"), steps: 6, bone: "Preserved",
    prefixes: [...ES, "ItemFoundRarityIncreasePrefix"],
    suffixes: [...RESISTANCES, "ItemFoundRarityIncrease", "GlobalIncreaseMinionSpellSkillGemLevel", "CriticalStrikeChance", ...BONE_RESISTANCES],
    start: { prefix: ES },
    core: [ES],
  },
  body: {
    name: say("Armour or evasion body armour"), needs: say("a body armour with Armour only, or Evasion only"), steps: 6, bone: "Ancient",
    prefixes: [...DEFENCE, "IncreasedLife"],
    suffixes: [...BASE_SUFFIX, ...RESISTANCES, ...BONE_RESISTANCES],
    start: { prefix: PERCENT_DEFENCE, suffix: BASE_SUFFIX },
    core: [BASE_SUFFIX, DEFENCE],
  },
};

/** The recipe made for this item, by its base alone. */
export function recipeFor(item: ParsedItem, data: ModData): RecipeId | undefined {
  const base = data.bases[findBaseName(item, data) ?? ""];
  if (!base) return undefined;
  const defences = (["armour", "evasion", "energyShield"] as const).filter((k) => base.props[k]).join();
  if (base.itemClass === "Ring") return "ring";
  if (base.itemClass === "Helmet" && defences === "energyShield") return "helmet";
  if (base.itemClass === "Body Armour" && (defences === "armour" || defences === "evasion")) return "body";
  return undefined;
}
/** Why no recipe can guide this item. */
export function recipeBlocked(item: ParsedItem, data: ModData): Said | undefined {
  const blocked = itemBlocked(item, data);
  if (blocked) return blocked;
  if (!recipeFor(item, data)) return said(say("No recipe suits this item: they are for rings, helmets with Energy Shield only, and body armours with Armour only or Evasion only."));
  if (!["Normal", "Magic", "Rare"].includes(item.rarity)) return said(say("The recipes need a Normal, Magic or Rare item."));
  return undefined;
}

export interface RecipeGoal {
  recipe: RecipeId;
  /** The modifiers accepted, each with its worst tier. */
  wanted: WantedMod[];
}

/** A modifier accepted, at the worst tier proposed: T3, less when it has few, and one this item can have. */
export function acceptedMod(family: ModFamily, item: ParsedItem): WantedMod {
  const reach = family.allTiers.find((x) => tierInReach(family, x, item))?.tier ?? 1;
  return { kind: family.kind as AffixKind, type: family.type, tier: Math.max(reach, Math.min(3, Math.ceil(family.allTiers.length / 2))) };
}
/** The families a recipe proposes on this base, in its order. */
export function recipeFamilies(id: RecipeId, item: ParsedItem, data: ModData): ModFamily[] {
  const choices = goalChoices(item, data);
  if (!choices) return [];
  const { prefixes, suffixes } = RECIPES[id];
  return [...prefixes.map((type) => ({ kind: "prefix" as const, type })), ...suffixes.map((type) => ({ kind: "suffix" as const, type }))]
    .flatMap((w) => wantedFamily(w, choices) ?? []);
}
export const defaultGoal = (id: RecipeId, item: ParsedItem, data: ModData): RecipeGoal => ({ recipe: id, wanted: recipeFamilies(id, item, data).map((f) => acceptedMod(f, item)) });

/** Why a goal can't be followed on this item: none, it can be tried. */
export function recipeProblems(goal: RecipeGoal, item: ParsedItem, data: ModData): Said[] {
  const blocked = recipeBlocked(item, data);
  if (blocked) return [blocked];
  if (recipeFor(item, data) !== goal.recipe) return [said(say("This recipe isn't for this item."))];
  const choices = goalChoices(item, data)!;
  const problems: Said[] = [];
  const reachable = goal.wanted.filter((w) => {
    const family = wantedFamily(w, choices);
    return family && acceptedTiers(w, family, item).length;
  });
  const out = goal.wanted.length - reachable.length;
  if (out) problems.push(said(say("Modifiers ticked that this item can't have at the tiers accepted: {n}. Accept lower tiers, or untick them."), { n: out }));
  if (!RECIPES[goal.recipe].core.every((group) => reachable.some((w) => group.includes(w.type))))
    problems.push(said(goal.recipe === "ring" ? say("Tick at least one flat damage or Life prefix: the recipe is built around them.")
      : goal.recipe === "helmet" ? say("Tick at least one Energy Shield prefix: the recipe is built around them.")
      : say("Tick the suffix that uses the item's Armour or Evasion, and at least one Armour or Evasion prefix: the recipe is built around them.")));
  return problems;
}
/** What this item's level leaves out. */
export function recipeWarnings(goal: RecipeGoal, item: ParsedItem, data: ModData): Said[] {
  const choices = goalChoices(item, data);
  const out = goal.wanted.flatMap((w) => {
    const family = choices && wantedFamily(w, choices);
    const best = family?.allTiers[0];
    return family && best && !tierInReach(family, best, item) ? [best.level] : [];
  });
  return out.length ? [said(say("Item level {level}: T1 is out of reach for {n} of the modifiers ticked. It takes level {need} to have them all."), { level: item.itemLevel ?? 0, n: out.length, need: Math.max(...out) })] : [];
}

export const { keep: keepRecipe, of: recipeOf } = goalMemory<RecipeGoal>();
