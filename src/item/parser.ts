// Parser for the text Path of Exile 2 puts on the clipboard, in every language of game-words.ts.
// Supports the advanced copy (Ctrl+Alt+C), which annotates each modifier
// with its affix type, name, tier and tags. An item in another language keeps its own texts
// for display; french.ts then finds its English base and mod names.

import { ALL_WORDS, everyWord, firstMatch, GAME_LANGUAGES, GAME_WORDS, isPrefixWord, withoutNotes, type GameLanguage, type GameWords, type HeaderWords } from "./game-words";
import { parseWeaponStats, type WeaponStats } from "./weapon";
import kalguuran from "../data/kalguuran-skills.json";

export type ModKind = "prefix" | "suffix" | "implicit" | "unique" | "other";

export interface ParsedMod {
  kind: ModKind;
  /** Extra words before "Prefix/Suffix Modifier", e.g. "Desecrated". */
  qualifier?: string;
  /** Affix name, e.g. "Minstrel's". */
  name?: string;
  tier?: number;
  tags: string[];
  /** Stat lines, as shown in game (a hybrid mod has several). */
  lines: string[];
}

export type { GameLanguage };

export interface Defences {
  armour?: number;
  evasion?: number;
  energyShield?: number;
}

/** Defence lines of the properties section, one of each language. */
export const DEFENCE_LINES: [keyof Defences, RegExp][] = ALL_WORDS.flatMap((w) => Object.entries(w.defences) as [keyof Defences, RegExp][]);

export interface ParsedItem {
  /** Language of the game client that copied the item. */
  language?: GameLanguage;
  /** Item class as shown in game (in the game's language). */
  itemClassLabel?: string;
  /** Base name as shown in game, for an item in another language than English. */
  baseLabel?: string;
  /** A unique's English name, when the copy is in another language. */
  englishName?: string;
  /** Stat key of a line -> its English one, for the texts this language uses for several stats. */
  statKeys?: Record<string, string>;
  itemClass: string;
  rarity: string;
  /** Rare/unique name. Undefined for normal and magic items. */
  name?: string;
  /** Base type for normal/rare/unique items; full name line for magic items. */
  baseType: string;
  itemLevel?: number;
  /** "Requires: Level 61": the character level needed to use it. */
  requiredLevel?: number;
  quality?: number;
  /** Catalyst category as copied, distinct from ordinary equipment quality. */
  qualityType?: string;
  /** Socket count only; clipboard S markers do not identify the installed augments. */
  augmentSockets?: number;
  gem?: { kind: "skill" | "support"; level?: number; supportSockets?: number; kalguuran?:boolean; augmentedLevel?:boolean };
  corrupted: boolean;
  /** Sanctified (Omen of Sanctification) or Mirrored: can't be modified any more. */
  sanctified?: boolean;
  mirrored?: boolean;
  unidentified: boolean;
  /** Tier shown on some unidentified items, e.g. "Unidentified (Tier 2)"; gone once identified. */
  unidentifiedTier?: number;
  /** True when the text comes from the advanced copy (Ctrl+Alt+C). */
  isAdvancedCopy: boolean;
  runes: string[];
  enchants: string[];
  /** "Grants Skill: Level 17 Withering Presence" lines (some uniques), outside the modifiers. */
  grantedSkills?: string[];
  grantedSkillLevels?: { name: string; level: number }[];
  /** Allocated notables outside the modifiers (Distorted Amulet). Anointed ones are in `enchants`. */
  allocations?: string[];
  mods: ParsedMod[];
  /** Damage and attack speed, for weapons. */
  weapon?: WeaponStats;
  /** Armour, evasion and energy shield as shown (quality and the item's mods included). */
  defences?: Defences;
  /** The properties section's lines as shown ("Monster Pack Size: +17% (augmented)"…). */
  properties?: string[];
  /** Stackable items (currency, essences…): how many are in the stack. */
  stackSize?: number;
}

