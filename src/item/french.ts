// Game clients in another language: resolve localized bases and mods to canonical English.
// The FrenchData/resolveFrench names remain for compatibility with existing callers.
// French and Spanish texts come from Exiled Exchange 2's data (MIT), built from the game and the
// official trade site; the others from scripts/build-language-data.mjs.

import { bareLine, GAME_LANGUAGES, type GameLanguage } from "./game-words";
import { markKalguuran, type ParsedItem } from "./parser";
import { canSpawn, findBaseName, type BaseDef, type ModData, type ModDef } from "./possible-mods";

export interface FrenchData {
  /** Localized base name -> English base name. */
  bases: Record<string, string>;
  /** English name (currency, omen, essence, bone…) -> localized name. */
  names: Record<string, string>;
  /** Localized stat key -> English stat key (see statKey). */
  toEnglish: Record<string, string>;
  /** English stat key -> localized text, with "#" for each value (legacy field name). */
  toFrench: Record<string, string>;
}

/** What a language with a file of its own adds (src/data/local). */
export interface LocalData extends FrenchData {
  /** A name shared by several bases -> their English names. */
  sameName?: Record<string, string[]>;
  /** Localized unique name -> English one. */
  uniques?: Record<string, string>;
  /** The trade site's own totals, English to local: only shown in a search. */
  pseudo?: Record<string, string>;
  /** Item class as copied -> the English one. */
  classes?: Record<string, string>;
  /** Passive skill number -> localized name. */
  passives?: Record<string, string>;
  /** Localized stat key -> the other English ones the same text stands for. */
  others?: Record<string, string[]>;
  /** Localized stat key -> where each value of the English text is in this one, when the order differs. */
  order?: Record<string, number[]>;
  /**
   * For a language writing numbers where English has words ("Recently": "within the last 4 seconds"), the local stat keys
   * with such numbers or another order: each English stat, where its values are, and the text's own numbers ([place, number]).
   * They aren't in `toEnglish`: read by their key alone, a line's own number could pass for its value.
   */
  forms?: Record<string, LocalForm[]>;
  /** The same for texts only ever shown (an instilled passive's effects), never read on an item. */
  shownForms?: Record<string, LocalForm[]>;
}

type LocalForm = [english: string, places: number[], fixed?: [number, number][]];

