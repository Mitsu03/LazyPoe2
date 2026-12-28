import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isNewer } from "./upstream-notice";

describe("isNewer", () => {
  it("sees a newer upstream version", () => {
    expect(isNewer("0.3.28", "0.3.27")).toBe(true);
    expect(isNewer("0.4.0", "0.3.28")).toBe(true);
    expect(isNewer("1.0.0", "0.9.9")).toBe(true);
  });
  it("compares numerically, not as text", () => {
    expect(isNewer("0.3.28", "0.3.9")).toBe(true);
    expect(isNewer("0.3.9", "0.3.28")).toBe(false);
  });
  it("is quiet when equal or older", () => {
    expect(isNewer("0.3.28", "0.3.28")).toBe(false);
    expect(isNewer("0.3.27", "0.3.28")).toBe(false);
  });
  it("accepts a v prefix and missing parts", () => {
    expect(isNewer("v0.3.29", "0.3.28")).toBe(true);
    expect(isNewer("0.4", "0.3.28")).toBe(true);
    expect(isNewer("0.3", "0.3.0")).toBe(false);
  });
});

describe("the notice, found by the main window and shown by every one", () => {
  const stored = new Map<string, string>();
  const reply = { version: "0.3.52", ok: true };
  let settings = { checkUpdates: true };
  let running = "0.3.39";
  let fetched = 0;
  let notified: string[] = [];
  let notifyFails = false;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    stored.clear();
    Object.assign(reply, { version: "0.3.52", ok: true });
    settings = { checkUpdates: true };
    running = "0.3.39";
    fetched = 0;
    notified = [];
    notifyFails = false;
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
      removeItem: (k: string) => void stored.delete(k),
    });
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("fetch", async () => {
      fetched++;
      return { ok: reply.ok, status: reply.ok ? 200 : 503, json: async () => ({ version: reply.version }) };
    });
    vi.doMock("@tauri-apps/api/app", () => ({ getVersion: async () => running }));
    vi.doMock("@tauri-apps/api/core", () => ({
      invoke: async (command: string, { version }: { version: string }) => {
        if (notifyFails) throw new Error("off");
        notified.push(`${command} ${version}`);
      },
    }));
    vi.doMock("./settings", () => ({ getSettings: async () => settings }));
    vi.doMock("./updates", () => ({ logMessage: () => {} }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("@tauri-apps/api/app");
    vi.doUnmock("@tauri-apps/api/core");
    vi.doUnmock("./settings");
    vi.doUnmock("./updates");
  });
  /** One window: its own copy of the module, the same storage. */
  const open = async () => {
    vi.resetModules();
    return import("./upstream-notice");
  };
  const tell = (key: string) => window.dispatchEvent(Object.assign(new Event("storage"), { key }));

  it("found while the app runs, and told to a window already open", async () => {
    const main = await open();
    const overlay = await open();
    reply.version = "0.3.39";
    overlay.followUpstreamNotice();
    const stop = main.watchUpstreamVersion();
    await vi.advanceTimersByTimeAsync(0);
    expect(main.upstreamNotice.value).toBeNull();
    reply.version = "0.3.40";
    await vi.advanceTimersByTimeAsync(main.CHECK_EVERY + main.TICK);
    tell("fork-upstream-found");
    expect(overlay.upstreamNotice.value).toEqual({ version: "0.3.40", current: "0.3.39" });
    expect(fetched).toBe(2);
    stop();
  });

  it("tried again soon after a failure", async () => {
    const main = await open();
    reply.ok = false;
    const stop = main.watchUpstreamVersion();
    await vi.advanceTimersByTimeAsync(0);
    expect(main.upstreamNotice.value).toBeNull();
    reply.ok = true;
    await vi.advanceTimersByTimeAsync(main.TICK);
    expect(main.upstreamNotice.value?.version).toBe("0.3.52");
    stop();
  });

  it("closed once, quiet after a restart too, until a newer version", async () => {
    const overlay = await open();
    await overlay.checkUpstreamVersion();
    overlay.hideUpstreamNotice();
    expect(overlay.upstreamNotice.value).toBeNull();
    const again = await open();
    again.followUpstreamNotice();
    await again.checkUpstreamVersion();
    expect(again.upstreamNotice.value).toBeNull();
    reply.version = "0.3.53";
    await again.checkUpstreamVersion();
    expect(again.upstreamNotice.value?.version).toBe("0.3.53");
  });

  it("one Windows notification per version, restarts included", async () => {
    await (await open()).checkUpstreamVersion();
    const again = await open();
    await again.checkUpstreamVersion();
    expect(notified).toEqual(["notify_upstream 0.3.52"]);
    reply.version = "0.3.53";
    await again.checkUpstreamVersion();
    expect(notified).toEqual(["notify_upstream 0.3.52", "notify_upstream 0.3.53"]);
  });

  it("no notification when up to date, and a refused one is asked again", async () => {
    const main = await open();
    reply.version = "0.3.39";
    await main.checkUpstreamVersion();
    expect(notified).toEqual([]);
    reply.version = "0.3.52";
    notifyFails = true;
    expect(await main.checkUpstreamVersion()).toBe(true);
    expect(main.upstreamNotice.value?.version).toBe("0.3.52");
    notifyFails = false;
    await main.checkUpstreamVersion();
    expect(notified).toEqual(["notify_upstream 0.3.52"]);
  });

  it("gone once the fork is synced, even without network", async () => {
    await (await open()).checkUpstreamVersion();
    running = "0.3.52";
    reply.ok = false;
    const main = await open();
    main.followUpstreamNotice();
    expect(main.upstreamNotice.value).not.toBeNull();
    await main.checkUpstreamVersion();
    expect(main.upstreamNotice.value).toBeNull();
  });

  it("nothing is asked or shown with \"Check for updates\" off", async () => {
    await (await open()).checkUpstreamVersion();
    settings = { checkUpdates: false };
    fetched = 0;
    const main = await open();
    main.followUpstreamNotice();
    const stop = main.watchUpstreamVersion();
    await vi.advanceTimersByTimeAsync(0);
    expect(main.upstreamNotice.value).toBeNull();
    expect(fetched).toBe(0);
    stop();
  });
});
