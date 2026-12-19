// A virtual item and the currencies applied to it at random, by the same rules as the crafting tab:
// applyCurrency (currency.ts) decides whether a currency can be used and on which side it adds,
// the base's mod pool and the poe2db spawn weights decide what rolls.

import { applyCurrency, type CurrencyId, type Grade } from "../item/currency";
import type { ParsedItem } from "../item/parser";
import { modPool, weightOf, type ModData, type ModDef, type PossibleMods } from "../item/possible-mods";
import { weightedIndex, type Rng } from "./rng";
import type { CraftTarget, WantedMod } from "./target";

export type Side = "prefix" | "suffix";
export type Rarity = "Normal" | "Magic" | "Rare";

/** A modifier the base can roll, with what the simulation needs. */
export interface PoolMod {
  def: ModDef;
  kind: Side;
  /** 1 = best tier of its family on the base (same numbering as the crafting tab). */
  tier: number;
  /** Spawn weight; undefined when poe2db doesn't know it (never rolled then). */
  weight?: number;
}

export interface SimMod {
  mod: PoolMod;
  fractured?: boolean;
}

export interface SimItem {
  rarity: Rarity;
  mods: SimMod[];
}

/** What stays the same for every attempt on one base. */
export interface SimBase {
  baseName: string;
  itemClass: string;
  itemLevel: number;
  /** Rare prefixes (and suffixes) at most: 3, or 2 on jewels. */
  rareMax: number;
  pool: PoolMod[];
  /** Some mods that can roll here have no known weight: they never roll in the simulation. */
  unknownWeights: boolean;
}

/** Thrown when a currency can't be used where a recipe uses it (a recipe bug, or an impossible state). */
export class CannotApply extends Error {}

export function simBase(target: Pick<CraftTarget, "baseName" | "itemLevel">, data: ModData): SimBase | undefined {
  const base = data.bases[target.baseName];
  if (!base) return undefined;
  const weight = weightOf(target.baseName, data);
  const families = new Map<string, ModDef[]>();
  for (const def of modPool(target.baseName, data)) {
    if (def.kind !== "prefix" && def.kind !== "suffix") continue;
    const key = `${def.kind}:${def.type}`;
    families.set(key, [...(families.get(key) ?? []), def]);
  }
  const pool: PoolMod[] = [];
  let unknownWeights = false;
  for (const defs of families.values()) {
    // Same order as the crafting tab's tiers: highest level first.
    const sorted = [...defs].sort((a, b) => b.level - a.level);
    sorted.forEach((def, i) => {
      if (def.level > target.itemLevel) return;
      const w = weight(def);
      if (w === undefined) unknownWeights = true;
      pool.push({ def, kind: def.kind as Side, tier: i + 1, weight: w });
    });
  }
  const rareMax = base.itemClass.endsWith("Jewel") ? 2 : 3;
  return { baseName: target.baseName, itemClass: base.itemClass, itemLevel: target.itemLevel, rareMax, pool, unknownWeights };
}

export const newItem = (): SimItem => ({ rarity: "Normal", mods: [] });

export const used = (item: SimItem, side: Side) => item.mods.filter((m) => m.mod.kind === side).length;

export function maxPerSide(base: SimBase, item: SimItem): number {
  return item.rarity === "Magic" ? 1 : item.rarity === "Rare" ? base.rareMax : 0;
}

function takenGroups(item: SimItem): Set<string> {
  return new Set(item.mods.flatMap((m) => m.mod.def.groups));
}

/** The item as the crafting tab's code sees it. */
export function toParsedItem(base: SimBase, item: SimItem): ParsedItem {
  return {
    itemClass: base.itemClass,
    rarity: item.rarity,
    baseType: base.baseName,
    itemLevel: base.itemLevel,
    corrupted: false,
    unidentified: false,
    isAdvancedCopy: true,
    runes: [],
    enchants: [],
    mods: item.mods.map((m) => ({
      kind: m.mod.kind,
      name: m.mod.def.name,
      tier: m.mod.tier,
      tags: [],
      lines: [m.mod.def.text],
      qualifier: m.fractured ? "Fractured" : undefined,
    })),
  };
}

/** A pool that never runs out, for applyCurrency: only its error and allowed sides are used here. */
const STUB: PossibleMods = (() => {
  const family = { type: "stub", kind: "prefix" as const, tiers: [{ tier: 1, name: "", level: 1000, text: "" }], allTiers: [] };
  return { baseName: "", prefixes: [family], suffixes: [{ ...family, kind: "suffix" }] };
})();

interface Allowed {
  prefix: boolean;
  suffix: boolean;
  minLevel: number;
}

/** Whether the currency can be used now (and on which sides it adds), by applyCurrency's rules. */
export function allowed(base: SimBase, item: SimItem, id: CurrencyId, omens: string[] = [], grade: Grade = "normal"): Allowed | null {
  const out = applyCurrency(toParsedItem(base, item), STUB, id, grade, { omens, itemClass: base.itemClass });
  if (out.error) return null;
  return { prefix: out.prefixes !== null, suffix: out.suffixes !== null, minLevel: out.minLevel };
}

/** Adds one random modifier on the allowed sides that have room; false when nothing can roll. */
function addRandom(base: SimBase, item: SimItem, rng: Rng, sides: Side[], minLevel = 0): boolean {
  const max = maxPerSide(base, item);
  const open = sides.filter((s) => used(item, s) < max);
  if (!open.length) return false;
  const taken = takenGroups(item);
  const candidates = base.pool.filter(
    (m) => open.includes(m.kind) && m.def.level >= minLevel && m.weight && !m.def.groups.some((g) => taken.has(g)),
  );
  const i = weightedIndex(
    candidates.map((m) => m.weight!),
    rng,
  );
  if (i < 0) return false;
  item.mods.push({ mod: candidates[i] });
  return true;
}

