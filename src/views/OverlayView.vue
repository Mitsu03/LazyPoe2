<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, LogicalSize, PhysicalPosition } from "@tauri-apps/api/window";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import ItemView from "../components/ItemView.vue";
import type { ParsedItem } from "../item/parser";
import { readItem } from "../mod-data";
import { applyLanguage, t } from "../i18n";
import type { ItemCopyEvent } from "../events";
import { applyTextColors, getSettings, saveSettings, type Settings } from "../settings";

type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>["startResizeDragging"]>[0];

/** Default width of one column, in CSS pixels, at scale 1. */
const COLUMN_WIDTH = 520;
const BASE_FONT_SIZE = 15;
/** Extra width of the currency side bar (two 2.6em columns, 0.25em apart, + 0.5em gap), at scale 1. */
const CURRENCY_BAR_WIDTH = 6 * BASE_FONT_SIZE;
const RESIZE_EDGES: ResizeDirection[] = [
  "North", "South", "East", "West", "NorthEast", "NorthWest", "SouthEast", "SouthWest",
];

const item = ref<ParsedItem | null>(null);
const error = ref<string | null>(null);
const panel = ref<HTMLElement | null>(null);
const settings = ref<Settings | null>(null);
watch(() => settings.value?.language, applyLanguage, { immediate: true });
watch(() => settings.value?.textColors, applyTextColors, { immediate: true, deep: true });
const columns = ref(1);
const pinned = ref(false);
/** Set once pinned: the user owns the window's position and size until it closes. */
const detached = ref(false);
/** Size of text and columns; saved when the user resizes a pinned overlay. */
const zoom = ref(1);
const dragging = ref(false);
const currencyBar = ref(false);

/** Unscaled width of the content: columns, plus the currency bar when open. */
const contentWidth = () => COLUMN_WIDTH * columns.value + (currencyBar.value ? CURRENCY_BAR_WIDTH : 0);

const savedScale = () => settings.value?.overlay.scale ?? 1;

const panelStyle = computed(() => ({
  width: detached.value ? "100vw" : `${contentWidth() * zoom.value}px`,
  height: detached.value ? "100vh" : undefined,
  fontSize: `${BASE_FONT_SIZE * zoom.value}px`,
  background: `rgba(20, 17, 14, ${settings.value?.overlay.opacity ?? 0.94})`,
}));

/** Full height of the panel content, borders included, without scrolling. */
function measure(): number {
  const el = panel.value;
  if (!el) return 200;
  return Math.ceil(el.scrollHeight + (el.offsetHeight - el.clientHeight)) + 1;
}

/** The overlay is on screen. */
const shown = ref(false);

async function show() {
  shown.value = true;
  if (pinned.value) {
    // Pinned: keep the user's position, size and layout (the backend ignores the size).
    await invoke("show_overlay", { contentWidth: window.innerWidth, contentHeight: window.innerHeight });
    return;
  }
  detached.value = false;
  zoom.value = savedScale();
  columns.value = 1;
  await nextTick();
  const maxHeight = await invoke<number>("overlay_max_height");
  let height = measure();
  if (height > maxHeight) {
    // Too tall for the game window: prefixes and suffixes side by side.
    columns.value = 2;
    await nextTick();
    height = measure();
  }
  await invoke("show_overlay", {
    contentWidth: contentWidth() * zoom.value,
    contentHeight: Math.min(height, maxHeight),
  });
}

let saveTimer: number | undefined;
function onResize() {
  if (!detached.value) return;
  zoom.value = window.innerWidth / contentWidth();
  // Remember the size for next time, once the user stops resizing.
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    if (settings.value && Math.abs(settings.value.overlay.scale - zoom.value) > 0.01) {
      await saveSettings({ ...settings.value, overlay: { ...settings.value.overlay, scale: zoom.value } });
    }
    // Resizing from the top or left edges moves the window too.
    await invoke("remember_overlay_position");
  }, 400);
}

