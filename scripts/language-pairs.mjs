// How a language's texts are paired with the English ones (see build-language-data.mjs).

/** Same as statKey in src/item/french.ts. */
export const statKey = (text) => text.toLowerCase()
  .replace(/[+-]?\(?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:[.,]\d+)?)?\)?(?:\([^)]*\))?/g, "#")
  .replace(/[+-]#/g, "#").replace(/\s+/g, " ").trim().replace(/ё/g, "е")
  .replace(/\u200b|(?<=[\p{Script=Han}，、：]) | (?=\p{Script=Han})/gu, "");

/** "[Tag|shown text]" → "shown text". */
export const plain = (text) => text.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, "$1").replace(/\[[^\][|]*\|/g, ""); // a few are left open

/** Developers' leftovers, never seen in the game. */
const LEFTOVER = /^\[(?:DNT|UNUSED)/;

/** English name → local name, from the same export in two languages, by id. */
export function itemNames(english, local) {
  const names = new Map();
  for (const [id, item] of Object.entries(english)) {
    const name = local[id]?.name;
    if (item.release_state === "released" && item.name && name && !LEFTOVER.test(item.name) && !names.has(item.name)) names.set(item.name, name);
  }
  return names;
}

/** Every local name of the items with this English name. */
export const allNames = (english, local, name) =>
  Object.entries(english).filter(([, item]) => item.name === name && item.release_state === "released").map(([id]) => local[id]?.name).filter(Boolean);

/**
 * Pairs two lists of the same names whose places can differ: those `known` say themselves; the others
 * only when as many are left on both sides between two known neighbours.
 */
export function alignNames(english, local, known) {
  const pairs = new Map();
  const at = new Map(local.map((name, i) => [name, i]));
  const taken = new Set();
  for (const en of english) {
    const name = known(en);
    if (name !== undefined && at.has(name)) { pairs.set(en, name); taken.add(name); }
  }
  for (let i = 0; i < english.length; i++) {
    if (pairs.has(english[i])) continue;
    let end = i;
    while (end < english.length && !pairs.has(english[end])) end++;
    const from = i ? at.get(pairs.get(english[i - 1])) : -1;
    const to = end < english.length ? at.get(pairs.get(english[end])) : local.length;
    const gap = local.slice(from + 1, to);
    if (to > from && gap.length === end - i && gap.every((name) => !taken.has(name)))
      gap.forEach((name, n) => { pairs.set(english[i + n], name); taken.add(name); });
    i = end;
  }
  return pairs;
}

const NUMBER = /[+-]?\(?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:[.,]\d+)?)?\)?/g;
const numbers = (text) => (text.match(NUMBER) ?? []).map((n) => n.replace(/[+()]/g, ""));
/**
 * The local text with "#" for each value, to be filled with the English text's own, in order.
 * Undefined when the values aren't the same ones, in the same order or in the `order` given: the text would be wrong.
 */
