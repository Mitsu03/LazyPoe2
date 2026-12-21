import { describe, expect, it, vi } from "vitest";
import { addReading, emptyArchive, series, type Archive, type Quote } from "./history";
import { clientLog, rateOf, sendPlayed } from "./played";
import { refresh, wealthLeague, type RefreshParts } from "./refresh";
import { dateLabels, duration, num, signed } from "./format";

// prices.ts listens to the other windows' storage when it loads.
vi.hoisted(() => vi.stubGlobal("window", { addEventListener: () => {} }));
const invoke = vi.hoisted(() => vi.fn(async (): Promise<unknown> => []));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const HOUR = 3600_000;
const league = "Standard";
const quote: Quote = { league, fetchedAt: 1, values: { "Divine Orb": 100 }, units: { exalted: 1, divine: 100 } };
const archive = (...ids: string[]): Archive => ({ ...emptyArchive(), tabs: ids.map((id) => ({ id, name: id, league })) });
function parts(divines: number, at: number, seconds = at / 1000): RefreshParts {
  return {
    capture: vi.fn(async () => ({ width: 0, height: 0, data: new Uint8Array() })),
    read: () => [{ slot: "x", name: "Divine Orb", count: { kind: "exact", value: divines }, frameScore: 1 }],
    prices: vi.fn(async () => quote),
    played: { recent: async () => [{ at, seconds }], hint: "" },
    now: () => at,
  };
}

describe("Refresh", () => {
  it("with one tab does it all in one click and one screen read", async () => {
    const first = parts(2, HOUR), second = parts(5, 2 * HOUR);
    let a = await refresh(archive("a"), league, "a", first);
    a = await refresh(a, league, "a", second);
    expect(first.capture).toHaveBeenCalledOnce();
    expect(first.prices).toHaveBeenCalledOnce();
    expect(series(a, league).map((p) => p.value)).toEqual([2, 5]);
    expect(rateOf(a, league)).toMatchObject({ perHour: 3, seconds: 3600 });
  });
  it("with several tabs reads the chosen one and keeps the others", async () => {
    let a = await refresh(archive("a", "b"), league, "a", parts(2, HOUR));
    a = await refresh(a, league, "b", parts(10, 2 * HOUR));
    a = await refresh(a, league, "a", parts(3, 3 * HOUR));
    expect(series(a, league).map((p) => p.value)).toEqual([2, 12, 13]);
  });
  it("reads once and saves nothing when the read or the prices fail", async () => {
    const a = archive("a");
    const notCurrency = { ...parts(1, HOUR), read: () => { throw new Error("layout"); } };
    await expect(refresh(a, league, "a", notCurrency)).rejects.toThrow("layout");
    expect(notCurrency.capture).toHaveBeenCalledOnce();
    for (const prices of [async () => null, async () => ({ ...quote, league: "Other" }), async () => { throw new Error("offline"); }])
      await expect(refresh(a, league, "a", { ...parts(1, HOUR), prices })).rejects.toThrow(/No prices for Standard/);
    expect(a.points).toEqual([]);
  });
  it("doesn't read the screen without a tab of this league", async () => {
    const p = parts(1, HOUR);
    await expect(refresh(archive("a"), "Other", "a", p)).rejects.toThrow(/Choose/);
    expect(p.capture).not.toHaveBeenCalled();
  });
  it("never sends /played, and /played never refreshes", async () => {
    const p = { ...parts(1, HOUR), played: clientLog };
    const a = await refresh(archive("a"), league, "a", p);
    expect(invoke.mock.calls).toEqual([["played_answers"]]);
    // No recent answer: the total is saved all the same, without a rate.
    expect(series(a, league)).toHaveLength(1);
    expect(rateOf(a, league, "Send /played, then Refresh.")).toEqual({ reason: "Send /played, then Refresh." });
    invoke.mockClear();
    await sendPlayed();
    expect(invoke.mock.calls).toEqual([["send_played"]]);
    expect(p.capture).toHaveBeenCalledOnce();
  });
  it("still saves the reading when the game's log can't be read", async () => {
    const a = await refresh(archive("a"), league, "a", { ...parts(1, HOUR), played: { recent: async () => { throw new Error(); }, hint: "" } });
    expect(a.points[0]!.played).toBeNull();
  });
});

describe("league", () => {
  const leagues = [{ name: "HC New", hardcore: true, indexed: true }, { name: "New", hardcore: false, indexed: true }, { name: "Standard", hardcore: false, indexed: false }].map((l) => ({ ...l, displayName: l.name }));
  it("is the one of the options, or the current softcore one", () => {
    expect(wealthLeague("Standard", leagues, "New")).toBe("Standard");
    expect(wealthLeague("", leagues, "Old")).toBe("New");
    expect(wealthLeague("", [], "New")).toBe("New"); // leagues not loaded yet: the prices' one
    expect(wealthLeague("", [], undefined)).toBe("");
    expect(wealthLeague(undefined, leagues, "New")).toBe(""); // settings not loaded yet
  });
});

describe("numbers and dates", () => {
  it("never shows more than two decimals", () => {
    expect([9.9999999, 9.994, 0.2352193645990923, 1, 9739.894, 0.001, 0, -0.001, -1.005].map(num)).toEqual(["10", "9.99", "0.24", "1", "9,739.89", "<0.01", "0", "0", expect.stringMatching(/^-1(\.01)?$/)]);
    expect([3.218, -2, 0.0001, 0].map(signed)).toEqual(["+3.22", "-2", "<0.01", "0"]);
    expect([45, 720, 3720, 7199].map(duration)).toEqual(["45 s", "12 min", "1 h 02 min", "2 h 00 min"]);
  });
  it("writes the first and last dates and no overlapping one", () => {
    const points = Array.from({ length: 50 }, (_, i) => ({ x: 50 + i * 10, at: HOUR * i }));
    for (const right of [545, 560]) {
      const labels = dateLabels(points, 50, right);
      expect(labels.length).toBeGreaterThan(3);
      const spans = labels.map((l) => {
        const w = l.text.length * 6.2;
        return l.anchor === "start" ? [l.x, l.x + w] : l.anchor === "end" ? [l.x - w, l.x] : [l.x - w / 2, l.x + w / 2];
      });
      spans.slice(1).forEach((s, i) => expect(s[0]).toBeGreaterThan(spans[i]![1]!));
    }
    expect(dateLabels([], 0, 100)).toEqual([]);
    expect(dateLabels([{ x: 50, at: 0 }], 0, 300)).toHaveLength(1);
  });
});

it("keeps a point's data small enough for 200 of them", () => {
  const rows = Array.from({ length: 37 }, (_, i) => ({ slot: `${i}`, name: `Some Currency Name ${i}`, count: { kind: "exact" as const, value: 1000 }, frameScore: 1 }));
  let a = archive("a", "b", "c");
  for (const id of ["a", "b", "c"]) a = addReading(a, id, rows, { ...quote, values: Object.fromEntries(rows.map((r) => [r.name, 0.123456789012])) }, 1, null);
  expect(JSON.stringify(a.points[2]).length * 200).toBeLessThan(4_000_000);
});
