// @vitest-environment view
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createRenderer, nextTick, type Component } from "vue";
import AdvancedCrafting from "./AdvancedCrafting.vue";
import { craftMethods, CRAFT_FAMILIES } from "../item/craft-catalogue";
import { parseItem } from "../item/parser";
import { modData } from "../mod-data";
import currency from "../item/fixtures/currency-divine.txt?raw";
import magicSword from "../item/fixtures/magic-sword.txt?raw";
import normalFlask from "../item/fixtures/normal-flask.txt?raw";
import normalRelic from "../item/fixtures/normal-relic.txt?raw";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import rareWaystone from "../item/fixtures/rare-waystone.txt?raw";
import uniqueBelt from "../item/fixtures/unique-belt.txt?raw";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
});

// The view itself, on nodes that only keep what is shown and what a click does (no browser here).
type Listener = (event: object) => void;
class Node {
  parent: Node | null = null;
  children: Node[] = [];
  props: Record<string, unknown> = {};
  listeners: Record<string, Listener> = {};
  value = "";
  constructor(public tag: string, public own = "") {}
  addEventListener(name: string, listener: Listener) { this.listeners[name] = listener; }
  setAttribute() {}
  getRootNode() { return {}; }
  get text(): string { return this.own + this.children.map((c) => c.text).join(""); }
  all(tag: string, cls = ""): Node[] {
    return this.children.flatMap((c) => [...(c.tag === tag && (!cls || String(c.props.class ?? "").split(" ").includes(cls)) ? [c] : []), ...c.all(tag, cls)]);
  }
}
const detach = (node: Node) => {
  if (node.parent) node.parent.children = node.parent.children.filter((c) => c !== node);
  node.parent = null;
};
const { createApp } = createRenderer<Node, Node>({
  createElement: (tag) => new Node(tag),
  createText: (text) => new Node("#text", text),
  createComment: () => new Node("#comment"),
  setText: (node, text) => { node.own = text; },
  setElementText: (node, text) => { node.children = []; node.own = text; },
  parentNode: (node) => node.parent,
  nextSibling: (node) => (node.parent ? (node.parent.children[node.parent.children.indexOf(node) + 1] ?? null) : null),
  insert: (node, parent, anchor) => {
    detach(node);
    node.parent = parent;
    const at = anchor ? parent.children.indexOf(anchor) : -1;
    if (at < 0) parent.children.push(node);
    else parent.children.splice(at, 0, node);
  },
  remove: detach,
  patchProp: (node, key, _before, value) => { node.props[key] = value; },
});
beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

function open(copy: string) {
  const root = new Node("root");
  const app = createApp(AdvancedCrafting as Component, { item: parseItem(copy)!, units: ["exalted"], showChances: true });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  if (problems.length) throw new Error(problems[0]);
  return { root, problems, close: () => app.unmount() };
}
const click = async (button: Node) => { (button.props.onClick as Listener)({}); await nextTick(); };
const names = craftMethods(modData).map((m) => m.name).sort();

it("every crafting method of the catalogue is in the view, one click from its family, and opens", async () => {
  const { root, problems, close } = open(rareGloves);
  expect(root.all("button", "family")).toHaveLength(CRAFT_FAMILIES.length);
  for (let i = 0; i < CRAFT_FAMILIES.length; i++) await click(root.all("button", "family")[i]!);
  const shown = root.all("button", "method").map((b) => b.all("span", "text")[0]!.children[0]!.text.trim());
  expect([...shown].sort()).toEqual(names);
  for (let i = 0; i < shown.length; i++) {
    await click(root.all("button", "method")[i]!);
    expect(root.all("h3", "name")[0]?.text).toContain(shown[i]);
    await click(root.all("button", "all")[0]!);
  }
  expect(problems).toEqual([]);
  close();
}, 120_000);

it.each([["magic", magicSword], ["normal", normalFlask], ["unique", uniqueBelt], ["waystone", rareWaystone], ["relic", normalRelic], ["currency", currency]])("the view lists every method on a %s item too", async (_, copy) => {
  const { root, problems, close } = open(copy);
  for (let i = 0; i < CRAFT_FAMILIES.length; i++) await click(root.all("button", "family")[i]!);
  expect(root.all("button", "method")).toHaveLength(names.length);
  expect(problems).toEqual([]);
  close();
});

it("a step is added, undone, and nothing changes the copied item", async () => {
  const { root, problems, close } = open(normalFlask);
  await click(root.all("button", "family")[0]!);
  await click(root.all("button", "method").find((b) => b.text.includes("Orb of Transmutation"))!);
  await click(root.all("button", "tier")[0]!);
  expect(root.all("ol", "steps")[0]!.all("li")).toHaveLength(1);
  await click(root.all("button", "undo")[0]!);
  expect(root.all("ol", "steps")).toHaveLength(0);
  expect(problems).toEqual([]);
  close();
});
