<script setup lang="ts">
// What a note has besides its text: title, list, screen note. For a saved note and for the one being
// written. What is typed is held here until it is saved: nothing that comes back replaces it meanwhile.
import { onBeforeUnmount, onMounted, reactive } from "vue";
import { changeNoteMode, cleanTitle, priorityIcons, TITLE_MAX, type NoteDetails, type NoteLine, type NoteMode } from "../note-details";
import { newId } from "../note-edits";
import { t } from "../i18n";

type Change = (details: NoteDetails) => NoteDetails;
const props = defineProps<{
  details: NoteDetails;
  text: string;
  /** Its place in the list, for "Note 3". */
  place: number;
  disabled?: boolean;
  /** Makes a change; `from` puts back what the user started from. False: it couldn't be saved. */
  change: (to: Change, from?: Change) => boolean | Promise<boolean>;
}>();

/** "title", "line:<number>" or a field of the screen note. */
type Field = string;
const held = reactive<Record<Field, { from: string; value: string; saving: boolean }>>({});
const isText = (field: Field) => field === "title" || field.startsWith("line:");
const lineOf = (field: Field) => Number(field.slice("line:".length));

function saved(field: Field): string {
  if (field === "title") return props.details.title;
  if (field.startsWith("line:")) return props.details.lines.find((l) => l.id === lineOf(field))?.text ?? "";
  return String(props.details.appearance[field as "size"]);
}
const shown = (field: Field) => held[field]?.value ?? saved(field);
const look = (fields: Partial<NoteDetails["appearance"]>): Change => (d) => ({ ...d, appearance: { ...d.appearance, ...fields } });
const line = (id: number | undefined, fields: Partial<NoteLine>): Change => (d) => ({ ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...fields } : l)) });
function setter(field: Field, value: string): Change {
  if (field === "title") return (d) => ({ ...d, title: cleanTitle(value) });
  if (field.startsWith("line:")) return line(lineOf(field), { text: value });
  if (field === "color") return look({ color: value });
  return value.trim() === "" ? (d) => d : look({ [field]: Number(value) });
}

const timers: Record<Field, ReturnType<typeof setTimeout>> = {};
let gone = false;
function type(field: Field, event: Event) {
  const value = (event.target as HTMLInputElement).value;
  if (held[field]) held[field].value = value;
  else held[field] = { from: saved(field), value, saving: false };
  clearTimeout(timers[field]);
  // Half a number isn't one: it waits until the field is left.
  if (isText(field)) timers[field] = setTimeout(() => void commit(field), 400);
}
async function commit(field: Field) {
  clearTimeout(timers[field]);
  const typed = held[field];
  if (!typed || typed.saving) return;
  const value = typed.value;
  typed.saving = true;
  const done = value === typed.from || (await props.change(setter(field, value), setter(field, typed.from)));
  typed.saving = false;
  if (!done) return;
  typed.from = value;
  if (typed.value === value) delete held[field];
  else if (gone || isText(field)) void commit(field);
}
/** Saves what is typed: the view closes, or the window is left (Quit in the tray icon's menu). */
function flush() {
  for (const field of Object.keys(held)) void commit(field);
}
const leave = (field: Field, event: Event) => { type(field, event); void commit(field); };
onMounted(() => window.addEventListener("blur", flush));
onBeforeUnmount(() => { gone = true; window.removeEventListener("blur", flush); flush(); });
defineExpose({ flush });

