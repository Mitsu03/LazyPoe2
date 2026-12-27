// @vitest-environment view
// A crafting base in the price check: what is ticked at first, the mark, another item, nothing listed.
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { h, shallowRef, type Component } from "vue";
import exceptional from "../item/fixtures/exceptional-body.txt?raw";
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
const { readItem } = await import("../mod-data");

beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(() => {
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string) => (command === "trade_search" ? { id: "s1", total: 0, result: [] } : command === "price_leagues" ? [] : false));
});
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const searches = () => calls.invoke.mock.calls.filter(([c]) => c === "trade_search");
const filters = () => (searches().pop()![1] as any).query.query.filters;
const ORDINARY = exceptional.replace("Exceptional ", "").replace("+25%", "+20%").replace("S S S", "S S");

it("ticks, marks, starts again from the rule on another item, and names the filters when nothing is listed", async () => {
  const item = shallowRef(readItem(exceptional)!);
  const root = new ViewNode("root");
  const app = createViewApp({ render: () => h(TradePanel as Component, { item: item.value, league: "Standard" }) });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  const show = async (text: string) => { item.value = readItem(text)!; await flush(); };

  expect(filters()).toMatchObject({ type_filters: { filters: { ilvl: { min: 82 }, quality: { min: 25 } } }, equipment_filters: { filters: { rune_sockets: { min: 3 } } } });
  expect(root.text).toContain("Quality and sockets");
  expect(root.all("span", "exceptional")).toHaveLength(2);
  expect(root.text).toContain("Above 20%, the usual maximum for this item.");
  expect(root.text).toContain("This type of item usually has 2 at most.");
  // Nothing listed: the filters sent are named, and nothing more is searched.
  const limits = root.all("div", "limits")[0]!.text.replace(/\s+/g, " ");
  for (const said of ["Item Level ≥ 82", "Item Quality ≥ 25", "Augmentable Sockets ≥ 3", "Item Rarity Normal"]) expect(limits).toContain(said);
  expect(searches()).toHaveLength(1);

  // Unticked by the user, then another item: the rule again, not the last ticks.
  await click(root.all("button").find((b) => b.text.trim() === "Untick all")!);
  await show(ORDINARY);
  expect(filters().type_filters.filters).toMatchObject({ ilvl: { min: 82 } });
  expect(filters().type_filters.filters.quality).toBeUndefined();
  expect(filters().equipment_filters).toBeUndefined();
  expect(root.all("span", "exceptional")).toHaveLength(0);

  await show(`${exceptional}--------\nCorrupted\n`);
  expect([filters().type_filters.filters.ilvl, filters().type_filters.filters.quality, filters().equipment_filters]).toEqual([undefined, undefined, undefined]);
  expect(root.all("span", "exceptional")).toHaveLength(2);
  expect(root.text).toContain("It may come from the corruption.");

  await show(exceptional);
  expect(filters().type_filters.filters).toMatchObject({ ilvl: { min: 82 }, quality: { min: 25 } });
  expect(searches()).toHaveLength(4);
  expect(problems).toEqual([]);
  app.unmount();
});
