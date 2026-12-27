// @vitest-environment view
// Clicking a line of an opened listing sorts the listings by it, in the price check and in Advanced
// Trading: one search a click, none while one is on its way, none for an order answered in the last
// two minutes; said when the listings aren't by price; by price again for a new item.
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, shallowRef, type Component } from "vue";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import answers from "../item/fixtures/trade-sort-listings.json";
import { click, createViewApp, ViewNode } from "./view-nodes";

const calls = vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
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

const FIRE = "stat.explicit.stat_709508406";
const byId = new Map(answers.map((a) => [a.id, a]));
let search: (args: any) => unknown;
const sent = () => calls.invoke.mock.calls.filter(([c]) => c === "trade_search").map(([, a]) => (a as any).query.sort);
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await nextTick(); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  calls.invoke.mockReset();
  search = () => ({ id: "s1", total: 3, result: answers.map((a) => a.id) });
  calls.invoke.mockImplementation(async (command: string, args: any) => {
    if (command === "trade_search") return search(args);
    if (command === "trade_fetch") return args.ids.map((id: string) => byId.get(id));
    if (command === "travel_status") return false;
    if (command === "price_leagues") return [];
    return false;
  });
});
const mounted: (() => void)[] = [];
afterEach(() => { mounted.splice(0).forEach((close) => close()); vi.useRealTimers(); });

const item = shallowRef(readItem(rareGloves));
async function open(view: Component, more: object = {}, text = rareGloves) {
  item.value = readItem(text);
  const root = new ViewNode("root");
  const problems: string[] = [];
  const app = createViewApp(defineComponent({ setup: () => () => h(view, { item: item.value, league: "Standard", back: "Close", ...more }) }));
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  let closed = false;
  const close = () => { if (!closed) { closed = true; app.unmount(); } };
  mounted.push(close);
  return { root, problems, close };
}
const lines = (root: ViewNode) => root.all("button", "sort-line");
const line = (root: ViewNode, start: string) => lines(root).find((b) => b.text.startsWith(start))!;
const note = (root: ViewNode) => root.all("div", "listing-sort")[0]?.text ?? "";
async function openFirst(root: ViewNode) {
  await click(root.all("button", "see")[0]!);
  await flush();
}

it("price check: highest first, lowest first, then by price again without a request", async () => {
  const { root, problems, close } = await open(TradePanel as Component);
  expect(sent()).toEqual([{ price: "asc" }]);
  expect(lines(root)).toHaveLength(0);
  await openFirst(root);
  // The modifiers with a value and the lines above them the site sorts by; not "No Physical Damage".
  expect(lines(root).map((b) => b.text)).toEqual([
    "Fire Damage: 234-399", "Critical Hit Chance: 5.00%", "Attacks per Second: 1.43",
    "Adds 234 to 399 Fire Damage", "14% increased Attack Speed", "Gain 12% of Damage as Extra Fire Damage per Sacrificial Flame", "Gain 1 Frenzy Charge every 1 second while at maximum Sacrificial Flame",
  ]);
  expect(root.text).toContain("No Physical Damage");
  expect(line(root, "Adds").props.title).toContain("Click: highest first.");
  expect(line(root, "Adds").props.title).toContain("searches the trade site again");
  expect(note(root)).toBe("");

  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toEqual([{ price: "asc" }, { [FIRE]: "desc" }]);
  expect(note(root)).toContain("Sorted by Adds # to # Fire Damage, highest first: not by price, so the first listings are not the cheapest.");
  expect(line(root, "Adds").props["aria-pressed"]).toBe(true);
  expect(line(root, "Adds").hasClass("sorted")).toBe(true);
  expect(line(root, "Adds").props.title).toContain("Highest first. Click: lowest first.");
  expect(line(root, "14%").props["aria-pressed"]).toBe(false);

  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toEqual([{ price: "asc" }, { [FIRE]: "desc" }, { [FIRE]: "asc" }]);
  expect(note(root)).toContain("lowest first: not by price");

  // Back by price: the answer of a minute ago, nothing sent.
  vi.advanceTimersByTime(60_000);
  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toHaveLength(3);
  expect(note(root)).toBe("");
  expect(line(root, "Adds").props["aria-pressed"]).toBe(false);
  // The eye still works, and the house stays away while travel is off.
  expect(root.all("button", "see").length).toBe(3);
  expect(root.all("button", "travel")).toHaveLength(0);
  expect(problems).toEqual([]);
  close();
});

it("price check: a property sorts by what the site counts; Back to price order after 2 minutes searches again", async () => {
  const { root, close } = await open(TradePanel as Component);
  await openFirst(root);
  await click(line(root, "Fire Damage:"));
  await flush();
  expect(sent()[1]).toEqual({ edps: "desc" });
  expect(note(root)).toContain("Sorted by Elemental DPS, highest first");
  expect(root.all("span", "sorted-value")[0]!.text).toBe("Elemental DPS: 452.59");
  vi.advanceTimersByTime(121_000);
  await click(root.all("button", "sort-price")[0]!);
  await flush();
  expect(sent()).toEqual([{ price: "asc" }, { edps: "desc" }, { price: "asc" }]);
  expect(note(root)).toBe("");
  close();
});

