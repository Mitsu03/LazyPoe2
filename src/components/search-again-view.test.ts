// @vitest-environment view
// The trade site limits searches: the same one asked again is reused (trade_cache.rs), its age is
// shown, Refresh sends it for real, and the wait the site asks for is counted down. Nothing here may
// send anything without a click.
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Component } from "vue";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import tradeCache from "../../src-tauri/src/trade_cache.rs?raw";
import trade from "../../src-tauri/src/trade.rs?raw";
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
const { errorText, waitEnd } = await import("../item/listing");

beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

let status: object | false = false;
let search: (args: { fresh: boolean }) => object;
const listing = (id: string) => ({ id, listing: { price: { amount: 5, currency: "divine" }, account: { name: "Seller#1" }, indexed: "2026-12-22T00:00:00Z" }, item: { typeLine: "Gold Ring" } });
const found = { id: "s1", total: 3, result: ["a", "b", "c"] };
const searches = () => calls.invoke.mock.calls.filter(([c]) => c === "trade_search").map(([, args]) => (args as { fresh: boolean }).fresh);
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  calls.invoke.mockReset();
  search = () => found;
  status = false;
  calls.invoke.mockImplementation(async (command: string, args: any) => {
    if (command === "trade_search") return search(args);
    if (command === "trade_fetch") return args.ids.map(listing);
    if (command === "travel_status") return status;
    if (command === "price_leagues") return [];
    return false;
  });
});
afterEach(() => { vi.useRealTimers(); });

async function open(view: Component, more: object = {}) {
  const root = new ViewNode("root");
  const app = createViewApp(view, { item: readItem(rareGloves), league: "Standard", back: "Close", ...more });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  return { root, problems, close: () => app.unmount() };
}
const age = (root: ViewNode) => root.all("p", "search-age")[0]?.text ?? "";

it("price check: a reused result says its age, and only Refresh sends the search again", async () => {
  search = ({ fresh }) => (fresh ? found : { ...found, age: 45 });
  const { root, problems, close } = await open(TradePanel as Component);
  expect(searches()).toEqual([false]);
  expect(age(root)).toContain("Same search as 45 s ago: result reused, nothing sent.");
  vi.advanceTimersByTime(20_000);
  await flush();
  expect(age(root)).toContain("Same search as 1 min ago");
  // An hour on screen sends nothing.
  vi.advanceTimersByTime(3_600_000);
  await flush();
  expect(searches()).toEqual([false]);
  await click(root.all("button", "search-refresh")[0]!);
  await flush();
  expect(searches()).toEqual([false, true]);
  expect(age(root)).toContain("Searched 0 s ago.");
  // The Search button may reuse.
  await click(root.all("button", "primary")[0]!);
  await flush();
  expect(searches()).toEqual([false, true, false]);
  expect(problems).toEqual([]);
  close();
  expect(vi.getTimerCount()).toBe(0);
});

it("price check: changed ticks send nothing, and have to be searched rather than refreshed", async () => {
  const { root, close } = await open(TradePanel as Component);
  expect(root.all("button", "search-refresh")).toHaveLength(1);
  await click(root.all("button").find((b) => b.text === "Tick all")!);
  await flush();
  expect(searches()).toEqual([false]);
  expect(root.all("button", "search-refresh")).toHaveLength(0);
  expect(root.text).toContain("ticks changed: search again");
  close();
});

it("the wait is counted down, then only said to be over", async () => {
  search = () => { throw "wait:42"; };
  const { root, close } = await open(TradePanel as Component);
  const shown = () => root.all("p", "error").map((p) => p.text);
  expect(shown()).toEqual(["The trade site limits searches: try again in 42 s."]);
  vi.advanceTimersByTime(30_000);
  await flush();
  expect(shown()).toEqual(["The trade site limits searches: try again in 12 s."]);
  vi.advanceTimersByTime(600_000);
  await flush();
  expect(shown()).toEqual(["The wait asked by the trade site is over: you can search again."]);
  expect(searches()).toEqual([false]);
  expect(vi.getTimerCount()).toBe(0);
  // Another wait: counted from its own start.
  search = () => { throw "wait:1800"; };
  await click(root.all("button", "primary")[0]!);
  await flush();
  expect(shown()).toEqual(["The trade site limits searches: try again in 30 min 0 s."]);
  close();
});

it("Advanced Trading: found again with its age, Refresh sends it", async () => {
  const item = readItem(rareGloves);
  const first = await open(AdvancedTrading as Component, { item });
  expect(searches()).toEqual([]);
  await click(first.root.all("button", "primary")[0]!);
  await flush();
  expect(age(first.root)).toContain("Searched 0 s ago.");
  first.close();
  vi.advanceTimersByTime(180_000);
  // The same item opened again: its listings are still there, and nothing is sent.
  const again = await open(AdvancedTrading as Component, { item });
  expect(age(again.root)).toContain("Searched 3 min ago.");
  expect(searches()).toEqual([false]);
  await click(again.root.all("button", "search-refresh")[0]!);
  await flush();
  expect(searches()).toEqual([false, true]);
  expect(again.problems).toEqual([]);
  again.close();
});

it("a login the site doesn't know is said with the prices, once, and nothing more is sent", async () => {
  const { travelState } = await import("../travel");
  const { root, close } = await open(TradePanel as Component);
  const notes = () => [...root.all("div"), ...root.all("p")].filter((p) => String(p.props.class ?? "").includes("login-note")).length;
  expect(notes()).toBe(0);
  Object.assign(travelState, { on: true, login: true, state: "ignored" });
  await flush();
  expect(notes()).toBe(1);
  expect(searches()).toEqual([false]);
  // Its button: the saved login goes with this same search, sent once.
  await click(root.all("button", "login-again")[0]!);
  await flush();
  expect(calls.invoke.mock.calls.filter(([c]) => c === "travel_login_again")).toHaveLength(1);
  expect(searches()).toEqual([false, true]);
  // Another one saved: gone at once.
  Object.assign(travelState, { state: "unknown" });
  await flush();
  expect(notes()).toBe(0);
  Object.assign(travelState, { on: false, login: false });
  expect(searches()).toEqual([false, true]);
  // The backend is told which offers should have a ticket: these are Instant Buyout only.
  expect(calls.invoke.mock.calls.filter(([c]) => c === "trade_fetch").map(([, args]) => (args as { instant: boolean }).instant)).toEqual([true, true]);
  close();
});

it("reads the errors of the trade site", () => {
  expect(waitEnd(errorText("wait:7"))).toBe(Date.now() + 7000);
  expect(waitEnd(errorText("the trade site answered 500"))).toBeUndefined();
  expect(errorText("The trade site refused your login.")).toBe("Prices unavailable: The trade site refused your login.");
});

it("the backend never keeps listings asked for with the login, nor writes what it keeps", () => {
  expect(trade).toMatch(/login\.is_none\(\)\.then_some\(Key::Listings/);
  expect(trade).toMatch(/if !fresh && let Some\(\(mut answer, age\)\) = trade_cache::get\(&key\)/);
  expect(tradeCache.split("#[cfg(test)]")[0]).not.toMatch(/std::fs|log::|debug::/);
});
