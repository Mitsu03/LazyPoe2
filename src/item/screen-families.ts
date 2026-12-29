/**
 * The modifiers a screen read is matched to, and the tiers shown. The item on screen decides (the
 * Well of Souls shows its tooltip); the last item checked only stands in when no base could be
 * read. With neither, a tier shows only when it is the same on every kind of item.
 * Heart of the Well has modifiers of its own, each with one range and no tiers: it is named when it
 * was checked, when its name is on screen, or when the options read can only be its own.
 */
import { parseItem, type ParsedItem } from "./parser";
import { desecratedMods, findBaseName, possibleMods, type ModData, type ModFamily, type WellUnique } from "./possible-mods";
import { namedOnScreen, onWellScreen, poolKey, readBase } from "./screen-base";
import { englishLines, screenLanguage, type ScreenLanguage } from "./screen-language";
import { matchScreen, skeleton, tierOf, values, type ScreenLine, type ScreenMatch } from "./screen-read";

/** The item the tiers are for. */
export interface ScreenTarget {
  /** "screen": its base was read there. "last": the last item checked, not confirmed by the screen. */
  from: "screen" | "last" | "unknown";
  /** English name of its base. */
  base?: string;
  /** The item checked, when it is the one. */
  item?: ParsedItem;
  /** English name of a unique with modifiers of its own (Heart of the Well). */
  unique?: string;
}

export interface TierMatch extends ScreenMatch {
  /** Tiers of the family on this item; undefined when it depends on the kind of item. */
  of?: number;
  /** The tier depends on the kind of item, which isn't known: none is given. */
  unsure?: boolean;
  /** A unique's own modifier: one range, no tiers (no `rank` nor `of`). `roll` is where the value falls in it. */
  range?: boolean;
}

/** A Rare of this base, for its modifier pool only. */
function stubItem(baseName: string): ParsedItem | null {
  return parseItem(["Item Class: Unknown", "Rarity: Rare", "Screen Read", baseName, "--------", "Item Level: 100"].join("\n"));
}

/**
 * Regular and desecrated families an item can get. Item level not applied (the Well of Souls
 * offered a level 65 Kurgal modifier on an ilvl 61 dagger), nor the modifiers it already has.
 */
function familiesOf(item: ParsedItem, data: ModData): ModFamily[] {
  const bare = { ...item, itemLevel: 100, mods: [] };
  const pool = desecratedMods(bare, data) ?? possibleMods(bare, data);
  return pool ? [...pool.prefixes, ...pool.suffixes] : [];
}
const familiesOfBase = (base: string, data: ModData): ModFamily[] => {
  const stub = stubItem(base);
  return stub ? familiesOf(stub, data) : [];
};

const shapeOf = (f: ModFamily) => (f.allTiers[0] ?? f.tiers[0]).text.split("\n").map(skeleton).join("\n");

const wellPools = new WeakMap<WellUnique, ModFamily[]>();
/** The modifiers of a unique revealed at the Well of Souls, each a family of one tier; none for any other name. */
export function wellFamilies(unique: string | undefined, data: ModData): ModFamily[] {
  const own = unique === undefined ? undefined : data.wellUniques?.[unique];
  if (!own) return [];
  let all = wellPools.get(own);
  if (!all) {
    all = own.mods.map(({ id, kind, text, local, off }): ModFamily => {
      const tiers = [{ tier: 1, name: "", level: 1, text }];
      return { type: id, kind, tiers, allTiers: tiers, well: { local, off } };
    });
    wellPools.set(own, all);
  }
  return all;
}
/** The English name of this item when it is such a unique, whatever the language it was copied in. */
export function wellUniqueOf(item: ParsedItem | null | undefined, data: ModData): string | undefined {
  if (item?.rarity !== "Unique" || !item.name) return undefined;
  const names = [item.englishName, item.name].map((name) => name?.toLowerCase());
  return Object.entries(data.wellUniques ?? {}).find(([name, { names: local }]) => [name, ...Object.values(local)].some((n) => names.includes(n.toLowerCase())))?.[0];
}

