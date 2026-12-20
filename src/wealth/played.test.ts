import { describe, expect, it } from "vitest";
import { addReading, emptyArchive, removeTab, type Archive, type Quote } from "./history";
import { markOf, parseLogTime, parsePlayed, rateOf, type PlayedMark } from "./played";
import type { Count } from "./count";
import type { ReadSlot } from "./reader";

const MIN = 60_000, HOUR = 3600_000;
const exact = (value: number): Count => ({ kind: "exact", value });
const unknown: Count = { kind: "unknown" };
const quote: Quote = { league: "Standard", fetchedAt: 1, values: { "Divine Orb": 100, "Chaos Orb": 10 }, units: { exalted: 1, divine: 100 } };
const rows = (counts: Record<string, Count>): ReadSlot[] => Object.entries(counts).map(([name, count]) => ({ slot: name, name, count, frameScore: 1 }));
const tabs: Archive = { ...emptyArchive(), tabs: ["a", "b"].map((id) => ({ id, name: id, league: "Standard" })) };
const read = (archive: Archive, tab: string, at: number, counts: Record<string, Count>, seconds: number | null, mark: Partial<PlayedMark> = {}) =>
  addReading(archive, tab, rows(counts), quote, at, seconds === null ? null : { at, seconds, ...mark });
const rate = (a: Archive) => rateOf(a, "Standard", "HINT");

describe("the game's /played answers", () => {
  it("reads every form seen in the log", () => {
    expect(parsePlayed("1 day, 6 hours, 48 minutes, and 50 seconds.")).toBe(86400 + 6 * 3600 + 48 * 60 + 50);
    expect(parsePlayed("4 days, 5 hours, 59 minutes, and 46 seconds.")).toBe(4 * 86400 + 5 * 3600 + 59 * 60 + 46);
    expect(parsePlayed("1 hour, 44 minutes, and 44 seconds.")).toBe(6284);
  });
  it("refuses anything else", () => {
    for (const text of ["", "1 hour", "5 seconds, and 1 hour.", "1 hour, 2 hours, and 3 seconds.", "a long time.", "1 month, and 2 days.", "-1 hours."]) expect(parsePlayed(text)).toBeNull();
    expect(parseLogTime("2026/12/13 20:50:08")).toBe(new Date(2026, 11, 13, 20, 50, 8).getTime());
    expect(parseLogTime("13/12/2026")).toBeNull();
  });
  it("uses the last answer only when it was just given", () => {
    const answers = [{ at: 0, seconds: 10 }, { at: 10 * MIN, seconds: 500 }];
    expect(markOf(answers, 11 * MIN, null)).toEqual(answers[1]);
    expect(markOf(answers, 13 * MIN, null)).toBeNull();
    expect(markOf(answers, 9 * MIN, null)).toBeNull(); // in the future
    expect(markOf([], 0, null)).toBeNull();
  });
  it("notices another character in between, even when the last one is the first again", () => {
    const before = { at: 0, seconds: 5000 };
    expect(markOf([{ at: HOUR, seconds: 100 }, { at: 2 * HOUR, seconds: 6000 }], 2 * HOUR, before)).toMatchObject({ otherCharacter: true });
    expect(markOf([{ at: HOUR, seconds: 8000 }, { at: 2 * HOUR, seconds: 9000 }], 2 * HOUR, before)).not.toHaveProperty("otherCharacter");
  });
});

describe("divines per hour played", () => {
  const first = read(tabs, "a", 0, { "Divine Orb": exact(2), "Chaos Orb": exact(10) }, 1000);

  it("divides the gain by the time played, not by the clock", () => {
    const r = rate(read(first, "a", 2 * HOUR, { "Divine Orb": exact(5), "Chaos Orb": exact(20) }, 1000 + 3600));
    expect(r).toMatchObject({ gain: 4, perHour: 4, seconds: 3600, compared: 2, tabId: "a" });
    expect(rate(read(first, "a", HOUR, { "Divine Orb": exact(1), "Chaos Orb": exact(10) }, 1000 + 1800))).toMatchObject({ gain: -1, perHour: -2 });
  });
  it("compares only the counters known in both readings", () => {
    const r = rate(read(first, "a", HOUR, { "Divine Orb": unknown, "Chaos Orb": exact(20), "Exalted Orb": exact(9) }, 1000 + 3600));
    expect(r).toMatchObject({ gain: 1, compared: 1 });
    expect(rate(read(first, "a", HOUR, { "Divine Orb": unknown }, 4600))).toEqual({ reason: expect.stringMatching(/No counter/) });
  });
  it("never takes a new or removed tab for a gain", () => {
    const added = read(first, "b", HOUR, { "Divine Orb": exact(50) }, 4600);
    expect(rate(added)).toEqual({ reason: expect.stringMatching(/First reading/) });
    const both = read(added, "a", 2 * HOUR, { "Divine Orb": exact(3), "Chaos Orb": exact(10) }, 1000 + 2 * 3600);
    expect(rate(both)).toMatchObject({ gain: 1, seconds: 7200, tabId: "a" });
    expect(rate(removeTab(both, "b"))).toEqual(rate(both));
    expect(rate(removeTab(both, "a"))).toHaveProperty("reason");
  });
  it("counts a tab's gain since its own last reading, not since another tab's", () => {
    let a = read(first, "b", MIN, { "Divine Orb": exact(10) }, 1060);
    a = read(a, "a", HOUR, { "Divine Orb": exact(2) }, 4600);
    a = read(a, "b", HOUR + MIN, { "Divine Orb": exact(12) }, 4660);
    expect(rate(a)).toMatchObject({ gain: 2, seconds: 3600, perHour: 2 });
  });
  it.each<[string, Archive, RegExp]>([
    ["a single reading", first, /First reading/],
    ["no reading", tabs, /Refresh twice/],
    ["no recent answer", read(first, "a", HOUR, { "Divine Orb": exact(3) }, null), /HINT/],
    ["no answer at the previous one", read(read(tabs, "a", 0, { "Divine Orb": exact(1) }, null), "a", HOUR, { "Divine Orb": exact(3) }, 4600), /previous reading/],
    ["the same answer again", read(first, "a", MIN, { "Divine Orb": exact(3) }, 1000, { at: 0 }), /No new/],
    ["a time that went down", read(first, "a", HOUR, { "Divine Orb": exact(3) }, 500), /another character/],
    ["more played than the clock allows", read(first, "a", HOUR, { "Divine Orb": exact(3) }, 1000 + 2 * 3600), /another character/],
    ["another character in between", read(first, "a", HOUR, { "Divine Orb": exact(3) }, 4600, { otherCharacter: true }), /another character/],
    ["no time played", read(first, "a", HOUR, { "Divine Orb": exact(3) }, 1000), /No time/],
    ["a period shorter than the answers' delay allows", read(first, "a", 2 * MIN, { "Divine Orb": exact(3) }, 1060, { at: MIN }), /Too little/],
  ])("refuses %s", (_, archive, reason) => expect(rate(archive)).toEqual({ reason: expect.stringMatching(reason) }));
});
