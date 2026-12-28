// "Method 1", the guided craft of Advanced Crafting (experimental): the item wanted. Which
// modifiers it can have, why it can't be reached on an item, and what the item already has of it.
// The next thing to do is in craft-method.ts.

import { craftContext, familiesClash, type SimulatedMod } from "./craft-catalogue";
import { currencyById, isRolled, minModLevel } from "./currency";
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
  return usual && final && { usual, final };
}
export const wantedFamily = (wanted: Pick<WantedMod, "kind" | "type">, choices: GoalChoices): ModFamily | undefined =>
  (wanted.kind === "prefix" ? choices.final.prefixes : choices.final.suffixes).find((f) => f.type === wanted.type);
/** The Well of Souls offers Desecrated-only modifiers whatever the item level (see possible-mods.ts). */
export const tierInReach = (family: ModFamily, tier: ModTier, item: ParsedItem) => !!family.abyssal || tier.level <= (item.itemLevel ?? 100);
export const acceptedTiers = (wanted: WantedMod, family: ModFamily, item: ParsedItem) => family.allTiers.filter((x) => x.tier <= wanted.tier && tierInReach(family, x, item));

/** Why a goal can't be reached on this item: none, it can be tried. */
export function goalProblems(goal: MethodGoal, item: ParsedItem, data: ModData): Said[] {
  const blocked = methodBlocked(item, data);
  const choices = goalChoices(item, data);
  if (blocked || !choices) return blocked ? [blocked] : [];
  const problems: Said[] = [];
  if (!goal.big1 || !goal.big2) problems.push(said(say("Choose BIG MOD 1 and BIG MOD 2: the others are optional.")));
  const chosen = GOAL_SLOTS.flatMap((slot) => (goal[slot] ? [{ slot, wanted: goal[slot]! }] : []));
  for (const { slot, wanted } of chosen) {
    const family = wantedFamily(wanted, choices);
    const vars = { slot: SLOT_LABELS[slot] };
    if (!family) problems.push(said(say("{slot}: this modifier can't be on this base."), vars));
    else if (family.abyssal && slot !== "final") problems.push(said(say("{slot}: a Desecrated-only modifier can only be FINAL MOD."), vars));
    else if (!acceptedTiers(wanted, family, item).length) {
      const need = Math.min(...family.allTiers.filter((x) => x.tier <= wanted.tier).map((x) => x.level));
      problems.push(said(say("{slot}: the tiers accepted need an item of level {need} or more, this one is level {level}."), { ...vars, need, level: item.itemLevel ?? 0 }));
    }
  }
  chosen.forEach((a, i) => {
    for (const b of chosen.slice(i + 1))
      if (familiesClash(a.wanted.type, b.wanted.type, data)) problems.push(said(say("{slot} and {other} can't be on the same item: their modifiers exclude each other."), { slot: SLOT_LABELS[a.slot], other: SLOT_LABELS[b.slot] }));
  });
  // What the item keeps whatever is done to it can change its limits.
  const rare = { ...item, rarity: "Rare", mods: item.mods.filter((m) => (m.kind !== "prefix" && m.kind !== "suffix") || isFractured(m)) };
  for (const kind of ["prefix", "suffix"] as const) {
    const n = chosen.filter((c) => c.wanted.kind === kind).length;
    const max = maxAffixes(rare, kind);
    if (n > max) problems.push(said(kind === "prefix" ? say("{n} prefixes wanted: this item holds {max} at most.") : say("{n} suffixes wanted: this item holds {max} at most."), { n, max }));
  }
  return problems;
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
    const tier = family?.allTiers.find((x) => (mod.name ? x.name === mod.name : x.text === text))?.tier ?? mod.tier;
    return [{ index, kind, family: type, tier }];
  });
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
