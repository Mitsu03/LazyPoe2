// Item check: the user's rules on modifier tiers, by build profile. A rule on a modifier family
// ("+# to maximum Life") colours its tier: up to `green` good, up to `orange` fair, beyond low.
// Rules are global, global with exceptions by item type, or by item type only (the user's choice).

import { classLabel } from "./french";
import { canSpawn, findBaseName, type ModData, type ModDef } from "./possible-mods";
import type { ParsedItem } from "./parser";

export type RuleMode = "global" | "exceptions" | "perType";

export interface ItemRule {
  /**
   * The modifier, by its English text with "#" for numbers ("# to accuracy rating"): mods with
   * the same text are one rule (a weapon's local accuracy and the gloves' global one).
   */
  type: string;
  /** Item type as the game names it ("Helmets"…), or "" for every item. */
  itemClass: string;
  /** Tiers 1 to `green`: good. */
  green: number;
  /** Tiers up to `orange`: fair; beyond: low. */
  orange: number;
}

export interface ItemRules {
  mode: RuleMode;
  rules: ItemRule[];
}

export type Grade = "good" | "fair" | "low";

export const NO_RULES: ItemRules = { mode: "global", rules: [] };

/** The rule that applies to a family on an item type, as the mode says. */
export function ruleFor(rules: ItemRules | undefined, type: string, itemClass: string): ItemRule | undefined {
  if (!rules) return undefined;
  const global = rules.rules.find((r) => r.type === type && r.itemClass === "");
  const own = rules.rules.find((r) => r.type === type && r.itemClass === itemClass);
  if (rules.mode === "global") return global;
  if (rules.mode === "perType") return own;
  return own ?? global;
}

/** Where a rule set from an item goes: the item type in "by type" mode, every item otherwise. */
export function defaultScope(mode: RuleMode, itemClass: string): string {
  return mode === "perType" ? itemClass : "";
}

export function gradeOf(rule: ItemRule | undefined, tier: number | undefined): Grade | undefined {
  if (!rule || !tier) return undefined;
  if (tier <= rule.green) return "good";
  if (tier <= rule.orange) return "fair";
  return "low";
}

/** The rules with this one set (same family and item type replaced), or removed when `rule` is null. */
export function withRule(rules: ItemRules, type: string, itemClass: string, rule: Omit<ItemRule, "type" | "itemClass"> | null): ItemRules {
  const others = rules.rules.filter((r) => !(r.type === type && r.itemClass === itemClass));
  if (!rule) return { ...rules, rules: others };
  const green = Math.max(1, Math.round(rule.green));
  const orange = Math.max(green, Math.round(rule.orange));
  return { ...rules, rules: [...others, { type, itemClass, green, orange }] };
}

/** A modifier's rule key: its English text, lowercased, numbers as "#", lines joined by " / ". */
export function ruleKey(text: string): string {
  return displayText(text).toLowerCase();
}
const displayText = (text: string) => text.replace(/[+-]?\(?\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?\)?/g, "#").replace(/\n/g, " / ");

/** The rule key of each of the item's modifiers, when its name is known (advanced copy). */
export function modTypes(item: ParsedItem, data: ModData): (string | undefined)[] {
  const baseName = findBaseName(item, data);
  const base = baseName ? data.bases[baseName] : undefined;
  const pool = base ? data.mods.filter((d) => canSpawn(d, base)) : data.mods;
  return item.mods.map((mod) => {
    if (mod.kind !== "prefix" && mod.kind !== "suffix") return undefined;
    const def = pool.find((d) => d.kind === mod.kind && d.name === mod.name) ?? data.desecrated.find((d) => d.kind === mod.kind && d.name === mod.name);
    return def ? ruleKey(def.text) : undefined;
  });
}

/** Each modifier's grade on this item, by the profile's rules (undefined: no rule, or no tier). */
export function itemGrades(item: ParsedItem, data: ModData, rules: ItemRules | undefined): (Grade | undefined)[] {
  const types = modTypes(item, data);
  return item.mods.map((mod, i) => {
    const type = types[i];
    return type ? gradeOf(ruleFor(rules, type, item.itemClass), mod.tier) : undefined;
  });
}

export interface RuleFamily {
  /** The rule key (see `ruleKey`). */
  type: string;
  kind: "prefix" | "suffix";
  /** The best tier's text, numbers as "#". */
  text: string;
  /** Highest tier number (worst) on the item types it rolls on. */
  tiers: number;
  /** Item types it rolls on ("Helmets"…). */
  classes: string[];
}

let familiesCache: { data: ModData; list: RuleFamily[] } | undefined;

/** Every equipment modifier family, with the item types it rolls on (for the options' list). */
export function ruleFamilies(data: ModData): RuleFamily[] {
  if (familiesCache?.data === data) return familiesCache.list;
  const bases = Object.values(data.bases).filter((b) => b.domain === "item");
  // One entry per text: same-text families (local and global accuracy…) are one rule.
  const byKey = new Map<string, { defs: ModDef[]; classes: Set<string> }>();
  for (const mod of data.mods) {
    if (mod.domain !== "item" || (mod.kind !== "prefix" && mod.kind !== "suffix")) continue;
    const classes = new Set(bases.filter((b) => canSpawn(mod, b)).map((b) => classLabel(b.itemClass)));
    if (!classes.size) continue;
    const key = ruleKey(mod.text);
    const entry = byKey.get(key) ?? { defs: [], classes: new Set<string>() };
    entry.defs.push(mod);
    classes.forEach((c) => entry.classes.add(c));
    byKey.set(key, entry);
  }
  const list = [...byKey.entries()].map(([key, { defs, classes }]) => {
    const best = [...defs].sort((a, b) => b.level - a.level)[0];
    // Tiers on one item type (one family there): the most any item type has.
    const counts = [...classes].map((c) => {
      const here = defs.filter((d) => bases.some((b) => classLabel(b.itemClass) === c && canSpawn(d, b)));
      return Math.max(...[...new Set(here.map((d) => d.type))].map((type) => here.filter((d) => d.type === type).length));
    });
    return {
      type: key,
      kind: best.kind as "prefix" | "suffix",
      text: displayText(best.text),
      tiers: Math.max(...counts),
      classes: [...classes].sort(),
    };
  });
  list.sort((a, b) => a.text.localeCompare(b.text));
  familiesCache = { data, list };
  return list;
}

/** Every equipment item type ("Body Armours", "Helmets"…). */
export function ruleClasses(data: ModData): string[] {
  return [...new Set(Object.values(data.bases).filter((b) => b.domain === "item").map((b) => classLabel(b.itemClass)))].sort();
}
