import { afterEach, describe, expect, it, vi } from "vitest";
import { onPageScale, pageScale, ScaleWatch, usableZoom, zoomToFit } from "./page-scale";
import { cursorPoint } from "./cursor-point";
import overlayView from "./views/OverlayView.vue?raw";
import noteView from "./views/NoteView.vue?raw";
import tradePanel from "./components/TradePanel.vue?raw";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const page = { devicePixelRatio: 1 } as { devicePixelRatio: number };
function onPage(scale: number) {
  page.devicePixelRatio = scale;
  vi.stubGlobal("window", Object.assign(page, {
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    setTimeout, clearTimeout,
  }));
}
const listeners = new Set<() => void>();
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); listeners.clear(); invoke.mockReset(); });

/** What overlay.rs does with the page's request. */
const windowWidth = (css: number, scale: number, game: number) => Math.min(Math.ceil(css * scale - 0.01), game);

describe("Windows' text size", () => {
  const DISPLAYS = [1, 1.25, 1.5, 2, 2.25];
  const TEXTS = [1, 1.25, 1.5, 2, 2.25];

  it("never cuts the overlay, whatever the display's scale", () => {
    for (const display of DISPLAYS) for (const text of TEXTS) for (const game of [1920, 2560, 3840]) for (const content of [520, 610]) {
      onPage(display * text);
      const room = { width: game / pageScale(), height: 1080 / pageScale() };
      const zoom = zoomToFit(1, content, room);
      const inPage = windowWidth(content * zoom, pageScale(), game) / pageScale();
      expect(inPage, `${display} × ${text}, ${game}`).toBeGreaterThanOrEqual(content * zoom - 0.05);
    }
  });

  it("keeps the saved text size over any number of resizes", () => {
    for (const display of DISPLAYS) for (const text of TEXTS) {
      onPage(display * text);
      let zoom = 1.1;
      // Resized by hand, saved, then fitted again: the same width each time.
      for (let i = 0; i < 50; i++) zoom = Math.ceil(windowWidth(520 * usableZoom(zoom), pageScale(), 7680) / pageScale() - 0.5) / 520;
      expect(Math.abs(zoom - 1.1)).toBeLessThan(0.01);
    }
  });

  it("makes the text smaller only when the game is too narrow for it", () => {
    expect(zoomToFit(1, 520, { width: 2048, height: 1152 })).toBe(1);
    expect(zoomToFit(1, 520, { width: 260, height: 100 })).toBe(0.5);
  });
});

it("repairs a saved text size nobody could read, and keeps the others", () => {
  for (const wrong of [undefined, NaN, Infinity, 0, -1, 0.2, 40]) expect(usableZoom(wrong)).toBe(1);
  for (const kept of [0.5, 0.67, 0.985, 1, 1.7, 4]) expect(usableZoom(kept)).toBe(kept);
});

describe("a change of scale while LazyPoe2 runs", () => {
  it("is told once, and never for a resize by the user", () => {
    onPage(1.5);
    const watch = new ScaleWatch();
    expect(watch.changed()).toBe(false);
    onPage(1.875);
    expect(watch.changed()).toBe(true);
    expect(watch.changed()).toBe(false);
  });
  it("doesn't fit the window without end between two displays", () => {
    onPage(1);
    const watch = new ScaleWatch();
    expect([0, 50, 100, 150, 200].map((t) => watch.mayFit(t))).toEqual([true, true, true, false, false]);
    expect(watch.mayFit(5000)).toBe(true);
  });
  it("reaches the main window once settled", () => {
    vi.useFakeTimers();
    onPage(1);
    const changed = vi.fn();
    const stop = onPageScale(changed);
    const resize = () => listeners.forEach((f) => f());
    resize();
    vi.advanceTimersByTime(500);
    expect(changed).not.toHaveBeenCalled();
    onPage(1.25); resize();
    onPage(1.875); resize();
    vi.advanceTimersByTime(500);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
  });
});

it("follows Windows' mouse, not the event's, whose pixels leave the text size out", async () => {
  invoke.mockResolvedValue([1875, 375]);
  expect(await cursorPoint({ screenX: 1, screenY: 2 }, 1.875)).toEqual({ x: 1000, y: 200 });
  invoke.mockRejectedValue("no app");
  expect(await cursorPoint({ screenX: 1, screenY: 2 }, 1.875)).toEqual({ x: 1, y: 2 });
});

describe("the windows' code", () => {
  it("says the page's scale each time the overlay is sized", () => {
    const calls = [...overlayView.matchAll(/invoke(?:<\w+>)?\("(show_overlay|overlay_room|fit_overlay_height)", \{([^\n]*)/g)];
    expect(calls.map((c) => c[1]).sort()).toEqual(["fit_overlay_height", "overlay_room", "show_overlay", "show_overlay"]);
    for (const [, name, args] of calls) expect(args, name).toContain("pageScale: pageScale()");
    // In the display's pixels, without the text size.
    expect(overlayView).not.toContain("LogicalSize");
  });
  it("moves windows by Windows' mouse", () => {
    for (const view of [overlayView, noteView]) expect(view).not.toMatch(/(?:drag\.move|dragStep|resizeStep)\([^)]*screenX/);
  });
  it("keeps Search prices in sight when the overlay is taller than the game", () => {
    expect(tradePanel).toMatch(/\.actions \{ position: sticky; bottom: var\(--above-donate, 0px\)/);
  });
});
