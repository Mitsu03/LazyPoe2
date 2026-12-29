<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import NoteFields from "./NoteFields.vue";
import { newNoteDetails, copyNote, noteLabel, type NoteDetails } from "../note-details";
import { keepDraft, keptDraft } from "../note-draft";
import { newId, noteEdit, notesOf, type Note, type NoteEdits } from "../note-edits";
import { copyNotepadText } from "../notepad";
import { t } from "../i18n";
import { saveSettings, type Settings } from "../settings";
const POE_RE = "https://poe.re";
const props = defineProps<{ settings: Settings; focusNote?: { id: number; seq: number } }>();
const emit = defineEmits<{ saved: [settings: Settings] }>();
type Change = (details: NoteDetails) => NoteDetails;
const notes = computed(() => notesOf(props.settings));
const noteOf = (id: number | undefined) => notes.value.find((n) => n.details.id === id);
function label({ details }: Note, index: number) { const l=noteLabel(details,index); return l.placeholder ? t("Note {n}",{n:index+1}) : l.text; }

/** Marks a text shown later through t(). */
const say = (text: string) => text;
const NOT_SAVED = say("Could not save the text. Your changes are still here.");
const UNFINISHED = say("Save or cancel this text first.");
const DELETED = say("This note was deleted. Your text is still here: Save text makes a new note of it.");
const status = ref("");
/** Sends only what changed, one change after the other; the settings once saved, null when they aren't. */
let queue: Promise<unknown> = Promise.resolve();
function send(noteEdits: NoteEdits): Promise<Settings | null> {
  const done = queue.then(async () => {
    try {
      const saved = await saveSettings({ noteEdits });
      if (status.value === NOT_SAVED) status.value = "";
      emit("saved", saved);
      return saved;
    } catch { status.value = NOT_SAVED; return null; }
  });
  queue = done;
  return done;
}
/** A change of a saved note, on it as it is shown; `from` puts back what the user started from. */
async function changeNote(id: number | undefined, to: Change, from: Change = (d) => d): Promise<boolean> {
  const note = noteOf(id);
  if (!note) return true;
  const before = from(note.details);
  const edit = noteEdit({ ...note, details: before }, { ...note, details: to(before) });
  return !edit || !!(await send({ edit: [edit] }));
}

// --- The text being written: a new note, or one edited ("Edit text") -----------------------------
const kept = keptDraft();
const draft = ref(kept?.text ?? "");
const draftDetails = ref(kept?.details ?? newNoteDetails());
/** The note edited, as it was at first; null for a new one. */
const editing = ref<Note | null>(kept?.before ?? null);
const busy = ref(false);
const input = ref<HTMLTextAreaElement>();
const draftFields = useTemplateRef("draftFields");
const written = (): Note => ({ text: draft.value, details: draftDetails.value });
const unfinished = () => !!noteEdit(editing.value ?? { text: "", details: newNoteDetails() }, written());
const keep = () => keepDraft(unfinished() ? { before: editing.value, ...written() } : null);
watch(draft, keep);
function changeDraft(to: Change) { draftDetails.value = to(draftDetails.value); keep(); return true; }
function write(note: Note | null) {
  draftFields.value?.flush();
  editing.value = note && JSON.parse(JSON.stringify(note));
  draft.value = note?.text ?? "";
  draftDetails.value = note ? JSON.parse(JSON.stringify(note.details)) : newNoteDetails();
  keep();
}
// The note edited is deleted: its text stays, as a new note's. Moved, resized or hidden on screen: followed.
watch(() => editing.value && [noteOf(editing.value.details.id)], (found) => {
  if (!found || !editing.value) return;
  const now = found[0]?.details.appearance;
  if (!now) { editing.value = null; status.value = DELETED; return keep(); }
  const before = editing.value.details.appearance;
  const changed = noteEdit(editing.value, written())?.appearance;
  draftDetails.value.appearance = { ...now, ...changed };
  editing.value.details.appearance = { ...now };
  if (JSON.stringify(before) !== JSON.stringify(now)) keep();
}, { immediate: true });
onMounted(() => input.value?.focus());
async function save() {
  draftFields.value?.flush();
  const before = editing.value;
  const edit = before && noteEdit(before, written());
  if (edit || !before) {
    busy.value = true;
    status.value = "";
    const saved = await send(edit ? { edit: [edit] } : { add: [{ text: draft.value, details: { ...draftDetails.value, id: newId(notes.value.map((n) => n.details)) } }] });
    busy.value = false;
    // Deleted meanwhile: the text stays here (above).
    if (!saved || (before && !saved.noteDetails.some((d) => d.id === before.details.id))) return;
  }
  write(null);
  await nextTick(); input.value?.focus();
}
/** False when another text isn't finished: it is never replaced. */
function edit(id: number | undefined): boolean {
  const note = noteOf(id);
  if (!note) return false;
  if (editing.value?.details.id !== id) {
    draftFields.value?.flush();
    const other = unfinished();
    status.value = other ? UNFINISHED : "";
    if (!other) write(note);
  }
  nextTick(() => input.value?.focus());
  return true;
}
function cancel() { write(null); status.value = ""; input.value?.focus(); }

