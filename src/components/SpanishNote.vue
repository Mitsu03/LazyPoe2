<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// The developer's note about the Spanish version (see spanish-note.ts). Main window only.
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { SPANISH_NOTE as note } from "../i18n-es";
import { DISCORD_URL, DONATE_URL } from "../links";
import { spanishNoteOpen } from "../spanish-note";

const dialog = ref<HTMLElement>();
let before: HTMLElement | null = null;
const close = () => (spanishNoteOpen.value = false);
function onKey(e: KeyboardEvent) {
  if (!spanishNoteOpen.value) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    close();
  } else if (e.key === "Tab") {
    // The focus stays in the dialog.
    const buttons = [...(dialog.value?.querySelectorAll("button") ?? [])];
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    buttons[(from + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
  }
}
watch(spanishNoteOpen, async (open) => {
  if (open) before = document.activeElement as HTMLElement | null;
  await nextTick();
  if (open) dialog.value?.focus();
  else before?.focus();
});
onMounted(() => window.addEventListener("keydown", onKey, true));
onUnmounted(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div v-if="spanishNoteOpen" class="backdrop" @click.self="close">
    <div ref="dialog" class="dialog" role="dialog" aria-modal="true" aria-labelledby="spanish-note-title" lang="es" tabindex="-1">
      <h2 id="spanish-note-title">{{ note.title }}</h2>
      <p v-for="text in note.paragraphs" :key="text">{{ text }}</p>
      <div class="buttons">
        <button @click="openUrl(DISCORD_URL)">{{ note.discord }} <AppIcon name="external-link" /></button>
        <button @click="openUrl(DONATE_URL)">{{ note.support }} <AppIcon name="external-link" /></button>
        <button class="accent" @click="close">{{ note.close }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dialog:focus { outline: 1px solid var(--edge); }
h2 { margin: 0.2em 0 0.6em; font-size: calc(var(--u) * 1.3); }
p { margin: 0 0 0.8em; color: var(--text2); line-height: 1.4; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.5em; margin-top: 1em; }
.accent { margin-left: auto; padding-inline: 1.2em; }
</style>
