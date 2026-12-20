// Archive format 1 (profiles, modes, surveys begun and finished) → format 2 (one point per reading).
import type { Archive, Point, Reading, Tab } from "./history";
import type { Count } from "./count";

interface OldOwner { profile: string; league: string; mode: string }
export interface OldArchive {
  version: 1;
  tabs: { id: string; name: string; owner: OldOwner }[];
  points: {
    id: string; owner: OldOwner; at: number; complete: boolean;
    scans: { tabId: string; at: number; slots: { name: string | null; count: Count }[] }[];
    quote: { fetchedAt: number; values: Record<string, number>; units: Record<string, number> } | null;
  }[];
}

/** Throws on anything that is not a format 1 archive. Surveys in which nothing was read are left out. */
export function migrateV1(old: OldArchive): Archive {
  if (old.version !== 1) throw new Error("not a format 1 archive");
  const league = (o: OldOwner) => o.league.trim();
  // Profiles and modes are gone: a tab that wasn't a plain trade one says so in its name.
  const tabs: Tab[] = old.tabs.map((t) => ({ id: t.id, name: t.owner.mode === "trade" ? t.name : `${t.name} (${t.owner.mode})`, league: league(t.owner) }));
  const latest = new Map<string, Record<string, Reading>>();
  const points: Point[] = [];
  for (const p of old.points) {
    if (!p.scans.length) continue;
    const key = league(p.owner).toLowerCase();
    // Tabs the survey had not read (yet) keep their latest reading, as a Refresh does now.
    const readings = { ...latest.get(key) };
    for (const scan of p.scans) {
      readings[scan.tabId] = { at: scan.at, counts: Object.fromEntries(scan.slots.flatMap((s) => (s.name ? [[s.name, s.count] as const] : []))) };
      if (!tabs.some((t) => t.id === scan.tabId)) tabs.push({ id: scan.tabId, name: `Old tab ${tabs.length + 1}`, league: league(p.owner) });
    }
    latest.set(key, readings);
    const last = p.scans.reduce((a, b) => (b.at >= a.at ? b : a));
    points.push({
      id: p.id, league: league(p.owner), at: p.at, tabId: last.tabId, readings, played: null,
      quote: p.quote && { fetchedAt: p.quote.fetchedAt, values: p.quote.values, units: p.quote.units },
    });
  }
  return { version: 2, tabs, points };
}
