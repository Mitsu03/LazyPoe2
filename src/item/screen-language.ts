/**
 * Screen read of a French or Spanish game: each modifier line read is put back in English, with its own values,
 * so the tiers come from the very same matching as with an English game. Windows' English OCR reads the accented
 * letters well enough. A line that could be two modifiers, or whose numbers don't fit the text, isn't recognised.
 */
import screen from "../data/local/screen.json";
import { statKey, type LocalData } from "./french";
import type { ModData, ModFamily } from "./possible-mods";
import { nameLike } from "./screen-base";
import { charCounts, cleanOcr, matchNames, similarity, similarityBound, values, VALUE_GROUP, type CharCounts, type NameMatch, type ScreenLine } from "./screen-read";

export type ScreenLanguage = "en" | "fr" | "es";
const LOCAL = ["fr", "es"] as const;

interface LanguageTexts {
  /** [local key, English keys, where each value of the English text is in this one when the order differs]. */
  lines: [string, string[], number[]?][];
  /** English name -> names of the game mod-data.json lacks, or writes otherwise. */
  names: Record<string, string[]>;
}
const TEXTS = screen as unknown as Record<(typeof LOCAL)[number], LanguageTexts>;

const plainLetters = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/œ/gi, "oe").replace(/æ/gi, "ae");
/** A text read, its accents left out (the OCR reads them, or not) and its usual slips corrected. */
const cleaned = (text: string) => cleanOcr(plainLetters(text));
/** Letters, "#" for each value and "%", without spaces: "+19% À la Résistance" and "+19%A LA RESISTANCE" are the same. */
const flat = (text: string) => text.toLowerCase().replace(/(\d)\s*\(\s*-?[\d.,]+\s*[-–]\s*-?[\d.,]+\s*\)/g, "$1").replace(VALUE_GROUP, "#").replace(/[^a-z#%]+/g, "");
/** What the OCR makes of these languages' words: "ACUMULAC16N", "T6TEMS", "IJN", "SEIJIL". */
function localSlips(text: string, language: (typeof LOCAL)[number]): string {
  const read = plainLetters(text);
  return language === "fr" ? read.replace(/ij/gi, "u") : read.replace(/(?<=[a-z])[1l]6(?=n)/gi, "io").replace(/(?<=[a-z])6(?=[a-z])/gi, "o").replace(/(?<=[a-z])0\b/gi, "o").replace(/\bijn\b/gi, "un");
}
const count = (text: string, char: string) => text.split(char).length - 1;

interface Template { flat: string; counts: CharCounts; values: number; percents: number; english: string[]; order?: number[] }
const templateCache = new WeakMap<ModData["mods"], Map<ScreenLanguage, Template[]>>();
/** Every modifier line of the data in this language. */
function templates(language: ScreenLanguage, data: ModData): Template[] {
  let all = templateCache.get(data.mods);
  if (!all) templateCache.set(data.mods, (all = new Map()));
  let list = all.get(language);
  if (list) return list;
  const wanted = new Set([...data.mods, ...data.desecrated].flatMap((m) => m.text.split("\n")).map(statKey));
  let texts: LanguageTexts["lines"];
  if (language === "en") texts = [...wanted].map((key) => [key, [key]]);
  else {
    texts = TEXTS[language].lines.map(([key, english, order]) => [key, english.filter((e) => wanted.has(e)), order] as LanguageTexts["lines"][number]).filter(([, english]) => english.length);
    // Data newer than this version of the app may bring texts of its own.
    const known = new Set(texts.flatMap(([, english]) => english));
    for (const [key, english] of Object.entries(data[language]?.toEnglish ?? {}))
      if (wanted.has(english) && !known.has(english) && key !== english && count(key, "#") === count(english, "#")) texts.push([key, [english]]);
  }
  // The modifiers of the uniques revealed at the Well of Souls, in the game's own words. Their values keep their order.
  const inWell = Object.values(data.wellUniques ?? {}).flatMap((u) => u.mods);
  for (const { text, local } of inWell) {
    const own = language === "en" ? text : local[language];
    if (own && count(statKey(own), "#") === count(statKey(text), "#")) texts.push([statKey(own), [statKey(text)]]);
  }
  const byFlat = new Map<string, Template>();
  for (const [key, english, order] of texts) {
    const shape = flat(plainLetters(key));
    const same = byFlat.get(shape);
    if (same) same.english = [...new Set([...same.english, ...english])];
    else byFlat.set(shape, { flat: shape, counts: charCounts(shape), values: count(shape, "#"), percents: count(shape, "%"), english, order });
  }
  all.set(language, (list = [...byFlat.values()]));
  return list;
}

const MIN_SCORE = 0.8;
interface Found { template: Template; slips: number; values: number[] }
/** The modifier line this text is; undefined when none is close enough, or two are. */
function find(text: string, language: ScreenLanguage, data: ModData): Found | undefined {
  // Windows often reads the game's "%" as "96" ("18%": "1896"): only tried when the text makes no sense without.
  const known = language === "en" ? text : localSlips(text, language);
  const percent = known.replace(/(\d)96(?![\d.,%])/g, "$1%");
  return findText(known, language, data) ?? (percent === known ? undefined : findText(percent, language, data));
}
function findText(text: string, language: ScreenLanguage, data: ModData): Found | undefined {
  const clean = cleaned(text);
  const shape = flat(clean);
  if (shape.replace(/[#%]/g, "").length < 4) return undefined;
  const read = values(clean);
  const [counts, numbers, percents] = [charCounts(shape), count(shape, "#"), count(shape, "%")];
  if (read.length !== numbers) return undefined;
  // "19% À" read "198 À": the "%" is gone, and the number is wrong with it.
  const list = templates(language, data).filter((t) => t.values === numbers && t.percents === percents);
  /** The letters to change to get this text, when it is `most` at most. */
  const slipsTo = (t: Template, most: number) => {
    const longest = Math.max(shape.length, t.flat.length);
    if ((1 - similarityBound(shape, counts, t.flat, t.counts)) * longest > most + 1e-9) return Infinity;
    return Math.round((1 - similarity(shape, t.flat)) * longest);
  };
  const same = list.find((t) => t.flat === shape);
  if (same) return { template: same, slips: 0, values: read };
  let best: Found | undefined;
  for (const template of list) {
    const most = (1 - MIN_SCORE) * Math.max(shape.length, template.flat.length);
    const slips = slipsTo(template, Math.min(most, best?.slips ?? Infinity));
    if (slips <= most + 1e-9 && (!best || slips < best.slips)) best = { template, slips, values: read };
  }
  if (!best) return undefined;
  // Another modifier nearly as close, or a word missing that tells two apart ("… to Resistance").
  const doubt = Math.max(best.slips + 1, 2 * best.slips);
  return list.some((t) => t !== best.template && slipsTo(t, doubt) <= doubt) ? undefined : best;
}

/** Words a modifier goes on with on its next line, never starts with. */
const GOES_ON = /^(?:et|ou|de|du|des|d|l|la|le|les|a|au|aux|par|pour|sur|avec|en|dans|que|qui|lors|lorsque|quand|pendant|y|o|u|e|del|al|con|por|para|cada|cuando|durante|el|los|las|un|una|tu|tus|vos|votre|contre|contra|sobre|si|se|ne|pas|no)\b/i;

/** The line right under this one, close to it: the rest of a modifier too long for its column. */
function below(top: ScreenLine, lines: ScreenLine[], reach = 1.9): ScreenLine | undefined {
  const centre = (l: ScreenLine) => l.x + l.width / 2;
  return lines
    .filter((l) => l.y > top.y + top.height / 2 && l.y - top.y <= reach * Math.max(top.height, l.height) && (Math.abs(centre(l) - centre(top)) <= 2 * top.height || Math.abs(l.x - top.x) <= top.height))
    .sort((a, b) => a.y - b.y)[0];
}

/** Text the OCR cut off this line, on the same row: what is left may be another modifier. */
const cut = (line: ScreenLine, lines: ScreenLine[]) =>
  lines.some((l) => {
    if (l === line || Math.abs(l.y + l.height / 2 - line.y - line.height / 2) > Math.max(l.height, line.height) / 2) return false;
    const gap = Math.max(l.x - line.x - line.width, line.x - l.x - l.width);
    return gap <= 1.2 * Math.max(l.height, line.height) && plainLetters(l.text).replace(/[^a-z]/gi, "").length > 2;
  });

const letters = (text: string) => flat(text).replace(/[#%]/g, "");
/** A modifier line, but for its numbers the OCR lost. */
const looksLikeOne = (text: string, language: ScreenLanguage, data: ModData) => {
  const read = letters(cleaned(text));
  const counts = charCounts(read);
  return templates(language, data).some((t) => {
    const other = letters(t.flat);
    return similarityBound(read, counts, other, charCounts(other)) >= MIN_SCORE && similarity(read, other) >= MIN_SCORE;
  });
};
/** The English modifier a text found is, among those of the item; undefined when it could be several. */
function englishOf(found: Found | undefined, wanted: Set<string>): string | undefined {
  const english = found?.template.english ?? [];
  const fits = english.length === 1 ? english : english.filter((e) => wanted.has(e));
  return fits.length === 1 ? fits[0] : undefined;
}
/** Something close above or under this modifier wasn't understood, or one line between was missed: they may be one
 *  modifier of several lines, whose tiers aren't those of this line alone. */
const halfRead = (block: ScreenLine[], english: string, lines: ScreenLine[], long: string[][], wanted: Set<string>, language: (typeof LOCAL)[number], data: ModData) => {
  const [first, last] = [block[0]!, block[block.length - 1]!];
  return lines.some((l) => {
    if (block.includes(l) || /:|\b(?:niveau|nivel)\b/i.test(l.text) || !/\p{L}{3}/u.test(l.text)) return false;
    const [top, bottom] = l.y < first.y ? [l, first] : [last, l];
    if (below(top, lines, 3) !== bottom) return false;
    const other = englishOf(find(l.text, language, data), wanted);
    if (below(top, lines)) return !other && (/\d/.test(l.text) || looksLikeOne(l.text, language, data));
    return !!other && long.some((keys) => keys.includes(other) && keys.includes(english) && Math.abs(keys.indexOf(other) - keys.indexOf(english)) > 1);
  });
};

/** The lines of a French or Spanish game with their modifiers in English, as read otherwise. */
export function englishLines(lines: ScreenLine[], language: (typeof LOCAL)[number], data: ModData, families: ModFamily[]): ScreenLine[] {
  const texts = families.flatMap((f) => [...f.allTiers, ...f.tiers].map((t) => t.text.split("\n").map(statKey)));
  const wanted = new Set(texts.flat());
  const shared = new Set(texts.filter((keys) => keys.length > 1).flat());
  const long = texts.filter((keys) => keys.length > 2);
  const out: ScreenLine[] = [];
  const used = new Set<ScreenLine>();
  for (const line of [...lines].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (used.has(line)) continue;
    const block = [line];
    for (let next: ScreenLine | undefined = line; block.length < 3 && (next = below(next, lines)); ) block.push(next);
    let found: Found | undefined;
    let size = block.length;
    for (; size > 0; size--) {
      // Two modifiers under each other aren't one: each is known by itself.
      if (size > 1 && block.slice(0, size).some((l) => used.has(l) || (l !== line && find(l.text, language, data)))) continue;
      if ((found = find(block.slice(0, size).map((l) => l.text).join(" "), language, data))) break;
    }
    // The rest of the text is on the next line and wasn't understood: the first one alone may be another modifier.
    const rest = block[size];
    if (found && rest && !/\d/.test(rest.text) && GOES_ON.test(cleaned(rest.text).trim()) && !find(rest.text, language, data)) found = undefined;
    if (found && block.slice(0, size).some((l) => cut(l, lines))) found = undefined;
    const english = englishOf(found, wanted);
    if (!found || !english || (shared.has(english) && halfRead(block.slice(0, size), english, lines, long, wanted, language, data))) {
      // Not to be taken for an English modifier; the numbers still tell a property from a name.
      out.push(nameLike(line.text) ? line : { ...line, text: line.text.replace(/\p{L}/gu, "") });
      continue;
    }
    const parts = block.slice(0, size);
    parts.forEach((l) => used.add(l));
    const { order } = found.template;
    const ordered = order ? order.map((i) => found.values[i]!) : found.values;
    let i = 0;
    const x = Math.min(...parts.map((l) => l.x));
    out.push({
      ...line,
      x,
      width: Math.max(...parts.map((l) => l.x + l.width)) - x,
      text: english.replace(/#/g, () => String(ordered[i++])),
      shown: parts.map((l) => l.text).join(" "),
    });
  }
  return out;
}

/** The game's language, from the modifiers read: English unless more lines are closer to another one's. */
export function screenLanguage(lines: ScreenLine[], data: ModData): ScreenLanguage {
  const votes = { en: 0, fr: 0, es: 0 };
  for (const { text } of lines) {
    if (!/\p{L}{3}/u.test(text)) continue;
    const slips = (["en", ...LOCAL] as const).map((language) => ({ language, slips: find(text, language, data)?.slips ?? Infinity }));
    const least = Math.min(...slips.map((s) => s.slips));
    if (least === Infinity) continue;
    // A few modifiers are in English in every game: they say nothing.
    const closest = slips.filter((s) => s.slips === least);
    if (closest.length === 1) votes[closest[0]!.language]++;
    else if (closest[0]!.language !== "en") for (const { language } of closest) votes[language]++;
  }
  const other = votes.es > votes.fr ? "es" : "fr";
  return votes[other] > votes.en ? other : "en";
}

/** Names by their letters: spaces, accents and apostrophes come and go with the OCR. */
const nameLetters = (text: string) => cleaned(text).toLowerCase().replace(/[^a-z]+/g, "");
const digits = (text: string) => (text.match(/\d+/g) ?? []).join();
interface LocalName { flat: string; counts: CharCounts; digits: string; english: string }
const nameCache = new WeakMap<LocalData, { of: string; names: LocalName[] }>();
/** The names of these English ones in the game's language. */
function localNames(names: string[], language: (typeof LOCAL)[number], data: ModData): LocalName[] {
  const local = data[language] as LocalData | undefined;
  if (!local) return [];
  const of = names.join("\n");
  const cached = nameCache.get(local);
  if (cached?.of === of) return cached.names;
  const found = names.flatMap((english) =>
    [...new Set([local.names[english], ...(TEXTS[language].names[english] ?? [])])].flatMap((name) => {
      const flat = name ? nameLetters(name) : "";
      return flat.length < 4 ? [] : [{ flat, counts: charCounts(flat), digits: digits(name!), english }];
    }),
  );
  nameCache.set(local, { of, names: found });
  return found;
}

const STACK = /^\s*(\d[\dlI]*(?=\s*[x×])|[lI]+(?=\s*[x×]\s))\s*[x×]\s*|\b[x×]\s*(\d+)\s*$/i;
/** The item a line names in this language: the whole line, its stack size aside, and no other name nearly as close. */
function nameIn(line: ScreenLine, known: LocalName[], language: (typeof LOCAL)[number]): NameMatch | undefined {
  const stack = STACK.exec(line.text);
  const text = localSlips(line.text.replace(STACK, " "), language);
  const flat = nameLetters(text);
  if (flat.length < 4) return undefined;
  const [counts, numbers] = [charCounts(flat), digits(text)];
  const most = Math.min(3, Math.floor(flat.length / 6));
  const near = known.flatMap((name) => {
    const longest = Math.max(flat.length, name.flat.length);
    // A gem's level is part of its name.
    if (name.digits !== numbers || (1 - similarityBound(flat, counts, name.flat, name.counts)) * longest > 2 * most + 1) return [];
    return [{ name, slips: Math.round((1 - similarity(flat, name.flat)) * longest) }];
  }).sort((a, b) => a.slips - b.slips);
  const best = near[0];
  if (!best || best.slips > most) return undefined;
  if (near.some((n) => n.name.english !== best.name.english && n.slips <= (best.slips ? Math.max(best.slips + 1, 2 * best.slips) : 0))) return undefined;
  const { x, y, width, height } = line;
  return { name: best.name.english, text: line.text, count: Number((stack?.[1] ?? stack?.[2] ?? "1").replace(/[lI]/g, "1")), score: 1 - best.slips / flat.length, x, y, width, height };
}

/** The priced items named among the lines read, whatever the game's language: in English unless another one fits better. */
export function matchPriced(lines: ScreenLine[], names: string[], data: ModData): NameMatch[] {
  let best = matchNames(lines, names);
  // How much of the lines the names explain: "Orbe d'augmentation majeur" is close to "Orb of Augmentation" too.
  let fit = best.reduce((sum, m) => sum + similarity(nameLetters(m.text.replace(STACK, " ")), nameLetters(m.name)), 0);
  for (const language of LOCAL) {
    const known = localNames(names, language, data);
    const found = [...lines].sort((a, b) => a.y - b.y || a.x - b.x).flatMap((line) => nameIn(line, known, language) ?? []);
    const score = found.reduce((sum, m) => sum + m.score, 0);
    if (score > fit) [best, fit] = [found, score];
  }
  return best;
}