// Dragging the overlay (from anywhere except its buttons). Done by hand so the
// "move" cursor only shows while the mouse button is down.
let dragStart = { x: 0, y: 0, left: 0, top: 0 };
let dragMoved = false;
async function onPointerDown(e: PointerEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
  panel.value?.setPointerCapture(e.pointerId);
  dragging.value = true;
  dragMoved = false;
  const pos = await getCurrentWindow().outerPosition();
  dragStart = { x: e.screenX, y: e.screenY, left: pos.x, top: pos.y };
}
let moveFrame = 0;
function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return;
  dragMoved = true;
  const ratio = window.devicePixelRatio;
  const x = Math.round(dragStart.left + (e.screenX - dragStart.x) * ratio);
  const y = Math.round(dragStart.top + (e.screenY - dragStart.y) * ratio);
  cancelAnimationFrame(moveFrame);
  moveFrame = requestAnimationFrame(() => getCurrentWindow().setPosition(new PhysicalPosition(x, y)));
}
function onPointerUp(e: PointerEvent) {
  if (!dragging.value) return;
  dragging.value = false;
  panel.value?.releasePointerCapture(e.pointerId);
  // Remember where the user put it, once the last move has been applied.
  if (dragMoved) requestAnimationFrame(() => setTimeout(() => invoke("remember_overlay_position"), 50));
}

function startResize(direction: ResizeDirection) {
  getCurrentWindow().startResizeDragging(direction);
}

const hide = () => invoke("hide_overlay");
/** Gear button: closes the overlay and opens the options in the main window. */
async function openOptions() {
  await hide();
  await invoke("open_options");
}

async function toggleCurrencyBar() {
  currencyBar.value = !currencyBar.value;
  if (detached.value) {
    // Keep the text size: widen or narrow the window by the bar's width.
    await getCurrentWindow().setSize(new LogicalSize(contentWidth() * zoom.value, window.innerHeight));
  }
}

/** The content changed size (currency bar, picked currency): fit the window again. */
function onLayout() {
  if (!detached.value && item.value) show();
}

/** A tooltip taller than the window: grow it (down to the game's height), then back. */
async function onTooltipSpace(event: Event) {
  if (detached.value || !item.value) return;
  const wanted = (event as CustomEvent<{ height: number }>).detail.height;
  const maxHeight = await invoke<number>("overlay_max_height");
  const height = Math.min(Math.max(measure(), wanted), maxHeight);
  if (Math.abs(height - window.innerHeight) < 2) return;
  await invoke("show_overlay", { contentWidth: window.innerWidth, contentHeight: height });
}
// Clicking back into the game closes the overlay, unless it is pinned.
const onBlur = () => !pinned.value && hide();

async function togglePin() {
  pinned.value = !pinned.value;
  if (pinned.value) detached.value = true;
  await invoke("set_overlay_pinned", { pinned: pinned.value });
}

const unlisteners: UnlistenFn[] = [];
onMounted(async () => {
  document.documentElement.classList.add("overlay");
  window.addEventListener("blur", onBlur);
  window.addEventListener("resize", onResize);
  window.addEventListener("tooltip-space", onTooltipSpace);
  settings.value = await getSettings();
  unlisteners.push(await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload)));
  unlisteners.push(
    await listen("overlay-hidden", () => {
      shown.value = false;
      pinned.value = false;
      detached.value = false;
      dragging.value = false;
    }),
  );
  unlisteners.push(
    await listen<ItemCopyEvent>("item-copy", ({ payload }) => {
      if (payload.status === "copied") {
        item.value = readItem(payload.text);
        error.value = item.value ? null : t("This text is not a Path of Exile 2 item.");
      } else if (item.value && shown.value) {
        // A failed copy while an item is shown (the cursor left the item): keep it.
        return;
      } else {
        item.value = null;
        error.value = payload.error;
      }
      show();
    }),
  );
});
onUnmounted(() => {
  unlisteners.forEach((unlisten) => unlisten());
  window.removeEventListener("blur", onBlur);
  window.removeEventListener("resize", onResize);
  window.removeEventListener("tooltip-space", onTooltipSpace);
});
</script>

