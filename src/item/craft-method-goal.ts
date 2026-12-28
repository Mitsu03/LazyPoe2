// "Method 1", the guided craft of Advanced Crafting (experimental): the item wanted. Which
// modifiers it can have, why it can't be reached on an item, and what the item already has of it.
// The next thing to do is in craft-method.ts.

import { craftContext, familiesClash, type SimulatedMod } from "./craft-catalogue";
import { currencyById, isRolled, minModLevel } from "./currency";
import { unrolled } from "./craft-simulation";
import { frenchModText, localData, statKey } from "./french";
import { canBeRare, isFractured, maxAffixes, type ParsedItem } from "./parser";
import { canSpawn, desecratedMods, findBaseName, possibleMods, type AffixKind, type ModData, type ModFamily, type ModTier, type PossibleMods } from "./possible-mods";

/** Marks the texts shown through t(): i18n-sources.test.ts reads them. */
const say = (text: string) => text;

/** The modifiers of the item wanted, named as on the players' chart. */
export const GOAL_SLOTS = ["big1", "big2", "nice3", "nice4", "nice5", "final"] as const;
export type GoalSlot = (typeof GOAL_SLOTS)[number];
export const SLOT_LABELS: Record<GoalSlot, string> = {
  big1: "BIG MOD 1", big2: "BIG MOD 2", nice3: "NICE MOD 3", nice4: "NICE MOD 4", nice5: "NICE MOD 5", final: "FINAL MOD",
};
export interface WantedMod {
  kind: AffixKind;
  /** Its family. */
  type: string;
  /** The worst tier accepted: 1 is the best. */
  tier: number;
}
export type MethodGoal = Partial<Record<GoalSlot, WantedMod>>;

/** A text for t(), and its values. */
export interface Said {
  text: string;
  vars?: Record<string, string | number>;
}
export const said = (text: string, vars?: Said["vars"]): Said => (vars ? { text, vars } : { text });

/** Why nothing can be crafted on this item, whatever is wanted. */
export function itemBlocked(item: ParsedItem, data: ModData): Said | undefined {
  const ctx = craftContext(item, data);
  if (ctx.blocked || ctx.unsure) return said((ctx.blocked ?? ctx.unsure)!);
  if (item.corrupted) return said("Corrupted items can't be modified.");
  if (item.mirrored) return said("Mirrored items can't be modified.");
  if (item.sanctified) return said("Sanctified items can't be modified.");
  return undefined;
}
/** Why this item can't be guided at all. */
export function methodBlocked(item: ParsedItem, data: ModData): Said | undefined {
  const blocked = itemBlocked(item, data);
  if (blocked) return blocked;
  if (item.gem || !craftContext(item, data).possible || !canBeRare(item) || !["Normal", "Magic", "Rare"].includes(item.rarity))
    return said(say("Method 1 needs a Normal, Magic or Rare item that can become Rare, on a base LazyPoe2 knows."));
  return undefined;
}

export interface GoalChoices {
  usual: PossibleMods;
  /** FINAL MOD: the Desecrated-only modifiers too. */
  final: PossibleMods;
}
/** The modifiers a goal can ask for on this base, every tier included. */
export function goalChoices(item: ParsedItem, data: ModData): GoalChoices | undefined {
  const bare: ParsedItem = { ...item, mods: [], itemLevel: undefined };
  const usual = possibleMods(bare, data);
  const final = desecratedMods(bare, data);
  if (!usual || !final) return undefined;
  // A few modifiers also have a Desecrated-only version: the goal asks for the usual one, whose tiers
  // are numbered without it.
  const own = (kind: "prefixes" | "suffixes") => final[kind].map((f) => usual[kind].find((u) => u.type === f.type) ?? f);
  return { usual, final: { ...final, prefixes: own("prefixes"), suffixes: own("suffixes") } };
}
export const wantedFamily = (wanted: Pick<WantedMod, "kind" | "type">, choices: GoalChoices): ModFamily | undefined =>
  (wanted.kind === "prefix" ? choices.final.prefixes : choices.final.suffixes).find((f) => f.type === wanted.type);
/** The Well of Souls offers Desecrated-only modifiers whatever the item level (see possible-mods.ts). */
export const tierInReach = (family: ModFamily, tier: ModTier, item: ParsedItem) => !!family.abyssal || tier.level <= (item.itemLevel ?? 100);
export const acceptedTiers = (wanted: WantedMod, family: ModFamily, item: ParsedItem) => family.allTiers.filter((x) => x.tier <= wanted.tier && tierInReach(family, x, item));

