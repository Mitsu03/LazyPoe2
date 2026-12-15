// Chance of each modifier family when a currency adds one modifier: its tiers' spawn weights
// over the weights of everything that can roll (prefixes and suffixes together).

import type { ModFamily } from "./possible-mods";

export interface FamilyChance {
  /** 0 to 1; undefined when the family's weight is unknown. */
  chance?: number;
  /** Some of its tiers have no known weight: the chance leaves them out. */
  partial?: boolean;
}

export interface Chances {
  /** By "kind:type". */
  families: Map<string, FamilyChance>;
  /** Some families have unknown weights: the other chances are a bit too high. */
  incomplete: boolean;
}

export const familyKey = (f: Pick<ModFamily, "kind" | "type">) => `${f.kind}:${f.type}`;

/** null when no weight is known at all. */
export function familyChances(families: ModFamily[]): Chances | null {
  const weightOf = (f: ModFamily) => f.tiers.reduce((sum, t) => sum + (t.weight ?? 0), 0);
  const total = families.reduce((sum, f) => sum + weightOf(f), 0);
  if (total <= 0) return null;
  const result: Chances = { families: new Map(), incomplete: false };
  for (const f of families) {
    const known = f.tiers.filter((t) => t.weight !== undefined);
    if (!known.length) {
      result.incomplete = true;
      result.families.set(familyKey(f), {});
      continue;
    }
    const partial = known.length < f.tiers.length;
    if (partial) result.incomplete = true;
    result.families.set(familyKey(f), { chance: weightOf(f) / total, partial });
  }
  return result;
}

/** Share of each tier within its family (tier number -> 0 to 1), for the tooltip. */
export function tierShares(family: ModFamily): Map<number, number> {
  const total = family.tiers.reduce((sum, t) => sum + (t.weight ?? 0), 0);
  return new Map(family.tiers.filter((t) => t.weight !== undefined && total > 0).map((t) => [t.tier, t.weight! / total]));
}

export function formatChance(chance: number): string {
  const percent = chance * 100;
  if (percent >= 9.95) return `${Math.round(percent)} %`;
  if (percent >= 0.1) return `${percent.toFixed(1)} %`;
  return "< 0.1 %";
}
