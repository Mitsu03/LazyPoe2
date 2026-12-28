<script setup lang="ts">
// Fork only: the original project's newer version, in one line at the bottom of the overlay.
// No link: the overlay may only open the sites it needs (capabilities/overlay.json).
import { nextTick, onMounted, onUnmounted, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import { t } from "../i18n";
import { followUpstreamNotice, hideUpstreamNotice, upstreamNotice } from "../upstream-notice";

const emit = defineEmits<{ layout: [] }>();
let release: (() => void) | undefined;
onMounted(() => (release = followUpstreamNotice()));
onUnmounted(() => release?.());
// It comes and goes while the overlay is open: the window follows.
watch(upstreamNotice, async () => {
  await nextTick();
  emit("layout");
});
</script>

<template>
  <div v-if="upstreamNotice" class="note-warn upstream-line" role="status">
    <span>{{ t("LazyPoe2 {version} is out in the original project (this fork: {current})", upstreamNotice) }}</span>
    <button :title="t('Hide')" :aria-label="t('Hide')" @click="hideUpstreamNotice"><AppIcon name="x" /></button>
  </div>
</template>

<style scoped>
/* In sight while a long item scrolls, over "Support LazyPoe2" when that line is there. */
.upstream-line { position: sticky; bottom: 0; z-index: 3; background: linear-gradient(var(--warn-pane), var(--warn-pane)), var(--lead-solid); box-shadow: 0 0 0 0.3em var(--lead-solid); display: flex; align-items: center; gap: 0.6em; margin-top: 0.25em; padding: 0.2em 0.4em 0.2em 1em; font-size: calc(var(--u) * 0.86); }
.upstream-line:not(:last-child) { bottom: 2.6em; }
.upstream-line span { flex: 1; }
.upstream-line button { flex: none; padding: 0.15em 0.4em; }
</style>
