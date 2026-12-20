// What the user wants to craft: a base, its item level and the modifiers wanted (with a minimum tier).

import type { ParsedItem } from "../item/parser";
import { currentModTiers, findBaseName, modPool, type ModData } from "../item/possible-mods";
import { simBase } from "./sim";

/**
 * Modifiers outside the regular pool: Desecration-only (Abyss), Otherworldly (Altered Collarbone),
 * Bloodforged (reforging), Liquid Emotion-only (jewels) or essence-only.
 */
export type ModSource = "desecrated" | "otherworldly" | "bloodforged" | "emotion" | "essence";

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
    if (!family) {
      // Not a regular modifier: one of the special ones (Desecrated, Otherworldly, essence-only…).
      const special = specialMatch(mod, specials());
      if (special && !wanted.some((w) => w.kind === special.kind && w.type === special.def.type && w.source === special.source))
        wanted.push({ kind: special.kind, type: special.def.type, minTier: special.tier, source: special.source });
      return;
    }
    const tier = family.find((t) => t.name === mod.name)?.tier ?? mod.tier;
    const picked = tier === undefined ? undefined : family[tier - 1];
    if (!picked) return;
    const def = pool.find((d) => d.kind === mod.kind && d.name === picked.name && d.level === picked.level);
    if (!def || wanted.some((w) => w.kind === mod.kind && w.type === def.type)) return;
    wanted.push({ kind: mod.kind, type: def.type, minTier: picked.tier });
  });
  return { baseName, itemLevel: item.itemLevel ?? 82, wanted };

  function specials() {
    return simBase({ baseName: baseName!, itemLevel: item.itemLevel ?? 82 }, data)?.pool.filter((m) => m.source) ?? [];
  }
}

/** A roll's text as a template: numbers and ranges become "#". */
const template = (text: string) => text.replace(/\(-?\d+(?:\.\d+)?[-—]\d+(?:\.\d+)?\)|\d+(?:\.\d+)?/g, "#").toLowerCase();

type Special = NonNullable<ReturnType<typeof simBase>>["pool"][number];

/** The special pool modifier a copied modifier is: same side and name, then same text if names repeat. */
function specialMatch(mod: ParsedItem["mods"][number], pool: Special[]): Special | undefined {
  if (mod.kind !== "prefix" && mod.kind !== "suffix") return undefined;
  const lines = mod.lines.map(template).join("\n");
  const same = pool.filter((m) => m.kind === mod.kind && (!mod.name || m.def.name === mod.name));
  return same.find((m) => template(m.def.text) === lines) ?? (mod.name && same.length === 1 ? same[0] : undefined);
}

/** A family as the target picker sees it: its side, where it comes from and the groups its tiers use. */
export interface PickableFamily {
  kind: "prefix" | "suffix";
  source?: ModSource;
  groups: string[];
}

export type PickBlock = "side-full" | "same-group" | "one-desecrated" | "one-bloodforged" | "one-emotion" | "one-essence";

/**
 * Why a family can't be added to the ones already picked, by the crafting rules: at most `max`
 * prefixes and `max` suffixes (3, or 2 on jewels), no two modifiers sharing a group, one Desecrated
 * (or Otherworldly) modifier, one Bloodforged modifier and one essence-only modifier per item.
 * Undefined when it can be added.
 */
export function pickBlock(family: PickableFamily, picked: PickableFamily[], max: number | ((kind: "prefix" | "suffix") => number)): PickBlock | undefined {
  const limit = typeof max === "number" ? max : max(family.kind);
  if (picked.filter((p) => p.kind === family.kind).length >= limit) return "side-full";
  if (picked.some((p) => p.groups.some((g) => family.groups.includes(g)))) return "same-group";
  const bone = (p: PickableFamily) => p.source === "desecrated" || p.source === "otherworldly";
  if (bone(family) && picked.some(bone)) return "one-desecrated";
  if (family.source === "bloodforged" && picked.some((p) => p.source === "bloodforged")) return "one-bloodforged";
  if (family.source === "emotion" && picked.some((p) => p.source === "emotion")) return "one-emotion";
  if (family.source === "essence" && picked.some((p) => p.source === "essence")) return "one-essence";
  return undefined;
}
