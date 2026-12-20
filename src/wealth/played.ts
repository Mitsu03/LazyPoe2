// Time played, and the divines earned per hour of it. Where the time comes from sits behind
// PlayedSource, so another source can replace the game's log without touching the rest.
import { invoke } from "@tauri-apps/api/core";
import { latest, slotValue, type Archive, type Point, sameLeague } from "./history";

/** One answer of the game to /played: when it was given, and the seconds played it states. */
export interface PlayedAnswer { at: number; seconds: number }
/** The answer a point was saved with. otherCharacter: another character answered since the tab's last reading. */
export interface PlayedMark extends PlayedAnswer { otherCharacter?: boolean }
export interface PlayedSource {
  /** The latest answers, oldest first. */
  recent(): Promise<PlayedAnswer[]>;
  /** What to tell the user when there is no usable answer. */
  hint: string;
}

const SECONDS: Record<string, number> = { day: 86400, hour: 3600, minute: 60, second: 1 };
/** "1 day, 6 hours, 48 minutes, and 50 seconds." → seconds; null for anything else. */
export function parsePlayed(text: string): number | null {
  if (!text.endsWith(".")) return null;
  let total = 0, smallest = Infinity;
  for (const part of text.slice(0, -1).split(/, and |, | and /)) {
    const m = /^(\d{1,6}) (day|hour|minute|second)s?$/.exec(part);
    // Each unit once, from the largest to the smallest.
    if (!m || SECONDS[m[2]!]! >= smallest) return null;
    smallest = SECONDS[m[2]!]!;
    total += Number(m[1]) * smallest;
  }
  return total;
}

/** "2026/12/13 20:50:08", the log's local time → milliseconds; null for anything else. */
export function parseLogTime(text: string): number | null {
  const m = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(text);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  return new Date(y, mo - 1, d, h, mi, s).getTime();
}

/**
 * Sends /played to the game, once, and waits for its answer (played.rs). Only for the button's click:
 * a Refresh never calls it. Rejects with a short reason when off, not sent or not answered.
 */
export const sendPlayed = () => invoke<void>("send_played");

/** The game's Client.txt, read-only. */
export const clientLog: PlayedSource = {
  hint: "Type /played in the game just before Refresh.",
  async recent() {
    const lines = await invoke<{ at: string; text: string }[]>("played_answers");
    return lines.flatMap((l) => {
      const at = parseLogTime(l.at), seconds = parsePlayed(l.text);
      return at === null || seconds === null ? [] : [{ at, seconds }];
    });
  },
};

/** An answer older than this at the Refresh doesn't say how long was played until it. */
const MAX_AGE = 2 * 60_000;
/** The log's times are whole seconds. */
const ROUNDING = 2_000;

/** Same character: its time can only go up, and no faster than the clock. */
const follows = (a: PlayedAnswer, b: PlayedAnswer) => b.seconds >= a.seconds && (b.seconds - a.seconds) * 1000 <= b.at - a.at + ROUNDING;

/** The answer to save with a Refresh made `now`; null when there is no recent one. */
export function markOf(answers: PlayedAnswer[], now: number, previous: PlayedMark | null): PlayedMark | null {
  const last = latest(answers);
  if (!last || now - last.at > MAX_AGE || last.at - now > ROUNDING) return null;
  if (!previous) return last;
  const since = [previous, ...answers.filter((a) => a.at > previous.at)];
  const broken = since.some((a, i) => i > 0 && !follows(since[i - 1]!, a));
  return broken ? { ...last, otherCharacter: true } : last;
}

/** The point of this tab's reading before this one. */
export const previousReading = (points: Point[], league: string, tabId: string | null): Point | undefined =>
  tabId === null ? undefined : latest(points.filter((p) => sameLeague(p.league, league) && p.tabId === tabId));

export type Rate = { perHour: number; gain: number; seconds: number; tabId: string; compared: number } | { reason: string };

/**
 * The last Refresh's gain per hour played. Only the tab it read changed, so only that tab is compared,
 * with its own previous reading: with one tab, that is the previous Refresh.
 */
export function rateOf(archive: Archive, league: string, hint = clientLog.hint): Rate {
  const points = archive.points.filter((p) => sameLeague(p.league, league));
  const now = latest(points);
  if (!now?.tabId) return { reason: "Refresh twice to measure it." };
  if (!now.played) return { reason: hint };
  const before = previousReading(points.slice(0, -1), league, now.tabId);
  if (!before) return { reason: "First reading of this tab." };
  if (!before.played) return { reason: "No /played at the previous reading. It will show at the next one." };
  if (now.played.at <= before.played.at) return { reason: "No new /played since the previous reading." };
  if (now.played.otherCharacter || !follows(before.played, now.played)) return { reason: "/played is from another character." };
  const seconds = now.played.seconds - before.played.seconds;
  if (seconds <= 0) return { reason: "No time played since the previous reading." };
  // The answers come a little before the readings: negligible, or the period is too short to say.
  const drift = Math.abs(now.at - now.played.at - (before.at - before.played.at)) / 1000;
  if (drift > seconds * 0.1) return { reason: "Too little time played to measure." };

  let gain = 0, compared = 0;
  for (const name of Object.keys(now.readings[now.tabId]!.counts)) {
    // Unreadable or without a price in either reading: would look like a gain or a loss.
    const a = slotValue(before, now.tabId, name), b = slotValue(now, now.tabId, name);
    if (a === null || b === null) continue;
    gain += b - a;
    compared++;
  }
  if (!compared) return { reason: "No counter was readable in both readings." };
  return { perHour: (gain * 3600) / seconds, gain, seconds, tabId: now.tabId, compared };
}