<template>
  <div
    ref="panel"
    class="panel"
    :class="{ pinned, detached, dragging }"
    :style="panelStyle"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div class="actions">
      <button
        v-if="item"
        class="icon currency-toggle"
        :class="{ active: currencyBar }"
        :title="t(currencyBar ? 'Hide currencies' : 'Currencies: see what each one can add')"
        @click="toggleCurrencyBar"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <ellipse cx="12" cy="7" rx="7" ry="3" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" fill="none" stroke="currentColor" stroke-width="2" />
        </svg>
      </button>
      <button class="icon gear" :title="t('Options')" :aria-label="t('Options')" @click="openOptions">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <!-- Same outline gear as the main window's title bar. -->
          <path
            fill="none"
            stroke="currentColor"
            stroke-width="1.2"
            d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Zm7.4-2.2.1-1-.1-1 2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6-.1 1 .1 1-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4-2-1.6Z"
          />
        </svg>
      </button>
      <button
        class="icon pin"
        :class="{ active: pinned }"
        :title="t(pinned ? 'Unpin (close automatically again)' : 'Pin: keep this window open')"
        @click="togglePin"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path fill="currentColor" d="M14.5 2.5 21.5 9.5 19.4 10.3 15.6 14.1 15.9 18.7 14.1 20.5 9.9 16.3 4.6 21.6 3.2 21.6 3.2 20.2 8.5 14.9 4.3 10.7 6.1 8.9 10.7 9.2 14.5 5.4Z" />
        </svg>
      </button>
      <button v-if="pinned" class="icon close" :title="t('Close')" @click="hide">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path stroke="currentColor" stroke-width="2.5" stroke-linecap="round" d="M6 6 18 18M18 6 6 18" />
        </svg>
      </button>
    </div>
    <p v-if="error" class="error">{{ error }}</p>
    <ItemView v-if="item" :item="item" :columns="columns" :currency-bar="currencyBar"
      :default-currencies="settings?.defaultCurrencies"
      :hidden="settings?.overlay.hiddenSections"
      :show-chances="settings?.showChances"
      @layout="onLayout"
    />
  </div>
  <template v-if="pinned">
    <div
      v-for="edge in RESIZE_EDGES"
      :key="edge"
      :class="['resize', edge]"
      @mousedown.prevent="startResize(edge)"
    ></div>
    <div class="grip" aria-hidden="true"></div>
  </template>
</template>

<style>
html.overlay, html.overlay body { background: transparent; overflow: hidden; }
</style>

<style scoped>
.panel {
  box-sizing: border-box;
  max-height: 100vh;
  overflow-y: auto;
  padding: 0.6rem 0.8rem;
  background: rgba(20, 17, 14, 0.94);
  border: 1px solid #6b604c;
  border-radius: 4px;
}
.panel.detached { max-height: none; }
.panel { user-select: none; }
.panel.dragging { cursor: move; }
.error { color: #e07a5f; margin: 0; padding-right: 8.4rem; }
.panel { position: relative; min-height: 2.8rem; }
.panel :deep(h2) { padding-right: 8.4rem; }
.actions { position: absolute; top: 0.45rem; right: 0.5rem; display: flex; gap: 0.3rem; }
.icon {
  display: flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0;
  background: #1e1a15; border: 1px solid #4a4234; border-radius: 4px;
  color: #7d725d; cursor: pointer;
}
.icon:hover { border-color: #8a7c60; color: #c9c2ad; }
.currency-toggle.active, .pin.active { color: #2fd6a6; border-color: #2fd6a6; background: #10302a; }
.close:hover { color: #e07a5f; border-color: #e07a5f; }
.resize { position: fixed; z-index: 10; }
.North, .South { left: 8px; right: 8px; height: 6px; cursor: ns-resize; }
.East, .West { top: 8px; bottom: 8px; width: 6px; cursor: ew-resize; }
.North { top: 0; } .South { bottom: 0; } .East { right: 0; } .West { left: 0; }
.NorthEast, .NorthWest, .SouthEast, .SouthWest { width: 14px; height: 14px; }
.NorthEast { top: 0; right: 0; cursor: nesw-resize; }
.SouthWest { bottom: 0; left: 0; cursor: nesw-resize; }
.NorthWest { top: 0; left: 0; cursor: nwse-resize; }
.SouthEast { bottom: 0; right: 0; cursor: nwse-resize; }
.grip {
  position: fixed; right: 3px; bottom: 3px; width: 10px; height: 10px; pointer-events: none;
  border-right: 2px solid #2fd6a6; border-bottom: 2px solid #2fd6a6; opacity: 0.7;
}
</style>
