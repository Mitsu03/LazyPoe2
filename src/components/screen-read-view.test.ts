// @vitest-environment view
// Heart of the Well's options in the screen read panel, and its whole list, open through later reads.
import { expect, it, vi } from "vitest";
import { h, nextTick, shallowRef, type Component } from "vue";
import { click, createViewApp, ViewNode } from "./view-nodes";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => false }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
const { default: ScreenReadView } = await import("./ScreenReadView.vue");
const { modData } = await import("../mod-data");

const options = (...texts: string[]) => texts.map((text, i) => ({ text: text.toUpperCase(), x: 700 - text.length * 6, y: 600 + i * 110, width: text.length * 12, height: 20 }));
const PREFIXES = options("57% increased Energy Shield from Equipped Body Armour", "15% increased Mana Cost Efficiency", "+1% to all Maximum Elemental Resistances");
const SUFFIXES = options("3% increased Attack Speed", "8% increased Critical Spell Damage Bonus", "2% increased Movement Speed");

it("shows where each value falls, then the list on the side read, kept and updated by later reads", async () => {
  const lines = shallowRef(PREFIXES), unique = shallowRef<string | undefined>();
  const root = new ViewNode("root");
  const app = createViewApp({ render: () => h(ScreenReadView as Component, { lines: lines.value, unique: unique.value, item: null }) });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await nextTick();
  expect(root.text).toContain("Modifiers of: Heart of the Well");
  // No tier: the place in the range, or a fixed value.
  expect(root.all("span", "tier").map((s) => s.text)).toEqual(["85%", "88%", "="]);
  expect(root.text).toContain("(40-60)% increased Energy Shield from Equipped Body Armour · roll 85%");
  expect(root.text).toContain("fixed value");
  expect(root.text).not.toMatch(/T\d/);

  const all = modData.wellUniques!["Heart of the Well"]!.mods;
  const button = () => root.all("button", "show-list")[0]!;
  expect(button().text).toContain(`All the possible modifiers of Heart of the Well (${all.length})`);
  await click(button());
  const list = () => root.all("ul", "mods")[0]!.all("li");
  const marked = () => list().filter((li) => li.hasClass("read"));
  const tabs = () => root.all("div", "sides")[0]!.all("button");
  expect(list()).toHaveLength(all.filter((m) => m.kind === "prefix").length);
  expect(marked()).toEqual(list().slice(0, 3));
  expect(marked().map((li) => li.all("span", "value")[0]!.text).sort()).toEqual(["◀ 1", "◀ 15 · 88%", "◀ 57 · 85%"]);
  await click(tabs()[1]!);
  expect(list()).toHaveLength(all.filter((m) => m.kind === "suffix").length);
  expect(marked()).toHaveLength(0);
  expect(root.text).toContain("not offered: weight 0 in the game's data");
  await click(tabs()[0]!);

  // Read again, from another window here: the other side and its values.
  lines.value = SUFFIXES;
  unique.value = "Heart of the Well";
  await nextTick();
  expect(tabs().map((b) => b.hasClass("on"))).toEqual([false, true]);
  expect(marked()).toHaveLength(3);
  // Something else on screen: the list stays, nothing marked.
  lines.value = options("Inventory", "Stash");
  unique.value = undefined;
  await nextTick();
  expect(list().length).toBeGreaterThan(20);
  expect(marked()).toHaveLength(0);
  expect(root.text).toContain("Item not recognised");
  expect(problems).toEqual([]);
});