// --- The list ------------------------------------------------------------------------------------
const items = new Map<number, HTMLElement>();
const copyButtons = new Map<number, HTMLElement>();
const deleteButtons = new Map<number, HTMLElement>();
const keepIn = (map: Map<number, HTMLElement>, id: number | undefined, el: unknown) => { if (el) map.set(id!, el as HTMLElement); else map.delete(id!); };
const opened = ref<number | null>(null);
/** Opens a note for editing (double-click on its screen note): plain text in the editor above, a
 * list at its first item; the note is scrolled into view and marked. Nothing is saved. */
async function openForEditing(id: number) {
  const note = noteOf(id);
  if (!note) return;
  opened.value = id;
  await nextTick();
  if (note.details.mode === "text") { edit(id); await nextTick(); input.value?.scrollIntoView({ block: "center" }); return; }
  const item = items.get(id);
  item?.scrollIntoView({ block: "center" });
  (item?.querySelector<HTMLElement>(".line input:not([type=checkbox])") ?? item?.querySelector<HTMLElement>(".title input"))?.focus();
}
watch(() => props.focusNote?.seq, () => { if (props.focusNote) void openForEditing(props.focusNote.id); }, { immediate: true });
/** The note whose Delete waits for a confirmation, shown in the page (no system dialog). */
const deleting = ref<number | null>(null);
const keepButton = ref<HTMLButtonElement[]>([]);
async function askDelete(id: number) {
  deleting.value = id;
  await nextTick();
  keepButton.value[0]?.focus();
}
/** Cancel, Escape or a click elsewhere: the note stays. */
function keepNote(refocus = true) {
  const id = deleting.value;
  deleting.value = null;
  if (refocus && id !== null) nextTick(() => deleteButtons.get(id)?.focus());
}
function leaveConfirm(event: FocusEvent) {
  const box = event.currentTarget as HTMLElement | null;
  if (!box?.contains(event.relatedTarget as Node | null)) keepNote(false);
}
async function confirmDelete() {
  const id = deleting.value;
  deleting.value = null;
  if (id !== null) await remove(id);
}
watch(notes, () => { if (deleting.value !== null && !noteOf(deleting.value)) deleting.value = null; });
async function remove(id: number) {
  const place = notes.value.findIndex((n) => n.details.id === id);
  if (!(await send({ remove: [id] }))) return;
  await nextTick();
  const next = notes.value[Math.min(place, notes.value.length - 1)]?.details.id;
  (copyButtons.get(next!) ?? input.value)?.focus();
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
    <p>{{ t("Save and copy your regex rules from sites like") }} <a href="https://poe.re" @click.prevent="openSite">{{ POE_RE }} <AppIcon name="external-link" /></a>. {{ t("Any text is welcome. Stored only on this device.") }}</p>
    <p>{{t("Screen notes stay visible. Drag with the main menu focused; otherwise locked and clicks pass through. Edit tasks here.")}}</p>
    <form @submit.prevent="save">
      <label for="notepad-text">{{ t(!editing ? "New text" : "Edit text") }}</label>
      <textarea v-show="draftDetails.mode === 'text'" id="notepad-text" ref="input" v-model="draft" :disabled="busy" spellcheck="false" rows="3" />
      <NoteFields ref="draftFields" :key="editing?.details.id" :details="draftDetails" :text="draft" :place="editing ? notes.findIndex(n=>n.details.id===editing!.details.id) : notes.length" :disabled="busy" :change="changeDraft" />
      <button :disabled="busy || (draft.length === 0 && !draftDetails.lines.length)">{{ t("Save text") }}</button>
      <button type="button" :disabled="busy" @click="cancel">{{ t("Cancel") }}</button>
    </form>
    <p role="status" aria-live="polite">{{ t(status) }}</p>
    <p v-if="!notes.length">{{ t("No saved texts yet.") }}</p>
    <ul>
      <li v-for="(note, index) in notes" :key="note.details.id" :ref="el => keepIn(items, note.details.id, el)" :class="{opened:opened===note.details.id}" :aria-label="label(note,index)">
        <template v-if="editing?.details.id !== note.details.id">
        <h2 :class="{untitled:!note.details.title.trim()}">{{ label(note,index) }}</h2>
        <NoteFields :details="note.details" :text="note.text" :place="index" :change="(to, from) => changeNote(note.details.id, to, from)">
          <pre v-if="note.details.mode === 'text'">{{ note.text }}</pre>
        </NoteFields>
        <div class="actions">
          <button :ref="el => keepIn(copyButtons, note.details.id, el)" type="button" @click="copy(copyNote(note.text,note.details))">{{ t("Copy") }}</button>
          <button v-if="note.details.mode==='text'" type="button" :disabled="busy" @click="edit(note.details.id)">{{ t("Edit text") }}</button>
          <button :ref="el => keepIn(deleteButtons, note.details.id, el)" type="button" :disabled="busy || deleting === note.details.id" :aria-expanded="deleting === note.details.id" @click="askDelete(note.details.id!)">{{ t("Delete") }}</button>
        </div>
        <div v-if="deleting === note.details.id" class="confirm" role="alertdialog" :aria-label="t('Confirm')" @keydown.esc.stop.prevent="keepNote()" @focusout="leaveConfirm">
          <span>{{ t("Delete this note?") }}</span>
          <button type="button" class="danger" :disabled="busy" @click="confirmDelete">{{ t("Delete") }}</button>
          <button ref="keepButton" type="button" @click="keepNote()">{{ t("Cancel") }}</button>
        </div>
        </template>
        <p v-else>{{ t("Edit text") }}</p>
      </li>
    </ul>
  </section>
</template>
<style scoped>
.notepad { color: var(--text2); }
p { line-height: 1.4; margin: 0.6em 0; }
label { display: block; margin-bottom: 0.45em; }
textarea { width: 100%; resize: vertical; padding: 0.6em 0.7em; white-space: pre; }
button { margin: 0.4em 0.4em 0 0; }
h2 { font-size: calc(var(--u) * 1.05); margin: 0 0 0.4em; overflow-wrap: anywhere; }
h2.untitled { color: var(--muted); font-style: italic; font-weight: 600; }
ul { list-style: none; padding: 0; margin: 0.6em 0 0; }
form, li { background: var(--pane-solid); border-radius: 9px; padding: 0.7em 0.9em; margin-bottom: 0.35em; }
li.opened { box-shadow: inset 0 0 0 2px var(--sel); }
pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0 0 0.5em; padding: 0.4em 0.6em; border-radius: 0.5em; background: var(--field); font: inherit; }
.actions { display: flex; flex-wrap: wrap; }
.confirm { margin-top: 0.5em; }
.confirm button { margin: 0; }
</style>
