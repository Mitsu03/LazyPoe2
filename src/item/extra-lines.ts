// The item's lines outside its prefixes and suffixes, for the mod check: implicits, enchantments,
// what its sockets give and the skills it grants. They have no tier and take no slot.
import { knownStat, englishLine, otherStats, statKey } from "./french";
import { bareLine } from "./game-words";
import { instilledOn } from "./instilling";
import { grantedSkill, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";
import { augmentEffects, maybeAugmentEffects, utilityData } from "./utility-crafting";

export interface ExtraLine {
  text: string;
  /** English name of the augment that gives it, only when nothing else could. */
  augment?: string;
}
export interface ExtraGroup { kind: "implicit" | "enchant" | "rune" | "skill"; title: string; lines: ExtraLine[] }

/** A text's stat and its values. */
const read = (text: string) => ({ stat: statKey(text), values: (text.match(/[+-]?\d+(?:\.\d+)?/g) ?? []).map(Number) });
type Read = ReturnType<typeof read>;
const same = (a: Read, b: Read) => a.stat === b.stat && a.values.join() === b.values.join();
/** Effect without its target: "Boots: 5% increased Movement Speed". */
const effectText = (effect: string) => effect.slice(effect.indexOf(": ") + 2);

/** Whether 2 to `sockets` of these effects (the same one several times too) add up to the values. */
function addsUp(values: number[], effects: number[][], sockets: number, used = 0): boolean {
  if (used >= 2 && values.every((v) => Math.abs(v) < 1e-6)) return true;
  return used < sockets && effects.some((e) => addsUp(values.map((v, i) => v - e[i]!), effects, sockets, used + 1));
}

/**
 * The augment a socketed line comes from, only when it is certain: a single augment gives exactly
 * this line on this item class, and no other could, alone, as one line among several, or added up.
 */
export function certainAugment(line: string, item: ParsedItem, itemClass: string | undefined, data: ModData): string | undefined {
  if (!itemClass) return undefined;
  const inEnglish = (text: string) => (item.language === "en" ? text : englishLine(bareLine(text), data));
  // "20% increased effect of Socketed Augment Items": the values shown aren't the augments' own.
  if ([...item.mods.flatMap((m) => m.lines), ...item.enchants, ...item.runes].some((l) => /effect of socketed/i.test(inEnglish(l)))) return undefined;
  // A text that stands for several stats in this language.
  if (item.language !== "en" && (otherStats(bareLine(line), data, item).length || knownStat(bareLine(line), data, item) !== knownStat(bareLine(line), data))) return undefined;
  const wanted = read(inEnglish(line));
  const givers = utilityData.augments.filter((a) => {
    const own = augmentEffects(a, itemClass);
    return own.length === 1 && same(read(effectText(own[0]!)), wanted);
  });
  if (givers.length !== 1) return undefined;
  /** Every line the other augments can put on this item, those of an effect in several lines one by one. */
  const parts = utilityData.augments.flatMap((a) =>
    maybeAugmentEffects(a, itemClass).flatMap((e) => [effectText(e), ...effectText(e).split(", ")]).map((e) => ({ name: a.name, ...read(e) })),
  );
  if (parts.some((p) => p.name !== givers[0]!.name && same(p, wanted))) return undefined;
  const alike = parts.filter((p) => p.stat === wanted.stat && p.values.length === wanted.values.length && p.values.some((v) => v)).map((p) => p.values);
  // The copy says how many sockets there are; without it, more than any item is known to have.
  if (wanted.values.length && addsUp(wanted.values, alike, item.augmentSockets ?? 4)) return undefined;
  return givers[0]!.name;
}

/** The skills the item grants. Left out: the one another shown line (a modifier, a rune…) already gives in full.
 *  A modifier can name its skill without the level: the line with the level is then kept. */
function skillLines(item: ParsedItem): string[] {
  const key = (line: string) => { const skill = grantedSkill(bareLine(line)); return skill && { name: skill.name.toLowerCase(), level: skill.level }; };
  const elsewhere = [...item.mods.flatMap((m) => m.lines), ...item.runes, ...item.enchants].map(key);
  const lines = [...new Set((item.grantedSkills ?? []).map(bareLine))];
  return lines.filter((line) => { const own = key(line); return !elsewhere.some((s) => s && s.name === own?.name && (own.level === undefined || s.level === own.level)); });
}

/** The lines to show above the prefixes. Left out: a unique's implicits, shown with its own modifiers, and
 *  the passives it allocates, shown under its name. */
export function extraLines(item: ParsedItem, itemClass: string | undefined, data: ModData): ExtraGroup[] {
  const instilled = new Set(instilledOn(item).map((i) => i.index));
  const plain = (text: string): ExtraLine => ({ text: bareLine(text) });
  const groups: ExtraGroup[] = [
    { kind: "implicit", title: "Implicit", lines: item.rarity === "Unique" ? [] : item.mods.filter((m) => m.kind === "implicit").flatMap((m) => m.lines.map(plain)) },
    { kind: "enchant", title: "Enchantments", lines: item.enchants.filter((_, i) => !instilled.has(i)).map(plain) },
    { kind: "skill", title: "Granted skills", lines: skillLines(item).map(plain) },
    { kind: "rune", title: "Runes", lines: item.runes.map((text) => ({ text, augment: certainAugment(text, item, itemClass, data) })) },
  ];
  return groups.filter((g) => g.lines.length);
}
