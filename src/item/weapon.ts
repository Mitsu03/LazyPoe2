// Weapon DPS from the properties the game puts in the copied text (they already include
// quality and the weapon's own mods).

import type { ParsedItem } from "./parser";

export type Range = [number, number];

export interface WeaponStats {
  physical?: Range;
  /** Fire, cold and lightning hits, in the order the game lists them. */
  elemental: Range[];
  chaos?: Range;
  attacksPerSecond: number;
}

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const RANGE = new RegExp(String.raw`(\d+)-(\d+)`, "g");
const LINES = {
  physical: /^(?:Physical Damage|D[ée]g[âa]ts physiques) ?: (.+)$/i,
  elemental:
    /^(?:Elemental Damage|Fire Damage|Cold Damage|Lightning Damage|D[ée]g[âa]ts (?:[ée]l[ée]mentaires|de feu|de froid|de foudre)) ?: (.+)$/i,
  chaos: /^(?:Chaos Damage|D[ée]g[âa]ts de chaos) ?: (.+)$/i,
  attacksPerSecond: new RegExp(String.raw`^(?:Attacks per Second|Attaques par seconde) ?: (${NUMBER})`, "i"),
};

const ranges = (text: string): Range[] => [...text.matchAll(RANGE)].map((m) => [Number(m[1]), Number(m[2])]);
const sum = (list: Range[]): Range | undefined =>
  list.length ? list.reduce<Range>((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]) : undefined;

/** Reads the weapon lines of a copied item, or undefined when it has no attack speed. */
export function parseWeaponStats(lines: string[]): WeaponStats | undefined {
  let stats: WeaponStats | undefined;
  const physical: Range[] = [];
  const elemental: Range[] = [];
  const chaos: Range[] = [];
  let aps: number | undefined;
  for (const line of lines) {
    const text = line.trim();
    let m: RegExpExecArray | null;
    if ((m = LINES.attacksPerSecond.exec(text))) aps = Number(m[1].replace(",", "."));
    else if ((m = LINES.physical.exec(text))) physical.push(...ranges(m[1]));
    else if ((m = LINES.chaos.exec(text))) chaos.push(...ranges(m[1]));
    else if ((m = LINES.elemental.exec(text))) elemental.push(...ranges(m[1]));
  }
  if (aps) stats = { physical: sum(physical), elemental, chaos: sum(chaos), attacksPerSecond: aps };
  return stats;
}

export interface WeaponDps {
  physical: number;
  elemental: number;
  chaos: number;
  total: number;
  /** Physical DPS once the weapon has 20% quality, when it has less and can still get it. */
  physicalAtQ20?: number;
}

const average = (r?: Range) => (r ? (r[0] + r[1]) / 2 : 0);

/** The weapon's own "increased Physical Damage" (local to weapons). */
function increasedPhysical(item: ParsedItem): number {
  let total = 0;
  for (const mod of item.mods) {
    if (mod.kind === "implicit") continue;
    for (const line of mod.lines) {
      const m = /^(\d+)(?:\([^)]*\))?% increased Physical Damage$/.exec(line.trim());
      if (m) total += Number(m[1]);
    }
  }
  return total;
}

export function weaponDps(item: ParsedItem): WeaponDps | undefined {
  const w = item.weapon;
  if (!w) return undefined;
  const physical = average(w.physical) * w.attacksPerSecond;
  const elemental = w.elemental.reduce((s, r) => s + average(r), 0) * w.attacksPerSecond;
  const chaos = average(w.chaos) * w.attacksPerSecond;
  const dps: WeaponDps = { physical, elemental, chaos, total: physical + elemental + chaos };
  const quality = item.quality ?? 0;
  if (physical > 0 && quality < 20 && !item.corrupted && !item.mirrored && !item.sanctified) {
    const inc = increasedPhysical(item);
    dps.physicalAtQ20 = (physical * (100 + 20 + inc)) / (100 + quality + inc);
  }
  return dps;
}