function removeRandom(item: SimItem, rng: Rng, side?: Side, count = 1): void {
  for (let n = 0; n < count; n++) {
    const removable = item.mods.map((m, i) => ({ m, i })).filter(({ m }) => !m.fractured && (!side || m.mod.kind === side));
    if (!removable.length) return;
    const { i } = removable[Math.floor(rng() * removable.length)];
    item.mods.splice(i, 1);
  }
}

const sidesOf = (a: Allowed): Side[] => [...(a.prefix ? ["prefix" as const] : []), ...(a.suffix ? ["suffix" as const] : [])];
const has = (omens: string[], short: string) => omens.includes(`Omen of ${short}`);

/**
 * Applies a currency to the item (in place). Throws CannotApply when the rules forbid it.
 * Supported: transmute, aug, regal, alch, exalted, chaos, annul, fracture. Essences: applyEssence.
 */
export function apply(base: SimBase, item: SimItem, id: CurrencyId, rng: Rng, omens: string[] = [], grade: Grade = "normal"): void {
  const a = allowed(base, item, id, omens, grade);
  if (!a) throw new CannotApply(id);
  const sides = sidesOf(a);
  switch (id) {
    case "transmute":
      item.rarity = "Magic";
      addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "aug":
      addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "regal":
      item.rarity = "Rare";
      addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "alch": {
      item.rarity = "Rare";
      item.mods = item.mods.filter((m) => m.fractured);
      const forced: Side | undefined = has(omens, "Sinistral Alchemy") ? "prefix" : has(omens, "Dextral Alchemy") ? "suffix" : undefined;
      for (let n = 0; n < 4; n++) {
        if (forced && used(item, forced) < base.rareMax) addRandom(base, item, rng, [forced]);
        else addRandom(base, item, rng, ["prefix", "suffix"]);
      }
      return;
    }
    case "exalted":
      addRandom(base, item, rng, sides, a.minLevel);
      if (has(omens, "Greater Exaltation")) addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "chaos": {
      const side: Side | undefined = has(omens, "Sinistral Erasure") ? "prefix" : has(omens, "Dextral Erasure") ? "suffix" : undefined;
      removeRandom(item, rng, side);
      addRandom(base, item, rng, ["prefix", "suffix"], a.minLevel);
      return;
    }
    case "annul": {
      const side: Side | undefined = has(omens, "Sinistral Annulment") ? "prefix" : has(omens, "Dextral Annulment") ? "suffix" : undefined;
      removeRandom(item, rng, side, has(omens, "Greater Annulment") ? 2 : 1);
      return;
    }
    case "fracture": {
      const candidates = item.mods.filter((m) => !m.fractured);
      candidates[Math.floor(rng() * candidates.length)].fractured = true;
      return;
    }
    default:
      throw new CannotApply(id);
  }
}

/** An essence's guaranteed modifier on this base, when it has one here. */
export function essenceMod(base: SimBase, data: ModData, essenceName: string): PoolMod | undefined {
  const essence = data.essences.find((e) => e.name === essenceName);
  const target = essence?.targets.find((t) => t.classes.includes(base.itemClass) && t.kind);
  if (!target) return undefined;
  return base.pool.find((m) => m.kind === target.kind && m.def.type === target.type && m.def.text === target.text);
}

/** Lesser to Greater essence on a Magic item: Rare, plus the guaranteed modifier. Throws when it can't. */
export function applyEssence(item: SimItem, mod: PoolMod): void {
  if (item.rarity !== "Magic") throw new CannotApply("essence");
  if (mod.def.groups.some((g) => takenGroups(item).has(g))) throw new CannotApply("essence");
  item.rarity = "Rare";
  item.mods.push({ mod });
}

// ---- Checks against the target

const matches = (m: SimMod, w: WantedMod) => m.mod.kind === w.kind && m.mod.def.type === w.type && m.mod.tier <= w.minTier;

export const isGood = (m: SimMod, target: CraftTarget) => target.wanted.some((w) => matches(m, w));

export function missing(item: SimItem, target: CraftTarget): WantedMod[] {
  return target.wanted.filter((w) => !item.mods.some((m) => matches(m, w)));
}

export const targetMet = (item: SimItem, target: CraftTarget) => missing(item, target).length === 0;

/** Groups a wanted family uses (all its tiers). */
function wantedGroups(base: SimBase, w: WantedMod): Set<string> {
  return new Set(base.pool.filter((m) => m.kind === w.kind && m.def.type === w.type).flatMap((m) => m.def.groups));
}

/** A missing wanted mod can't roll any more: another modifier (or a worse tier of it) holds its group. */
export function blocked(base: SimBase, item: SimItem, w: WantedMod): boolean {
  const groups = wantedGroups(base, w);
  return item.mods.some((m) => m.mod.def.groups.some((g) => groups.has(g)));
}

/** Missing wanted mods on a side, and whether that side can still take them all as the item is. */
export function sideNeeds(base: SimBase, item: SimItem, target: CraftTarget, side: Side) {
  const need = missing(item, target).filter((w) => w.kind === side);
  const free = base.rareMax - used(item, side);
  const stuck = need.some((w) => blocked(base, item, w));
  return { need: need.length, free, ok: !stuck && need.length <= free };
}

/** Rare item that can still reach the target by only adding modifiers. */
export function reachableByAdding(base: SimBase, item: SimItem, target: CraftTarget): boolean {
  return sideNeeds(base, item, target, "prefix").ok && sideNeeds(base, item, target, "suffix").ok;
}
