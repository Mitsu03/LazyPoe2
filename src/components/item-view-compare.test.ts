// @vitest-environment view
// The compare shortcut (issue 32): the comparison is there as soon as the item view opens.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Component } from "vue";
import ItemView from "./ItemView.vue";
import { createViewApp, ViewNode } from "./view-nodes";
import { parseItem } from "../item/parser";
import normalRelic from "../item/fixtures/normal-relic.txt?raw";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
});
beforeAll(() => {
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterAll(() => { vi.unstubAllGlobals(); });

/** The item view opened on a copy, as the overlay does; every error it raised. */
function open(copy: string, props: Record<string, unknown>) {
  const root = new ViewNode("root");
  const app = createViewApp(ItemView as Component, { item: parseItem(copy)!, itemText: copy, compare: true, ...props });
  const errors: string[] = [];
  app.config.warnHandler = () => {};
  app.config.errorHandler = (error) => errors.push(String(error));
  app.mount(root);
  return { root, errors, close: () => app.unmount() };
}
const savedGloves = rareGloves.replace("Vortex Grip", "Saved Grip");

describe("the item view opened by the compare shortcut", () => {
  it("compares at once with the gear saved for this slot", () => {
    const { root, errors, close } = open(rareGloves, { compareNow: true, myGear: { Gloves: savedGloves } });
    expect(errors).toEqual([]);
    expect(root.all("div", "compare")).toHaveLength(1);
    expect(root.all("div", "compare")[0]!.text).toContain("Saved Grip");
    close();
  });

  it("says so when no gear is saved for this slot", () => {
    const { root, errors, close } = open(rareGloves, { compareNow: true, myGear: {} });
    expect(errors).toEqual([]);
    expect(root.all("span", "no-gear")).toHaveLength(1);
    close();
  });

  it("opens an item that is never compared, without an error", () => {
    const { root, errors, close } = open(normalRelic, { compareNow: true });
    expect(errors).toEqual([]);
    expect(root.all("div", "compare")).toHaveLength(0);
    close();
  });
});

it("a plain mod check shows no comparison until it is asked for", () => {
  const { root, errors, close } = open(rareGloves, { compareNow: false, myGear: { Gloves: savedGloves } });
  expect(errors).toEqual([]);
  expect(root.all("div", "compare")).toHaveLength(0);
  expect(root.all("div", "my-gear")).toHaveLength(1);
  close();
});