const SKILL_LINES = everyWord((w) => w.skill);
const LEVEL_FIRST = ALL_WORDS.filter((w) => w.levelFirst).map((w) => w.skillLevel);
const LEVEL_LAST = ALL_WORDS.filter((w) => !w.levelFirst).map((w) => w.skillLevel);
const SKILL_NUMBERS = everyWord((w) => w.skillNumber);
/** The skill a line grants and its level ("Grants Skill: Level 17 X"; in some languages the level comes last);
 *  `level` undefined when the line has none. */
export function grantedSkill(line: string): { name: string; level?: number } | undefined {
  const said = firstMatch(SKILL_LINES, line)?.[1];
  if (!said) return undefined;
  const first = firstMatch(LEVEL_FIRST, said);
  if (first) return { name: first[2]!, level: Number(first[1]) };
  const last = firstMatch(LEVEL_LAST, said);
  // "(augmented)" stays with the name, as when the level comes first.
  return last ? { name: last[1]! + (last[3] ?? ""), level: Number(last[2]) } : { name: said };
}
/** The same line at another level, in its own language. */
export function withSkillLevel(line: string, level: number): string {
  const re = SKILL_NUMBERS.find((r) => r.test(line));
  return re ? line.replace(re, `$1${level}$2`) : line;
}

export const SECTION_SEPARATOR = "--------";

const MOD_HEADER =
  /^\{ (?:(.+?) )?(Prefix|Suffix|Implicit|Unique) Modifier(?: "([^"]*)")?(?: \((?:Tier|Rank): (\d+)\))?(?: [—–-] (.+?))? \}$/;

/**
 * Modifier header of another language, e.g. { Préfixe : « Name » (Palier : 7) — Vie }. Read loosely
 * (words in any order), since the exact layout varies with the qualifiers.
 */
function localizedModHeader(line: string, words: HeaderWords): RegExpExecArray | null {
  const outer = /^\{ (.+) \}$/.exec(line);
  if (!outer) return null;
  const [body, tags] = outer[1].split(" — ");
  const kind = words.prefix.test(body)
    ? "Prefix"
    : words.suffix.test(body)
      ? "Suffix"
      : words.implicit.test(body)
        ? "Implicit"
        : words.unique.test(body)
          ? "Unique"
          : undefined;
  if (!kind) return null;
  const qualifiers = [
    words.fractured.test(body) ? "Fractured" : "",
    words.desecrated.test(body) ? "Desecrated" : "",
    words.crafted.test(body) ? "Crafted" : "",
    words.vaal?.test(body) ? "Vaal" : "",
  ].filter(Boolean);
  const name = /[«"]\s*([^»"]+?)\s*[»"]/.exec(body)?.[1];
  const tier = words.tier.exec(body)?.[1];
  const match = [line, qualifiers.join(" ") || undefined, kind, name, tier, tags] as unknown as RegExpExecArray;
  return match;
}

/** Kalguuran skill gems, by their English name (for another language: once it is known). */
export function markKalguuran(item: ParsedItem) {
  if (item.gem?.kind === "skill" && kalguuran.skills.includes(item.baseType)) item.gem.kalguuran = true;
}

