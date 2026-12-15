<script setup lang="ts">
import AppTooltip from "./components/AppTooltip.vue";
import MainView from "./views/MainView.vue";
import OverlayView from "./views/OverlayView.vue";

// The overlay window loads index.html?view=overlay.
const isOverlay = new URLSearchParams(window.location.search).get("view") === "overlay";
</script>

<template>
  <OverlayView v-if="isOverlay" />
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
