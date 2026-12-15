<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { t } from "../i18n";
import {
  bindingFromKey,
  bindingFromMouse,
  getSettings,
  NO_BINDING,
  saveSettings,
  type Binding,
  type Settings,
  type ShortcutId,
} from "../settings";

interface ShortcutRow {
  id: ShortcutId;
  name: string;
  help: string;
  /** Hold-type shortcut: a single key or button, modifiers alone allowed. */
  hold: boolean;
  /** Can be left without a key. */
  optional?: boolean;
  /** Shown in Options → Chat commands instead of here. */
  chat?: boolean;
}

/** "chat": only the chat command shortcuts (their own section), without this section's title and buttons. */
const props = defineProps<{ section?: "chat" }>();

const ROWS: ShortcutRow[] = [
  { id: "modCheck", name: "Mod check", help: "Copies the hovered item and shows the overlay.", hold: false },
  {
    id: "modCheckSticky",
    name: "Mod check (stays open)",
    help: "Same, but the overlay stays open when the mouse moves away: no key to hold.",
    hold: false,
    optional: true,
  },
  {
    id: "tradeSearch",
    name: "Price check",
    help: "Copies the hovered item and shows the price check in the overlay: tick what to search, then open it on the trade site.",
    hold: false,
    optional: true,
  },
  {
    id: "tradeSite",
    name: "Search on the trade site",
    help: "Copies the hovered item and opens its search straight on the official trade site, in your browser, with the price check's usual ticks.",
    hold: false,
    optional: true,
  },
  { id: "keepOpen", name: "Keep overlay open (hold)", help: "Hold it, or the mod check key, while moving the mouse away.", hold: true },
  { id: "closeOverlay", name: "Close overlay", help: "Only active while the overlay is shown.", hold: false },
  {
    id: "hideout",
    name: "Go to hideout (/hideout)",
    help: "Types /hideout in the game's chat and sends it. If Exiled Exchange also sends /hideout with this key, keep only one of them.",
    hold: false,
    optional: true,
    chat: true,
  },
  {
    id: "showWindow",
    name: "Open the LazyPoe2 window",
    help: "Works anywhere, even outside the game, and the key keeps working in other apps and in the game. Not set by default.",
    hold: false,
    optional: true,
  },
];

const settings = ref<Settings | null>(null);
const recording = ref<ShortcutId | null>(null);
const message = ref<string | null>(null);

async function setBinding(id: ShortcutId, binding: Binding) {
  if (!settings.value) return;
  const row = ROWS.find((r) => r.id === id)!;
  const clash = row.hold
    ? undefined
    : ROWS.find(
        (r) => r.id !== id && !r.hold && binding.code !== "" && settings.value!.shortcuts[r.id].label === binding.label,
      );
  if (clash) {
    message.value = t('"{key}" is already used by "{name}".', { key: binding.label, name: t(clash.name) });
    return;
  }
  const next: Settings = { ...settings.value, shortcuts: { ...settings.value.shortcuts, [id]: binding } };
  await saveSettings(next);
  settings.value = next;
  message.value = binding.code
    ? t("Saved: {name} = {key}", { name: t(row.name), key: binding.label })
    : t("{name}: no shortcut.", { name: t(row.name) });
  recording.value = null;
}

function onKeyDown(e: KeyboardEvent) {
  if (!recording.value) return;
  e.preventDefault();
  const row = ROWS.find((r) => r.id === recording.value)!;
  const binding = bindingFromKey(e, row.hold);
  if (binding) setBinding(row.id, binding);
}

function onMouseDown(e: MouseEvent) {
  if (!recording.value) return;
  // The record button's own click starts recording; ignore clicks on buttons.
  if ((e.target as HTMLElement).closest("button")) return;
  e.preventDefault();
  const row = ROWS.find((r) => r.id === recording.value)!;
  const binding = bindingFromMouse(e, row.hold);
  if (binding) setBinding(row.id, binding);
  else message.value = t("Plain left/right clicks need a modifier (Ctrl, Alt or Shift).");
}

/** Mouse back/forward would otherwise navigate the page. */
const blockMouseNav = (e: MouseEvent) => (e.button === 3 || e.button === 4) && e.preventDefault();

function startRecording(id: ShortcutId) {
  recording.value = id;
  message.value = t("Press a key or mouse button… (click Cancel to stop)");
}

async function resetOverlayLayout() {
  if (!settings.value) return;
  const next: Settings = { ...settings.value, overlay: { ...settings.value.overlay, scale: 1, position: null } };
  await saveSettings(next);
  settings.value = next;
  message.value = t("Overlay size and position reset.");
}

async function resetDefaults() {
  if (!settings.value) return;
  const next: Settings = {
    ...settings.value,
    shortcuts: {
      modCheck: { code: "KeyV", vk: 0x56, modifiers: ["Alt"], label: "Alt + V" },
      modCheckSticky: { code: "KeyB", vk: 0x42, modifiers: ["Alt"], label: "Alt + B" },
      tradeSearch: { code: "KeyF", vk: 0x46, modifiers: ["Alt"], label: "Alt + F" },
      tradeSite: { code: "KeyT", vk: 0x54, modifiers: ["Alt"], label: "Alt + T" },
      keepOpen: { code: "AltLeft", vk: 0x12, modifiers: [], label: "Alt" },
      closeOverlay: { code: "Escape", vk: 0x1b, modifiers: [], label: "Escape" },
      showWindow: NO_BINDING,
      hideout: { code: "F5", vk: 0x74, modifiers: [], label: "F5" },
    },
  };
  await saveSettings(next);
  settings.value = next;
  message.value = t("Shortcuts reset to defaults.");
}