const basePools = new WeakMap<ModData["mods"], ModFamily[][]>();
/** The families of each kind of item. */
function everyPool(data: ModData): ModFamily[][] {
  let pools = basePools.get(data.mods);
  if (!pools) {
    const kinds = new Map(Object.keys(data.bases).map((name) => [poolKey(name, data), name]));
    basePools.set(data.mods, (pools = [...kinds.values()].map((base) => familiesOfBase(base, data))));
  }
  return pools;
}

const everyKind = new WeakMap<ModData["mods"], Map<string, ModFamily[]>>();
/** The families of every kind of item, by the shape of their text: each has its own tiers. */
function allFamilies(data: ModData): Map<string, ModFamily[]> {
  let all = everyKind.get(data.mods);
  if (all) return all;
  all = new Map();
  const seen = new Set<string>();
  for (const pool of everyPool(data)) {
    for (const f of pool) {
      const key = `${!!f.abyssal}|${f.lord ?? ""}|${f.allTiers.map((t) => t.text).join("|")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      all.set(shapeOf(f), [...(all.get(shapeOf(f)) ?? []), f]);
    }
  }
  everyKind.set(data.mods, all);
  return all;
}

/**
 * Whether an item has a modifier pool a screen read can use. Currency, omens, gems… have none:
 * checking one (an omen before the Well of Souls) must not become the screen read's item.
 */
export function hasModPool(item: ParsedItem, data: ModData): boolean {
  return familiesOf(item, data).length > 0;
}

/**
 * The item checked a screen read may be about: the one shown if it can get modifiers, else the
 * last one checked that could; null when neither could.
 */
export function screenItem(shown: ParsedItem | null, last: ParsedItem | null, data: ModData): ParsedItem | null {
  if (shown && hasModPool(shown, data)) return shown;
  return last && hasModPool(last, data) ? last : null;
}

/** The item the lines read are about, but for the uniques of the Well (readTiers). `checked`: the last item checked. */
export function screenTarget(checked: ParsedItem | null, lines: ScreenLine[], data: ModData): ScreenTarget {
  const item = checked && hasModPool(checked, data) ? checked : undefined;
  const itemBase = item && findBaseName(item, data);
  const last: ScreenTarget = item ? { from: "last", base: itemBase, item } : { from: "unknown" };
  const read = readBase(lines, data);
  if (read.kind === "none") return last;
  if (read.kind === "several") return !read.tooltip || (itemBase && read.bases.includes(itemBase)) ? last : { from: "unknown" };
  if (read.base === itemBase) return { from: "screen", base: itemBase, item };
  // A lone name may be a drop on the ground: the item checked is the better guess, and it is named.
  return read.tooltip || !item ? { from: "screen", base: read.base } : last;
}

const targetFamilies = (target: ScreenTarget, data: ModData): ModFamily[] =>
  target.base ? familiesOfBase(target.base, data) : [...allFamilies(data).values()].map(([first]) => first);

/** The families the lines are matched to. For tiers use readTiers: these may be another item's. */
export function screenFamilies(checked: ParsedItem | null, lines: ScreenLine[], data: ModData): ModFamily[] {
  return targetFamilies(screenTarget(checked, lines, data), data);
}

/** On an unknown item: the tier when every kind of item that can have these values gives the same. */
function commonTier(match: ScreenMatch, data: ModData): TierMatch {
  const { tier: _tier, rank: _rank, roll: _roll, ...line } = match;
  const read = values(match.text);
  // It may be a unique's own modifier too, which has no tier.
  if (Object.keys(data.wellUniques ?? {}).some((name) => wellFamilies(name, data).some((f) => shapeOf(f) === shapeOf(match.family) && tierOf(f, read).tier))) return { ...line, unsure: true };
  const fits = (allFamilies(data).get(shapeOf(match.family)) ?? []).map((family) => ({ family, ...tierOf(family, read) })).filter((f) => f.rank);
  if (!fits.length) return line;
  const [first] = fits;
  if (fits.some((f) => f.rank !== first.rank)) return { ...line, unsure: true };
  const sameOf = fits.every((f) => f.family.allTiers.length === first.family.allTiers.length);
  const sameRange = fits.every((f) => f.tier!.text === first.tier!.text);
  const sameSource = fits.every((f) => f.family.abyssal === first.family.abyssal && f.family.lord === first.family.lord);
  return {
    ...line,
    family: sameSource ? first.family : { ...first.family, abyssal: undefined, lord: undefined },
    tier: first.tier,
    rank: first.rank,
    ...(sameRange ? { roll: first.roll } : {}),
    ...(sameOf ? { of: first.family.allTiers.length } : {}),
  };
}

const centre = (l: { x: number; width: number }) => l.x + l.width / 2;
/**
 * Whether these lines can only be the options the Well offers for this unique: three modifiers of its own of the
 * same side (two when the Well's name was read too), one above the other, each with a value it can have (the OCR may
 * lose a lone digit: a value not read doesn't tell against it, as long as another was), that no
 * other kind of item could be offered together, and nothing else with a number among them.
 */
function onlyFor(found: ScreenMatch[], read: ScreenLine[], lines: ScreenLine[], data: ModData): boolean {
  if (found.length > 3 || found.length < 2 || (found.length === 2 && !onWellScreen(lines))) return false;
  const [first] = found;
  const last = found[found.length - 1];
  const near = (l: { x: number; width: number }) => Math.abs(centre(l) - centre(first)) <= 3 * first.height;
  const unread = (m: ScreenMatch) => !values(m.text).length;
  if (found.filter((m) => m.tier).length < (found.length === 2 ? 2 : 1)) return false;
  if (!found.every((m) => (m.tier || unread(m)) && m.family.kind === first.family.kind && near(m))) return false;
  const missed = read.some(
    (l) => near(l) && l.y > first.y - 6 * first.height && l.y < last.bottom + 6 * first.height && /\d/.test(l.text) && /\p{L}{3}/u.test(l.text) && !found.some((m) => l.y >= m.y && l.y < m.bottom),
  );
  if (missed) return false;
  return !everyPool(data).some((pool) => found.every((m) => pool.some((f) => shapeOf(f) === shapeOf(m.family) && (unread(m) || tierOf(f, values(m.text)).tier))));
}

/**
 * The modifiers read on screen with their tiers, the item these are for and the game's language.
 * `known`: the unique another window already recognised in these lines.
 */
export function readTiers(checked: ParsedItem | null, lines: ScreenLine[], data: ModData, known?: string): { target: ScreenTarget; matches: TierMatch[]; language: ScreenLanguage } {
  const language = screenLanguage(lines, data);
  const matchedTo = (families: ModFamily[]) => {
    const read = language === "en" ? lines : englishLines(lines, language, data, families);
    return { read, found: matchScreen(read, families) };
  };
  const fitting = (found: ScreenMatch[]) => found.filter((m) => m.tier).length;
  const last = screenTarget(checked, lines, data);

  const item = wellUniqueOf(checked, data);
  for (const [unique, { base }] of Object.entries(data.wellUniques ?? {})) {
    const { read, found } = matchedTo(wellFamilies(unique, data));
    const mine = item === unique ? { item: checked! } : {};
    const here = (from: "screen" | "last") => ({
      target: { from, base, unique, ...mine },
      matches: found.map(({ rank: _, roll, ...m }): TierMatch => ({ ...m, range: true, ...(roll !== undefined && /\(/.test(m.tier!.text) ? { roll } : {}) })),
      language,
    });
    if (known === unique || onlyFor(found, read, lines, data)) return here("screen");
    // Its base alone could be another Diamond's: its name, or the item checked, tells it.
    const named = namedOnScreen(lines, [unique, ...Object.values(data.wellUniques![unique].names)]);
    if (last.from === "screen" ? named && last.base === base : named && !checked) return here("screen");
    if (item === unique && last.base === base && fitting(found) && fitting(found) >= fitting(matchedTo(targetFamilies(last, data)).found)) return here(last.from === "screen" ? "screen" : "last");
  }

  // The last item checked, but nothing read can be on it: it isn't the one on screen.
  const target: ScreenTarget = last.from === "last" && !fitting(matchedTo(targetFamilies(last, data)).found) ? { from: "unknown" } : last;
  const { found } = matchedTo(targetFamilies(target, data));
  const matches = found.map((m): TierMatch => (target.base ? { ...m, of: m.family.allTiers.length || m.family.tiers.length } : commonTier(m, data)));
  return { target, matches, language };
}

/** A modifier's text in the language of the game on screen, when it is a unique's own. */
export const wellText = (family: ModFamily, language: ScreenLanguage): string | undefined => family.well && (family.well.local[language] ?? family.allTiers[0].text);
