// Map check: a waystone's or tablet's modifiers, each marked dangerous or wanted by the user's
// profile (one per build), and the waystone's summary (pack size, rarity…).

import type { MapCheck, MapProfile } from "../settings";
import { statKey } from "./french";
import { bareLine } from "./game-words";
import type { ModKind, ParsedItem } from "./parser";

/** Brick: can't run the map with this build. Danger: runnable, but careful. Wanted: worth it. */
export type Mark = "brick" | "danger" | "wanted";

export interface MapLine {
  /** As shown in game. */
  text: string;
  /** English, numbers as "#": what a mark is saved as. */
  key: string;
  kind: ModKind;
  mark?: Mark;
}

/** Waystones and tablets (English item class, the other languages' resolved). */
export function isMapItem(item: ParsedItem): boolean {
  return /^(?:Waystones?|Tablets?)$/i.test(item.itemClass);
}

/** The profile in use (the first when the index is out of range). */
export function activeProfile(check: MapCheck): MapProfile {
  return check.profiles[check.active] ?? check.profiles[0] ?? { name: "Default", brick: [], danger: [], wanted: [] };
}

export function markOf(profile: MapProfile, key: string): Mark | undefined {
  if (profile.brick?.includes(key)) return "brick";
  if (profile.danger.includes(key)) return "danger";
  if (profile.wanted.includes(key)) return "wanted";
  return undefined;
}

/** Every modifier line of the item, with its mark (implicits included, as they change the map too). */
export function mapLines(item: ParsedItem, profile: MapProfile, toEnglish: Record<string, string> | ((line: string) => string | undefined) = {}): MapLine[] {
  const englishKey = (line: string) => (typeof toEnglish === "function" ? toEnglish(line) : toEnglish[statKey(line)]) ?? statKey(line);
  const out: MapLine[] = [];
  for (const mod of item.mods) {
    for (const text of mod.lines) {
      // A reminder line in brackets ("(Evasive monsters…)"), if the game adds one: not a modifier.
      if (/^\(.*\p{L}{3}.*\)$/iu.test(text.trim()) && !/^\(?[+-]?\d/.test(text.trim())) continue;
      // Added by the game: "(implicit)"…, and " — Unscalable Value" on fixed values (Temporal Chains…).
      const bare = bareLine(text);
      const key = englishKey(bare);
      out.push({ text: bare, key, kind: mod.kind, mark: markOf(profile, key) });
    }
  }
  for (const text of item.enchants) {
    const key = englishKey(text);
    out.push({ text, key, kind: "other", mark: markOf(profile, key) });
  }
  return out;
}

/** Neutral → dangerous → brick → wanted → neutral. */
export function nextMark(mark: Mark | undefined): Mark | undefined {
  return mark === undefined ? "danger" : mark === "danger" ? "brick" : mark === "brick" ? "wanted" : undefined;
}

/** How many marks a profile has. */
export function markCount(profile: MapProfile): number {
  return (profile.brick?.length ?? 0) + profile.danger.length + profile.wanted.length;
}

/** The profile with `key` marked `mark` (or unmarked): a new object, the old one untouched. */
export function withMark(profile: MapProfile, key: string, mark: Mark | undefined): MapProfile {
  return {
    ...profile,
    brick: mark === "brick" ? [...new Set([...(profile.brick ?? []), key])] : (profile.brick ?? []).filter((k) => k !== key),
    danger: mark === "danger" ? [...new Set([...profile.danger, key])] : profile.danger.filter((k) => k !== key),
    wanted: mark === "wanted" ? [...new Set([...profile.wanted, key])] : profile.wanted.filter((k) => k !== key),
  };
}

/** The settings with the active profile replaced. */
export function withProfile(check: MapCheck, profile: MapProfile): MapCheck {
  const profiles = check.profiles.length ? [...check.profiles] : [profile];
  profiles[Math.min(check.active, profiles.length - 1)] = profile;
  return { ...check, profiles };
}

/** "Monster Pack Size: +17%": the waystone's summary lines, without "(augmented)". */
export function mapSummary(item: ParsedItem): { label: string; value: string }[] {
  return (item.properties ?? [])
    .map((l) => /^([^:]+):\s*(.+?)(?:\s*\((?:augmented|augmenté)\))?$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ label: m[1], value: m[2] }));
}

/** Every waystone and tablet modifier line, once each, for the options' list ("#" for numbers). */
export function mapModTexts(data: { mods: { domain: string; text: string }[] }): { key: string; text: string; group: "waystone" | "tablet" }[] {
  const out = new Map<string, { key: string; text: string; group: "waystone" | "tablet" }>();
  for (const m of data.mods) {
    if (m.domain !== "area" && m.domain !== "tablet") continue;
    for (const line of m.text.split("\n")) {
      const key = statKey(line);
      if (!out.has(key)) out.set(key, { key, text: line.replace(/[+-]?\(?\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?\)?/g, "#"), group: m.domain === "area" ? "waystone" : "tablet" });
    }
  }
  return [...out.values()].sort((a, b) => (a.group === b.group ? a.text.localeCompare(b.text) : a.group === "waystone" ? -1 : 1));
}
