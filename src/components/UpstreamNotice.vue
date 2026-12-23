<script setup lang="ts">
// Fork only: a notice that the original project has a newer version. No install button on purpose.
import { onMounted } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import { t } from "../i18n";
import { getSettings } from "../settings";
import { UPSTREAM_RELEASES, checkUpstreamVersion, upstreamNotice } from "../upstream-notice";

onMounted(async () => {
  // Same switch as the update check ("Check for updates" in the options).
  if ((await getSettings()).checkUpdates) checkUpstreamVersion();
});
</script>

<template>
  <div v-if="upstreamNotice.version && !upstreamNotice.dismissed" class="note-warn upstream-notice" role="status">
    <span>
      {{ t("LazyPoe2 {version} is out in the original project (this fork is {current}). It isn't installed here: sync the fork to get it.", { version: upstreamNotice.version, current: upstreamNotice.current }) }}
    </span>
    <button @click="openUrl(UPSTREAM_RELEASES)">{{ t("What's new") }}</button>
    <button :title="t('Hide')" :aria-label="t('Hide')" @click="upstreamNotice.dismissed = true"><AppIcon name="x" /></button>
  </div>
</template>

<style scoped>
.upstream-notice { display: flex; align-items: center; gap: 0.6em; margin-bottom: 0.6em; }
.upstream-notice span { flex: 1; }
</style>
