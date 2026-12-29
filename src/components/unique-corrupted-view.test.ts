// @vitest-environment view
// A unique starts on its own Corrupted state: what is searched, what is said, the choice made by hand.
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Component } from "vue";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import uniqueBody from "../item/fixtures/unique-body.txt?raw";
import { click, createViewApp, enter, ViewNode } from "./view-nodes";

const calls = vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
  return { invoke: vi.fn(), openUrl: vi.fn() };
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: calls.invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: calls.openUrl }));

const { default: TradePanel } = await import("./TradePanel.vue");
const { readItem } = await import("../mod-data");
const { rememberItem } = await import("../item/item-work");

beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

let ids: string[];
beforeEach(() => {
  ids = ["a"];
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  calls.openUrl.mockReset();
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string, args: any) => {
    if (command === "trade_search") return { id: "s1", total: ids.length, result: ids };
    if (command === "trade_fetch") return args.ids.map((id: string) => ({ id, listing: { price: { amount: 5, currency: "divine" }, account: { name: "Seller#1" }, indexed: "2026-12-22T00:00:00Z" }, item: { typeLine: "X", explicitMods: [{ description: "+81 to maximum Life", hash: "stat.explicit.stat_3299347043", mods: [] }] } }));
    if (command === "price_leagues") return [];
    return false;
  });
});
afterEach(() => { vi.useRealTimers(); });
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

const PLAIN = uniqueBody, CORRUPTED = `${uniqueBody.trimEnd()}\n--------\nCorrupted\n`;
const DIAMOND = "Item Class: Jewels\nRarity: Unique\nDiamond\n--------\nItem Level: 82\n--------\nUnidentified";
/** Copied as in the overlay: the same text is the same item. */
function copied(text: string) {
  const item = readItem(text)!;
  rememberItem(item, text);
  return item;
}
async function open(text: string, options: object = {}) {
  const root = new ViewNode("root");
  const app = createViewApp(TradePanel as Component, { item: copied(text), league: "Standard", options });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  return { root, problems, close: () => app.unmount() };
}
const queries = () => calls.invoke.mock.calls.filter(([c]) => c === "trade_search").map(([, a]) => (a as any).query.query);
const corruptedIn = (query: any) => query.filters.misc_filters?.filters.corrupted?.option;
const last = () => corruptedIn(queries().pop());
const list = (root: ViewNode) => root.all("div", "states")[0]!.all("select")[0]!;
const note = (root: ViewNode) => root.all("p", "state-note").map((p) => p.text.trim());
const button = (root: ViewNode, text: string) => root.all("button").find((b) => b.text.trim().startsWith(text))!;

it.each([[PLAIN, "false", "only uncorrupted copies"], [CORRUPTED, "true", "only corrupted copies"]])("starts on the item's own state, and says it (%#)", async (text, state, words) => {
  const { root, problems, close } = await open(text);
  expect(queries()).toHaveLength(1);
  expect(queries()[0].filters.misc_filters.filters).toEqual({ corrupted: { option: state } });
  expect(list(root).props.value).toBe(state);
  expect(note(root)).toHaveLength(1);
  expect(note(root)[0]).toContain(words);
  expect(note(root)[0]).toContain("Options → Price check");
  // The Trade site button opens the same search.
  await click(button(root, "Trade site"));
  expect(corruptedIn(JSON.parse(new URL(calls.openUrl.mock.calls[0]![0]).searchParams.get("q")!).query)).toBe(state);
  // The presets and the ticks don't change it.
  for (const name of ["Exact", "Base only", "Similar", "Untick all"]) await click(button(root, name));
  expect([list(root).props.value, note(root).length]).toEqual([state, 1]);
  expect(problems).toEqual([]);
  close();
});

it("nothing by itself with the option on Any, nor for another rarity", async () => {
  for (const [text, options] of [[PLAIN, { uniqueCorrupted: "any" }], [CORRUPTED, { uniqueCorrupted: "any" }], [rareGloves, {}], [`${rareGloves.trimEnd()}\n--------\nCorrupted\n`, {}]] as const) {
    const { root, close } = await open(text, options);
    expect([last(), list(root).props.value, note(root)]).toEqual([undefined, "any", []]);
    close();
  }
});

