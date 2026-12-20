import type { ReadSlot } from "./reader";
import layout from "./currency-layout.json";

export interface Identity { profile: string; league: string; mode: "trade" | "SSF" | "hardcore trade" | "hardcore SSF" }
export interface Tab { id: string; name: string; owner: Identity }
export interface Quote { league: string; fetchedAt: number; values: Record<string, number>; units: Partial<Record<"exalted" | "divine" | "chaos", number>> }
export interface ValuedSlot extends ReadSlot { unitPrice: number | null }
export interface Scan { tabId: string; at: number; slots: ValuedSlot[]; knownSubtotal: number; priced: number; unknown: number }
export interface Point { id: string; owner: Identity; started: number; at: number; expected: string[]; scans: Scan[]; complete: boolean; quote: Quote | null; unit: "exalted"; source: "poe.ninja" }
export interface Archive { version: 1; tabs: Tab[]; points: Point[] }
export const RETENTION = 200;
export const sameOwner = (a: Identity, b: Identity) => a.profile === b.profile && a.league === b.league && a.mode === b.mode;
export const emptyArchive = (): Archive => ({ version: 1, tabs: [], points: [] });
export function historicalSeries(archive: Archive, owner: Identity) {
  return archive.points.filter(p => p.complete && sameOwner(p.owner, owner)).map(p => ({ id: p.id, at: p.at,
    value: p.scans.reduce((sum, s) => sum + s.knownSubtotal, 0) }));
}

export function startPoint(owner: Identity, expected: string[], quote: Quote | null, now = Date.now()): Point {
  // A deep copy freezes both prices and identity across later price refreshes.
  const valid = quote?.league === owner.league && Number.isFinite(quote.units.exalted) && quote.units.exalted! > 0;
  const relevantQuote = valid && quote ? { league: quote.league, fetchedAt: quote.fetchedAt, units: quote.units,
    values: Object.fromEntries(Object.values(layout.slots).filter(name => Number.isFinite(quote.values[name])).map(name => [name, quote.values[name]])) } : null;
  return JSON.parse(JSON.stringify({ id: crypto.randomUUID(), owner, expected: [...new Set(expected)], started: now, at: now,
    scans: [], complete: false, quote: relevantQuote, unit: "exalted", source: "poe.ninja" }));
}

export function replaceScan(point: Point, tabId: string, rows: ReadSlot[], now = Date.now()): Point {
  if (point.complete || !point.expected.includes(tabId)) throw new Error("Select a tab belonging to this unfinished survey.");
  const slots = rows.map(row => {
    const price = row.name ? point.quote?.values[row.name] : undefined;
    const rate = point.quote?.units.exalted;
    return { ...row, unitPrice: rate && price !== undefined && Number.isFinite(price) && price > 0 ? price / rate : null };
  });
  const priced = slots.filter(s => s.count.kind !== "unknown" && s.unitPrice !== null);
  const scan: Scan = { tabId, at: now, slots, priced: priced.length, unknown: slots.length - priced.length,
    knownSubtotal: priced.reduce((sum, s) => sum + (s.count.kind === "exact" ? s.count.value : s.count.kind === "approximate" ? s.count.lower : 0) * s.unitPrice!, 0) };
  return { ...point, at: now, scans: [...point.scans.filter(s => s.tabId !== tabId), scan] };
}

export function finishPoint(point: Point): Point {
  if (!point.expected.length || !point.expected.every(id => point.scans.some(s => s.tabId === id))) throw new Error("Scan every expected tab first.");
  return { ...point, complete: true };
}

export function savePoint(archive: Archive, point: Point): Archive {
  return { ...archive, points: [...archive.points.filter(p => p.id !== point.id), point].slice(-RETENTION) };
}

/** Compare only exact, priced slots in the same declared tab and context. Convention: old prices for quantities, new quantities for prices. */
export function comparePoints(before: Point, after: Point) {
  if (!sameOwner(before.owner, after.owner)) return null;
  const cells = (point: Point) => new Map(point.scans.flatMap(scan => scan.slots.filter(s => s.count.kind === "exact" && s.unitPrice !== null).map(s => [`${scan.tabId}:${s.slot}`, s] as const)));
  const old = cells(before), current = cells(after);
  let quantities = 0, prices = 0, comparable = 0;
  for (const [id, next] of current) {
    const previous = old.get(id);
    if (!previous || previous.name !== next.name || previous.count.kind !== "exact" || next.count.kind !== "exact") continue;
    comparable++;
    quantities += (next.count.value - previous.count.value) * previous.unitPrice!;
    prices += next.count.value * (next.unitPrice! - previous.unitPrice!);
  }
  return { quantities, prices, comparable, coverageChanged: comparable !== old.size || comparable !== current.size };
}

export function loadArchive(storage: Pick<Storage, "getItem">): Archive {
  const raw = storage.getItem("lazypoe2-wealth-v1");
  if (!raw) return emptyArchive();
  const parsed = JSON.parse(raw) as Archive;
  if (parsed.version !== 1 || !Array.isArray(parsed.tabs) || !Array.isArray(parsed.points) || parsed.points.length > RETENTION)
    throw new Error("Wealth archive is unsupported or invalid. Export or remove it explicitly before continuing.");
  const identity = (v: Identity) => v && typeof v.profile === "string" && typeof v.league === "string" && ["trade", "SSF", "hardcore trade", "hardcore SSF"].includes(v.mode);
  if (!parsed.tabs.every(t => t && typeof t.id === "string" && typeof t.name === "string" && identity(t.owner)) ||
      !parsed.points.every(p => p && typeof p.id === "string" && identity(p.owner) && Number.isFinite(p.at) &&
        typeof p.complete === "boolean" && p.unit === "exalted" && Array.isArray(p.expected) && Array.isArray(p.scans) &&
        p.scans.every(s => typeof s.tabId === "string" && Number.isFinite(s.at) && Number.isFinite(s.knownSubtotal) && s.knownSubtotal >= 0 &&
          Array.isArray(s.slots) && s.slots.every(row => row && typeof row.slot === "string" && row.count &&
            ["exact", "approximate", "unknown"].includes(row.count.kind)))))
    throw new Error("Wealth archive is damaged. Export or remove it explicitly before continuing.");
  return parsed;
}