/** What the modifiers wanted are checked against, on an item. */
export interface GoalRules {
  item: ParsedItem;
  data: ModData;
  choices: GoalChoices;
  /** The item's Fractured modifiers: nothing removes them. */
  fixed: ReadMod[];
  /** Prefixes and suffixes it can hold once Rare. */
  max: Record<AffixKind, number>;
}
export function goalRules(copied: ParsedItem, data: ModData): GoalRules | undefined {
  const choices = goalChoices(copied, data);
  if (!choices) return undefined;
  const item = withEssenceMods(copied, data);
  // What the item keeps whatever is done to it can change its limits.
  const rare = { ...item, rarity: "Rare", mods: item.mods.filter((m) => (m.kind !== "prefix" && m.kind !== "suffix") || isFractured(m)) };
  return { item, data, choices, fixed: readMods(item, data, choices).filter((m) => isFractured(item.mods[m.index]!)), max: { prefix: maxAffixes(rare, "prefix"), suffix: maxAffixes(rare, "suffix") } };
}

/** Why a wanted modifier can't have a slot, in a few words. */
export interface SlotProblem extends Said {
  /** The item's Fractured modifier is the only reason. */
  fixed?: boolean;
  /** Its whole side is full. */
  side?: boolean;
}
/** Why a tier can't be the worst accepted. */
export function tierProblem(wanted: WantedMod, family: ModFamily, { item, fixed }: GoalRules): SlotProblem | undefined {
  if (!acceptedTiers(wanted, family, item).length)
    return said(say("Needs item level {need}"), { need: Math.min(...family.allTiers.filter((x) => x.tier <= wanted.tier).map((x) => x.level)) });
  const same = fixed.find((m) => m.kind === wanted.kind && m.family === wanted.type && m.tier !== undefined && m.tier > wanted.tier);
  return same && { ...said(say("The item's Fractured one is T{tier}"), { tier: same.tier! }), fixed: true };
}
/** The one rule of the lists and of goalProblems: why a modifier can't be in a slot beside the rest of the goal. */
export function slotProblem(goal: MethodGoal, slot: GoalSlot, wanted: WantedMod, rules: GoalRules): SlotProblem | undefined {
  const { kind, type } = wanted;
  const family = wantedFamily(wanted, rules.choices);
  if (!family) return said(say("Not on this base"));
  if (family.abyssal && slot !== "final") return said(say("Desecrated-only: FINAL MOD only"));
  const others = GOAL_SLOTS.flatMap((s) => (s !== slot && goal[s] ? [{ slot: s, ...goal[s]! }] : []));
  const same = others.find((o) => o.kind === kind && o.type === type);
  if (same) return said(say("Already {slot}"), { slot: SLOT_LABELS[same.slot] });
  const clash = others.find((o) => familiesClash(o.type, type, rules.data));
  if (clash) return said(say("Excluded by {slot}"), { slot: SLOT_LABELS[clash.slot] });
  const isIt = (m: ReadMod, w: Pick<WantedMod, "kind" | "type">) => m.kind === w.kind && m.family === w.type;
  if (rules.fixed.some((m) => m.family && !isIt(m, wanted) && familiesClash(m.family, type, rules.data))) return { ...said(say("Excluded by the item's Fractured modifier")), fixed: true };
  const tier = tierProblem(wanted, family, rules);
  if (tier) return tier;
  const n = others.filter((o) => o.kind === kind).length + 1;
  // One LazyPoe2 can't read may be a wanted one: it isn't counted.
  const kept = rules.fixed.filter((m) => m.kind === kind && m.family && !isIt(m, wanted) && !others.some((o) => isIt(m, o))).length;
  const max = rules.max[kind];
  if (n + kept <= max) return undefined;
  if (n > max) return { ...said(kind === "prefix" ? say("Prefixes full: {max} at most") : say("Suffixes full: {max} at most"), { max }), side: true };
  return { ...said(kind === "prefix" ? say("Prefixes full: the item's Fractured one takes a place") : say("Suffixes full: the item's Fractured one takes a place")), side: true, fixed: true };
}
/** A family as first chosen: its best tier that can be accepted here, the worst when none can. */
export function firstChoice(family: ModFamily, rules: GoalRules): WantedMod {
  const as = (tier: number): WantedMod => ({ kind: family.kind as AffixKind, type: family.type, tier });
  return as((family.allTiers.find((x) => !tierProblem(as(x.tier), family, rules)) ?? family.allTiers[family.allTiers.length - 1]!).tier);
}
/** Text of a modifier wanted, even one this base can't have. */
export const anyModText = ({ kind, type }: Pick<WantedMod, "kind" | "type">, data: ModData): string =>
  [...data.mods, ...data.desecrated].find((d) => d.kind === kind && d.type === type)?.text ?? type;

