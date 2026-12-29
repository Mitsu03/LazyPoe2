// How many screen pixels one CSS pixel of this page takes. It isn't always the display's scale:
// WebView2 also enlarges the page by Windows' text size (Settings → Accessibility → Text size,
// 100 to 225 %), which the window knows nothing about. Every window sized to its content is
// therefore sized with the page's own scale.

export function pageScale(): number {
  const ratio = window.devicePixelRatio;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** The game window's size, in the page's CSS pixels. */
export interface Room { width: number; height: number }

const SMALLEST = 0.5;
const LARGEST = 4;
/**
 * The overlay's saved text size. One no reader would keep comes from versions that sized the overlay
 * without Windows' text size, each resize making it smaller: back to normal.
 */
export const usableZoom = (saved: number | undefined): number =>
  saved !== undefined && Number.isFinite(saved) && saved >= SMALLEST && saved <= LARGEST ? saved : 1;

/** The text size wanted, smaller only if the content would be wider than the game. */
export const zoomToFit = (wanted: number, contentWidth: number, room: Room): number =>
  room.width > 0 && contentWidth * wanted > room.width ? room.width / contentWidth : wanted;

/**
 * Tells a change of the page's scale (Windows' text size, another display, another resolution) from
 * a resize by the user: both come as the same event.
 */
export class ScaleWatch {
  private recent: number[] = [];
  constructor(private last = pageScale()) {}
  changed(): boolean {
    const now = pageScale();
    if (Math.abs(now - this.last) < 0.001) return false;
    this.last = now;
    return true;
  }
  /**
   * The window may be fitted again for this change. Not without end: across two displays, its new
   * size can put it on the other one, whose scale would ask for the first size again.
   */
  mayFit(at = performance.now()): boolean {
    this.recent = this.recent.filter((t) => at - t < 3000);
    if (this.recent.length >= 3) return false;
    this.recent.push(at);
    return true;
  }
}

/** Calls back once the page's scale has settled on another value. Returns how to stop. */
export function onPageScale(changed: () => void, delay = 300): () => void {
  const watch = new ScaleWatch();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    if (!watch.changed()) return;
    clearTimeout(timer);
    timer = setTimeout(changed, delay);
  };
  window.addEventListener("resize", check);
  return () => { window.removeEventListener("resize", check); clearTimeout(timer); };
}
