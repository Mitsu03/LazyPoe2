import { afterEach, describe, expect, it, vi } from "vitest";
import { createRenderer, h, nextTick, ssrContextKey, type Component } from "vue";
import { invoke } from "@tauri-apps/api/core";
import WealthPanel from "../components/WealthPanel.vue";
import { createPlayedReturn } from "./played-return";
import type { Settings } from "../settings";

vi.mock("../prices", () => ({ prices: { leagues: [], snapshot: null }, loadLeagues: vi.fn(async () => {}), refreshPrices: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
interface Node { text: string; props: Record<string, unknown>; children: Node[]; parent?: Node }
const node = (text = ""): Node => ({ text, props: {}, children: [] });
const renderer = createRenderer<Node, Node>({
  createElement: () => node(), createText: node, createComment: node,
  setText: (n, text) => { n.text = text; }, setElementText: (n, text) => { n.text = text; n.children = []; },
  patchProp: (n, key, _old, value) => { n.props[key] = value; },
  insert(n, parent, anchor) { n.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at < 0) parent.children.push(n); else parent.children.splice(at, 0, n); },
  remove(n) { if (n.parent) n.parent.children = n.parent.children.filter(c => c !== n); },
  parentNode: n => n.parent ?? null, nextSibling: () => null,
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Wealth manual command and return", () => {
  it.each(["success", "timeout", "abandon"] as const)("command/response/return cycle: %s", async (outcome) => {
    const failed = outcome === "timeout";
    let resolve!: () => void, reject!: (e: string) => void;
    const response = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    vi.mocked(invoke).mockImplementation((command) => command === "send_played" ? response as never : Promise.resolve([]) as never);
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const root = node();
    let state!: { sendNow: () => Promise<void>; played: { text: string; failed?: boolean } };
    let resultAtReturn: { text: string; failed?: boolean } | undefined;
    const restore = vi.fn(async () => { resultAtReturn = state.played; });
    const route = createPlayedReturn(vi.fn(), restore);
    const app = renderer.createApp({ render: () => h({ ...WealthPanel, render: () => null } as unknown as Component, {
      settings: { playedCommand: true, prices: { league: "Standard" } } as Settings,
      onPlayedSending: () => route.begin(), onPlayedFinished: () => route.finish(),
    }) });
    app.provide(ssrContextKey, { modules: new Set() });
    app.mount(root);
    state = (app._instance!.subTree.component as unknown as { setupState: typeof state }).setupState;
    const click = state.sendNow;
    const first = click();
    await click();
    expect(invoke).toHaveBeenCalledWith("send_played");
    expect(restore).not.toHaveBeenCalled();
    if (outcome === "abandon") route.cancel();
    if (failed) reject("/played was sent, but the game's log shows no answer."); else resolve();
    await first;
    await nextTick();
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "send_played")).toHaveLength(1);
    if (outcome === "abandon") expect(restore).not.toHaveBeenCalled();
    else {
      expect(restore).toHaveBeenCalledOnce();
      expect(resultAtReturn?.text).toContain(failed ? "no answer" : "Played time received. Now Refresh.");
      expect(!!resultAtReturn?.failed).toBe(failed);
    }
    app.unmount();
  });
});
