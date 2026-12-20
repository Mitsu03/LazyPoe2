import { describe, it, expect } from "vitest";
import { startPoint, replaceScan, finishPoint, savePoint, emptyArchive, comparePoints, loadArchive, historicalSeries } from "./history";
import type { ReadSlot } from "./reader";
const owner = { profile: "p1", league: "Standard", mode: "trade" as const };
const row: ReadSlot = { slot: "a", name: "Chaos Orb", count: { kind: "exact", value: 4 }, frameScore: 0.9 };
const quote = { league: "Standard", fetchedAt: 1, values: { "Chaos Orb": 2 }, units: { exalted: 1 } };
describe("archived manual surveys", () => {
  it("charts only completed points of the selected context at their archived value", () => {
    const point = replaceScan(startPoint(owner, ["t"], quote, 100), "t", [row], 200);
    const archive = { ...emptyArchive(), points: [point, { ...finishPoint(point), id: "finished" }, { ...finishPoint(point), id: "other", owner: { ...owner, profile: "p2" } }] };
    expect(historicalSeries(archive, owner)).toEqual([{ id: "finished", at: 200, value: 8 }]);
    expect(() => loadArchive({ getItem: () => '{"version":1,"tabs":[],"points":[{}]}' })).toThrow(/damaged/);
  });
  it("replaces rescans and requires all expected tabs", () => {
    let p = replaceScan(startPoint(owner, ["t1", "t2"], quote), "t1", [row]);
    p = replaceScan(p, "t1", [row]);
    expect(p.scans).toHaveLength(1);
    expect(p.scans[0]!.knownSubtotal).toBe(8);
    expect(() => finishPoint(p)).toThrow();
    expect(finishPoint(replaceScan(p, "t2", [row])).complete).toBe(true);
  });
  it("freezes prices and refuses another league's quotes", () => {
    const prices = structuredClone(quote);
    const p = startPoint(owner, ["t"], prices);
    prices.values["Chaos Orb"] = 999;
    expect(replaceScan(p, "t", [row]).scans[0]!.knownSubtotal).toBe(8);
    expect(startPoint({ ...owner, league: "Other" }, ["t"], quote).quote).toBeNull();
  });
  it("keeps missing prices and unreadable counters out of the subtotal", () => {
    const p = replaceScan(startPoint(owner, ["t"], null), "t", [row, { ...row, slot: "b", count: { kind: "unknown" } }]);
    expect(p.scans[0]!.knownSubtotal).toBe(0);
    expect(p.scans[0]!.unknown).toBe(2);
  });
  it("bounds retention and distinguishes price and quantity changes", () => {
    const p = replaceScan(startPoint(owner, ["t"], quote), "t", [row]);
    const next = replaceScan(startPoint(owner, ["t"], { ...quote, values: { "Chaos Orb": 3 } }), "t", [{ ...row, count: { kind: "exact", value: 5 } }]);
    expect(comparePoints(p, next)).toEqual({ quantities: 2, prices: 5, comparable: 1, coverageChanged: false });
    let archive = emptyArchive();
    for (let i=0; i<250; i++) archive = savePoint(archive, { ...p, id: String(i) });
    expect(archive.points).toHaveLength(200);
    expect(loadArchive({ getItem: () => JSON.stringify(archive) })).toEqual(archive);
    expect(comparePoints(p, { ...next, owner: { ...owner, league: "Other" } })).toBeNull();
  });
});
