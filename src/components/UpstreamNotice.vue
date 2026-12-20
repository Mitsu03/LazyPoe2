<script setup lang="ts">
// Fork only: a notice that the original project has a newer version. No install button on purpose.
import { onMounted } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getSettings } from "../settings";
import { UPSTREAM_RELEASES, checkUpstreamVersion, upstreamNotice } from "../upstream-notice";

onMounted(async () => {
  // Same switch as the update check ("Check for updates" in the options).
  if ((await getSettings()).checkUpdates) checkUpstreamVersion();
});
</script>

<template>
  <div v-if="upstreamNotice.version && !upstreamNotice.dismissed" class="upstream-notice" role="status">
    <span>
      LazyPoe2 {{ upstreamNotice.version }} is out in the original project (this fork is {{ upstreamNotice.current }}).
      It isn't installed here: sync the fork to get it.
    </span>
    <button @click="openUrl(UPSTREAM_RELEASES)">What's new</button>
    <button class="close" title="Hide" aria-label="Hide" @click="upstreamNotice.dismissed = true">×</button>
  </div>
</template>

<style scoped>
.upstream-notice {
  display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.6rem; padding: 0.4rem 0.7rem;
  border: 1px solid #d8b36a; border-radius: 4px; background: #2a2316; color: #e8e2d0;
}
.upstream-notice span { flex: 1; }
.upstream-notice button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.2rem 0.7rem; cursor: pointer; }
.upstream-notice button.close { border: none; background: none; font-size: 1.1rem; padding: 0 0.3rem; }
.upstream-notice button:focus-visible { outline: 1px solid #d8b36a; outline-offset: 2px; }
</style>
