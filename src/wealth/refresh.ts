// One click on Refresh: one screen read, then one point in the history. No timer, no retry.
import type { ImageData } from "./glyphs";
import type { ReadSlot } from "./reader";
import { addReading, pointsOf, sameLeague, type Archive, type Quote } from "./history";
import { markOf, previousReading, type PlayedSource } from "./played";
import { currentLeague, type PriceLeague } from "../prices";

/** The league of the options ("" = the current softcore one, as the prices resolve it); "" while unknown. */
export function wealthLeague(chosen: string | undefined, leagues: PriceLeague[], priced: string | undefined): string {
  if (chosen === undefined) return "";
  return chosen || (leagues.length ? currentLeague(leagues) : (priced ?? ""));
}

export interface RefreshParts {
  /** The game's screen, once. */
  capture(): Promise<ImageData>;
  read(image: ImageData): ReadSlot[];
  /** The league's prices, fetched again when stale; null when there are none. */
  prices(): Promise<Quote | null>;
  played: PlayedSource;
  now(): number;
}

export async function refresh(archive: Archive, league: string, tabId: string, parts: RefreshParts): Promise<Archive> {
  const tab = archive.tabs.find((t) => t.id === tabId && sameLeague(t.league, league));
  if (!tab) throw new Error("Choose the tab open in the game.");
  // The screen is read at the click; the prices load meanwhile.
  const pricing = parts.prices().catch(() => null);
  const image = await parts.capture();
  const at = parts.now();
  const rows = parts.read(image);
  const quote = await pricing;
  if (!quote || !sameLeague(quote.league, league) || !quote.units.divine) throw new Error(`No prices for ${league} yet. Nothing was saved.`);
  const answers = await parts.played.recent().catch(() => []);
  const previous = previousReading(pointsOf(archive, league), league, tabId)?.played ?? null;
  return addReading(archive, tabId, rows, quote, at, markOf(answers, at, previous));
}