/** Why a goal can't be reached on this item: none, it can be tried. */
export function goalProblems(goal: MethodGoal, item: ParsedItem, data: ModData): (SlotProblem & { slot?: GoalSlot })[] {
  const blocked = methodBlocked(item, data);
  const rules = goalRules(item, data);
  if (blocked || !rules) return blocked ? [blocked] : [];
  return [
    ...(goal.big1 && goal.big2 ? [] : [said(say("Choose BIG MOD 1 and BIG MOD 2: the others are optional."))]),
    ...GOAL_SLOTS.flatMap((slot) => {
      const problem = goal[slot] && slotProblem(goal, slot, goal[slot]!, rules);
      return problem ? [{ ...problem, slot }] : [];
    }),
  ];
}

/** Minimum modifier level of an orb's grade: the engine's. */
export const orbLevel = (id: "aug" | "exalted", grade: "greater" | "perfect") => minModLevel(currencyById(id), grade);

/** Accepted tiers the Perfect orbs can't give: their minimum modifier level leaves them out. */
export function goalWarnings(goal: MethodGoal, item: ParsedItem, data: ModData): Said[] {
  const choices = goalChoices(item, data);
  if (!choices) return [];
  const AUG = { min: orbLevel("aug", "perfect"), some: say("{slot}: a Perfect Orb of Augmentation only gives level {min} or more, so never {tiers}."), all: say("{slot}: a Perfect Orb of Augmentation only gives level {min} or more, so none of the tiers accepted. The plan uses a lower orb.") };
  const RARE = { min: orbLevel("exalted", "perfect"), some: say("{slot}: Perfect Regal, Exalted and Chaos Orbs only give level {min} or more, so never {tiers}."), all: say("{slot}: Perfect Regal, Exalted and Chaos Orbs only give level {min} or more, so none of the tiers accepted. The plan uses lower orbs.") };
  return GOAL_SLOTS.flatMap((slot) => {
    const wanted = goal[slot];
    const family = wanted && wantedFamily(wanted, choices);
    if (!wanted || !family || family.abyssal) return [];
    const tiers = acceptedTiers(wanted, family, item);
    return (slot === "big1" ? [AUG, RARE] : [RARE]).flatMap(({ min, some, all }) => {
      const out = tiers.filter((x) => x.level < min);
      return out.length ? [said(out.length === tiers.length ? all : some, { slot: SLOT_LABELS[slot], min, tiers: out.map((x) => `T${x.tier}`).join(", ") })] : [];
    });
  });
}

export const UNREAD = say("LazyPoe2 can't read {n} of the modifiers: check them yourself.");
export interface ReadMod {
  index: number;
  kind: AffixKind;
  family?: string;
  tier?: number;
}
/** Family and tier of each prefix and suffix. Abyssal modifiers share their names: their texts tell them apart. */
export function readMods(item: ParsedItem, data: ModData, choices: GoalChoices): ReadMod[] {
  const base = data.bases[findBaseName(item, data) ?? ""];
  const local = localData(data, item.language);
  const keys = (text: string) => text.split("\n").map(statKey).join("\n");
  return (item.mods as SimulatedMod[]).flatMap((mod, index) => {
    const { kind } = mod;
    if (kind !== "prefix" && kind !== "suffix") return [];
    const text = mod.lines.join("\n");
    let type = mod.family;
    if (!type && mod.name && base) {
      const found = [...data.mods, ...data.desecrated].filter((d) => d.kind === kind && d.name === mod.name && canSpawn(d, base));
      const mine = keys(text);
      const same = found.find((d) => keys(d.text) === mine || (local && keys(frenchModText(d.text, local)) === mine));
      type = (same ?? (new Set(found.map((d) => d.type)).size === 1 ? found[0] : undefined))?.type;
    }
    const family = type ? wantedFamily({ kind, type }, choices) : undefined;
    const tier = family?.allTiers.find((x) => (mod.name ? x.name === mod.name : x.text === text))?.tier
      // The Desecrated-only version of a usual modifier isn't one of its tiers.
      ?? (mod.name && family?.allTiers.length && !family.abyssal && data.desecrated.some((d) => d.kind === kind && d.type === type && d.name === mod.name) ? undefined : mod.tier);
    return [{ index, kind, family: type, tier }];
  });
}