const MARKS = ALL_WORDS.flatMap((w) => Object.entries(w.marks ?? {}));
/** The game's own marks around a term ("[Resistance|抗性]"), which some Chinese texts leave on the copy; one of them is never closed. */
const bareTerms = (line: string) => (line.includes("[") ? line.replace(/\[[^\][|]*\|([^\][|]*)\]/g, "$1").replace(/\[[A-Za-z]+\|/g, "") : line);
/** Full-width digits, "+" and "%" a Chinese text could hold. */
const halfWidth = (line: string) => line.replace(/[０-９＋％]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
/** "(룬)" → "(rune)": most languages' copies keep the English word. */
function englishMark(line: string): string {
  if (!line.includes("(")) return line;
  const mark = MARKS.find(([local]) => line.includes(` (${local})`));
  return mark ? line.replace(` (${mark[0]})`, ` (${mark[1]})`) : line;
}

export function parseItem(text: string): ParsedItem | null {
  const lines = text.replace(/\r/g, "").replace(/[\u00a0\u202f]/g, " ").split("\n").map((l) => withoutNotes(englishMark(bareTerms(halfWidth(l.trimEnd())))));
  const sections: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line === SECTION_SEPARATOR) {
      sections.push(current);
      current = [];
    } else if (line !== "") {
      current.push(line);
    }
  }
  sections.push(current);
  // An item the character can't use says so first, and its name comes in a section of its own.
  const notice = sections[0]?.findIndex((l) => ALL_WORDS.some((w) => w.cannotUse && l.startsWith(w.cannotUse))) ?? -1;
  if (notice >= 0 && sections.length > 1) sections.splice(0, 2, [...sections[0]!.filter((_, i) => i !== notice), ...sections[1]!]);

  const header = sections[0] ?? [];
  const language = GAME_LANGUAGES.find((lang) => header.some((l) => GAME_WORDS[lang].itemClass.test(l))) ??
    (header.includes("Rarity: Gem") && sections.some(s=>s.some(l=>l.startsWith("Place one or more Skill Gems into this Meta Gem"))) ? "en" : undefined);
  if (!language) return null;
  const labels = GAME_WORDS[language];
  const find = (re: RegExp) => header.map((l) => re.exec(l)?.[1]).find(Boolean)?.trim();
  const itemClass = find(labels.itemClass) ?? (header.includes("Rarity: Gem") ? "Skill Gems" : undefined);
  const rarityText = find(labels.rarity);
  if (!itemClass || !rarityText) return null;
  const rarity = labels.rarities[rarityText] ?? rarityText;

  const nameLines = header.filter((l) => !labels.itemClass.test(l) && !labels.rarity.test(l));
  const item: ParsedItem = {
    language,
    itemClassLabel: itemClass,
    itemClass,
    rarity,
    name: nameLines.length >= 2 ? nameLines[0] : undefined,
    baseType: nameLines[nameLines.length - 1] ?? "",
    corrupted: false,
    unidentified: false,
    isAdvancedCopy: false,
    runes: [],
    enchants: [],
    mods: [],
  };
  const gemKind = labels.gems[itemClass.replace("’", "'")];
  // The word for the rarity isn't known in every language; the class tells enough.
  if(gemKind) { item.gem={kind:gemKind}; item.rarity="Gem"; }
  markKalguuran(item);

  for (const section of sections.slice(1)) {
    parseSection(section, item, labels);
  }
  // The properties section comes first, before any modifier.
  if (sections[1] && !sections[1].some((l) => /^\{ /.test(l))) item.properties = [...sections[1]];
  item.weapon = sections[1] ? parseWeaponStats(sections[1]) : undefined;
  for (const line of sections[1] ?? []) {
    for (const [key, re] of DEFENCE_LINES) {
      const m = re.exec(line.trim());
      if (m) (item.defences ??= {})[key] = Number(m[1]);
    }
  }
  return item;
}

const LEVELS = everyWord((w) => w.level), REQUIRES = everyWord((w) => w.requires), REQUIREMENTS = everyWord((w) => w.requirements);
const STACKS = everyWord((w) => w.stack), SOCKETS = everyWord((w) => w.sockets), CATALYSTS = everyWord((w) => w.catalyst);

function parseSection(section: string[], item: ParsedItem, labels: GameWords): void {
  if (section.length === 0) return;

  for (const line of section) {
    if(item.gem){
      const level=firstMatch(LEVELS,line);
      if(level) { item.gem.level=Number(level[1]); if(/\(augmented\)/.test(line))item.gem.augmentedLevel=true; }
      const support=firstMatch(SOCKETS,line)?.[1];
      if(support && /^(?:G\s*)+$/.test(support)) item.gem.supportSockets=(support.match(/G/g)??[]).length;
    }
    const itemLevel = labels.itemLevel.exec(line);
    if (itemLevel) item.itemLevel = Number(itemLevel[1]);
    // "Requires: Level 61, 42 Dex" (French: "Nécessite : Niveau 61"), or a "Requirements:"
    // section with a "Level: 61" line.
    const required = firstMatch(REQUIRES, line) ?? (REQUIREMENTS.some((re) => re.test(section[0])) ? firstMatch(LEVELS, line) : null);
    if (required) item.requiredLevel = Number(required[1]);
    const stack = firstMatch(STACKS, line);
    if (stack) item.stackSize = Number(stack[1].replace(/[\s.,\u00a0]/g, ""));
    const quality = labels.quality.exec(line);
    if (quality) item.quality = Number(quality[1]);
    const catalyst = firstMatch(CATALYSTS, line);
    if (catalyst) { item.qualityType = catalyst[1]; item.quality = Number(catalyst[2]); }
    const sockets = firstMatch(SOCKETS, line);
    if (sockets && /^(?:S\s*)*$/.test(sockets[1])) item.augmentSockets = (sockets[1].match(/S/g) ?? []).length;
    if (labels.corrupted.includes(line)) item.corrupted = true;
    if (line === labels.sanctified) item.sanctified = true;
    if (line === labels.mirrored) item.mirrored = true;
    if (line === labels.unidentified || line.startsWith(`${labels.unidentified} (`)) {
      item.unidentified = true;
      const tier = labels.unidentifiedTier.exec(line);
      if (tier) item.unidentifiedTier = Number(tier[1]);
    }
  }

  const headerOf = (l: string) => (labels.header ? localizedModHeader(l, labels.header) : MOD_HEADER.exec(l));
  // Lines under a modifier header belong to that modifier: only the ones before it are read here.
  const firstHeader = section.findIndex((l) => headerOf(l));
  const loose = (firstHeader < 0 ? section : section.slice(0, firstHeader)).filter((l) => l.startsWith(labels.allocatesGlued ? labels.allocates : `${labels.allocates} `));
  const anointed = loose.filter((l) => l.endsWith(" (enchant)"));
  item.enchants.push(...anointed.map((l) => stripSuffix(l, " (enchant)")));
  const allocations = loose.filter((l) => !anointed.includes(l));
  if (allocations.length) item.allocations = [...new Set([...(item.allocations ?? []), ...allocations])];

  if (section.some((l) => headerOf(l))) {
    item.isAdvancedCopy = true;
    parseAdvancedMods(section, item, headerOf);
    return;
  }

  // Sections without modifier headers: granted skills, runes, enchants, or plain (simple copy) mods.
  const skills = section.filter((l) => grantedSkill(l));
  if (skills.length) item.grantedSkills = [...(item.grantedSkills ?? []), ...skills];
  for(const line of skills){
    const skill=grantedSkill(line);
    if(skill?.level!==undefined) (item.grantedSkillLevels??=[]).push({name:skill.name,level:skill.level});
  }
  if (section.every((l) => l.endsWith(" (rune)"))) {
    item.runes.push(...section.map((l) => stripSuffix(l, " (rune)")));
  } else if (section.every((l) => l.endsWith(" (enchant)"))) {
    item.enchants.push(...section.filter((l) => !anointed.includes(l)).map((l) => stripSuffix(l, " (enchant)")));
  }
}

function parseAdvancedMods(section: string[], item: ParsedItem, headerOf: (l: string) => RegExpExecArray | null): void {
  let mod: ParsedMod | undefined;
  for (const line of section) {
    const header = headerOf(line);
    if (header) {
      const [, qualifier, kind, name, tier, tags] = header;
      mod = {
        kind: kind.toLowerCase() as ModKind,
        qualifier: qualifier || undefined,
        name: name || undefined,
        tier: tier ? Number(tier) : undefined,
        tags: tags ? tags.split(/, ?/) : [],
        lines: [],
      };
      item.mods.push(mod);
    } else if (mod) {
      mod.lines.push(line);
    }
  }
}

function stripSuffix(line: string, suffix: string): string {
  return line.slice(0, -suffix.length);
}

/**
 * Copied with Ctrl+C instead of Ctrl+Alt+C: affix types and tiers are missing. The advanced
 * copy is recognised by its modifier headers, so a Normal item (no modifiers, hence no
 * headers) is never flagged.
 */
export function isSimpleCopy(item: ParsedItem): boolean {
  // An unidentified item has no modifier to read: that isn't a simple copy.
  return !item.isAdvancedCopy && !item.unidentified && item.rarity !== "Normal";
}

export interface AffixSlots {
  prefixes: { used: number; max: number };
  suffixes: { used: number; max: number };
}

const DESECRATED_LINES = everyWord((w) => w.desecratedLine), HIDDEN_LINES = everyWord((w) => w.hidden), PREFIX_LINES = everyWord((w) => w.prefixLine);
/** True for a Desecrated modifier, revealed or not. */
export const isDesecrated = (mod: ParsedMod) => !!mod.qualifier?.includes("Desecrated") || mod.lines.some((l) => !!firstMatch(DESECRATED_LINES, l));
/** True for a Desecrated modifier the Well of Souls hasn't revealed yet. */
export const isUnrevealed = (mod: ParsedMod) => isDesecrated(mod) && mod.lines.some((l) => !!firstMatch(HIDDEN_LINES, l));
/** The side of a hidden modifier; its text says it when the copy doesn't. */
export const hiddenSide = (mod: ParsedMod): "prefix" | "suffix" =>
  mod.kind === "prefix" || mod.kind === "suffix" ? mod.kind : mod.lines.some((l) => !!firstMatch(PREFIX_LINES, l)) ? "prefix" : "suffix";
export const isFractured = (mod: ParsedMod) => !!mod.qualifier?.includes("Fractured");

/**
 * Flasks, charms and relics are Normal or Magic only. Tablets too: only an Atlas passive
 * ("Your Tablets may be upgraded to Rare") can make one Rare, no currency can.
 */
export function canBeRare(item: ParsedItem): boolean {
  return !/\b(Flasks?|Charms?|Tablets?|Relics?)$/.test(item.itemClass);
}

/** "+1 Prefix Modifier allowed", "-1 Suffix Modifier allowed", in the game's languages. */
const LIMIT_LINES = everyWord((w) => w.limit);
/** How many more (or fewer) modifiers of a side these lines allow. */
function limitChange(lines: string[], side: "prefix" | "suffix"): number {
  let n = 0;
  for (const line of lines)
    for (const re of LIMIT_LINES) {
      const m = re.exec(line);
      if (m && isPrefixWord(m.groups?.side ?? m[2]!) === (side === "prefix")) n += Number(m.groups?.n ?? m[1]);
    }
  return n;
}
/** Astrid's Creativity, in the trade site's own texts. */
const CRAFTED_LINES = everyWord((w) => w.crafted);
/** Crafted modifiers the item can have: one (GGG, 0.5.0), and what its own lines add. */
export const craftedLimit = (item: ParsedItem) =>
  [...item.mods.flatMap((m) => m.lines), ...item.runes, ...item.enchants].reduce((n, line) => n + Number(firstMatch(CRAFTED_LINES, line)?.[1] ?? 0), 1);
export const craftedCount = (item: ParsedItem) => item.mods.filter((m) => m.qualifier?.includes("Crafted")).length;

/** A modifier that changes how many prefixes or suffixes the item can have. */
export const changesLimits = (mod: ParsedMod) => (["prefix", "suffix"] as const).some((side) => limitChange(mod.lines, side) !== 0);

/**
 * Maximum number of prefixes or suffixes for an item, per crafting rules; a Rare item's own
 * modifiers can change it, each side on its own. On a Magic item, what they do isn't known.
 */
export function maxAffixes(item: ParsedItem, side: "prefix" | "suffix"): number {
  switch (item.rarity) {
    case "Magic":
      return 1;
    case "Rare":
      return Math.max(0, (item.itemClass.endsWith("Jewel") || item.itemClass === "Jewels" ? 2 : 3) + limitChange(item.mods.flatMap((m) => m.lines), side));
    default:
      return 0;
  }
}

export function affixSlots(item: ParsedItem): AffixSlots {
  const count = (kind: ModKind) => item.mods.filter((m) => m.kind === kind).length;
  return {
    prefixes: { used: count("prefix"), max: maxAffixes(item, "prefix") },
    suffixes: { used: count("suffix"), max: maxAffixes(item, "suffix") },
  };
}
