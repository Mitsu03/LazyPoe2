import type { ParsedItem } from "./parser";
import type { ItemStates } from "./trade";

/** How many copied items keep what was done on them (Advanced Trading, Advanced Crafting). */
const KEPT = 20;
const byText = new Map<string, ParsedItem>();
const firsts = new WeakMap<ParsedItem, ParsedItem>();

/** The same text copied again is the same item: what was done on it is found again. */
export function rememberItem(item: ParsedItem, text: string) {
  const first = byText.get(text) ?? item;
  byText.delete(text);
  byText.set(text, first);
  if (byText.size > KEPT) byText.delete(byText.keys().next().value!);
  firsts.set(item, first);
}

/** The item that what was done on this one is kept with: its first copy. */
export const workOf = (item: ParsedItem): ParsedItem => firsts.get(item) ?? item;

/** The states chosen by hand in the price check (Corrupted, Mirrored…), for the last item priced only. */
let byHand: { of: ParsedItem; states: Partial<ItemStates> } | undefined;
/** Those chosen on this item: found again when its price check is closed and opened, or when it is copied
 *  again. Another item starts from nothing, and forgets the last one's. */
export function chosenStates(item: ParsedItem): Partial<ItemStates> {
  if (byHand?.of !== workOf(item)) byHand = { of: workOf(item), states: {} };
  return byHand.states;
}
export function chooseState(item: ParsedItem, change: Partial<ItemStates>): Partial<ItemStates> {
  return (byHand = { of: workOf(item), states: { ...chosenStates(item), ...change } }).states;
}
