/**
 * A trade listing against the copied item: what taking the listing would change. The site adds up
 * the lines of one stat and always answers in English, the copied item keeps one line per modifier
 * and its own language: both sides are first added up by stat, known by the trade site's number for
 * it or by its English text, never by the words shown.
 */
import { compareTotals, type CompareRow, type EffectChange } from "./compare-effects";
import { englishOrder, knownStat, otherStats, statKey } from "./french";
import { bareLine } from "./game-words";
import { isSimpleCopy, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";
import { lineResistances, tradeRows } from "./trade";

export interface ListingComparison {
  rows: CompareRow[];
  effects: EffectChange[];
  /** Lines of the copied item in a text no data names: neither kept nor lost, only listed. */
  unread: string[];
}

/** Whether there is something to compare a listing with: gear, copied with its modifiers. */
export const comparable = (item: ParsedItem | null | undefined): item is ParsedItem =>
  !!item && /^(?:Normal|Magic|Rare|Unique)$/.test(item.rarity) && !item.gem && !item.unidentified && item.stackSize === undefined && !isSimpleCopy(item);

const NUMBER = /[+-]?\d+(?:\.\d+)?/g;
/** The line without what the advanced copy adds: roll ranges, "(rune)"…; "7,5" as "7.5". */
const plainLine = (line: string) => bareLine(line).replace(/(\d)\([^()]*\d[^()]*\)/g, "$1").replace(/(\d),(?=\d)/g, "$1.");
const round = (n: number) => Math.round(n * 100) / 100;
const signed = (n: number) => `${n > 0 ? "+" : ""}${round(n)}`;

interface Stat {
  /** The trade site's numbers of the stat, without the group ("stat_3299347043"). */
  ids: string[];
  /** English texts it can stand for, "reduced" and "less" as their opposite; its own when no data names the line. */
  keys: string[];
  /** Not in English, and no data names it: only the very same text is the same stat. */
  unnamed: boolean;
  /** -1: "reduced" or "less". */
  sign: number;
  line: string;
  values: { n: number; at: number; text: string }[];
}

/** Properties the totals don't have, with the lines already counted in them. */
const PROPERTIES: { id: string; label: string; re: RegExp; counted: RegExp; on: string }[] = [
  { id: "crit", label: "Critical Hit Chance", re: /^Critical Hit Chance: ([\d.]+)%/i, counted: /^#%? (?:to|increased) critical hit chance$/, on: "weapon" },
  { id: "block", label: "Block Chance", re: /^Block Chance: ([\d.]+)%/i, counted: /^#% (?:to|increased) block chance$/, on: "shield" },
  { id: "ward", label: "Runic Ward", re: /^Runic Ward: ([\d.]+)/i, counted: /^#%? (?:to|increased) (?:maximum )?runic ward$/, on: "armour" },
];

function statsOf(item: ParsedItem, data: ModData, counted: (key: string) => boolean): Stat[] {
  const rows = tradeRows(item, data).rows;
  const source = (r: (typeof rows)[number]) => r.sourceKeys ?? [r.key];
  const inTotals = new Set(rows.filter((r) => r.partOf?.length).flatMap(source));
  const byKey = new Map(rows.flatMap((r) => (r.target.kind === "stat" ? source(r).map((k) => [k, r] as const) : [])));
  const out: Stat[] = [];
  const read = (line: string, key: string) => {
    if (inTotals.has(key) || lineResistances(line, data).length) return;
    const text = plainLine(line);
    const named = knownStat(bareLine(line), data, item);
    const known = named ?? statKey(text).replace(/\u2019/g, "'");
    const target = byKey.get(key)?.target;
    const ids = target?.kind === "stat" ? [target.id, ...(target.alts ?? [])].map((id) => id.replace(/^[a-z]+\./, "")) : [];
    const sign = /\b(?:reduced|less)\b/.test(known) ? -1 : 1;
    const keys = [known, ...(named ? otherStats(bareLine(line), data, item) : [])].map((k) => k.replace(/\breduced\b/, "increased").replace(/\bless\b/, "more"));
    if (counted(keys[0]!)) return;
    const found = [...text.matchAll(NUMBER)].map((m) => {
      // "10-20": a range, not a negative number.
      const joined = /^[+-]/.test(m[0]) && /\d/.test(text[m.index - 1] ?? "");
      const shown = joined ? m[0].slice(1) : m[0];
      return { n: Number(shown), at: m.index + (joined ? 1 : 0), text: shown };
    });
    out.push({ ids, keys, unnamed: !named && !ids.length && item.language !== "en", sign, line: text, values: englishOrder(line, found, data, known) });
  };
  item.mods.forEach((mod, m) => {
    // Several lines, one stat: the site's list or the game's own cut in the middle of a sentence.
    const joined = mod.lines.join(" ");
    if (mod.lines.length > 1 && (byKey.get(`m${m}l0`)?.label.startsWith(joined) || knownStat(bareLine(joined), data, item))) return read(joined, `m${m}l0`);
    const lines: [string, string][] = [];
    mod.lines.forEach((line, l) => {
      const last = lines[lines.length - 1];
      if (last && /\b(?:on|to|of|with|as|and|or|the|a|an)$/i.test(last[0].trim()) && !/^[+-]?\d/.test(line)) last[0] = `${last[0].trim()} ${line}`;
      else lines.push([line, `m${m}l${l}`]);
    });
    lines.forEach(([line, key]) => read(line, key));
  });
  item.runes.forEach((line, i) => read(line, `rune${i}`));
  item.enchants.forEach((line, i) => read(line, `ench${i}`));
  item.allocations?.forEach((line, i) => read(line, `alloc${i}`));
  item.grantedSkills?.forEach((line, i) => read(line, `skill${i}`));
  return out;
}

function sameStat(a: Stat, b: Stat): boolean {
  // The same words can be the item's own stat on one and a global one on the other: two numbers, two stats.
  if (a.ids.length && b.ids.length) return a.ids.some((id) => b.ids.includes(id));
  return a.keys.some((key) => b.keys.includes(key));
}

/** How many leading values are amounts that add up from one line to the next (0: the lines stay apart). */
function amounts(s: Stat): number {
  if (/\bmore\b/.test(s.keys[0]!)) return 0;
  if (/\badds # to #/.test(s.keys[0]!)) return 2;
  return s.values.length === 1 ? 1 : 0;
}

/** The line with other amounts in place of its own. */
function withAmounts(s: Stat, amount: number[]): string {
  const changes = amount.map((n, i) => ({ ...s.values[i]!, to: `${/^\+/.test(s.values[i]!.text) && n >= 0 ? "+" : ""}${round(n)}` })).sort((a, b) => b.at - a.at);
  return changes.reduce((line, c) => line.slice(0, c.at) + c.to + line.slice(c.at + c.text.length), s.line);
}

/** One entry per stat, as the site lists them. */
function addedUp(stats: Stat[]): Stat[] {
  const out: Stat[] = [];
  for (const s of stats) {
    const n = amounts(s);
    const i = n ? out.findIndex((o) => sameStat(o, s) && amounts(o) === n && o.values.length === s.values.length) : -1;
    if (i < 0) {
      out.push(s);
      continue;
    }
    const o = out[i]!;
    const sums = Array.from({ length: n }, (_, k) => o.sign * o.values[k]!.n + s.sign * s.values[k]!.n);
    // "10% increased" and "15% reduced": worded as the one that wins.
    const shown = o.sign !== s.sign && Math.sign(sums[0]!) === s.sign ? s : o;
    const line = withAmounts(shown, sums.map((v) => v * shown.sign));
    const found = [...line.matchAll(NUMBER)];
    // The values keep their order; only where they are in the line has moved.
    const order = [...shown.values].sort((a, b) => a.at - b.at);
    out[i] = { ...shown, line, values: shown.values.map((v) => { const m = found[order.indexOf(v)]!; return { n: Number(m[0]), at: m.index, text: m[0] }; }) };
  }
  return out;
}

function change(here: Stat, mine: Stat): EffectChange | undefined {
  const unit = (s: Stat, i: number) => (s.line[s.values[i]!.at + s.values[i]!.text.length] === "%" ? "%" : "");
  const row = (diff: string, was: string): EffectChange => ({ kind: "changed", line: here.line, here: here.line, mine: was, diff });
  if (here.values.length !== mine.values.length) return row("", mine.line);
  const gaps = here.values.map((v, i) => round(here.sign * v.n - mine.sign * mine.values[i]!.n));
  if (gaps.every((g) => g === 0)) return undefined;
  if (here.sign !== mine.sign) return row("", mine.line);
  const moved = gaps.flatMap((g, i) => (g ? [i] : []));
  const by = (i: number) => signed(here.sign * gaps[i]!);
  if (amounts(here) === 2) return row(`${by(0)} / ${by(1)}`, `${mine.values[0]!.text} / ${mine.values[1]!.text}`);
  if (moved.length === 1) return row(`${by(moved[0]!)}${unit(here, moved[0]!)}`, `${mine.values[moved[0]!]!.text}${unit(mine, moved[0]!)}`);
  return row("", mine.line);
}

/** The item's own values first; the totals after them, as compareTotals gives them. */
const ORDER = [/^pdps$/, /^edps/, /^dps$/, /^aps$/, /^crit$/, /^(?:ar|ev|es)$/, /^block$/, /^ward$/, /^sockets$/];

/** What the listing has more, less or changed: `here` is the listing, `mine` the copied item. */
export function compareListing(listing: ParsedItem, item: ParsedItem, data: ModData): ListingComparison {
  const rows = compareTotals(listing, item, data);
  const speeds = [listing.weapon?.attacksPerSecond, item.weapon?.attacksPerSecond];
  const extra = (id: string, label: string, here: number, mine: number) => rows.push({ id, label, here, mine, diff: round(here - mine) });
  if (speeds.some(Boolean)) extra("aps", "Attacks per Second", speeds[0] ?? 0, speeds[1] ?? 0);
  const counted: RegExp[] = [];
  const sockets = [listing.augmentSockets ?? 0, item.augmentSockets ?? 0];
  const tagsOf = (x: ParsedItem) => data.bases[x.baseType]?.tags ?? [];
  // The game's own words, read in English only: a copy in another language says them in its own.
  if (item.language === "en")
    for (const p of PROPERTIES) {
      const [here, mine] = [listing, item].map((x) => x.properties?.map((l) => p.re.exec(l)?.[1]).find(Boolean));
      if (here === undefined && mine === undefined) continue;
      // Every weapon has a critical hit chance: one that doesn't say it is unknown, not zero.
      if (p.id === "crit" && [[listing, here], [item, mine]].some(([x, v]) => v === undefined && (x as ParsedItem).weapon)) continue;
      extra(p.id, p.label, Number(here ?? 0), Number(mine ?? 0));
      if ([listing, item].every((x) => tagsOf(x).includes(p.on))) counted.push(p.counted);
    }
  if (sockets.some(Boolean)) extra("sockets", "Total Augment Sockets", sockets[0]!, sockets[1]!);
  const isCounted = (key: string) => counted.some((re) => re.test(key));
  const here = addedUp(statsOf(listing, data, isCounted));
  const mine = addedUp(statsOf(item, data, isCounted));
  const effects: EffectChange[] = [];
  // Identical lines first, then the same stat with other values.
  const left = here.filter((s) => {
    const i = mine.findIndex((o) => sameStat(s, o) && !change(s, o));
    if (i >= 0) mine.splice(i, 1);
    return i < 0;
  });
  for (const s of left) {
    const i = mine.findIndex((o) => sameStat(s, o));
    if (i < 0) effects.push({ kind: "added", line: s.line, here: s.line, mine: "", diff: "" });
    else effects.push(change(s, mine.splice(i, 1)[0]!)!);
  }
  for (const s of mine) if (!s.unnamed) effects.push({ kind: "removed", line: s.line, here: "", mine: s.line, diff: "" });
  const rank = (r: CompareRow) => (ORDER.findIndex((re) => re.test(r.id)) + ORDER.length + 1) % (ORDER.length + 1);
  return { rows: rows.sort((a, b) => rank(a) - rank(b)), effects, unread: mine.filter((s) => s.unnamed).map((s) => s.line) };
}
