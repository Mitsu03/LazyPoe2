// What the user wants to craft: a base, its item level and the modifiers wanted (with a minimum tier).

import type { ParsedItem } from "../item/parser";
import { currentModTiers, findBaseName, modPool, type ModData } from "../item/possible-mods";

/** Modifiers outside the regular pool: Desecration-only (Abyss) or Bloodforged (reforging). */
export type ModSource = "desecrated" | "bloodforged" | "emotion";

export interface WantedMod {
  kind: "prefix" | "suffix";
  /** Undefined for the regular pool. */
  source?: ModSource;
  /** Mod family (ModDef.type). */
  type: string;
  /** Worst tier accepted: 1 is the best tier on the base. */
  minTier: number;
}

export interface CraftTarget {
  baseName: string;
  itemLevel: number;
  wanted: WantedMod[];
}

/** The target an item copied in game stands for: its base, level and prefixes/suffixes at their tiers. */
export function targetFromItem(item: ParsedItem, data: ModData): CraftTarget | undefined {
  const baseName = findBaseName(item, data);
  if (!baseName) return undefined;
  const pool = modPool(baseName, data);
  const tiers = currentModTiers(item, data);
  const wanted: WantedMod[] = [];
  item.mods.forEach((mod, i) => {
    if (mod.kind !== "prefix" && mod.kind !== "suffix") return;
    const family = tiers[i];
    if (!family) return;
    const tier = family.find((t) => t.name === mod.name)?.tier ?? mod.tier;
    const picked = tier === undefined ? undefined : family[tier - 1];
    if (!picked) return;
    const def = pool.find((d) => d.kind === mod.kind && d.name === picked.name && d.level === picked.level);
    if (!def || wanted.some((w) => w.kind === mod.kind && w.type === def.type)) return;
    wanted.push({ kind: mod.kind, type: def.type, minTier: picked.tier });
  });
  return { baseName, itemLevel: item.itemLevel ?? 82, wanted };
}

/** A family as the target picker sees it: its side, where it comes from and the groups its tiers use. */
export interface PickableFamily {
  kind: "prefix" | "suffix";
  source?: ModSource;
  groups: string[];
}

export type PickBlock = "side-full" | "same-group" | "one-desecrated" | "one-bloodforged" | "one-emotion";

/**
 * Why a family can't be added to the ones already picked, by the crafting rules: at most `max`
 * prefixes and `max` suffixes (3, or 2 on jewels), no two modifiers sharing a group, one Desecrated
 * modifier and one Bloodforged modifier per item. Undefined when it can be added.
 */
export function pickBlock(family: PickableFamily, picked: PickableFamily[], max: number | ((kind: "prefix" | "suffix") => number)): PickBlock | undefined {
  const limit = typeof max === "number" ? max : max(family.kind);
  if (picked.filter((p) => p.kind === family.kind).length >= limit) return "side-full";
  if (picked.some((p) => p.groups.some((g) => family.groups.includes(g)))) return "same-group";
  if (family.source === "desecrated" && picked.some((p) => p.source === "desecrated")) return "one-desecrated";
  if (family.source === "bloodforged" && picked.some((p) => p.source === "bloodforged")) return "one-bloodforged";
  if (family.source === "emotion" && picked.some((p) => p.source === "emotion")) return "one-emotion";
  return undefined;
}
