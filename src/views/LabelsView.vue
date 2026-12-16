<script setup lang="ts">
// Price labels over the game, at the right of each line a screen read priced (the Runeshape
// tome's runes…). The mouse goes through. Kept while those names are still on screen: their
// area is read again about twice a second, and the labels go once they're gone.
import { onMounted, onUnmounted, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { matchNames, type ScreenLine } from "../item/screen-read";

interface Label {
  x: number;
  y: number;
  height: number;
  text: string;
}
interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

const labels = ref<Label[]>([]);
/** Hidden while the game isn't in front (the window stays on top of everything). */
const away = ref(false);
let watch: Area | null = null;
let names: string[] = [];
let misses = 0;
let timer: number | undefined;
let unlisten: UnlistenFn | undefined;
const dpr = () => window.devicePixelRatio || 1;

/** Reads the lines' area again: two reads in a row without most names, and the labels go. */
async function check() {
  if (!watch || !labels.value.length) return;
  try {
    const read = await invoke<{ focused: boolean; lines: ScreenLine[] }>("read_region", { area: watch });
    away.value = !read.focused;
    if (!read.focused) return;
    const found = new Set(matchNames(read.lines, names).map((m) => m.name));
    const still = names.filter((n) => found.has(n)).length;
    misses = still >= Math.max(1, Math.ceil(names.length / 2)) ? 0 : misses + 1;
    if (misses >= 2) close();
  } catch {
    misses++;
    if (misses >= 3) close();
  }
}

function close() {
  stop();
  labels.value = [];
  invoke("hide_labels").catch(() => {});
}

function stop() {
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
}

onMounted(async () => {
  document.documentElement.classList.add("labels");
  unlisten = await listen<{ labels: Label[]; watch: Area | null; names: string[] }>("labels", ({ payload }) => {
    stop();
    labels.value = payload.labels;
    watch = payload.watch;
    names = [...new Set(payload.names)];
    misses = 0;
    away.value = false;
    if (labels.value.length && watch) timer = window.setInterval(check, 600);
  });
});
onUnmounted(() => {
  stop();
  unlisten?.();
});
</script>

<template>
  <div class="layer" :class="{ away }">
    <span
      v-for="(l, i) in labels"
      :key="i"
      class="tag"
      :style="{ left: `${l.x / dpr() + 10}px`, top: `${(l.y + l.height / 2) / dpr()}px` }"
      >{{ l.text }}</span
    >
  </div>
</template>

<style>
html.labels, html.labels body { background: transparent !important; overflow: hidden; }
</style>

<style scoped>
.layer { position: fixed; inset: 0; pointer-events: none; }
.layer.away { visibility: hidden; }
.tag {
  position: absolute;
  transform: translateY(-50%);
  padding: 0.1rem 0.45rem;
  border-radius: 4px;
  background: rgba(20, 17, 14, 0.92);
  border: 1px solid #6b5a2e;
  color: #e8c477;
  font-weight: 600;
  font-size: 0.95rem;
  white-space: nowrap;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
}
</style>
