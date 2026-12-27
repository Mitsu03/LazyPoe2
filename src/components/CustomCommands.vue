<script setup lang="ts">
// The user's own chat commands and messages: each has its text, a main and an alternate key, a switch and Delete.
// Only the press of a key sends one (hotkeys.rs), with the text saved here.
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { MAX_COMMANDS, MAX_LENGTH, newCommand, pressedToSend, publicNote, SENDING_KEY, textProblem, typesInChat } from "../chat-commands";
import { t } from "../i18n";
import { useKeyRecorder } from "../key-recorder";
import { getSettings, NO_BINDING, saveSettings, type Binding, type ChatCommand, type Settings } from "../settings";
import { keyOwner, ownCommandId, reservedKeyWarning, SLOTS, type Slot } from "../shortcuts";
import ConfirmStrip from "./ConfirmStrip.vue";
import KeySlot from "./KeySlot.vue";

const props = defineProps<{ settings: Settings }>();
const list = () => props.settings.customCommands ?? [];
const keyOf = (c: ChatCommand, slot: Slot) => (slot === "main" ? c.key : c.altKey);

/** What is typed and not saved yet, by command. */
const drafts = ref<Record<number, string>>({});
const textOf = (c: ChatCommand) => drafts.value[c.id] ?? c.text;
const failed = ref(false);

/** The list is saved whole: one change after the other, each on the list as it is saved then. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (commands: ChatCommand[]) => ChatCommand[]) {
  const done = queue.then(async () => {
    try {
      const now = (await getSettings()).customCommands ?? [];
      await saveSettings({ customCommands: edit(now) });
      failed.value = false;
      return true;
    } catch {
      failed.value = true;
      return false;
    }
  });
  queue = done;
  return done;
}
const update = (id: number, fields: Partial<ChatCommand>) => change((all) => all.map((c) => (c.id === id ? { ...c, ...fields } : c)));

let timer: ReturnType<typeof setTimeout> | undefined;
function type(id: number, text: string) {
  drafts.value[id] = text;
  clearTimeout(timer);
  timer = setTimeout(saveTexts, 250);
}
async function saveTexts() {
  clearTimeout(timer);
  const typed = { ...drafts.value };
  if (!Object.keys(typed).length) return;
  await change((all) => all.map((c) => (c.id in typed ? { ...c, text: typed[c.id]! } : c)));
}
// Once the saved list has the text typed, it is the one shown: what was typed meanwhile stays.
watch(() => props.settings.customCommands, () => {
  for (const c of list()) if (drafts.value[c.id] === c.text) delete drafts.value[c.id];
});
onBeforeUnmount(saveTexts);

/** Pasted on several lines, a field would join them into one text: refused instead. */
const pasted = ref<number | null>(null);
function onPaste(id: number, e: ClipboardEvent) {
  pasted.value = null;
  if (!/[\r\n\u2028\u2029]/.test(e.clipboardData?.getData("text").trim() ?? "")) return;
  e.preventDefault();
  pasted.value = id;
}

const box = ref<HTMLElement>();
const focus = (selector: string) => nextTick(() => box.value?.querySelector?.<HTMLElement>(selector)?.focus());
async function add() {
  let id = 0;
  const saved = await change((all) => {
    const command = newCommand(all);
    id = command.id;
    return [...all, command];
  });
  if (saved) focus(`[data-command="${id}"] input[type=text]`);
}

/** The command whose Delete waits for an answer, as in the notepad. */
const deleting = ref<number | null>(null);
function keep(id: number) {
  // A click elsewhere already has the focus.
  const inside = !!box.value?.querySelector?.(".confirm")?.contains(document.activeElement);
  deleting.value = null;
  if (inside) focus(`[data-command="${id}"] .delete`);
}
async function remove(id: number) {
  deleting.value = null;
  delete drafts.value[id];
  if (await change((all) => all.filter((c) => c.id !== id))) focus(".add");
}

const recorder = useKeyRecorder<number>({ save: setKey });
const { message, isRecording } = recorder;
async function setKey(id: number, slot: Slot, binding: Binding) {
  const owner = keyOwner(props.settings, binding, ownCommandId(id), slot);
  if (owner) {
    message.value = t('"{key}" is already used by "{name}".', { key: binding.label, name: owner });
    return;
  }
  if (pressedToSend(binding)) {
    message.value = t(SENDING_KEY, { key: binding.label });
    return;
  }
  recorder.stop();
  message.value = null;
  await update(id, slot === "main" ? { key: binding } : { altKey: binding });
}

