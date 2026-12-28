<script setup lang="ts">
// Fork only: a notice that the original project has a newer version. No install button on purpose.
// In the main window, which also does the checking (see upstream-notice.ts).
import { onMounted, onUnmounted } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import { t } from "../i18n";
import { UPSTREAM_RELEASES, followUpstreamNotice, hideUpstreamNotice, upstreamNotice, watchUpstreamVersion } from "../upstream-notice";

let release: (() => void)[] = [];
onMounted(() => (release = [followUpstreamNotice(), watchUpstreamVersion()]));
onUnmounted(() => release.forEach((stop) => stop()));
</script>

<template>
  <div v-if="upstreamNotice" class="note-warn upstream-notice" role="status">
    <span>
      {{ t("LazyPoe2 {version} is out in the original project (this fork is {current}). It isn't installed here: sync the fork to get it.", upstreamNotice) }}
    </span>
    <button @click="openUrl(UPSTREAM_RELEASES)">{{ t("What's new") }}</button>
    <button :title="t('Hide')" :aria-label="t('Hide')" @click="hideUpstreamNotice"><AppIcon name="x" /></button>
  </div>
</template>

<style scoped>
.upstream-notice { display: flex; align-items: center; gap: 0.6em; margin-bottom: 0.6em; }
.upstream-notice span { flex: 1; }
</style>
