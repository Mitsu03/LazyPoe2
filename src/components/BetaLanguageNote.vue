<script setup lang="ts">
// Under the language menu, for as long as a language in beta is chosen: translated by AI, please report
// the mistakes. Written in that language. It is part of the page, never a window that comes back.
import { openUrl } from "@tauri-apps/plugin-opener";
import { isBetaLanguage, language, t } from "../i18n";
import { DISCORD_URL, NEW_ISSUE_URL } from "../links";
import AppIcon from "./AppIcon.vue";
</script>

<template>
  <div v-if="isBetaLanguage(language)" class="note-warn beta-language" role="note">
    <p>{{ t("Beta: translated by AI. The developer doesn't speak this language, so mistakes are likely. Please report them!") }}</p>
    <div class="report">
      <button type="button" @click="openUrl(NEW_ISSUE_URL)">{{ t("Report on GitHub") }} <AppIcon name="external-link" /></button>
      <button type="button" @click="openUrl(DISCORD_URL)">{{ t("Report on Discord") }} <AppIcon name="external-link" /></button>
    </div>
  </div>
</template>

<style scoped>
/* In the title bar's menu too, whose text is heavier and never wraps. */
.beta-language { max-width: 34em; box-sizing: border-box; font-size: calc(var(--u) * 0.93); font-weight: 600; line-height: 1.4; white-space: normal; }
.beta-language p { margin: 0; color: inherit; }
.report { display: flex; flex-wrap: wrap; gap: 0.4em; margin-top: 0.45em; }
</style>
