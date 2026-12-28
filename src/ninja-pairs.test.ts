import { beforeEach, describe, expect, it, vi } from "vitest";
import view from "./components/PairRates.vue?raw";
import market from "./components/MarketView.vue?raw";
import quote from "./components/NinjaPrice.vue?raw";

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
  const compare = async (d: PairDetails, stack?: number) => (await import("./ninja-pairs")).comparePairs(d, stack);
  const verdicts = async (d: PairDetails) => (await compare(d))?.groups[0].rows.map((r) => [r.unit, r.sell, r.buy, r.thin]);
  type Found = NonNullable<Awaited<ReturnType<typeof compare>>>;
  const byUnit = (found: Found, group = 0) => Object.fromEntries(found.groups[group].rows.map((r) => [r.unit, r]));
  const DIVINE = details([["exalted", 376.8, 13796], ["chaos", 25.1, 9210]]);

  it("Divine Orb: 25.1 chaos are 25, coloured however small the difference", async () => {
    const found = (await compare(DIVINE))!;
    expect(found).toMatchObject({ compared: true, close: true });
    expect(found.groups.map((g) => [g.count, g.same])).toEqual([[1, false]]);
    expect(byUnit(found)).toMatchObject({
      exalted: { rate: "376.8 ex", whole: { n: 377, short: "ex", forOne: false }, wholeCommon: "377 ex", sell: "best", sellGap: "", buy: "worst", buyGap: "0.6%" },
      chaos: { rate: "25.1 c", common: "376.4 ex", whole: { n: 25, short: "c", forOne: false }, wholeCommon: "374.9 ex", sell: "worst", sellGap: "0.6%", buy: "best", buyGap: "" },
    });
  });

  it("rounded up when that is closer: the best and the worst change sides", async () => {
    const found = (await compare(details([["exalted", 376.8, 13796], ["chaos", 25.6, 9210]])))!;
    expect(byUnit(found)).toMatchObject({
      chaos: { rate: "25.6 c", whole: { n: 26 }, sell: "best", buy: "worst", buyGap: "3%" },
      exalted: { sell: "worst", sellGap: "3%", buy: "best" },
    });
  });

  it("Orb of Alchemy, worth less than one: how many for one, never 0", async () => {
    const found = (await compare(ALCHEMY))!;
    expect(found).toMatchObject({ compared: true, close: false });
    expect(byUnit(found)).toMatchObject({
      divine: { rate: "0.004 div", common: "1.51 ex", whole: { n: 250, short: "div", forOne: true }, wholeCommon: "1.51 ex" },
      exalted: { rate: "1.5 ex", whole: { n: 2, short: "ex", forOne: false }, wholeCommon: "2 ex" },
      chaos: { rate: "0.0883 c", common: "1.32 ex", whole: { n: 11, short: "c", forOne: true }, wholeCommon: "1.36 ex" },
    });
    for (const rate of [0.4, 0.5, 0.51, 0.99, 1, 1e-6])
      expect(byUnit((await compare(details([["divine", rate, 400], ["chaos", rate, 400]])))!).chaos.whole.n, String(rate)).toBeGreaterThan(0);
  });

  it("a price rounding changes too much is shown, not compared: 1.5 ex made 2 is no best", async () => {
    const [one, stack] = (await compare(ALCHEMY, 14))!.groups;
    const rows = (g: typeof one) => Object.fromEntries(g!.rows.map((r) => [r.unit, r]));
    expect(one).toMatchObject({ distorted: true, judged: true, same: false });
    expect(rows(one)).toMatchObject({
      exalted: { distorted: true, whole: { n: 2 }, sell: "", sellGap: "", buy: "", buyGap: "" },
      // Not the best beside "2 ex", and no gap to a best nobody is.
      divine: { distorted: false, sell: "between", sellGap: "", buy: "between", buyGap: "11%" },
      // Under both 1.5 and 2 ex: the worst to sell and the best to buy, whatever the exalted price is.
      chaos: { distorted: false, sell: "worst", sellGap: "", buy: "best" },
    });
    // The stack by the same rule: 1.24 c made 1 is left out, 21 ex isn't.
    expect(stack).toMatchObject({ distorted: true, judged: true });
    expect(rows(stack)).toMatchObject({
      chaos: { distorted: true, sell: "", buy: "" },
      divine: { sell: "best", buy: "worst", buyGap: "" },
      exalted: { distorted: false, sell: "between", sellGap: "0.5%", buy: "between", buyGap: "" },
    });
    // A larger one: nothing left out.
    expect((await compare(ALCHEMY, 200))!.groups[1]).toMatchObject({ distorted: false, judged: true });
  });

  it("the limit is 5%: never reached from 10 of a currency up", async () => {
    const CORE_100 = { primary: "divine", rates: { exalted: 100, chaos: 100 } };
    const at = async (rate: number) => byUnit((await compare(details([["exalted", rate, 400], ["chaos", 100, 400]], CORE_100)))!).exalted.distorted;
    for (const rate of [25.1, 10.5, 10.49, 1, 1.04, 9.6, 1 / 10.5, 1 / 25.4]) expect(await at(rate), String(rate)).toBe(false);
    for (const rate of [1.5, 1.06, 2.5, 9.49, 1 / 1.4, 1 / 2.5]) expect(await at(rate), String(rate)).toBe(true);
  });

  it("a single price left to compare: no best, no worst, not the same either", async () => {
    const found = (await compare(details([["divine", 0.004003, 442.8], ["exalted", 1.5, 142.3]])))!;
    expect(found.groups[0]).toMatchObject({ distorted: true, judged: false, same: false });
    expect(found.groups[0].rows.every((r) => !r.sell && !r.buy && !r.sellGap && !r.buyGap)).toBe(true);
  });

  it("a hardly traded pair keeps its own reason, and asks for no larger stack", async () => {
    const found = (await compare(details([["divine", 0.004003, 442.8], ["exalted", 1.5, 1], ["chaos", 0.08829, 428.2]])))!;
    expect(found.groups[0].distorted).toBe(false);
    expect(byUnit(found)).toMatchObject({ exalted: { thin: true, distorted: false }, divine: { sell: "best" }, chaos: { sell: "worst" } });
  });

  it("a stack is rounded once, so less is lost", async () => {
    const found = (await compare(DIVINE, 11))!;
    expect(found.groups.map((g) => g.count)).toEqual([1, 11]);
    expect(byUnit(found, 0).chaos.whole.n).toBe(25);
    expect(byUnit(found, 1)).toMatchObject({
      exalted: { rate: "4144.8 ex", whole: { n: 4145 }, sell: "best", buyGap: "0.2%" },
      chaos: { rate: "276.1 c", whole: { n: 276, forOne: false }, sell: "worst", sellGap: "0.2%", buy: "best" },
    });
    // 14 of them make one chaos, still far from a divine.
    expect(byUnit((await compare(ALCHEMY, 14))!, 1)).toMatchObject({
      divine: { whole: { n: 250, forOne: true } }, exalted: { whole: { n: 21, forOne: false } }, chaos: { whole: { n: 1, forOne: false } },
    });
    for (const count of [undefined, 0, 1]) expect((await compare(DIVINE, count))!.groups).toHaveLength(1);
  });

  it("no colour when the rounded prices are exactly the same", async () => {
    // 250 for 1 divine, 10 for 1 chaos, 2 exalted.
    const found = (await compare(details([["divine", 0.004003, 400], ["exalted", 2.04, 140], ["chaos", 0.0996, 400]], { primary: "divine", rates: { exalted: 500, chaos: 25 } })))!;
    expect(found.groups[0].same).toBe(true);
    expect(found.groups[0].rows.every((r) => !r.sell && !r.buy && !r.sellGap && !r.buyGap)).toBe(true);
  });

  it("two currencies can be the best together, and a tiny difference is not 0%", async () => {
    const tie = (await compare(details([["divine", 1, 400], ["exalted", 500, 140], ["chaos", 20, 400]], { primary: "divine", rates: { exalted: 500, chaos: 25 } })))!;
    expect(byUnit(tie)).toMatchObject({ divine: { sell: "best", sellGap: "" }, exalted: { sell: "best", sellGap: "" }, chaos: { sell: "worst", sellGap: "20%" } });
    const tiny = (await compare(details([["divine", 10, 400], ["exalted", 5001, 140]], { primary: "divine", rates: { exalted: 500, chaos: 25 } })))!;
    expect(byUnit(tiny)).toMatchObject({ exalted: { sell: "best", buyGap: "<0.1%" }, divine: { sell: "worst", sellGap: "<0.1%" } });
  });

  it("a middle rate is neither", async () => {
    expect(await verdicts(details([["divine", 1, 400], ["exalted", 340, 140], ["chaos", 20, 400]]))).toEqual([
      ["exalted", "between", "between", false], ["chaos", "worst", "best", false], ["divine", "best", "worst", false],
    ]);
  });

  it("a hardly traded pair is shown, never the best or the worst", async () => {
    // Sevira's First Signet: 27 divines an hour in exalted, 2400 in the others.
    const signet = (await compare(details([["divine", 1.97, 2376], ["exalted", 540.6, 26.51], ["chaos", 48.52, 2431]])))!;
    expect(byUnit(signet).exalted).toMatchObject({ thin: true, sell: "", buy: "" });
    expect(signet.groups[0].rows.filter((r) => r.thin)).toHaveLength(1);
    // Greater Rune of Tithing: a few divines an hour in each.
    const rune = (await compare(details([["divine", 0.3111, 2.33], ["exalted", 29.72, 2.17], ["chaos", 3.04, 5.71]])))!;
    expect(rune.compared).toBe(false);
    expect(rune.groups[0].rows.every((r) => r.thin && !r.sell && !r.buy)).toBe(true);
  });

  it("a missing pair, an unknown one and broken numbers are left out", async () => {
    expect(await compare(details([["divine", 2125, 106228], ["exalted", undefined, 0], ["chaos", undefined, 0]]))).toBeNull();
    // The Exalted Orb has no pair with itself.
    const exalted = (await compare(details([["divine", 0.002651, 13796], ["chaos", 0.06205, 4032]])))!;
    expect(exalted.groups[0].rows.map((r) => [r.unit, r.sell])).toEqual([["chaos", "worst"], ["divine", "best"]]);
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
    return (await import("./ninja-pairs")).pairDetails;
  }

  it("once per item and hour, by category and page name", async () => {
    vi.useFakeTimers();
    invoke.mockResolvedValue(ALCHEMY);
    const pairDetails = await load();
    const [a, b] = await Promise.all([pairDetails("Orb of Alchemy"), pairDetails("Orb of Alchemy")]);
    expect(a).toEqual(b);
    expect(invoke.mock.calls).toEqual([["price_details", { league: "New", category: "Currency", id: "orb-of-alchemy" }]]);
    await pairDetails("Iron Rune");
    expect(invoke).toHaveBeenLastCalledWith("price_details", { league: "New", category: "Runes", id: "iron-rune" });
    vi.advanceTimersByTime(59 * 60_000);
    await pairDetails("Orb of Alchemy");
    expect(invoke).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(2 * 60_000);
    await pairDetails("Orb of Alchemy");
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("nothing for an item without a known page", async () => {
    const pairDetails = await load();
    expect(await pairDetails("Unknown")).toBeNull();
    expect(await pairDetails("Odd")).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("no answer: null, and not asked again at once", async () => {
    vi.useFakeTimers();
    invoke.mockRejectedValue("offline");
    const pairDetails = await load();
    expect(await pairDetails("Orb of Alchemy")).toBeNull();
    expect(await pairDetails("Orb of Alchemy")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(11 * 60_000);
    invoke.mockResolvedValue(ALCHEMY);
    expect(await pairDetails("Orb of Alchemy")).toEqual(ALCHEMY);
  });

  it("a refusal stops every request for an hour", async () => {
    vi.useFakeTimers();
    invoke.mockRejectedValue("poe.ninja answered 429 Too Many Requests");
    const pairDetails = await load();
    await pairDetails("Orb of Alchemy");
    expect(await pairDetails("Iron Rune")).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61 * 60_000);
    await pairDetails("Iron Rune");
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});

it("the view says best and worst in words, and never colours the converted prices", () => {
  expect(view).toContain('t("Best")');
  expect(view).toContain('t("Worst")');
  expect(quote).toContain("<b>{{ one }}</b>");
  expect(market).toContain(':stack="item.stackSize"');
});
