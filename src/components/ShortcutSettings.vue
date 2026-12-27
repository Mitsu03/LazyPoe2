<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { t } from "../i18n";
import { pressedToSend, SENDING_KEY } from "../chat-commands";
import { useKeyRecorder } from "../key-recorder";
import { DEFAULT_SHORTCUTS, getSettings, NO_BINDING, saveSettings, type Binding, type Settings, type ShortcutId } from "../settings";
import { bindingOf, keyOwner, reservedKeyWarning, ROWS, SLOTS, type Slot } from "../shortcuts";
import KeySlot from "./KeySlot.vue";

/** "chat": only the chat command shortcuts (their own section), without this section's title and buttons. */
const props = defineProps<{ section?: "chat" }>();

const settings = ref<Settings | null>(null);
const recorder = useKeyRecorder<ShortcutId>({ hold: (id) => ROWS.find((r) => r.id === id)!.hold, save: setBinding });
const { message, isRecording } = recorder;

async function setBinding(id: ShortcutId, slot: Slot, binding: Binding) {
  if (!settings.value) return;
  const row = ROWS.find((r) => r.id === id)!;
  const owner = row.hold ? null : keyOwner(settings.value, binding, id, slot);
  if (owner) {
    message.value = t('"{key}" is already used by "{name}".', { key: binding.label, name: owner });
    return;
  }
  if (id === "hideout" && pressedToSend(binding)) {
    message.value = t(SENDING_KEY, { key: binding.label });
    return;
  }
  settings.value = await saveSettings(slot === "main" ? { shortcuts: { [id]: binding } } : { altShortcuts: { [id]: binding } });
  message.value = binding.code
    ? t("Saved: {name} = {key}", { name: t(row.name), key: binding.label })
    : t("{name}: no shortcut.", { name: t(row.name) });
  recorder.stop();
}

async function resetOverlayLayout() {
  if (!settings.value) return;
  settings.value = await saveSettings({ overlay: { scale: 1, position: null } });
  message.value = t("Overlay size and position reset.");
}

async function resetDefaults() {
  if (!settings.value) return;
  settings.value = await saveSettings({
    shortcuts: DEFAULT_SHORTCUTS,
    altShortcuts: Object.fromEntries(Object.keys(DEFAULT_SHORTCUTS).map((id) => [id, NO_BINDING])) as Settings["shortcuts"],
  });
  message.value = t("Shortcuts reset to defaults.");
}

/**
 * Warns under a shortcut that will get in the way: one of Windows' own shortcuts (Ctrl + V…),
 * the game's item copy, or (crafting shortcuts) a key without Ctrl, Alt or Shift, which the game
 * and other tools stop getting while the game is in front.
 */
function keyWarning(id: ShortcutId): string {
  return [...new Set(SLOTS.map((slot) => slotWarning(id, bindingOf(settings.value, id, slot))).filter(Boolean))].join(" ");
}

function slotWarning(id: ShortcutId, b: Binding): string {
  const row = ROWS.find((r) => r.id === id);
  if (!row || row.hold || !b?.code || b.code.startsWith("Mouse")) return "";
  const reserved = reservedKeyWarning(b);
  if (reserved) return reserved;
  if (!["modCheck", "modCheckSticky", "tradeSearch", "tradeSite", "compare"].includes(id)) return "";
  if (b.modifiers.length) return "";
  const known = b.code === "F5" ? t(" Exiled Exchange uses F5 to go to your hideout.") : "";
  return t(
    "While the game is in front, {key} is kept for this shortcut: the game and other tools (Exiled Exchange…) no longer receive it. GGG's rules allow one action in the game per key press, and this one already copies the item. Add Ctrl, Alt or Shift to avoid that.{known}",
    { key: b.label, known },
  );
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="shortcuts">
    <h2 v-if="!props.section">{{ t("Shortcuts") }}</h2>
    <p v-if="!props.section" class="tip">
      {{ t("Tip: use keys that no other overlay or tool already uses (Exiled Exchange, Path of Building…). Two programs listening to the same key can get in each other's way.") }}
    </p>
    <table>
      <thead>
        <tr>
          <th></th>
          <th>{{ t("Main") }}</th>
          <th>{{ t("Alternate") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in ROWS.filter((r) => !!r.chat === (props.section === 'chat'))" :key="row.id">
          <td>
            <div class="name">{{ t(row.name) }}</div>
            <div class="help">{{ t(row.help) }}</div>
            <div v-if="keyWarning(row.id)" class="warning">⚠ {{ keyWarning(row.id) }}</div>
          </td>
          <td v-for="slot in SLOTS" :key="slot" class="binding">
            <KeySlot
              :binding="bindingOf(settings, row.id, slot)"
              :recording="isRecording(row.id, slot)"
              :clearable="slot === 'alt' || !!row.optional"
              @record="recorder.toggle(row.id, slot)"
              @clear="setBinding(row.id, slot, NO_BINDING)"
            />
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="message" class="message">{{ message }}</p>
    <template v-if="!props.section">
      <button class="reset" @click="resetDefaults">{{ t("Reset shortcuts") }}</button>
      <button class="reset" @click="resetOverlayLayout">{{ t("Reset overlay size and position") }}</button>
    </template>
  </section>
</template>

<style scoped>
table { border-collapse: collapse; width: 100%; }
td { padding: 0.45em 0.6em 0.45em 0; border-bottom: 1px solid var(--line); vertical-align: middle; }
th { text-align: left; color: var(--muted); font-weight: 600; font-size: 0.88em; padding: 0 0.6em 0.2em 0; }
.warning { color: var(--warn); font-size: calc(var(--u) * 0.88); margin-top: 0.2em; }
.binding { width: 10.5em; }
.reset { margin: 0.6em 0.5em 0 0; }
</style>
