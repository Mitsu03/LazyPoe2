// @vitest-environment view
// Hovering the item's name lists the bases of its kind: the same text in the item view and the price check.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Component } from "vue";
import currency from "../item/fixtures/currency-divine.txt?raw";
import normalFlask from "../item/fixtures/normal-flask.txt?raw";
import rareBoots from "../item/fixtures/rare-boots.txt?raw";
import rareDaggerEs from "../item/fixtures/rare-dagger-es.txt?raw";
import uniqueHelmet from "../item/fixtures/unique-helmet.txt?raw";
import { createViewApp, ViewNode } from "./view-nodes";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => false }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
const { default: TradePanel } = await import("./TradePanel.vue");
const { default: ItemView } = await import("./ItemView.vue");
const { modData, readItem } = await import("../mod-data");
const { basesTooltip } = await import("../item/bases-tooltip");
beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

const magicHelm = `Item Class: Helmets
Rarity: Magic
Cerberus' Gladiatorial Helm of the Virtuoso
--------
Item Level: 80
--------
{ Prefix Modifier "Cerberus'" (Tier: 1) }
+100 to Armour
`;
const titles = (view: Component, text: string) => {
  const root = new ViewNode("root");
  const app = createViewApp(view, { item: readItem(text), league: "Standard" });
  app.mount(root);
  const found = root.all("h2").map((n) => ({ title: n.props.title || "", hint: /\bhint\b/.test(String(n.props.class ?? "")) }));
  app.unmount();
  return found;
};

it.each([["magic", magicHelm, "Gladiatorial Helm"], ["normal", normalFlask, ""], ["rare", rareBoots, ""], ["unique", uniqueHelmet, ""], ["Spanish", rareDaggerEs, ""]])("%s item: the same list in both views", (_, text, base) => {
  const list = basesTooltip(readItem(text)!, modData);
  expect(list.split("\n").length).toBeGreaterThan(2);
  expect(list.split("\n").filter((l) => l.includes("◀"))).toHaveLength(1);
  if (base) expect(list.split("\n").find((l) => l.includes("◀"))).toContain(base);
  expect(titles(TradePanel, text)[0]).toEqual({ title: list, hint: true });
  expect(titles(ItemView, text).filter((h) => h.title)).toEqual([{ title: list, hint: true }]);
});

it("no list, and nothing that looks hoverable, without a known base", () => {
  const gem = { ...readItem(magicHelm)!, gem: { level: 20 } } as unknown as Parameters<typeof basesTooltip>[0];
  expect(basesTooltip(gem, modData)).toBe("");
  expect(basesTooltip(readItem(currency)!, modData)).toBe("");
  expect(titles(TradePanel, currency)[0]).toEqual({ title: "", hint: false });
});