export function template(local, english, order) {
  const text = local.replace(NUMBER, "#").replace(/[+-]#/g, "#");
  const count = (t) => (t.match(/#/g) ?? []).length;
  if (count(text) !== count(english.replace(NUMBER, "#"))) return undefined;
  if (order) return text;
  const [a, b] = [numbers(local), numbers(english)];
  return a.length && b.length && a.length === b.length && a.join() !== b.join() ? undefined : text;
}

/** Collects local text ↔ English text pairs; a local text with several English ones keeps them all. */
export function pairKeys() {
  const byLocal = new Map(), texts = new Map(), exact = new Set(), orders = new Map();
  return {
    english: () => texts.keys(),
    /** `fromGame`: the game's own text, preferred to show an English one. False when it can't be used. */
    add(local, english, fromGame = false, order = valueOrder(local, english)) {
      const [from, to] = [statKey(local), statKey(english)];
      // Not translated in the game itself, or nothing but numbers.
      if (!from || !to || from === to || !/\p{L}/u.test(from)) return false;
      const found = byLocal.get(from) ?? byLocal.set(from, []).get(from);
      if (!found.includes(to)) found.push(to);
      if (order) orders.set(from, order);
      const shown = template(local.trim(), english, order);
      if (shown && (!texts.has(to) || (fromGame && !exact.has(to)))) {
        texts.set(to, shown);
        if (fromGame) exact.add(to);
      } else if (!texts.has(to)) texts.set(to, undefined);
      return true;
    },
    result() {
      const sorted = [...byLocal].sort(([a], [b]) => (a < b ? -1 : 1));
      return {
        toEnglish: Object.fromEntries(sorted.map(([from, to]) => [from, to[0]])),
        others: Object.fromEntries(sorted.filter(([, to]) => to.length > 1).map(([from, to]) => [from, to.slice(1)])),
        // The values' places, for the texts whose order isn't the English one's (see valueOrder).
        order: Object.fromEntries([...orders].sort(([a], [b]) => (a < b ? -1 : 1))),
        toLocal: Object.fromEntries([...texts].filter(([, text]) => text).sort(([a], [b]) => (a < b ? -1 : 1))),
      };
    },
  };
}

const inside = (value, { min = -Infinity, max = Infinity } = {}) => value >= min && value <= max;
/** Values telling the forms apart: singular, a few, many (1, 2, 5, 21…), and negative ones. */
const SAMPLES = [1, 2, 5, 11, 21, 22, 25, 50, 100, -1, -2, -5, -21, -50, 0];
const PLACE = /\{(\d+)(?::[^}]*)?\}/g;
const shownAs = (variant, values) => {
  if (variant.format.some((f, i) => f !== "ignore" && values[i] === undefined)) return undefined;
  return plain(variant.string);
};
/** The values of a text in order: the places of a stat's values ("{0}") and the fixed numbers. */
const slots = (text) => (text.match(new RegExp(`${PLACE.source}|${NUMBER.source}`, "g")) ?? []).map((v) => v.replace(/:[^}]*/, "").replace(/[+()]/g, ""));
/**
 * Where each value of the English text is in the local one ("{1}% … {0}" for "{0} … {1}%": [1, 0]).
 * Undefined when they are in the same order, or can't be compared.
 */
export function valueOrder(local, english) {
  const [mine, theirs] = [slots(local), slots(english)];
  if (mine.length !== theirs.length || mine.join() === theirs.join()) return undefined;
  const order = theirs.map((v) => mine.indexOf(v));
  return order.includes(-1) || new Set(order).size < order.length ? undefined : order;
}
/**
 * [local text, English text, valueOrder] of every form of each stat ("1 снаряд", "2 снаряда", "5 снарядов"…): for each
 * value, the form each language shows.
 */
export function pluralPairs(english, local, folder) {
  const byIds = new Map(english.map((s) => [s.ids.join(), s.English]));
  const pairs = [];
  for (const stat of local) {
    const [mine, theirs] = [stat[folder], byIds.get(stat.ids.join())];
    if (!mine || !theirs) continue;
    const seen = new Set();
    const size = stat.ids.length;
    // One value for every stat, then each one alone moving.
    const sets = SAMPLES.flatMap((v) => [Array(size).fill(v), ...(size > 1 ? Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, n) => (n === i ? v : 0))) : [])]);
    for (const values of sets) {
      const pick = (variants) => variants.find((variant) => variant.condition.every((c, i) => c.negated ? !inside(values[i], c) : inside(values[i], c)));
      const [a, b] = [pick(mine), pick(theirs)];
      if (!a || !b || seen.has(`${mine.indexOf(a)},${theirs.indexOf(b)}`)) continue;
      seen.add(`${mine.indexOf(a)},${theirs.indexOf(b)}`);
      const texts = [a, b].map((variant) => shownAs(variant, values)?.split("\n"));
      if (!texts[0] || !texts[1]) continue;
      // A value its condition leaves no choice for ("an additional Arrow": 1), which one language can write and the other not.
      const fixed = values.map((_, i) => [a, b].map((variant) => variant.condition[i]).find((c) => c && !c.negated && c.min !== undefined && c.min === c.max)?.min);
      const add = (mineText, theirText) => pairs.push([mineText.replace(PLACE, "#"), theirText.replace(PLACE, "#"), valueOrder(mineText, theirText), { local: mineText, english: theirText, fixed }]);
      if (texts[0].length === texts[1].length) texts[0].forEach((line, i) => add(line, texts[1][i]));
      else add(texts[0].join(" "), texts[1].join(" "));
    }
  }
  return pairs;
}

// --- Languages that write numbers where English has words -----------------------------------------
// Korean writes "Recently" as "within the last 4 seconds" and "an additional" as "1 additional": a line then has
// more numbers than the English one, and only some of them are the stat's values.

const TOKEN = new RegExp(`${PLACE.source}|#|${NUMBER.source}`, "g");
const tokens = (text) => [...text.matchAll(TOKEN)].map((m) => ({ at: m.index, text: m[0], look: `${/^\(?\+/.test(m[0]) ? "+" : ""}${text[m.index + m[0].length] === "%" ? "%" : ""}`, kind: m[0][0] === "{" ? "place" : m[0] === "#" ? "value" : "number", v: m[0].replace(/:[^}]*/, "").replace(/[+()]/g, "") }));
/**
 * Where the English text's numbers are in the local one (`places`), the local text's own numbers (`fixed`:
 * [place, number]) and the text to show, with "#" for the English values only. Undefined when it can't be told.
 */
