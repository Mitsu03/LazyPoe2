import { onMounted, onUnmounted, watch, type Ref } from "vue";

export interface Box { top: number; bottom: number }

/** How much of `box` to cut off at its top and bottom so nothing of it shows under the header or the footer. */
export function cutOff(box: Box, above: number, below: number): [number, number] {
  const height = box.bottom - box.top;
  const top = Math.min(height, Math.max(0, above - box.top));
  return [top, Math.min(height - top, Math.max(0, box.bottom - below))];
}

/** What scrolls under the header: its own neighbours, then those of the views around it; not the panel's own fixed parts. */
function scrolled(panel: HTMLElement, head: Element | null): HTMLElement[] {
  const all: Element[] = [];
  let from = head;
  while (from && from !== panel) {
    all.push(...[...from.parentElement!.children].filter((e) => e !== from));
    from = from.parentElement;
  }
  if (!head) all.push(...panel.children);
  return all.filter((e): e is HTMLElement => e instanceof HTMLElement && !(e.parentElement === panel && e.matches(".actions, .donate, .recording")));
}

/**
 * The item's name and the bottom bar stay in place while the rest scrolls under them. Once they are
 * see-through, what goes under them is cut off at their edge instead of being covered.
 */
export function useHiddenBeneath(panel: Ref<HTMLElement | null>, on: Ref<boolean>) {
  let cut = new Set<HTMLElement>();
  let sizes: ResizeObserver | undefined;
  let content: MutationObserver | undefined;
  let watched: HTMLElement[] = [];

  function update() {
    const box = panel.value;
    const next = new Set<HTMLElement>();
    if (box && on.value) {
      const head = box.querySelector(".item-head");
      const headBox = head?.getBoundingClientRect();
      const foot = box.querySelector(":scope > .donate")?.getBoundingClientRect();
      const styles: [HTMLElement, string][] = [];
      for (const el of watched) {
        // What comes before the header (the tabs of a map) leaves by the top, never under it.
        const before = !!head && !!(el.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING);
        const rect = el.getBoundingClientRect();
        const passing = before && !!headBox && rect.bottom > headBox.top;
        const [top, bottom] = passing ? [rect.height, 0] : cutOff(rect, before || !headBox ? -Infinity : headBox.bottom, foot?.top ?? Infinity);
        if (top > 0 || bottom > 0) styles.push([el, `inset(${top}px -200vmax ${bottom}px)`]);
      }
      for (const [el, clip] of styles) {
        next.add(el);
        if (el.style.clipPath !== clip) el.style.clipPath = clip;
      }
    }
    for (const el of cut) if (!next.has(el)) el.style.clipPath = "";
    cut = next;
  }

  /** The views and their parts change as the user works: follow the ones there now. */
  function follow() {
    const box = panel.value;
    const now = box && on.value ? scrolled(box, box.querySelector(".item-head")) : [];
    if (now.length !== watched.length || now.some((e, i) => e !== watched[i])) {
      sizes?.disconnect();
      watched = now;
      for (const el of [box, box?.querySelector(".item-head"), ...now]) if (el) sizes?.observe(el);
    }
    update();
  }

  onMounted(() => {
    // Not in every test page.
    if (typeof ResizeObserver === "undefined" || typeof MutationObserver === "undefined" || !panel.value) return;
    sizes = new ResizeObserver(update);
    content = new MutationObserver(follow);
    content.observe(panel.value, { childList: true, subtree: true });
    panel.value.addEventListener("scroll", update, { passive: true });
    follow();
  });
  watch(on, follow, { flush: "post" });
  onUnmounted(() => {
    sizes?.disconnect();
    content?.disconnect();
    panel.value?.removeEventListener("scroll", update);
  });
}
