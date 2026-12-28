// @vitest-environment view
// The sliders of the price check and Advanced Trading: one code, the same bounds; moving one sets the
// lowest value and searches nothing.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, type Component } from "vue";
import demo from "../../scripts/screenshots/demo.ts?raw";
import crossbow from "../item/fixtures/rare-crossbow.txt?raw";
import gloves from "../item/fixtures/rare-gloves.txt?raw";
import overlay from "../views/OverlayView.vue?raw";
import type { TradeRow } from "../item/trade";
import { adjustable, sliderBounds, sliderFill, sliderOf } from "../item/value-slider";
import { click, createViewApp, enter, ViewNode } from "./view-nodes";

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
const { modData, readItem } = await import("../mod-data");
const { startFromItem } = await import("../item/advanced-trade");
const { openTrade, packTrade } = await import("../item/saved-work");
const { tradeRows } = await import("../item/trade");

beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(() => {
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string) => (command === "trade_search" ? { id: "s", total: 0, result: [] } : command === "price_leagues" ? [] : false));
});
const ORO = demo.replace(/\r/g, "").split('"made-oro": `')[1]!.split("`")[0]!;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
async function open(view: Component, text: string) {
  const root = new ViewNode("root");
  const app = createViewApp(view, { item: readItem(text), league: "Standard", back: "Close" });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  return { root, problems, close: () => app.unmount() };
}
const ends = (line?: ViewNode) => line?.all("input", "slider").map((s) => [s.props.min, s.props.max, s.props.value])[0];
const searches = () => calls.invoke.mock.calls.filter(([c]) => c === "trade_search").length;
const slide = async (node: ViewNode, value: string) => { (node.props.onInput as (e: object) => void)({ target: { value } }); await nextTick(); };
const row = (over: Partial<TradeRow>): TradeRow => ({ key: "k", group: "prefix", label: "", target: { kind: "stat", id: "x" }, value: 0, ...over });

describe("the bounds", () => {
  it("the roll range, or half the value for what adds several things up", () => {
    const b = (r: Partial<TradeRow>, min?: number) => { const a = adjustable(row(r)); return a && sliderBounds(a, min); };
    expect(b({ value: 331, range: [283, 339] })).toEqual([283, 339]);
    expect(b({ value: 331, range: [283, 339] }, 250)).toEqual([250, 339]);
    expect(b({ value: 331, range: [283, 339] }, 900)).toEqual([283, 339]);
    expect(b({ group: "total", value: 91 })).toEqual([45, 91]);
    expect(b({ group: "defence", target: { kind: "equipment", id: "ar" }, value: 101 })).toEqual([50, 101]);
    expect(b({ value: -13, negative: true, range: [-10, -15] })).toEqual([-15, -10]);
    // Always the same value, a "reduced" line, no value: nothing to adjust.
    for (const fixed of [{ value: 12 }, { value: 12, range: [12, 12] as [number, number] }, { value: -20, range: [15, 25] as [number, number] }, { flag: true }]) expect(b(fixed)).toBeUndefined();
  });
  it("the coloured part stays in the bar, whatever is typed", () => {
    const a = adjustable(row({ value: 20, range: [10, 30] }))!;
    expect([10, 20, 30, 99].map((min) => sliderFill(a, min))).toEqual(["0%", "50%", "100%", "100%"]);
    const other = { ...a, range: [40, 50] as [number, number], value: 45 };
    expect([sliderOf([a, other], 44), sliderOf([a, other]), sliderOf(undefined)]).toEqual([other, a, undefined]);
  });
});

it("Oro's Sacrifice: 283 to 339 for the fire (331 now), 14 to 22 for the speed, none for fixed values, in both", async () => {
  const rows = tradeRows(readItem(ORO)!, modData).rows;
  expect(rows.find((r) => /Fire Damage$/.test(r.label) && r.range)).toMatchObject({ value: 331, range: [283, 339] });
  const price = await open(TradePanel as Component, ORO);
  await click(price.root.all("button", "all")[0]!);
  const adv = await open(AdvancedTrading as Component, ORO);
  for (const box of adv.root.all("div", "stat-row").filter((r) => !r.hasClass("on"))) await enter(box.all("input")[0]!, "");
  const inPrice = (text: string) => price.root.all("div", "row").find((r) => r.text.includes(text));
  const inAdv = (text: string) => adv.root.all("div", "stat-row").find((r) => r.text.toLowerCase().includes(text));
  expect(ends(inPrice("Adds 256"))).toEqual([283, 339, 331]);
  expect(ends(inAdv("adds # to # fire damage"))).toEqual([283, 339, 331]);
  expect(ends(inPrice("Attack Speed"))).toEqual([14, 22, 18]);
  expect(ends(inAdv("increased attack speed"))).toEqual([14, 22, 18]);
  for (const line of [inPrice("Gain 12%"), inAdv("damage as extra fire")]) {
    expect(line).toBeTruthy();
    expect(ends(line)).toBeUndefined();
    expect(line!.all("input", "min").length).toBeGreaterThan(0);
  }
  expect([...price.problems, ...adv.problems]).toEqual([]);
  price.close(); adv.close();
});