const value = (event: Event) => (event.target as HTMLInputElement).value;
const checked = (event: Event) => (event.target as HTMLInputElement).checked;
</script>
<template>
  <div class="fields">
    <div class="title">
      <label>{{ t("Title") }} <input type="text" :value="shown('title')" :maxlength="TITLE_MAX" :placeholder="t('Note {n}',{n:place+1})" :disabled="disabled" @input="type('title',$event)" @change="leave('title',$event)" /></label>
      <label class="check"><input type="checkbox" :checked="details.showTitle" :disabled="disabled" @change="change(d=>({...d,showTitle:checked($event)}))" /> {{ t("Show title on screen note") }}</label>
    </div>
    <slot />
    <label>{{ t('Note format') }} <select :value="details.mode" :disabled="disabled" @change="change(d=>changeNoteMode(text,d,value($event) as NoteMode))"><option value="text">{{t('Plain text')}}</option><option value="bullets">{{t('Bullet list')}}</option><option value="tasks">{{t('Task list')}}</option></select></label>
    <div v-if="details.mode !== 'text'">
      <div v-for="item in details.lines" :key="item.id" class="line">
        <input v-if="details.mode==='tasks'" type="checkbox" :checked="item.checked" :aria-label="t('Completed')" :disabled="disabled" @change="change(line(item.id,{checked:checked($event)}))" />
        <span v-else>•</span>
        <input :value="shown('line:'+item.id)" :aria-label="t('List item')" :disabled="disabled" @input="type('line:'+item.id,$event)" @change="leave('line:'+item.id,$event)" />
        <select :value="item.priority" :aria-label="t('Priority')" :disabled="disabled" @change="change(line(item.id,{priority:value($event) as NoteLine['priority']}))"><option v-for="(icon,key) in priorityIcons" :key="key" :value="key">{{icon}} {{t(key==='none'?'None':key==='low'?'Low':key==='normal'?'Normal':'High')}}</option></select>
        <button type="button" :disabled="disabled" @click="change(d=>({...d,lines:d.lines.filter(l=>l.id!==item.id)}))">{{t('Delete')}}</button>
      </div>
      <button type="button" :disabled="disabled" @click="change(d=>({...d,lines:[...d.lines,{id:newId(d.lines),text:'',checked:false,priority:'none'}]}))">{{t('Add item')}}</button>
    </div>
    <button type="button" :disabled="disabled" @click="change(look({pinned:!details.appearance.pinned}))">{{t(details.appearance.pinned?'Hide screen note':'Show screen note')}}</button>
    <label>{{t("Background opacity")}} <input type="number" min="0" max="1" step="0.05" :value="shown('background')" :disabled="disabled" @input="type('background',$event)" @change="leave('background',$event)" /></label>
    <details><summary>{{t('Screen note style')}}</summary>
      <label>{{t('Font')}} <select :value="details.appearance.font" :disabled="disabled" @change="change(look({font:value($event) as 'serif'}))"><option value="sans-serif">{{t("Sans serif")}}</option><option value="serif">{{t("Serif")}}</option><option value="monospace">{{t("Monospace")}}</option></select></label>
      <label v-for="field in (['size','width','height'] as const)" :key="field">{{t(field==='size'?'Font size':field==='width'?'Width':'Height')}} <input type="number" :min="field==='size'?12:field==='width'?160:80" :max="field==='size'?72:field==='width'?1600:1200" :step="1" :value="shown(field)" :disabled="disabled" @input="type(field,$event)" @change="leave(field,$event)" /></label>
      <label>{{t('Text color')}} <input type="color" :value="shown('color')" :disabled="disabled" @input="type('color',$event)" @change="leave('color',$event)" /></label>
    </details>
  </div>
</template>
<style scoped>
label { display: block; margin-bottom: 0.45em; }
label :is(input, select) { margin: 0 0.2em; }
button { margin: 0.4em 0.4em 0 0; }
.title { display: flex; flex-wrap: wrap; gap: 0.4em 1em; align-items: center; margin-bottom: 0.5em; }
.title label { margin-bottom: 0; }
.title label:first-child { display: flex; gap: 0.4em; align-items: center; flex: 1; min-width: 12em; }
.title label:first-child input { flex: 1; min-width: 0; }
.check { display: flex; gap: 0.45em; align-items: center; }
.check input { margin: 0; }
.line { flex-wrap: wrap; display: flex; gap: 0.4em; align-items: center; margin: 0.4em 0; }
.line button { margin: 0; }
.line input:not([type=checkbox]) { flex: 1; min-width: 0; }
</style>