it("price check: no other search while one is on its way", async () => {
  const { root, close } = await open(TradePanel as Component);
  await openFirst(root);
  let answer!: (value: unknown) => void;
  search = () => new Promise((resolve) => { answer = resolve; });
  await click(line(root, "Adds"));
  await flush();
  expect(line(root, "14%").props.disabled).toBe(true);
  await click(line(root, "14%"));
  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toHaveLength(2);
  answer({ id: "s2", total: 3, result: answers.map((a) => a.id) });
  await flush();
  expect(note(root)).toContain("highest first");
  close();
});

it("price check: a refused search keeps the listings and their order, said as before", async () => {
  const { root, close } = await open(TradePanel as Component);
  await openFirst(root);
  search = () => { throw "Trade site: Invalid query"; };
  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toHaveLength(2);
  expect(note(root)).toBe("");
  expect(line(root, "Adds").props["aria-pressed"]).toBe(false);
  // The next search is by price, as the listings shown.
  search = () => ({ id: "s1", total: 3, result: answers.map((a) => a.id) });
  await click(root.all("button", "primary")[0]!);
  await flush();
  expect(sent()[2]).toEqual({ price: "asc" });
  close();
});

it("price check: an empty answer still says the order and goes back by price", async () => {
  const { root, close } = await open(TradePanel as Component);
  await openFirst(root);
  search = () => ({ id: "s3", total: 0, result: [] });
  await click(line(root, "Adds"));
  await flush();
  expect(root.all("button", "see")).toHaveLength(0);
  expect(note(root)).toContain("highest first");
  await click(root.all("button", "sort-price")[0]!);
  await flush();
  // The price answer of the first search, reused.
  expect(sent()).toHaveLength(2);
  expect(root.all("button", "see")).toHaveLength(3);
  close();
});

it("price check: a new item is searched by price, and nothing of the last one is reused", async () => {
  const { root, close } = await open(TradePanel as Component);
  await openFirst(root);
  await click(line(root, "Adds"));
  await flush();
  item.value = readItem(rareGloves.replace("Item Level: ", "Item Level: 1"));
  await flush();
  expect(sent()).toEqual([{ price: "asc" }, { [FIRE]: "desc" }, { price: "asc" }]);
  expect(note(root)).toBe("");
  close();
});

it("Advanced Trading: the order menu and its arrow follow the clicks, a modifier without a filter included", async () => {
  const { root, problems, close } = await open(AdvancedTrading as Component);
  await click(root.all("button", "primary")[0]!);
  await flush();
  expect(sent()).toEqual([{ price: "asc" }]);
  await openFirst(root);
  await click(line(root, "Adds"));
  await flush();
  const order = () => root.all("select", "order")[0]!;
  expect(sent()[1]).toEqual({ [FIRE]: "desc" });
  expect(order().props.value).toBe(FIRE);
  expect(order().options.map((o) => o.props.value)).toContain(FIRE);
  expect(root.all("button", "dir")[0]!.props.title).toBe("Highest first: click for the lowest first");
  expect(note(root)).toContain("highest first: not by price");
  // Not stale: the menu says the order of the listings shown.
  expect(root.text).not.toContain("the search changed");
  await click(line(root, "Adds"));
  await flush();
  expect(sent()[2]).toEqual({ [FIRE]: "asc" });
  expect(root.all("button", "dir")[0]!.props.title).toBe("Lowest first: click for the highest first");
  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toHaveLength(3);
  expect(order().props.value).toBe("price");
  expect(note(root)).toBe("");
  expect(problems).toEqual([]);
  close();
});

it("Advanced Trading: a refused order puts the menu back on the listings' order", async () => {
  const { root, close } = await open(AdvancedTrading as Component);
  await click(root.all("button", "primary")[0]!);
  await flush();
  await openFirst(root);
  search = () => { throw "Trade site: Invalid query"; };
  await click(line(root, "Adds"));
  await flush();
  expect(sent()).toHaveLength(2);
  expect(root.all("select", "order")[0]!.props.value).toBe("price");
  expect(note(root)).toBe("");
  close();
});

const DIAMOND = "Item Class: Jewels\nRarity: Unique\nDiamond\n--------\nItem Level: 82\n--------\nUnidentified";
it("an unidentified unique: a possible unique's prices sort the same way, and back to the item's own prices sends nothing", async () => {
  const { root, problems, close } = await open(TradePanel as Component, {}, DIAMOND);
  const lastSearch = () => calls.invoke.mock.calls.filter(([c]) => c === "trade_search").pop()![1] as any;
  const mega = root.all("section", "uniques")[0]!.all("li").find((li) => li.text.includes("Megalomaniac"))!.all("button")[0]!;
  await click(mega);
  await flush();
  await openFirst(root);
  await click(line(root, "Adds"));
  await flush();
  expect(lastSearch().query.query.name).toBe("Megalomaniac");
  expect(lastSearch().query.sort).toEqual({ [FIRE]: "desc" });
  expect(note(root)).toContain("highest first");
  await click(root.all("button").find((b) => b.text.trim() === "Back to the unidentified item")!);
  await flush();
  expect(sent()).toHaveLength(3);
  expect(note(root)).toBe("");
  expect(root.all("p", "prices-of")[0]!.text).toBe("Unidentified items of this base");
  // Its own prices, sorted too.
  await openFirst(root);
  await click(line(root, "Adds"));
  await flush();
  expect(sent()[3]).toEqual({ [FIRE]: "desc" });
  expect(lastSearch().query.query.name).toBeUndefined();
  expect(problems).toEqual([]);
  close();
});