it.each([["crossbow", crossbow], ["gloves", gloves]])("%s: every slider of the price check is in Advanced Trading, with the same ends", async (_, text) => {
  const price = await open(TradePanel as Component, text);
  const adv = await open(AdvancedTrading as Component, text);
  for (const fold of adv.root.all("button", "fold")) if (!fold.props["aria-expanded"]) await click(fold);
  const all = (root: ViewNode) => root.all("input", "slider").map((s) => JSON.stringify([s.props.min, s.props.max, s.props.value])).sort();
  expect(all(price.root).length).toBeGreaterThan(1);
  expect(all(adv.root)).toEqual(all(price.root));
  price.close(); adv.close();
});

it("the slider and the box follow each other, and nothing is searched", async () => {
  const { root, problems, close } = await open(AdvancedTrading as Component, ORO);
  const line = () => root.all("div", "stat-row").find((r) => r.text.toLowerCase().includes("adds # to # fire damage"))!;
  if (!line().hasClass("on")) await enter(line().all("input")[0]!, "");
  await slide(line().all("input", "slider")[0]!, "300");
  expect(line().all("input", "min")[0]!.props.value).toBe(300);
  await enter(line().all("input", "min")[0]!, "250");
  expect(ends(line())).toEqual([250, 339, 250]);
  await enter(line().all("input", "min")[0]!, "500");
  expect(line().all("input", "min")[0]!.props.value).toBe(500);
  expect(searches()).toBe(0);
  // Unticked, or in a weighted group: none.
  await enter(line().all("input")[0]!, "");
  expect(ends(line())).toBeUndefined();
  await enter(line().all("input")[0]!, "");
  await enter(root.all("select", "group-type")[0]!, "weight");
  expect(root.all("div", "stat-row").flatMap((r) => r.all("input", "slider"))).toEqual([]);
  expect(problems).toEqual([]);
  close();
});

it("the filters on the left: from half the item's value, once asked for", async () => {
  const { root, close } = await open(AdvancedTrading as Component, ORO);
  const ilvl = () => root.all("div", "filter").find((f) => f.props["data-filter"] === "type_filters.ilvl")!;
  expect(ends(ilvl())).toBeUndefined();
  await click(ilvl().all("button", "item-value")[0]!);
  expect(ends(ilvl())).toEqual([40, 80, 80]);
  await slide(ilvl().all("input", "slider")[0]!, "62");
  expect(ilvl().all("input", "min")[0]!.props.value).toBe(62);
  expect(searches()).toBe(0);
  close();
});

it("without an item, or for a modifier it doesn't have: no slider", async () => {
  const start = startFromItem(readItem(ORO)!, modData);
  expect(start.sliders["pseudo.pseudo_total_life"]).toBeUndefined();
  const { root, close } = await open(AdvancedTrading as Component, ORO);
  await click(root.all("button", "affix")[0]!);
  const added = root.all("div", "stat-row").pop()!;
  expect(added.hasClass("on")).toBe(true);
  expect(ends(added)).toBeUndefined();
  close();
});

it("a saved trade holds the values, not the sliders, and opens as before", () => {
  const { search } = startFromItem(readItem(ORO)!, modData);
  const form = { tab: "items" as const, search, exchange: { status: "securable", have: [], want: [], fulfillable: false, account: "", collapse: false }, league: "" };
  const saved = packTrade(form);
  expect(JSON.stringify(saved)).not.toContain("slider");
  const opened = openTrade(saved, undefined, "securable")!;
  expect(opened.form.search).toEqual(search);
  expect(opened.problems).toEqual([]);
});

it("sliding never drags the overlay", () => {
  expect(overlay).toMatch(/closest\("button, input, [^"]*"\)\) return;/);
});
