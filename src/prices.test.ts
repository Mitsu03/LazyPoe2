import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("./debug", () => ({ debugLog: vi.fn() }));

describe("economy snapshot refresh", () => {
  beforeEach(() => {
    vi.resetModules();
    invoke.mockReset();
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    vi.stubGlobal("window", { addEventListener: vi.fn() });
  });

  function respond(failed = "") {
    invoke.mockImplementation(async (command, args) => {
      if (command === "price_leagues") return [{ name: "New", indexed: true, hardcore: false }];
      if (args.category === failed) throw new Error("offline");
      return {
        items: [{ id: "exalted", name: "Exalted Orb" }, { id: "bad", name: "Invalid quote" }],
        lines: [{ id: "exalted", primaryValue: 1 }, { id: "bad", primaryValue: NaN }],
      };
    });
  }

  const old = (league: string) => ({ league, fetchedAt: 10, values: { "Old quote": 2 }, units: { exalted: 1 }, categories: 15 });

  it("preserves complete same-league quotes and their age on a partial failure", async () => {
    respond("Ritual");
    const { prices, refreshPrices } = await import("./prices");
    prices.snapshot = old("New");
    await refreshPrices({ enabled: true, league: "New" } as never, true);
    expect(prices.snapshot).toEqual(old("New"));
    expect(prices.error).toContain("Ritual");
  });

  it("does not retain other-league quotes after a failed switch", async () => {
    respond("Ritual");
    const { prices, refreshPrices, priceLabel } = await import("./prices");
    prices.snapshot = old("Old");
    localStorage.setItem("lazypoe2-prices", JSON.stringify(old("Old")));
    await refreshPrices({ enabled: true, league: "New" } as never, true);
    expect(prices.snapshot).toBeNull();
    expect(priceLabel("Old quote", ["exalted"])).toBe("");
    expect(localStorage.getItem("lazypoe2-prices")).toBeNull();
  });

  it("publishes only a complete snapshot with positive finite quotes", async () => {
    respond();
    const { prices, refreshPrices } = await import("./prices");
    await refreshPrices({ enabled: true, league: "New" } as never, true);
    expect(prices.snapshot?.values).toEqual({ "Exalted Orb": 1 });
    expect(prices.snapshot?.categories).toBe(15);
    expect(prices.error).toBe("");
  });

  it("does not render invalid cached quotes or conversion rates as prices", async () => {
    const { prices, priceLabel, valueLabel } = await import("./prices");
    prices.snapshot = old("New");
    for (const invalid of [0, -1, NaN, Infinity]) {
      prices.snapshot.values["Old quote"] = invalid;
      expect(priceLabel("Old quote", ["exalted"])).toBe("");
      expect(valueLabel(invalid, ["exalted"])).toBe("");
      prices.snapshot.values["Old quote"] = 2;
      prices.snapshot.units.exalted = invalid;
      expect(priceLabel("Old quote", ["exalted"])).toBe("");
      expect(valueLabel(2, ["exalted"])).toBe("");
    }
  });
});