/**
 * The game names an Essence's modifier "of the Essence", which the mod data doesn't know: its family
 * and tier are found by its text and range among those the Essences guarantee on this item. Without
 * such a text it stays unknown.
 */
export function withEssenceMods(item: ParsedItem, data: ModData): ParsedItem {
  const choices = goalChoices(item, data);
  const base = data.bases[findBaseName(item, data) ?? ""];
  if (!choices || !base) return item;
  const local = localData(data, item.language);
  const signature = (lines: string[]) => lines.map((line) => `${statKey(line)}|${unrolled(line).match(/\d+(?:[.,]\d+)?/g)?.join() ?? ""}`).join("\n");
  let found = false;
  const mods = (item.mods as SimulatedMod[]).map((mod) => {
    if (mod.family || (mod.kind !== "prefix" && mod.kind !== "suffix")) return mod;
    // Not every copy says "Crafted": a name no modifier of this base has is enough to look.
    if (!mod.qualifier?.includes("Crafted") && (!mod.name || [...data.mods, ...data.desecrated, ...(data.bloodforged ?? [])].some((d) => d.kind === mod.kind && d.name === mod.name && canSpawn(d, base)))) return mod;
    const mine = signature(mod.lines);
    const same = data.essences.flatMap((e) => e.targets).filter(({ classes, kind, type, text }) =>
      kind === mod.kind && type && classes.includes(base.itemClass) && [text, frenchModText(text, local)].some((x) => signature(x.split("\n")) === mine));
    if (new Set(same.map((x) => x.type)).size !== 1) return mod;
    const { type, text } = same[0]!;
    found = true;
    // No name: the tier is then read from the text, as for a simulated Essence.
    return { ...mod, name: undefined, family: type!, tier: wantedFamily({ kind: mod.kind, type: type! }, choices)?.allTiers.find((x) => x.text === text)?.tier };
  });
  return found ? { ...item, mods } : item;
}

/** Whether a modifier's values are the highest of their ranges; undefined when they aren't known. */
export function atHighest(lines: string[]): boolean | undefined {
  let known = true;
  for (const line of lines) {
    if (!isRolled(line)) continue;
    const values = [...line.matchAll(/(\d+(?:[.,]\d+)?)\([+-]?(\d+(?:[.,]\d+)?)-[+-]?(\d+(?:[.,]\d+)?)\)/g)].map((m) => m.slice(1).map((x) => Number(x!.replace(",", "."))));
    if (!values.length) known = false;
    else if (values.some(([value, a, b]) => value! < Math.max(a!, b!))) return false;
  }
  return known ? true : undefined;
}

// --- The goal of the item shown: kept in memory only --------------------------------------------

export interface KeptGoal<Goal = MethodGoal> {
  goal: Goal;
  /** It comes from another copy of the same base and item level. */
  carried: boolean;
}
export function goalMemory<Goal>() {
  const goals = new WeakMap<ParsedItem, { goal: Goal }>();
  let last: { base?: string; level?: number; goal: Goal } | undefined;
  return {
    /** Kept while the item is open, and for its next copy from the game. */
    keep(item: ParsedItem, goal: Goal | undefined, data: ModData) {
      if (goal) goals.set(item, { goal });
      else goals.delete(item);
      last = goal && { base: findBaseName(item, data), level: item.itemLevel, goal };
    },
    /** The goal of an item; or the last one, when this may be the same item copied again. */
    of(item: ParsedItem, data: ModData): KeptGoal<Goal> | undefined {
      const own = goals.get(item);
      if (own) return { goal: own.goal, carried: false };
      return last && last.base === findBaseName(item, data) && last.level === item.itemLevel ? { goal: last.goal, carried: true } : undefined;
    },
  };
}
export const { keep: keepGoal, of: goalOf } = goalMemory<MethodGoal>();
