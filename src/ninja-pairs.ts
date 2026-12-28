// The real rates of an item on poe.ninja, pair by pair: what one of it trades for in Divine,
// Exalted and Chaos Orbs. The converted prices ("0.17 ex · 0.03 div") all say the same value; these
// differ, so that one currency pays more than another. One request per item looked at, kept an hour.
import { invoke } from "@tauri-apps/api/core";
import { debugLog } from "./debug";
import { CATEGORY_PAGES, PRICE_UNITS, formatPrice, prices, type PriceUnit } from "./prices";

/** poe.ninja's answer about one item. */
export interface PairDetails {
  /** The primary currency, and how many of the others for one of it. */
  core?: { primary?: string; rates?: Record<string, number> };
  /** The rate: the price of one item in the pair's currency. None when nothing is traded. */
  pairs?: { id: string; rate?: number; volumePrimaryValue?: number }[];
}

/** For selling, or for buying: the best currency, the worst, in between, or not compared. */
export type Verdict = "best" | "worst" | "between" | "";

export interface PairRate {
  unit: PriceUnit;
  name: string;
  /** "0.0883 c": as it trades. */
  rate: string;
  /** "1.33 ex": the same in one currency for all the pairs. */
  common: string;
  /** Only whole currency is traded: the nearest whole number of it (25 c for 25.1), or, for what is
   * worth less than one, how many of the item for one of it (11 for 1 c). Never 0. */
  whole: { n: number; short: string; forOne: boolean };
  /** What the rounded trade is worth, in the same currency as `common`. */
  wholeCommon: string;
  /** Too little is traded for this rate to mean something. */
  thin: boolean;
  /** Rounding changes the price too much for it to be compared. */
  distorted: boolean;
  /** By the rounded prices, as the gaps. */
  sell: Verdict;
  /** How much less than with the best currency: "0.5%". Empty for the best, or when none is surely the best. */
  sellGap: string;
  buy: Verdict;
  /** How much more than with the best currency. */
  buyGap: string;
}

/** The pairs for one item, or for a whole stack (rounded once, not item by item). */
export interface PairGroup {
  count: number;
  rows: PairRate[];
  /** The rounded prices compared are worth exactly the same. */
  same: boolean;
  /** Some prices are left out of the comparison, rounding changes them too much. */
  distorted: boolean;
  /** At least one currency is said to be the best or the worst. */
  judged: boolean;
}

export interface PairRates {
  /** One item, then the stack when there are several. */
  groups: PairGroup[];
  /** False: fewer than two pairs trade enough. */
  compared: boolean;
  /** The exact rates are practically the same: rounding makes most of the difference. */
  close: boolean;
}

/** Exact rates closer than this are practically the same: they move more than that within the hour. */
const NEGLIGIBLE = 0.02;
/** Traded an hour, in Divine Orbs: under it, one player's exchange makes the rate. */
const MIN_VOLUME = 10;
/** A pair with less than this part of the busiest one's trades isn't compared either. */
const MIN_SHARE = 0.02;
/** Rounding that changes a price by more than this says nothing of the currency: 1.5 ex made 2 (33%).
 * From 10 of a currency up it never does: at most a half in 10. */
const MAX_ROUNDING = 0.05;

const positive = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
/** Small rates keep three digits: 0.004 and 0.00403 aren't the same. Big ones keep a decimal, next to their rounded price. */
const formatRate = (v: number) => (v < 1 ? String(Number(v.toPrecision(3))) : v >= 100 ? String(Number(v.toFixed(1))) : formatPrice(v));
/** Worth the same, but for the computer's own rounding. */
const equal = (a: number, b: number) => Math.abs(a / b - 1) < 1e-9;
/** A decimal under 1%; a difference is never written as 0%. */
const formatGap = (gap: number) => {
  const percent = gap * 100;
  return percent >= 0.95 ? `${Math.round(percent)}%` : percent >= 0.05 ? `${percent.toFixed(1)}%` : "<0.1%";
};

/** The nearest whole trade for `count` items at this rate, and the price of one item it makes. */
function wholeTrade(rate: number, count: number) {
  const total = rate * count;
  if (total >= 1) return { n: Math.round(total), forOne: false, rate: Math.round(total) / count };
  const items = Math.round(1 / rate);
  return { n: items, forOne: true, rate: 1 / items };
}