/** Why this command does nothing, who may read the message, or what its keys get in the way of. */
function notes(c: ChatCommand): string[] {
  if (pasted.value === c.id) return [t("One key press sends one command or message: paste a single line.")];
  const problem = textProblem(textOf(c));
  const seen = publicNote(textOf(c));
  const keys = SLOTS.map((slot) => ({ slot, key: keyOf(c, slot) })).filter(({ key }) => key.code);
  const found = [problem && t(problem, { n: MAX_LENGTH }), seen && t(seen), !keys.length && t("Does nothing yet: choose a key or a mouse button.")];
  for (const { slot, key } of keys) {
    const owner = keyOwner(props.settings, key, ownCommandId(c.id), slot);
    found.push(
      !!owner && t('"{key}" is already used by "{name}".', { key: key.label, name: owner }),
      pressedToSend(key) ? t(SENDING_KEY, { key: key.label }) : reservedKeyWarning(key),
      typesInChat(key) && t("While the game is in front, it no longer receives {key}, even when you type in its chat. Add Ctrl or Alt to avoid that.", { key: key.label }),
    );
  }
  return [...new Set(found.filter((text): text is string => !!text))];
}
</script>

<template>
  <div ref="box" class="own">
    <h3>{{ t("Your own commands and messages") }}</h3>
    <p class="help">{{ t("Type a command of the game's chat, such as /kills, or a message, such as thanks, and give it a key or a mouse button. One press sends it once, only while the game is in front; holding the key doesn't repeat it. LazyPoe2 doesn't check that the game knows the command.") }}</p>
    <p class="help">⚠ {{ t("A message goes to the channel open in the game's chat, and everyone there may read it. To choose the channel, start it with % for your party, & for your guild, # for global chat, $ for trade chat, or @ and a character's name for a whisper.") }}</p>
    <ul v-if="list().length">
      <li v-for="c in list()" :key="c.id" class="command" :class="{ off: !c.enabled }" :data-command="c.id">
        <div class="line">
          <label class="check small">
            <input type="checkbox" :checked="c.enabled" @change="update(c.id, { enabled: !c.enabled })" />
            {{ t(c.enabled ? "On" : "Off") }}
          </label>
          <input
            type="text"
            class="text"
            spellcheck="false"
            autocomplete="off"
            :placeholder="t('/kills or thanks')"
            :aria-label="t('Command or message')"
            :value="textOf(c)"
            @input="(pasted = null), type(c.id, ($event.target as HTMLInputElement).value)"
            @change="saveTexts"
            @paste="onPaste(c.id, $event)"
          />
          <button type="button" class="delete" :disabled="deleting === c.id" :aria-expanded="deleting === c.id" @click="deleting = c.id">{{ t("Delete") }}</button>
        </div>
        <ConfirmStrip v-if="deleting === c.id" :question="t('Delete this command or message?')" :action="t('Delete')" @yes="remove(c.id)" @no="keep(c.id)" />
        <div class="line keys">
          <KeySlot
            v-for="slot in SLOTS"
            :key="slot"
            :label="t(slot === 'main' ? 'Main' : 'Alternate')"
            :binding="keyOf(c, slot)"
            :recording="isRecording(c.id, slot)"
            clearable
            @record="recorder.toggle(c.id, slot)"
            @clear="setKey(c.id, slot, NO_BINDING)"
          />
        </div>
        <p v-if="message && (isRecording(c.id, 'main') || isRecording(c.id, 'alt'))" class="message" role="status">{{ message }}</p>
        <p v-for="note in notes(c)" :key="note" class="warning">⚠ {{ note }}</p>
      </li>
    </ul>
    <div class="row">
      <button type="button" class="add" :disabled="list().length >= MAX_COMMANDS" @click="add">{{ t("Add a command or message") }}</button>
      <span v-if="list().length >= MAX_COMMANDS" class="help inline">{{ t("{n} commands and messages at most: delete one to add another.", { n: MAX_COMMANDS }) }}</span>
    </div>
    <p v-if="failed" class="note-bad">{{ t("Could not save your commands and messages. Try again.") }}</p>
    <p class="help">{{ t("Exported with your settings, as you typed them. Imported ones arrive turned off: read each one before turning it on.") }}</p>
  </div>
</template>

<style scoped>
.own { margin: 0.8em 0; }
ul { list-style: none; margin: 0.4em 0; padding: 0; }
.command { padding: 0.5em 0; border-bottom: 1px solid var(--line); }
.command:first-child { border-top: 1px solid var(--line); }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em 0.7em; }
.line .check { min-width: 3.6em; }
.keys { margin-top: 0.4em; gap: 0.4em 1.2em; }
.text { flex: 1; min-width: 10em; }
.command .warning { margin: 0.3em 0 0; color: var(--warn); font-size: calc(var(--u) * 0.88); overflow-wrap: anywhere; }
.command .message { margin: 0.3em 0 0; }
</style>