it("a choice made by hand stays on this item: Refresh, sorting, panel closed and opened, copied again", async () => {
  const first = await open(PLAIN);
  await enter(list(first.root), "any");
  // Changed by hand: no note, and nothing sent before Search is pressed.
  expect([note(first.root), queries().length]).toEqual([[], 1]);
  expect(first.root.text).toContain("ticks changed: search again");
  await click(button(first.root, "Search prices"));
  await flush();
  expect(last()).toBeUndefined();
  await click(first.root.all("button", "search-refresh")[0]!);
  await flush();
  expect([queries().length, last()]).toEqual([3, undefined]);
  first.close();

  const again = await open(PLAIN);
  expect([list(again.root).props.value, note(again.root), last()]).toEqual(["any", [], undefined]);
  // Back on No by hand: still the user's choice.
  await enter(list(again.root), "false");
  expect(note(again.root)).toEqual([]);
  again.close();

  // Another item starts on its own state, and the first one again too.
  for (const [text, state] of [[CORRUPTED, "true"], [PLAIN, "false"]] as const) {
    const { root, close } = await open(text);
    expect([list(root).props.value, note(root).length, last()]).toEqual([state, 1, state]);
    close();
  }
});

it("a search of any state and one of uncorrupted copies never share their listings", async () => {
  // The site's answers told apart by their count: 7 uncorrupted, 900 in all.
  const answer = calls.invoke.getMockImplementation()!;
  calls.invoke.mockImplementation(async (command: string, args: any) =>
    command === "trade_search" ? { id: "s1", total: corruptedIn(args.query.query) ? 7 : 900, result: ids } : answer(command, args));
  const { root, close } = await open(PLAIN);
  const total = () => root.all("p", "total")[0]!.text;
  expect(total()).toContain("7 results");
  await enter(list(root), "any");
  await click(button(root, "Search prices"));
  await flush();
  expect([queries().length, total().includes("900 results")]).toEqual([2, true]);
  // Sorted by a line, then by price again: each state finds its own answer, never the other's.
  await click(root.all("button", "see")[0]!);
  await click(root.all("button", "sort-line")[0]!);
  await flush();
  expect([queries().length, last()]).toEqual([3, undefined]);
  await enter(list(root), "false");
  await click(root.all("button", "sort-price")[0]!);
  await flush();
  expect([queries().length, total().includes("7 results"), total().includes("ticks changed")]).toEqual([3, true, false]);
  await enter(list(root), "true");
  await click(button(root, "Search prices"));
  await flush();
  expect([queries().length, last()]).toEqual([4, "true"]);
  close();
});

it("an unidentified unique, and the uniques it can be: the state seen on the copy", async () => {
  for (const [text, state] of [[DIAMOND, "false"], [`${DIAMOND}\n--------\nCorrupted`, "true"]] as const) {
    const { root, close } = await open(text);
    expect(queries().pop().filters.misc_filters.filters).toEqual({ corrupted: { option: state }, identified: { option: "false" } });
    expect(note(root)).toHaveLength(1);
    await click(root.all("section", "uniques")[0]!.all("li")[0]!.all("button")[0]!);
    await flush();
    expect(queries().pop().filters.misc_filters.filters).toEqual({ corrupted: { option: state }, identified: { option: "true" } });
    close();
  }
});

it("nothing found: names the filter and how to widen it, and sends nothing more", async () => {
  ids = [];
  for (const [text, on, left] of [[PLAIN, "“No”", "corrupted items were left out"], [CORRUPTED, "“Yes”", "uncorrupted items were left out"], [DIAMOND, "“No”", "corrupted items were left out"]] as const) {
    calls.invoke.mockClear();
    const { root, close } = await open(text);
    const said = root.all("p", "state-limit").map((p) => p.text).join();
    for (const part of [on, left, "“With or without”", "Search prices"]) expect(said).toContain(part);
    expect(queries()).toHaveLength(1);
    close();
  }
  const { root, close } = await open(PLAIN, { uniqueCorrupted: "any" });
  expect(root.all("p", "state-limit")).toHaveLength(0);
  close();
});