export function placeNumbers(local, english, fixedValues = []) {
  const [mine, theirs] = [tokens(local), tokens(english)];
  // The trade site's "#" don't say which value they are: the "%" after them must at least agree.
  const percents = (text) => [...text.matchAll(/#(%?)/g)].map((m) => m[1]).join();
  if (percents(local) !== percents(english) && theirs.some((t) => t.kind === "value")) return undefined;
  const taken = new Set();
  const take = (i) => { taken.add(i); return i; };
  const same = (t, look) => (x) => x.kind === t.kind && x.v === t.v && (!look || x.look === t.look);
  const places = theirs.map((t) => {
    // The same number at several places, not as many times in both: told apart by their "+" and "%", or not at all.
    const look = t.kind !== "place" && mine.filter(same(t)).length !== theirs.filter(same(t)).length;
    if (look && mine.filter(same(t, true)).length !== theirs.filter(same(t, true)).length) return -1;
    return take(mine.findIndex((x, i) => !taken.has(i) && same(t, look)(x)));
  });
  if (places.includes(-1)) return undefined;
  const fixed = [];
  for (const [i, x] of mine.entries()) {
    if (taken.has(i)) continue;
    const n = x.kind === "place" ? fixedValues[Number(x.v.slice(1, -1))] : x.kind === "number" && /^\d+(?:\.\d+)?$/.test(x.v) ? Number(x.v) : undefined;
    if (n === undefined) return undefined;
    fixed.push([i, n]);
  }
  const own = new Map(fixed);
  let i = -1;
  const text = local.replace(TOKEN, () => (own.has(++i) ? String(own.get(i)) : "#")).replace(/[+-]#/g, "#");
  return { places, fixed, text };
}

/** Like pairKeys, for such a language: a text whose numbers can't be placed is left out, so that it is never read wrong. */
export function numberedPairs({ up, down } = {}) {
  const byLocal = new Map(), wanted = new Set(), refused = new Map(), conflicts = [];
  /** "increased" written for "reduced", or the reverse: a slip of the source, which would turn a value around. */
  const turned = (local, english) => {
    if (!up || up.test(local) === down.test(local)) return false;
    const [more, less] = [/\b(?:increased|more)\b/i.test(english), /\b(?:reduced|less)\b/i.test(english)];
    return more !== less && more !== up.test(local);
  };
  return {
    english: () => wanted,
    /** `rank`: 3 for the game's stat texts (their values are named), 2 for its modifiers, 1 for the trade site's. */
    add(local, english, fromGame = false, _order, raw) {
      const [from, to] = [statKey(local), statKey(english)];
      if (!from || !to || from === to || !/\p{L}/u.test(from)) return false;
      wanted.add(to);
      if (turned(local, english)) { refused.set(to, local); return false; }
      const found = raw ? placeNumbers(raw.local.trim(), raw.english, raw.fixed) : placeNumbers(local.trim(), english);
      if (!found) { refused.set(to, local); return false; }
      const all = byLocal.get(from) ?? byLocal.set(from, new Map()).get(from);
      (all.get(to) ?? all.set(to, []).get(to)).push({ ...found, rank: raw ? 3 : fromGame ? 2 : 1, sig: JSON.stringify([found.places, found.fixed]) });
      return true;
    },
    result() {
      const toEnglish = {}, others = {}, forms = {}, texts = new Map();
      const plainOne = (c) => !c.fixed.length && c.places.every((at, i) => at === i);
      for (const [from, all] of [...byLocal].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const kept = [];
        for (const [to, claims] of all) {
          const top = Math.max(...claims.map((c) => c.rank));
          const best = claims.filter((c) => c.rank === top);
          // The same text with its values at two places: which one can't be told.
          if (new Set(best.map((c) => c.sig)).size > 1) { conflicts.push([from, to, ...new Set(best.map((c) => c.sig))]); continue; }
          kept.push([to, best[0]]);
          // The game's modifiers as they are written there, then its stat texts, then the site's.
          const shown = claims.find((c) => c.rank === 2 && c.sig === best[0].sig) ?? best[0];
          const score = shown.rank === 2 ? 4 : shown.rank;
          if (!texts.has(to) || texts.get(to).score < score) texts.set(to, { score, text: shown.text });
        }
        if (!kept.length) continue;
        if (kept.every(([, c]) => plainOne(c))) {
          toEnglish[from] = kept[0][0];
          if (kept.length > 1) others[from] = kept.slice(1).map(([to]) => to);
        } else forms[from] = kept.map(([to, c]) => (c.fixed.length ? [to, c.places, c.fixed] : [to, c.places]));
      }
      const toLocal = Object.fromEntries([...texts].map(([to, x]) => [to, x.text]).sort(([a], [b]) => (a < b ? -1 : 1)));
      return { toEnglish, others, order: {}, forms, toLocal, conflicts, refused: [...refused].filter(([to]) => !toLocal[to]) };
    },
  };
}