/** Windows' own editing shortcuts: the game chat and other tools (Exiled Exchange pastes its chat commands with Ctrl + V) use them. */
const WINDOWS_KEYS: Record<string, string> = {
  KeyC: "copy",
  KeyV: "paste",
  KeyX: "cut",
  KeyA: "select all",
  KeyZ: "undo",
  KeyY: "redo",
};

/**
 * Warns under a shortcut that will get in the way: one of Windows' own shortcuts (Ctrl + V…),
 * the game's item copy, or (crafting shortcuts) a key without Ctrl, Alt or Shift, which the game
 * and other tools stop getting while the game is in front.
 */
function keyWarning(id: ShortcutId): string {
  const row = ROWS.find((r) => r.id === id);
  const b = settings.value?.shortcuts[id];
  if (!row || row.hold || !b?.code || b.code.startsWith("Mouse")) return "";
  const mods = [...b.modifiers].sort().join("+");
  if (mods === "Ctrl" && WINDOWS_KEYS[b.code]) {
    return t(
      "{key} is Windows' own \"{action}\" shortcut: while the game is in front, LazyPoe2 would take it from the game chat and from other tools (Exiled Exchange pastes its chat commands, like /hideout, with Ctrl + V). Pick another key.",
      { key: b.label, action: t(WINDOWS_KEYS[b.code]) },
    );
  }
  if (mods === "Alt+Ctrl" && b.code === "KeyC") {
    return t("{key} is the game's own item copy, which LazyPoe2 sends itself. Pick another key.", { key: b.label });
  }
  if (!["modCheck", "modCheckSticky", "tradeSearch", "tradeSite"].includes(id)) return "";
  if (b.modifiers.length) return "";
  const known = b.code === "F5" ? t(" Exiled Exchange uses F5 to go to your hideout.") : "";
  return t(
    "While the game is in front, {key} is kept for this shortcut: the game and other tools (Exiled Exchange…) no longer receive it. GGG's rules allow one action in the game per key press, and this one already copies the item. Add Ctrl, Alt or Shift to avoid that.{known}",
    { key: b.label, known },
  );
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("mousedown", onMouseDown, true);
  window.addEventListener("mouseup", blockMouseNav, true);
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => {
  unlisten?.();
  window.removeEventListener("keydown", onKeyDown, true);
  window.removeEventListener("mousedown", onMouseDown, true);
  window.removeEventListener("mouseup", blockMouseNav, true);
});
</script>

<template>
  <section v-if="settings" class="shortcuts">
    <h2 v-if="!props.section">{{ t("Shortcuts") }}</h2>
    <p v-if="!props.section" class="tip">
      {{ t("Tip: use keys that no other overlay or tool already uses (Exiled Exchange, Path of Building…). Two programs listening to the same key can get in each other's way.") }}
    </p>
    <table>
      <tbody>
        <tr v-for="row in ROWS.filter((r) => !!r.chat === (props.section === 'chat'))" :key="row.id">
          <td>
            <div class="name">{{ t(row.name) }}</div>
            <div class="help">{{ t(row.help) }}</div>
            <div v-if="keyWarning(row.id)" class="warning">⚠ {{ keyWarning(row.id) }}</div>
          </td>
          <td class="binding">
            <kbd :class="{ recording: recording === row.id, unset: !settings.shortcuts[row.id].code }">
              {{ recording === row.id ? t("Press a key…") : settings.shortcuts[row.id].code || row.optional ? t(settings.shortcuts[row.id].label) : settings.shortcuts[row.id].label }}
            </kbd>
          </td>
          <td>
            <div class="actions">
              <button v-if="recording === row.id" @click="recording = null; message = null">{{ t("Cancel") }}</button>
              <button v-else @click="startRecording(row.id)">{{ t("Change") }}</button>
              <button
                v-if="row.optional && settings.shortcuts[row.id].code && recording !== row.id"
                class="clear"
                @click="setBinding(row.id, NO_BINDING)"
              >
                {{ t("Clear") }}
              </button>
            </div>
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
.shortcuts { margin-top: 0.4rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
table { border-collapse: collapse; width: 100%; }
td { padding: 0.35rem 0.5rem 0.35rem 0; border-bottom: 1px solid #2a251e; vertical-align: middle; }
.name { color: #e8e2d0; }
.help { color: #8a8170; font-size: 0.85em; }
.warning { color: #e0a84a; font-size: 0.85em; margin-top: 0.2rem; }
.tip { color: #8a8170; font-size: 0.85em; margin: 0 0 0.4rem; }
.binding { width: 11rem; }
kbd { border: 1px solid #6b604c; border-radius: 3px; padding: 0.1rem 0.5rem; background: #1e1a15; white-space: nowrap; }
kbd.recording { border-color: #2fd6a6; color: #2fd6a6; }
kbd.unset { color: #6b604c; font-style: italic; }
/* Change and Clear: one under the other, with some room between them. */
.actions { display: flex; flex-direction: column; align-items: center; gap: 0.4rem; }
.actions button { min-width: 5.5rem; }
button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.25rem 0.8rem; cursor: pointer; }
button:hover { border-color: #8a7c60; }
.message { color: #a59d8a; font-size: 0.9em; }
.reset { margin: 0.5rem 0.5rem 0 0; }
</style>
