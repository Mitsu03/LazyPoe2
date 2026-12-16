// Item check: the user's rules on modifier tiers, by build profile. A rule on a modifier
// ("+# to maximum Life") colours its tier: a tier range for green (good), orange (fair) and red
// (low), each optional ("red T8–T9, green T1 only"), or every tier when the mark has no range; a
// tier in no range is not coloured.
// Rules are global, global with exceptions by item type, or by item type only (the user's choice).

import { classLabel } from "./french";
import { t } from "../i18n";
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
  /** Tier ranges [from, to], each optional. */
  good?: TierRange | null;
  fair?: TierRange | null;
  low?: TierRange | null;
}

/** [from, to], or [] for every tier. */
export type TierRange = [number, number] | [];
/** A rule's ranges, without what it applies to. */
export type RuleRanges = Pick<ItemRule, "good" | "fair" | "low">;
export const GRADES: Grade[] = ["low", "fair", "good"];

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
  const has = (r: TierRange | null | undefined) => !!r && (r.length < 2 || (tier >= Math.min(...r) && tier <= Math.max(...r)));
  if (has(rule.good)) return "good";
  if (has(rule.fair)) return "fair";
  if (has(rule.low)) return "low";
  return undefined;
}

/** "all tiers", "T1", "T8–T9". */
export const rangeLabel = (r: TierRange) =>
  r.length < 2 ? t("all tiers") : r[0] === r[1] ? `T${r[0]}` : `T${Math.min(...r)}–T${Math.max(...r)}`;

/**
 * The rules with this one set (same modifier and item type replaced), or removed when `ranges` is
 * null or has no range left.
 */
export function withRule(rules: ItemRules, type: string, itemClass: string, ranges: RuleRanges | null): ItemRules {
  const others = rules.rules.filter((r) => !(r.type === type && r.itemClass === itemClass));
  const clean = (r: TierRange | null | undefined): TierRange | undefined => {
    if (!r) return undefined;
    if (r.length < 2) return [];
    const [a, b] = r.map((n) => Math.max(1, Math.round(n)));
    return [Math.min(a, b), Math.max(a, b)];
  };
  const rule: ItemRule = { type, itemClass };
  for (const g of GRADES) {
    const r = clean(ranges?.[g]);
    if (r) rule[g] = r;
  }
  if (!GRADES.some((g) => rule[g])) return { ...rules, rules: others };
  return { ...rules, rules: [...others, rule] };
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