/** The pairs of an item side by side, for one and for the stack (null: nothing to compare, fewer than two rates). */
export function comparePairs(details: PairDetails, stack = 1): PairRates | null {
  const { primary, rates } = details.core ?? {};
  /** How many of this currency for one of the primary one. */
  const per = (id: string) => (id === primary ? 1 : rates?.[id]);
  const divine = per("divine");
  const exalted = per("exalted");
  if (!positive(divine) || !positive(exalted)) return null;
  const known = PRICE_UNITS.flatMap((u) => {
    const pair = details.pairs?.find((p) => p.id === u.id);
    const worth = per(u.id);
    if (!pair || !positive(pair.rate) || !positive(worth) || !positive(pair.volumePrimaryValue)) return [];
    return [{ u, rate: pair.rate, value: pair.rate / worth, volume: pair.volumePrimaryValue * divine }];
  });
  if (known.length < 2) return null;
  const busiest = Math.max(...known.map((k) => k.volume));
  const thin = (k: (typeof known)[number]) => k.volume < Math.max(MIN_VOLUME, busiest * MIN_SHARE);
  const solid = known.filter((k) => !thin(k));
  const compared = solid.length >= 2;
  const values = solid.map((k) => k.value);
  // One currency for all: Divine Orbs for what is worth several, Exalted Orbs for the rest.
  const common = Math.max(...known.map((k) => k.value)) * divine >= 5 ? { per: divine, short: "div" } : { per: exalted, short: "ex" };
  const group = (count: number): PairGroup => {
    const traded = known.map((k) => {
      const whole = wholeTrade(k.rate, count);
      const distorted = !thin(k) && Math.abs(whole.rate / k.rate - 1) > MAX_ROUNDING + 1e-9;
      return { ...k, whole, value: (k.value / k.rate) * whole.rate, exact: k.value, thin: thin(k), distorted };
    });
    const ends = traded.filter((k) => !k.thin && !k.distorted).map((k) => k.value);
    const high = Math.max(...ends);
    const low = Math.min(...ends);
    const comparable = ends.length >= 2;
    const same = comparable && equal(high, low);
    // The best and the worst are only said when they hold against the prices left out too, exact or rounded.
    const leftOut = traded.filter((k) => k.distorted).flatMap((k) => [k.exact, k.value]);
    const topSure = leftOut.every((v) => high > v || equal(high, v));
    const bottomSure = leftOut.every((v) => low < v || equal(low, v));
    const rows = traded.map((k): PairRate => {
      const judged = comparable && !same && !k.thin && !k.distorted;
      const atHigh = equal(k.value, high);
      const atLow = equal(k.value, low);
      return {
        unit: k.u.id,
        name: k.u.name,
        rate: `${formatRate(k.rate * count)} ${k.u.short}`,
        common: `${formatRate(k.exact * common.per * count)} ${common.short}`,
        whole: { n: k.whole.n, short: k.u.short, forOne: k.whole.forOne },
        wholeCommon: `${formatRate(k.value * common.per * count)} ${common.short}`,
        thin: k.thin,
        distorted: k.distorted,
        sell: !judged ? "" : atHigh && topSure ? "best" : atLow && bottomSure ? "worst" : "between",
        sellGap: judged && !atHigh && topSure ? formatGap(1 - k.value / high) : "",
        buy: !judged ? "" : atLow && bottomSure ? "best" : atHigh && topSure ? "worst" : "between",
        buyGap: judged && !atLow && bottomSure ? formatGap(k.value / low - 1) : "",
      };
    });
    return {
      count, rows, same,
      distorted: compared && rows.some((r) => r.distorted),
      judged: rows.some((r) => [r.sell, r.buy].some((v) => v === "best" || v === "worst")),
    };
  };
  return {
    groups: (stack > 1 ? [1, stack] : [1]).map(group),
    compared,
    close: compared && Math.max(...values) / Math.min(...values) - 1 < NEGLIGIBLE,
  };
}

const KEPT = 60 * 60 * 1000;
/** An item poe.ninja didn't answer about: not asked again before this. */
const RETRY = 10 * 60 * 1000;
const cache = new Map<string, { until: number; answer: Promise<PairDetails | null> }>();
/** poe.ninja refused, or asked to slow down: no request about any item before then. */
let pausedUntil = 0;

/** poe.ninja's pairs of an item (English name), in the prices' league. Null: unknown, or no answer. */
export function pairDetails(name: string): Promise<PairDetails | null> {
  const s = prices.snapshot;
  const [page, id] = s?.pages?.[name]?.split("/") ?? [];
  const category = Object.keys(CATEGORY_PAGES).find((c) => CATEGORY_PAGES[c] === page);
  if (!s || !category || !id) return Promise.resolve(null);
  const key = `${s.league}/${category}/${id}`;
  const kept = cache.get(key);
  if (kept && kept.until > Date.now()) return kept.answer;
  if (pausedUntil > Date.now()) return Promise.resolve(null);
  const entry = { until: Date.now() + KEPT, answer: Promise.resolve<PairDetails | null>(null) };
  entry.answer = invoke<PairDetails>("price_details", { league: s.league, category, id }).catch((e) => {
    debugLog(`prices: the pairs of ${id} failed: ${e}`);
    entry.until = Date.now() + RETRY;
    if (/answered (403|429)/.test(String(e))) pausedUntil = Date.now() + KEPT;
    return null;
  });
  cache.set(key, entry);
  return entry.answer;
}
