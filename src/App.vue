<script setup lang="ts">
import { onMounted, onUnmounted } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, type Settings } from "./settings";
import { applyTheme } from "./theme";
import "./theme.css";
let releaseTheme: UnlistenFn | undefined;
let disposed = false;
applyTheme(undefined);
onMounted(async () => {
  let revision = 0;
  const release = await listen<Settings>("settings-changed", ({ payload }) => {
    revision++;
    applyTheme(payload.theme);
  });
  if (disposed) { release(); return; }
  releaseTheme = release;
  const initialRevision = revision;
  try {
    const settings = await getSettings();
    if (!disposed && initialRevision === revision) applyTheme(settings.theme);
  } catch { /* Keep the main theme if settings cannot be read. */ }
});
onUnmounted(() => { disposed = true; releaseTheme?.(); });
import AppTooltip from "./components/AppTooltip.vue";
import NoteView from "./views/NoteView.vue";
import MainView from "./views/MainView.vue";
import OverlayView from "./views/OverlayView.vue";
import LabelsView from "./views/LabelsView.vue";

// The overlay window loads index.html?view=overlay, the price labels index.html?view=labels.
const view = new URLSearchParams(window.location.search).get("view");
const isOverlay = view === "overlay";
</script>

<template>
  <NoteView v-if="view === 'note'" />
  <LabelsView v-else-if="view === 'labels'" />
  <OverlayView v-else-if="isOverlay" />
  <MainView v-else />
  <AppTooltip />
</template>

<style>
:root {
  font-family: Inter, Avenir, Helvetica, Arial, sans-serif;
  font-size: 15px;
  color: #e8e2d0;
  background-color: #14110e;
}
body { margin: 0; }

/* Scrollbars in the app's colours. */
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: #14110e; }
::-webkit-scrollbar-thumb { background: #3a342a; border-radius: 5px; border: 2px solid #14110e; }
::-webkit-scrollbar-thumb:hover { background: #6b604c; }
::-webkit-scrollbar-corner { background: #14110e; }
</style>
