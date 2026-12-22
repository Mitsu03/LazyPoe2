<script setup lang="ts">
// Chat commands (F5 = /hideout, Wealth's "Send /played"), like Exiled Exchange: one press or one
// click sends one command, once. Each is off until the user turns it on.
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { t } from "../i18n";
import ShortcutSettings from "./ShortcutSettings.vue";

const settings = ref<Settings | null>(null);

async function set(change: { chatCommands: boolean } | { playedCommand: boolean }) {
  settings.value = await saveSettings(change);
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="chat">
    <h2>{{ t("Chat commands") }}</h2>
    <p class="help">{{ t("One key press or one click sends one command, once: LazyPoe2 opens the game's chat, pastes the command and sends it.") }} {{ t("Both are off by default, each with its own switch.") }}</p>
    <label class="check">
      <input type="checkbox" :checked="settings.chatCommands" @change="set({ chatCommands: !settings.chatCommands })" />
      {{ t("Turn on the /hideout shortcut") }}
    </label>
    <div :class="{ off: !settings.chatCommands }">
      <ShortcutSettings section="chat" />
    </div>
    <label class="check">
      <input type="checkbox" :checked="settings.playedCommand" @change="set({ playedCommand: !settings.playedCommand })" />
      {{ t("Turn on the Send /played button in Wealth") }}
    </label>
  </section>
</template>

<style scoped>
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
.help { color: #8a8170; font-size: 0.85em; margin: 0.2rem 0 0.6rem; }
.check { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; color: #e8e2d0; margin: 0.6rem 0 0.3rem; }
.off { opacity: 0.45; }
</style>
