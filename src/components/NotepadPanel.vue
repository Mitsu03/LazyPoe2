<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { copyNotepadText } from "../notepad";
import { t } from "../i18n";
import { saveSettings, type Settings } from "../settings";
const POE_RE = "https://poe.re";
const props = defineProps<{ settings: Settings }>();
const emit = defineEmits<{ saved: [settings: Settings] }>();
const draft = ref("");
const editing = ref<number | null>(null);
const busy = ref(false);
const status = ref("");
const input = ref<HTMLTextAreaElement>();
const rowButtons = ref<HTMLButtonElement[]>([]);
onMounted(() => input.value?.focus());
async function persist(texts: string[]) {
  busy.value = true;
  status.value = "";
  try {
    emit("saved", await saveSettings({ notepad: texts }));
    return true;
  } catch { status.value = "Could not save the text. Your changes are still here."; return false; }
  finally { busy.value = false; }
}
async function save() {
  const texts = [...props.settings.notepad];
  if (editing.value === null) texts.push(draft.value);
  else texts[editing.value] = draft.value;
  if (await persist(texts)) { draft.value = ""; editing.value = null; await nextTick(); input.value?.focus(); }
}
function edit(index: number) {
  editing.value = index; draft.value = props.settings.notepad[index]; status.value = "";
  nextTick(() => input.value?.focus());
}
function cancel() { editing.value = null; draft.value = ""; input.value?.focus(); }
async function remove(index: number) {
  if (await persist(props.settings.notepad.filter((_, i) => i !== index))) {
    if (editing.value === index) cancel();
    else if (editing.value !== null && editing.value > index) editing.value--;
    await nextTick(); (rowButtons.value[Math.min(index, props.settings.notepad.length - 1)] ?? input.value)?.focus();
  }
}
async function copy(text: string) {
  try { await copyNotepadText(text); status.value = "Copied to clipboard."; }
  catch { status.value = "Could not copy. Try again."; }
}
async function openSite() {
  try { await openUrl("https://poe.re"); }
  catch { status.value = "Could not open the browser."; }
}
</script>
<template>
  <section class="notepad" :aria-label="t('Notepad')">
    <h1>{{ t("Notepad") }}</h1>
    <p>{{ t("Save and copy your regex rules from sites like") }} <a href="https://poe.re" @click.prevent="openSite">{{ POE_RE }} ↗</a>. {{ t("Any text is welcome. Stored only on this device.") }}</p>
    <form @submit.prevent="save">
      <label for="notepad-text">{{ t(editing === null ? "New text" : "Edit text") }}</label>
      <textarea id="notepad-text" ref="input" v-model="draft" :disabled="busy" spellcheck="false" rows="3" />
      <button :disabled="busy || draft.length === 0">{{ t("Save text") }}</button>
      <button v-if="editing !== null" type="button" :disabled="busy" @click="cancel">{{ t("Cancel") }}</button>
    </form>
    <p role="status" aria-live="polite">{{ t(status) }}</p>
    <p v-if="!settings.notepad.length">{{ t("No saved texts yet.") }}</p>
    <ul>
      <li v-for="(text, index) in settings.notepad" :key="index">
        <pre>{{ text }}</pre>
        <div class="actions">
          <button :ref="el => { if (el) rowButtons[index] = el as HTMLButtonElement }" type="button" @click="copy(text)">{{ t("Copy") }}</button>
          <button type="button" :disabled="busy" @click="edit(index)">{{ t("Edit text") }}</button>
          <button type="button" :disabled="busy" @click="remove(index)">{{ t("Delete") }}</button>
        </div>
      </li>
    </ul>
  </section>
</template>
<style scoped>
.notepad { color:#e8e2d0; }
h1 { color:#d8b36a; font-size:1.2rem; }
p { color:#a59d8a; line-height:1.5; }
a { color:#d8b36a; }
label { display:block; margin-bottom:.4rem; }
textarea { box-sizing:border-box; width:100%; resize:vertical; background:#0f0d0a; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.6rem; font:inherit; white-space:pre; }
button { background:#3a342a; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.35rem .85rem; margin:.4rem .4rem 0 0; font:inherit; cursor:pointer; }
button:hover { border-color:#d8b36a; }
button:disabled { opacity:.5; cursor:default; }
button:focus-visible, textarea:focus-visible, a:focus-visible { outline:2px solid #d8b36a; outline-offset:2px; }
ul { list-style:none; padding:0; }
li { border:1px solid #3a342a; background:#1b1712; border-radius:4px; padding:.65rem; margin-bottom:.65rem; }
pre { white-space:pre-wrap; overflow-wrap:anywhere; margin:0; font:inherit; }
.actions { display:flex; flex-wrap:wrap; }
</style>
