<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { isBetaLanguage, language, LANGUAGES, t, type Language } from "../i18n";
import LanguageFlag from "./LanguageFlag.vue";
import BetaLanguageNote from "./BetaLanguageNote.vue";
import { languageSwitched, spanishNoteOpen } from "../spanish-note";
// compact: the title bar's, whose menu shows the note about a language in beta. In the options, it is on the page.
const props = defineProps<{ compact?: boolean }>();
const chosen = ref<Settings['language']>('auto');
const open = ref(false);
const busy = ref(false);
const failed = ref(false);
const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const flags = ref<HTMLButtonElement[]>([]);
const languages = Object.keys(LANGUAGES) as Language[];
const menu = ref<HTMLElement>();
/** How far the menu moves left to stay in a narrow window, in pixels. */
const shift = ref(0);
watch([open, language], async () => {
  shift.value = 0;
  await nextTick();
  if (menu.value) shift.value = Math.max(0, Math.ceil(menu.value.getBoundingClientRect().right + 8 - window.innerWidth));
}, { flush: "post" });
let unlisten: UnlistenFn | undefined;
let disposed = false;
function close(focus = false) { open.value = false; if (focus) trigger.value?.focus(); }
/** Something else was clicked or reached: not while the note about Spanish is over the window. */
function left(target: EventTarget | null) { if (!spanishNoteOpen.value && !root.value?.contains(target as Node)) close(); }
const outside = (event: PointerEvent) => left(event.target);
/** No other element has the focus: a click on the note's text, not a way out. The window itself: inactive. */
const focusLeft = (event: FocusEvent) => { if (event.relatedTarget) left(event.relatedTarget); };
const inactive = () => left(null);
async function toggle() { open.value = !open.value; if (open.value) { await nextTick(); flags.value[0]?.focus(); } }
function navigate(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); close(true); }
  else if (['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','Home','End'].includes(event.key) && open.value) {
    event.preventDefault();
    const buttons = flags.value.filter(button => button?.isConnected);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  }
}
onMounted(async () => {
  document.addEventListener('pointerdown', outside);
  window.addEventListener('blur', inactive);
  chosen.value = (await getSettings()).language;
  const release = await listen<Settings>('settings-changed', ({payload}) => { chosen.value = payload.language; });
  if (disposed) release(); else unlisten = release;
});
onUnmounted(() => { disposed = true; unlisten?.(); document.removeEventListener('pointerdown', outside); window.removeEventListener('blur', inactive); });
async function change(value: Language) {
  if (busy.value) return;
  busy.value = true; failed.value = false;
  try {
    const before = chosen.value;
    const updated = await saveSettings({language: value});
    chosen.value = updated.language;
    languageSwitched(before, updated.language);
    // The menu stays open on the note: what the user just chose is in beta.
    if (props.compact && isBetaLanguage(value)) trigger.value?.focus();
    else close(true);
  } catch { failed.value = true; }
  finally { busy.value = false; }
}
</script>
<template>
  <div ref="root" class="language-picker" :class="{compact}" @keydown="navigate" @focusout="focusLeft">
    <button ref="trigger" type="button" class="flag" :aria-label="t('Language') + ': ' + LANGUAGES[language]" aria-haspopup="true" :aria-expanded="open" @click="toggle">
      <LanguageFlag :code="language" />
    </button>
    <span v-if="!compact && isBetaLanguage(language)" class="badge">{{ t("beta") }}</span>
    <div v-if="open" ref="menu" class="menu" :style="{ left: -shift + 'px' }" :aria-label="t('Language')">
      <div class="flags">
        <button v-for="(code, index) in languages.filter(code => code !== language)" :key="code" :ref="el => { if (el) flags[index] = el as HTMLButtonElement; }" type="button" class="flag" :disabled="busy" :aria-label="LANGUAGES[code]" :title="LANGUAGES[code]" @click="change(code)">
          <LanguageFlag :code="code" />
          <span v-if="isBetaLanguage(code)" class="badge">{{ t("beta") }}</span>
        </button>
      </div>
      <BetaLanguageNote v-if="compact" />
    </div>
    <span v-if="failed" class="error" role="alert">!</span>
  </div>
</template>
<style scoped>
.language-picker { position: relative; display: inline-flex; align-items: center; }
.flag { display: flex; padding: 0.3em; background: transparent; }
.menu { position: absolute; top: 100%; z-index: 100; width: max-content; padding: 0.35em; background: var(--raised); border: 1px solid var(--line2); border-radius: 9px; }
.flags { display: flex; align-items: flex-start; gap: 0.3em; }
.flags .flag { flex-direction: column; align-items: center; gap: 0.25em; }
.badge::first-letter { text-transform: uppercase; }
.menu .beta-language { width: 24em; margin-top: 0.35em; }
.error { color: var(--bad); font-weight: 800; }
</style>
