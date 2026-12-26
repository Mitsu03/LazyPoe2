// @vitest-environment view
// Essences, alloys and liquid emotions: the list stays readable whether their prices are known or not.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Component } from "vue";
import ItemView from "./ItemView.vue";
import source from "./ItemView.vue?raw";
import { createViewApp, ViewNode } from "./view-nodes";
import { readItem } from "../mod-data";
import { prices } from "../prices";
import sword from "../item/fixtures/magic-sword.txt?raw";
import crossbow from "../item/fixtures/rare-crossbow.txt?raw";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
});
beforeAll(() => {
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { prices.snapshot = null; });
afterAll(() => { vi.unstubAllGlobals(); });

/** The rows of the list, with a currency ticked. */
function rows(copy: string, currency: string, priceUnits: string[]) {
  const root = new ViewNode("root");
  const app = createViewApp(ItemView as Component, { item: readItem(copy)!, itemText: copy, currencyBar: true, defaultCurrencies: [currency], priceUnits });
  app.config.warnHandler = () => {};
  app.mount(root);
  const list = root.all("ul", "guaranteed")[0]!.all("li").map((li) => ({ name: li.all("span", "essence-name")[0]!.text, price: li.all("span", "price").map((p) => p.text.trim()), mod: li.all("span", "mod-lines")[0]!.text }));
  app.unmount();
  return list;
}

describe("the guaranteed modifiers without a price", () => {
  it.each([["essence", sword], ["essence", crossbow], ["alloy", crossbow]])("says so in two words when poe.ninja gave nothing: %s", (currency, copy) => {
    const list = rows(copy, currency, ["exalted"]);
    expect(list.length).toBeGreaterThan(0);
    for (const row of list) {
      expect(row.price).toEqual(["price unknown"]);
      expect(row.mod).not.toBe("");
    }
  });
  it("keeps the prices known beside the missing ones", () => {
    prices.snapshot = { league: "Standard", fetchedAt: 1, values: { "Lesser Essence of Abrasion": 0.02 }, units: { exalted: 0.01 } };
    const list = rows(sword, "essence", ["exalted"]);
    expect(list.find((r) => r.name === "Lesser Abrasion")!.price).toEqual(["Total: 2 ex"]);
    expect(list.find((r) => r.name === "Lesser Flames")!.price).toEqual(["price unknown"]);
  });
  it("shows no price at all when prices are off", () => {
    expect(rows(sword, "essence", []).every((r) => !r.price.length)).toBe(true);
  });
  it("puts the modifier under its essence when little room is left", () => {
    expect(source).toMatch(/\.guaranteed li \{ flex-wrap: wrap;/);
    expect(source).toMatch(/\.guaranteed \.mod-lines \{ flex: 1 1 \d+em; min-width: 0; \}/);
  });
});
