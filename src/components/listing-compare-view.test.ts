// @vitest-environment view
// The Compare button of a listing opened with the eye, against the copied item.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import raws from "../item/fixtures/trade-listings.json";
import currency from "../item/fixtures/currency-divine.txt?raw";
import { createViewApp, ViewNode } from "./view-nodes";

const invoke = vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
  return vi.fn(async () => false);
});
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
const { default: TradeListings } = await import("./TradeListings.vue");
const { readItem } = await import("../mod-data");
const { toListing } = await import("../item/trade-listing");
const { listingItem } = await import("../item/listing-item");
const { NO_RULES } = await import("../item/item-rules");
beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

const ring = `Item Class: Rings
Rarity: Rare
My Ring
Gold Ring
--------
Item Level: 80
--------
{ Prefix Modifier "Test" (Tier: 1) }
Cannot be Frozen
`;
const raw = (raws as any[]).find((r) => r.baseType === "Gold Ring");
const listings = [toListing({ id: "a", item: raw, listing: { account: { name: "Demo#1234" } } }), toListing({ id: "b", item: { ...raw, identified: false }, listing: {} })];
function view(text: string | null) {
  const root = new ViewNode("root"), layout = vi.fn();
  const app = createViewApp(TradeListings, { listings, league: "Standard", query: () => ({}), rules: NO_RULES, itemClass: "Rings", item: text ? readItem(text) : null, onLayout: layout });
  app.mount(root);
  const buttons = () => root.all("button").filter((b) => /\bcompare-button\b/.test(String(b.props.class ?? "")));
  const click = async (n: ViewNode) => { (n.props.onClick as () => void)(); await nextTick(); await nextTick(); };
  const eyes = () => root.all("button").filter((b) => /\bsee\b/.test(String(b.props.class ?? "")));
  const shown = () => root.all("div").filter((d) => /\bcompare\b/.test(String(d.props.class ?? "")));
  return { root, app, layout, buttons, click, eyes, shown };
}

it("opens under the item, says what is gained and lost, and closes again: no request, the window follows", async () => {
  const v = view(ring);
  expect(v.buttons()).toHaveLength(0);
  await v.click(v.eyes()[0]!);
  expect(v.buttons()).toHaveLength(1);
  const before = v.layout.mock.calls.length, asked = invoke.mock.calls.length;
  await v.click(v.buttons()[0]!);
  expect(v.layout.mock.calls.length).toBe(before + 1);
  expect(v.shown()).toHaveLength(1);
  const text = v.root.text;
  expect(text).toContain("This listing");
  expect(text).toContain("Your item: My Ring");
  expect(text).toContain("− Cannot be Frozen");
  expect(text).toMatch(/Gains.*Losses/s);
  // The listing's score is the one of its row.
  const badge = v.root.all("td").find((d) => /\bscore\b/.test(String(d.props.class ?? "")))!.text;
  expect(v.shown()[0]!.all("b")[0]!.text).toBe(badge);
  await v.click(v.buttons()[0]!);
  expect(v.shown()).toHaveLength(0);
  expect(v.layout.mock.calls.length).toBe(before + 2);
  expect(invoke.mock.calls.length).toBe(asked);
  v.app.unmount();
});

it.each([["no copied item", null], ["currency", currency], ["simple copy", ring.replace(/\{.*\n/, "")]])("no button: %s", async (_, text) => {
  const v = view(text);
  await v.click(v.eyes()[0]!);
  expect(v.buttons()).toHaveLength(0);
  v.app.unmount();
});

it("no button on an unidentified listing", async () => {
  expect(listingItem({ ...raw, identified: false })!.copy).toBeUndefined();
  const v = view(ring);
  await v.click(v.eyes()[1]!);
  expect(v.buttons()).toHaveLength(0);
  v.app.unmount();
});
