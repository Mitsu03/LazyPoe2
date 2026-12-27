// @vitest-environment view
// An unidentified item in the price check and Advanced Trading: what is searched, what is said, no score.
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Component } from "vue";
import overlay from "../views/OverlayView.vue?raw";
import { click, createViewApp, ViewNode } from "./view-nodes";

const calls = vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
  return { invoke: vi.fn() };
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: calls.invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

const { default: TradePanel } = await import("./TradePanel.vue");
const { default: AdvancedTrading } = await import("./AdvancedTrading.vue");
const { readItem } = await import("../mod-data");

beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

let ids: string[];
beforeEach(() => {
  ids = ["a"];
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string, args: any) => {
    if (command === "trade_search") return { id: "s1", total: ids.length, result: ids };
    if (command === "trade_fetch") return args.ids.map((id: string) => ({ id, listing: { price: { amount: 5, currency: "divine" }, account: { name: "Seller#1" }, indexed: "2026-12-22T00:00:00Z" }, item: { typeLine: "Diamond", baseType: "Diamond", rarity: "Unique", identified: false, ilvl: 80 } }));
    if (command === "price_leagues") return [];
    return false;
  });
});
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const levels = [{ min: 0, max: null, label: "Bad gear", color: "#ff0000" }];
const rules = { mode: "global", rules: [{ type: "# to maximum life", itemClass: "", score: 100 }] };

async function open(view: Component, text: string) {
  const root = new ViewNode("root");
  const app = createViewApp(view, { item: readItem(text), league: "Standard", back: "Close", rules, gradeRules: rules, ownLevels: levels, scoreLevels: levels });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  return { root, problems, close: () => app.unmount() };
}
const lastQuery = () => (calls.invoke.mock.calls.filter(([c]) => c === "trade_search").pop()![1] as any).query.query;
const DIAMOND = "Item Class: Jewels\nRarity: Unique\nDiamond\n--------\nItem Level: 82\n--------\nUnidentified";
const GLOVES = "Item Class: Gloves\nRarity: Rare\nEngraved Bracers\n--------\nEvasion Rating: 139\n--------\nItem Level: 79\n--------\nUnidentified (Tier 2)";

it("price check of a unique: said in words, no score, no preset, its listings without Compare", async () => {
  const { root, problems, close } = await open(TradePanel as Component, DIAMOND);
  expect(lastQuery()).toMatchObject({ type: "Diamond", filters: { misc_filters: { filters: { identified: { option: "false" } } } } });
  expect(lastQuery().name).toBeUndefined();
  const note = root.all("div", "hidden-mods")[0]!.text;
  expect(note).toContain("unidentified items of the same base");
  expect(note).toContain("Several uniques can share this base");
  expect([root.all("p", "own-score"), root.all("td", "score"), root.all("div", "presets"), root.all("div", "row")].map((x) => x.length)).toEqual([0, 0, 0, 0]);
  await click(root.all("button", "see")[0]!);
  expect(root.text).toContain("Unidentified");
  expect(root.all("button", "compare-button")).toHaveLength(0);
  expect(problems).toEqual([]);
  close();
});

it("nothing listed: said in words", async () => {
  ids = [];
  const { root, close } = await open(TradePanel as Component, GLOVES);
  expect(root.all("p", "none-listed")[0]!.text).toContain("No unidentified item like this one");
  expect(root.text).toContain("Unidentified (Tier 2)");
  expect(root.text).toContain("Unidentified tier minimum");
  close();
});

it("Advanced Trading says it too, while it asks for unidentified items", async () => {
  const { root, problems, close } = await open(AdvancedTrading as Component, DIAMOND);
  expect(root.all("p", "hidden-mods")[0]!.text).toContain("same base");
  await click(root.all("button", "clear")[0]!);
  expect(root.all("p", "hidden-mods")).toHaveLength(0);
  expect(problems).toEqual([]);
  close();
});

it("the shortcuts, the magnifier and the Price tab follow the same rule", () => {
  expect(overlay).toContain("return !!i && canPriceCheck(i) && !market.value;");
  expect(overlay).toContain('payload.trade === "panel" && !!item.value && (tradeable.value || !!market.value)');
  expect(overlay).toContain('payload.trade === "site" && item.value && tradeable.value');
  expect(overlay).toContain('v-if="item && (tradeable || market)"');
  expect(overlay).toContain('<button v-if="tradeable" :class="{ active: !mapView && tradeMode');
});
