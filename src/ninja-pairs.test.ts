import { beforeEach, describe, expect, it, vi } from "vitest";
import view from "./components/PairRates.vue?raw";
import market from "./components/MarketView.vue?raw";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("./debug", () => ({ debugLog: vi.fn() }));

import type { PairDetails } from "./ninja-pairs";

const CORE = { primary: "divine", rates: { exalted: 376.8, chaos: 25.13 } };
type Pair = [id: string, rate: number | undefined, volume: number];
const details = (pairs: Pair[], core: PairDetails["core"] = CORE): PairDetails => ({
  core,
  pairs: pairs.map(([id, rate, volumePrimaryValue]) => ({ id, ...(rate === undefined ? {} : { rate }), volumePrimaryValue })),
});
/** poe.ninja's answers of 27 December 2026. */
const ALCHEMY = details([["divine", 0.004003, 442.8], ["exalted", 1.5, 142.3], ["chaos", 0.08829, 428.2]]);

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  invoke.mockReset();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal("window", { addEventListener: () => {} });
});

describe("the pairs of an item", () => {
  const compare = async (d: PairDetails) => (await import("./ninja-pairs")).comparePairs(d);
  const verdicts = async (d: PairDetails) => (await compare(d))?.rows.map((r) => [r.unit, r.sell, r.buy, r.thin]);

  it("Orb of Alchemy: sold best in divine or exalted, bought best in chaos", async () => {
    const found = (await compare(ALCHEMY))!;
    expect(found.state).toBe("compared");
    expect(Object.fromEntries(found.rows.map((r) => [r.unit, r]))).toMatchObject({
      divine: { rate: "0.004 div", common: "1.51 ex", sell: "best", sellGap: 0, buy: "worst", buyGap: 14 },
      exalted: { rate: "1.5 ex", common: "1.5 ex", sell: "best", sellGap: 1, buy: "worst", buyGap: 13 },
      chaos: { rate: "0.0883 c", common: "1.32 ex", sell: "worst", sellGap: 12, buy: "best", buyGap: 0 },
    });
  });

  it("no best or worst when the rates are the same", async () => {
    const found = (await compare(details([["divine", 0.004, 400], ["exalted", 1.5, 140], ["chaos", 0.1, 400]])))!;
    expect(found.state).toBe("same");
    expect(found.rows.every((r) => !r.sell && !r.buy)).toBe(true);
  });

  it("a middle rate is neither", async () => {
    expect(await verdicts(details([["divine", 1, 400], ["exalted", 340, 140], ["chaos", 20, 400]]))).toEqual([
      ["exalted", "between", "between", false], ["chaos", "worst", "best", false], ["divine", "best", "worst", false],
    ]);
  });

  it("a hardly traded pair is shown, never the best or the worst", async () => {
    // Sevira's First Signet: 27 divines an hour in exalted, 2400 in the others.
    const signet = (await compare(details([["divine", 1.97, 2376], ["exalted", 540.6, 26.51], ["chaos", 48.52, 2431]])))!;
    expect(signet.rows.find((r) => r.unit === "exalted")).toMatchObject({ thin: true, sell: "", buy: "" });
    expect(signet.rows.filter((r) => r.thin)).toHaveLength(1);
    // Greater Rune of Tithing: a few divines an hour in each.
    const rune = (await compare(details([["divine", 0.3111, 2.33], ["exalted", 29.72, 2.17], ["chaos", 3.04, 5.71]])))!;
    expect(rune.state).toBe("few");
    expect(rune.rows.every((r) => r.thin && !r.sell && !r.buy)).toBe(true);
  });

  it("a missing pair, an unknown one and broken numbers are left out", async () => {
    expect(await compare(details([["divine", 2125, 106228], ["exalted", undefined, 0], ["chaos", undefined, 0]]))).toBeNull();
    // The Exalted Orb has no pair with itself.
    const exalted = (await compare(details([["divine", 0.002651, 13796], ["chaos", 0.06205, 4032]])))!;
    expect(exalted.rows.map((r) => [r.unit, r.sell])).toEqual([["chaos", "worst"], ["divine", "best"]]);
    expect(await compare(details([["divine", NaN, 100], ["exalted", 1, -1], ["regal", 3, 100], ["chaos", 0, 5]]))).toBeNull();
    for (const broken of [{}, { pairs: ALCHEMY.pairs }, { core: CORE }]) expect(await compare(broken)).toBeNull();
  });

  it("the same whatever the league's primary currency", async () => {
    const inExalted = details([["divine", 0.004003, 166847], ["exalted", 1.5, 53618], ["chaos", 0.08829, 161345]], { primary: "exalted", rates: { divine: 1 / 376.8, chaos: 25.13 / 376.8 } });
    expect(await compare(inExalted)).toEqual(await compare(ALCHEMY));
  });
});

describe("asking poe.ninja", () => {
  async function load() {
    const { prices } = await import("./prices");
    prices.snapshot = {
      league: "New", fetchedAt: 1, values: {}, units: {},
      pages: { "Orb of Alchemy": "currency/orb-of-alchemy", "Iron Rune": "runes/iron-rune", Odd: "elsewhere/odd" },
    };
    return (await import("./ninja-pairs")).pairRates;
  }

  it("once per item and hour, by category and page name", async () => {
    vi.useFakeTimers();
    invoke.mockResolvedValue(ALCHEMY);
    const pairRates = await load();
    const [a, b] = await Promise.all([pairRates("Orb of Alchemy"), pairRates("Orb of Alchemy")]);
    expect(a).toEqual(b);
    expect(invoke.mock.calls).toEqual([["price_details", { league: "New", category: "Currency", id: "orb-of-alchemy" }]]);
    await pairRates("Iron Rune");
    expect(invoke).toHaveBeenLastCalledWith("price_details", { league: "New", category: "Runes", id: "iron-rune" });
    vi.advanceTimersByTime(59 * 60_000);
    await pairRates("Orb of Alchemy");
    expect(invoke).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(2 * 60_000);
    await pairRates("Orb of Alchemy");
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("nothing for an item without a known page", async () => {
    const pairRates = await load();
    expect(await pairRates("Unknown")).toBeNull();
    expect(await pairRates("Odd")).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("no answer: null, and not asked again at once", async () => {
    vi.useFakeTimers();
    invoke.mockRejectedValue("offline");
    const pairRates = await load();
    expect(await pairRates("Orb of Alchemy")).toBeNull();
    expect(await pairRates("Orb of Alchemy")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(11 * 60_000);
    invoke.mockResolvedValue(ALCHEMY);
    expect((await pairRates("Orb of Alchemy"))?.state).toBe("compared");
  });

  it("a refusal stops every request for an hour", async () => {
    vi.useFakeTimers();
    invoke.mockRejectedValue("poe.ninja answered 429 Too Many Requests");
    const pairRates = await load();
    await pairRates("Orb of Alchemy");
    expect(await pairRates("Iron Rune")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61 * 60_000);
    await pairRates("Iron Rune");
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});

it("the view says best and worst in words, and never colours the converted prices", () => {
  expect(view).toContain('t("Best")');
  expect(view).toContain('t("Worst")');
  expect(market).toContain("<b>{{ one }}</b>");
  expect(market).toContain("<PairRates");
});
