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
  /** Too little is traded for this rate to mean something. */
  thin: boolean;
  sell: Verdict;
  /** How much less than with the best currency, in %. */
  sellGap: number;
  buy: Verdict;
  /** How much more than with the best currency, in %. */
  buyGap: number;
}

export interface PairRates {
  rows: PairRate[];
  /** "compared"; "same": no real difference; "few": fewer than two pairs trade enough. */
  state: "compared" | "same" | "few";
}

/** Rates closer than this are the same: they move more than that within the hour. */
const NEGLIGIBLE = 0.02;
/** Traded an hour, in Divine Orbs: under it, one player's exchange makes the rate. */
const MIN_VOLUME = 10;
/** A pair with less than this part of the busiest one's trades isn't compared either. */
const MIN_SHARE = 0.02;

const positive = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
/** Small rates keep three digits: 0.004 and 0.00403 aren't the same. */
const formatRate = (v: number) => (v < 1 ? String(Number(v.toPrecision(3))) : formatPrice(v));

/** The pairs of an item side by side (null: nothing to compare, fewer than two rates). */
export function comparePairs(details: PairDetails): PairRates | null {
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
  const high = Math.max(...solid.map((k) => k.value));
  const low = Math.min(...solid.map((k) => k.value));
  const state = solid.length < 2 ? "few" : high / low - 1 < NEGLIGIBLE ? "same" : "compared";
  // One currency for all: Divine Orbs for what is worth several, Exalted Orbs for the rest.
  const common = Math.max(...known.map((k) => k.value)) * divine >= 5 ? { per: divine, short: "div" } : { per: exalted, short: "ex" };
  /** Which end a value is at: the nearer one, when it is close enough to it to be the same. */
  const end = (value: number) => {
    const fromHigh = high / value - 1;
    const fromLow = value / low - 1;
    return Math.min(fromHigh, fromLow) >= NEGLIGIBLE ? "between" : fromHigh <= fromLow ? "high" : "low";
  };
  const rows = known.map((k): PairRate => {
    const compared = state === "compared" && !thin(k);
    const at = compared ? end(k.value) : "";
    return {
      unit: k.u.id,
      name: k.u.name,
      rate: `${formatRate(k.rate)} ${k.u.short}`,
      common: `${formatRate(k.value * common.per)} ${common.short}`,
      thin: thin(k),
      sell: at === "high" ? "best" : at === "low" ? "worst" : at,
      sellGap: compared ? Math.round((1 - k.value / high) * 100) : 0,
      buy: at === "low" ? "best" : at === "high" ? "worst" : at,
      buyGap: compared ? Math.round((k.value / low - 1) * 100) : 0,
    };
  });
  return { rows, state };
}

const KEPT = 60 * 60 * 1000;
/** An item poe.ninja didn't answer about: not asked again before this. */
const RETRY = 10 * 60 * 1000;
const cache = new Map<string, { until: number; answer: Promise<PairRates | null> }>();
/** poe.ninja refused, or asked to slow down: no request about any item before then. */
let pausedUntil = 0;

/** The pairs of an item (English name), in the prices' league. Null: unknown, or no answer. */
export function pairRates(name: string): Promise<PairRates | null> {
  const s = prices.snapshot;
  const [page, id] = s?.pages?.[name]?.split("/") ?? [];
  const category = Object.keys(CATEGORY_PAGES).find((c) => CATEGORY_PAGES[c] === page);
  if (!s || !category || !id) return Promise.resolve(null);
  const key = `${s.league}/${category}/${id}`;
  const kept = cache.get(key);
  if (kept && kept.until > Date.now()) return kept.answer;
  if (pausedUntil > Date.now()) return Promise.resolve(null);
  const entry = { until: Date.now() + KEPT, answer: Promise.resolve<PairRates | null>(null) };
  entry.answer = invoke<PairDetails>("price_details", { league: s.league, category, id }).then(comparePairs).catch((e) => {
    debugLog(`prices: the pairs of ${id} failed: ${e}`);
    entry.until = Date.now() + RETRY;
    if (/answered (403|429)/.test(String(e))) pausedUntil = Date.now() + KEPT;
    return null;
  });
  cache.set(key, entry);
  return entry.answer;
}
