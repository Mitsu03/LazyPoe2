<script setup lang="ts">
// Chat commands (F5 = /hideout, the user's own, Wealth's "Send /played"), like Exiled Exchange: one
// press or one click sends one command or message, once. None is there or on until the user asks for it.
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { t } from "../i18n";
import CustomCommands from "./CustomCommands.vue";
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
    <p class="help">{{ t("One key press or one click sends one command or one message, once: LazyPoe2 opens the game's chat, pastes the text and sends it.") }} {{ t("Nothing is on by default, and each one has its own switch.") }}</p>
    <label class="check">
      <input type="checkbox" :checked="settings.chatCommands" @change="set({ chatCommands: !settings.chatCommands })" />
      {{ t("Turn on the /hideout shortcut") }}
    </label>
    <div :class="{ off: !settings.chatCommands }">
      <ShortcutSettings section="chat" />
    </div>
    <CustomCommands :settings="settings" />
    <label class="check">
      <input type="checkbox" :checked="settings.playedCommand" @change="set({ playedCommand: !settings.playedCommand })" />
      {{ t("Turn on the Send /played button in Wealth") }}
    </label>
  </section>
</template>

<style scoped>
.check { align-items: center; margin-top: 0.6em; }
</style>
