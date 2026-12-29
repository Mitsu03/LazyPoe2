// The slider setting the lowest value searched, the same in the price check and Advanced Trading.
import type { TradeRow } from "./trade";

/** A value of the item a slider can lower or raise. */
export interface Adjustable {
  value: number;
  /** The tier's roll range; without it, from half the value up to the value. */
  range?: [number, number];
  step: number;
}

const byOne = (value: number, step = 1): Adjustable | undefined => (value > 0 ? { value, step } : undefined);
/** A whole number of the item (item level, quality…). */
export const wholeValue = (value: number) => byOne(value);

/** What a row's slider goes over; undefined for a row without a value, or whose value is always the same
 *  ("Gain 1 Frenzy Charge every 1 second"): nothing to adjust. */
export function adjustable(r: TradeRow): Adjustable | undefined {
  // A waystone's tier is searched exactly.
  if (r.flag || r.target.id === "map_tier") return undefined;
  const step = r.group === "socket" || r.group === "map" ? 1 : Math.abs(r.value) < 10 ? 0.1 : 1;
  if (r.range) {
    const range: [number, number] = [Math.min(...r.range), Math.max(...r.range)];
    // A negative roll with its range ("-13(-15--10)%"): a slider too; a "reduced" line: none.
    return range[0] === range[1] || (r.value <= 0 && !r.negative) ? undefined : { value: r.value, range, step };
  }
  // Several modifiers added up, one of them without a range: rolled all the same.
  const rolled = r.target.kind !== "stat" || r.group === "total" || (r.sourceKeys?.length ?? 1) > 1;
  return rolled ? byOne(r.value, step) : undefined;
}

/** The slider's ends; a lower value typed by hand stays in reach. */
export function sliderBounds(a: Adjustable, min = a.value): [number, number] {
  if (a.range) return [Math.min(a.range[0], a.value, min), Math.max(a.range[1], a.value)];
  return [Math.min(Math.floor(a.value / 2), min), Math.ceil(a.value)];
}

/** How far the slider's handle is, for the coloured part of its bar ("40%"). */
export function sliderFill(a: Adjustable, min = a.value): string {
  const [low, high] = sliderBounds(a, min);
  return high === low ? "100%" : `${Math.min(100, Math.max(0, ((min - low) / (high - low)) * 100))}%`;
}

/** Of the item's modifiers with one stat (a prefix and a suffix), the one this lowest value is about. */
export const sliderOf = (list: Adjustable[] | undefined, min?: number): Adjustable | undefined =>
  list?.find((a) => min !== undefined && a.range && min >= a.range[0] && min <= a.range[1]) ?? list?.[0];