/** An English stat a copied line can stand for, and where its values are among the line's numbers when it matters. */
interface LocalStat { english: string; places?: number[] }
/** Every English stat a line's text can stand for in a language, the likeliest first. */
export function localStats(line: string, local: LocalData | undefined): LocalStat[] {
  if (!local) return [];
  const key = statKey(line);
  const forms = local.forms?.[key];
  if (forms) {
    const found = values(line).map((v) => Number.parseFloat(v.replace(/[(+]/g, "").replace(",", ".")));
    return forms.filter(([, , fixed]) => (fixed ?? []).every(([at, n]) => found[at] === n)).map(([english, places]) => ({ english, places }));
  }
  const first = local.toEnglish[key];
  if (!first) return [];
  const all = [first, ...(local.others?.[key] ?? [])];
  // "+5% to Maximum Quality" and "Maximum Quality is 40%" are the same words in Korean, but for the "+".
  if (all.length > 1 && !/[+-]\(?\d/.test(line)) all.sort((a, b) => Number(/ is #%?$/.test(b)) - Number(/ is #%?$/.test(a)));
  return all.map((english) => ({ english, places: local.order?.[key] }));
}
/** What a line is remembered by in `ParsedItem.statKeys`: its text, with its numbers when they tell two stats apart. */
const memoryKey = (line: string, local: LocalData | undefined) => (local?.forms?.[statKey(line)] ? line.toLowerCase() : statKey(line));

/** The languages other than English, in the order a line's text is looked up. */
const LOCAL_LANGUAGES = GAME_LANGUAGES.filter((l): l is Exclude<GameLanguage, "en"> => l !== "en");
/** A language's own texts; undefined in English, or when the data has none. */
export const localData = (data: ModData, language: string | undefined): LocalData | undefined =>
  LOCAL_LANGUAGES.some((l) => l === language) ? data[language as Exclude<GameLanguage, "en">] : undefined;

/** The clients in other languages can leave an affinity's name in English ("賦予Lesser Bewitchment Affinity"), even
 *  where the trade site translates it: that name is one stat's. */
function affinityStat(line: string, data: ModData): string | undefined {
  const name = /[a-z' ]+ affinity$/.exec(statKey(line))?.[0].trim().split(" ") ?? [];
  return name.map((_, i) => `grants ${name.slice(i).join(" ")}`).find((key) => data.trade?.[key]);
}
/** The English stat key of a copied line, whatever its language; undefined for a text no language knows. */
export function knownStat(line: string, data: ModData, item?: ParsedItem): string | undefined {
  const own = item && localData(data, item.language);
  const told = item?.statKeys?.[memoryKey(line, own)];
  if (told) return told;
  // A text of the trade site as it is, in English: no language's own ("Vaal Pact" on any copy).
  if (data.trade?.[statKey(line)]) return statKey(line);
  for (const language of LOCAL_LANGUAGES) {
    const english = localStats(line, data[language])[0]?.english;
    if (english) return english;
  }
  return affinityStat(line, data);
}
/** The line in English, in small letters, with its own values; as it is when no language knows it. */
export function englishLine(line: string, data: ModData): string {
  const key = knownStat(line, data);
  if (!key) return line;
  const found = englishOrder(line, values(line), data, key);
  let i = 0;
  return key.replace(/#/g, () => found[i++] ?? "#");
}
/** The other English stats a line's text can stand for, unless the item itself told which one it is. */
export const otherStats = (line: string, data: ModData, item: ParsedItem): string[] => {
  const local = localData(data, item.language);
  if (item.statKeys?.[memoryKey(line, local)]) return [];
  // Only those whose value is the same number of the line.
  const [first, ...others] = localStats(line, local);
  return others.filter((o) => o.places?.join() === first!.places?.join()).map((o) => o.english);
};
/** The line's values in the order of the English text, without the numbers this language adds; `english`: the stat it was read as. */
export function englishOrder<T>(line: string, found: T[], data: ModData, english?: string): T[] {
  for (const language of LOCAL_LANGUAGES) {
    const stats = localStats(bareLine(line), data[language]);
    const order = (stats.find((s) => s.english === english) ?? stats[0])?.places;
    if (order) return order.every((i) => i < found.length) ? order.map((i) => found[i]!) : found;
  }
  return found;
}

/** Stat text with every number or range as "#", for matching across languages (same as the data script).
 *  "ё" is often written "е" in Russian; the Chinese client puts a space around some of its numbers, or an invisible one. */
const HAN_SPACES = /\u200b|(?<=[\p{Script=Han}，、：]) | (?=\p{Script=Han})/gu;
export function statKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[+-]?\(?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:[.,]\d+)?)?\)?(?:\([^)]*\))?/g, "#")
    .replace(/[+-]#/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ё/g, "е")
    .replace(HAN_SPACES, "");
}

/** English item class as shown in game, from the mod data's class (items of other languages only). */
const CLASS_LABELS: Record<string, string> = {
  Jewel: "Jewels",
  Map: "Waystones",
  LifeFlask: "Life Flasks",
  ManaFlask: "Mana Flasks",
  UtilityFlask: "Charms",
  TowerAugmentation: "Tablet",
  AssassinCoin: "Coins",
  Staff: "Staves",
  Warstaff: "Quarterstaves",
  TrapTool: "Traps",
  TowerShield: "Shields",
  CrestShield: "Shields",
  Targe: "Shields",
  Buckler: "Bucklers",
  Focus: "Foci",
  "Body Armour": "Body Armours",
  Gloves: "Gloves",
  Boots: "Boots",
};
export const classLabel = (repoeClass: string) => CLASS_LABELS[repoeClass] ?? `${repoeClass}s`;

const foldYo = (text: string) => text.replace(/ё/g, "е").replace(/Ё/g, "Е");
/** Names by their text without "ё": once per table. */
const folded = new WeakMap<object, Map<string, string>>();
function lookUp(table: Record<string, string>, reverse = false): Map<string, string> {
  let map = folded.get(table);
  if (!map) {
    map = new Map();
    for (const [key, value] of Object.entries(table)) {
      const [from, to] = reverse ? [value, key] : [key, value];
      if (!map.has(foldYo(from))) map.set(foldYo(from), to);
    }
    folded.set(table, map);
  }
  return map;
}

/** Gems that have the same name in a language, by the kind the copy's item class tells ("Слияние стихий"). */
const GEM_KINDS: Record<string, "skill" | "support"> = {
  Blasphemy: "skill", Profanity: "support",
  Despair: "skill", Desperation: "support",
  "Elemental Conflux": "skill", "Elemental Confluence": "support",
  "Gathering Storm": "skill", "Advancing Storm": "support",
};
/** The English name of something that isn't a base. Undefined when several have this name and nothing tells which one
 *  was copied: another item's price would be worse than none. */
function englishName(item: ParsedItem, local: LocalData): string | undefined {
  const label = foldYo(item.baseType);
  const found = lookUp(local.names, true).get(label);
  if (!found) return undefined;
  const all = Object.keys(local.names).filter((name) => foldYo(local.names[name]!) === label);
  if (all.length < 2) return found;
  const fitting = item.gem ? all.filter((name) => GEM_KINDS[name] === item.gem!.kind) : [];
  return fitting.length === 1 ? fitting[0] : undefined;
}

/** The base among those sharing a name: the one whose own defences the copy shows, then the best one its level allows. */
function sameNameBase(names: string[], item: ParsedItem, data: ModData): string | undefined {
  const defences = (b: BaseDef | undefined) => (["armour", "evasion", "energyShield"] as const).filter((k) => b?.props?.[k]).join();
  const shown = (["armour", "evasion", "energyShield"] as const).filter((k) => item.defences?.[k]).join();
  const fits = names.filter((n) => defences(data.bases[n]) === shown);
  const level = (n: string) => data.bases[n]?.level ?? 0;
  const sorted = [...(fits.length ? fits : names)].sort((a, b) => level(b) - level(a));
  return sorted.find((n) => level(n) <= (item.requiredLevel ?? 0)) ?? sorted[sorted.length - 1];
}

/** Hangul before or after a name: it is part of a longer word ("창", a spear, in "창백한"). */
const insideWord = (label: string, name: string) => {
  for (let at = label.indexOf(name); at >= 0; at = label.indexOf(name, at + 1))
    if (!/\p{Script=Hangul}/u.test(label[at - 1] ?? "") && !/\p{Script=Hangul}/u.test(label[at + name.length] ?? "")) return false;
  return true;
};
/** A Chinese base ends the name, right after the affixes ("安穩的衝突之譴責魔符"): what follows its affixes when the
 *  copy names them, else the longest name it ends with. */
function chineseBase(item: ParsedItem, label: string, bases: Map<string, string>): string | undefined {
  const affixes = (["prefix", "suffix"] as const).map((kind) => item.mods.find((m) => m.kind === kind)?.name);
  let rest = label.replace(/^(?:精良的|卓越的?) ?/, "");
  for (const name of affixes) {
    if (name && rest.startsWith(name)) rest = rest.slice(name.length).trimStart();
    // A suffix alone comes last: "聖禮箭袋 串起之".
    else if (name && rest.endsWith(` ${name}`)) rest = rest.slice(0, -name.length).trimEnd();
  }
  if (bases.has(rest)) return rest;
  let found: string | undefined;
  for (const known of bases.keys()) if ((label.endsWith(known) || label.startsWith(`${known} `)) && known.length > (found?.length ?? 0)) found = known;
  return found;
}
/** English base of a localized name line (magic items wrap it with affix names). */
function englishBase(item: ParsedItem, local: LocalData, data: ModData): string | undefined {
  const label = foldYo(item.baseType);
  const bases = lookUp(local.bases);
  let name = bases.has(label) ? label : undefined;
  if (!name && item.language === "zh-Hant") name = chineseBase(item, label, bases);
  else if (!name) for (const known of bases.keys()) if (label.includes(known) && (!name || known.length > name.length) && !insideWord(label, known)) name = known;
  if (!name) return undefined;
  const same = Object.entries(local.sameName ?? {}).find(([n]) => foldYo(n) === name)?.[1];
  return (same && sameNameBase(same, item, data)) ?? bases.get(name);
}

/** The mod's lines in the order of the copied ones, which can differ from the data's (hybrid modifiers);
 *  undefined when they aren't the same. `keys`: for each copied line, the keys its text can stand for. */
function matchLines(def: ModDef, keys: string[][]): string[] | undefined {
  const left = def.text.split("\n").map(statKey);
  if (left.length !== keys.length) return undefined;
  const found: string[] = [];
  for (const can of keys) {
    const at = left.findIndex((line) => can.includes(line));
    if (at < 0) return undefined;
    found.push(...left.splice(at, 1));
  }
  return found;
}
/** Mods of a base with these lines, best tier first. */
const familyOf = (pool: ModDef[], kind: string, keys: string[][]): ModDef[] =>
  pool.filter((d) => d.kind === kind && matchLines(d, keys)).sort((a, b) => b.level - a.level);

/** Of the stats one text can stand for, the likeliest on this item: those about maps on a map item only, then
 *  one the trade site knows for this kind of modifier. */
function likelyStat(keys: string[], kind: string, item: ParsedItem, data: ModData): string {
  const onMap = /^(?:Waystones?|Tablets?)$/.test(item.itemClass);
  const place = keys.filter((k) => /\bmaps?\b/.test(k) === onMap);
  const left = place.length ? place : keys;
  return left.find((k) => (kind === "implicit" ? data.trade?.[k]?.i : data.trade?.[k]?.e)) ?? left[0]!;
}

/**
 * Rewrites a localized item in place so the rest of the app can use it: English base, item class
 * and affix names (found from the stat texts and the tier). Display texts stay in the copied language.
 */
export function resolveFrench(item: ParsedItem, data: ModData): ParsedItem {
  const local = localData(data, item.language);
  if (!local) return item;
  if (item.rarity === "Unique" && item.name) {
    const unique = local.uniques && lookUp(local.uniques).get(foldYo(item.name));
    if (unique) item.englishName = unique;
  }
  // Some players keep the item names in English in a game of another language.
  const english = englishName(item, local);
  const base = englishBase(item, local, data) ?? (english ? undefined : findBaseName(item, data));
  if (!base) {
    // Not equipment: currency, gems, omens… by their exact name.
    if (english) {
      item.baseLabel = item.baseType;
      item.baseType = english;
    }
    item.itemClass = (local.classes && lookUp(local.classes).get(foldYo(item.itemClass))) ?? (item.gem ? (item.gem.kind === "skill" ? "Skill Gems" : "Support Gems") : item.itemClass);
    markKalguuran(item);
    return item;
  }
  item.baseLabel = item.baseType;
  item.baseType = base;
  item.itemClass = classLabel(data.bases[base]?.itemClass ?? item.itemClass);
  const pool = [...data.mods, ...data.desecrated];
  // The copied tier counts the tiers of this base: boots have fewer than a body armour.
  const own = pool.filter((d) => canSpawn(d, data.bases[base]));
  const chosen = (line: string, english: string) => {
    if (localStats(line, local).length > 1) (item.statKeys ??= {})[memoryKey(line, local)] = english;
  };
  for (const mod of item.mods) {
    const keys = mod.lines.map((l) => {
      const stats = localStats(bareLine(l), local);
      return stats.length ? stats.map((s) => s.english) : [statKey(bareLine(l))];
    });
    let def: ModDef | undefined;
    if (mod.kind === "prefix" || mod.kind === "suffix") {
      const ofBase = familyOf(own, mod.kind, keys);
      const family = ofBase.length ? ofBase : familyOf(pool, mod.kind, keys);
      def = mod.tier ? family[mod.tier - 1] : family[0];
      if (def) mod.name = def.name;
    }
    const lines = def && matchLines(def, keys);
    mod.lines.forEach((line, i) => chosen(bareLine(line), lines?.[i] ?? likelyStat(keys[i]!, mod.kind, item, data)));
  }
  return item;
}

/** Values of an English mod text ("+(80-89)", "48", "(1-4)"…), in order. */
const values = (text: string) =>
  text.match(/[+-]?\(?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:[.,]\d+)?)?\)?(?:\([^)]*\))?/g) ?? [];

/** Localized version of an English mod text (each line), or the English text when unknown. */
export function frenchModText(text: string, local: LocalData | undefined): string {
  if (!local) return text;
  return text
    .split("\n")
    .map((line) => {
      const template = local.toFrench[statKey(line)];
      if (!template) return line;
      const v = values(line);
      const key = statKey(template);
      const order = (local.forms?.[key] ?? local.shownForms?.[key])?.find(([english]) => english === statKey(line))?.[1] ?? local.order?.[key];
      let i = 0;
      // A number the text has of its own keeps its place and is written as it is.
      return template.replace(/#|\d+(?:\.\d+)?/g, (own) => { const at = i++; return own === "#" ? v[order ? order.indexOf(at) : at] ?? "#" : own; });
    })
    .join("\n");
}
