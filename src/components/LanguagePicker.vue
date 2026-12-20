<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { language, t } from "../i18n";
import { languageSwitched } from "../spanish-note";
defineProps<{ compact?: boolean }>();
const chosen = ref<Settings['language']>('auto');
let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  chosen.value = (await getSettings()).language;
  unlisten = await listen<Settings>('settings-changed', ({payload}) => { chosen.value = payload.language; });
});
onUnmounted(() => unlisten?.());
async function change(event: Event) {
  const before = chosen.value;
  const updated = await saveSettings({language: (event.target as HTMLSelectElement).value as Settings['language']});
  chosen.value = updated.language;
  languageSwitched(before, updated.language);
}
</script>
<template>
  <component :is="compact ? 'details' : 'div'" class="language-picker" :class="{compact}" @keydown.esc="($event.currentTarget as HTMLDetailsElement).open = false">
    <summary v-if="compact" :aria-label="t('Language')" :title="t('Language')">
      <svg aria-hidden="true" viewBox="0 0 30 20">
        <template v-if="language === 'fr'"><path fill="#fff" d="M0 0h30v20H0z"/><path fill="#2449a4" d="M0 0h10v20H0z"/><path fill="#da2938" d="M20 0h10v20H20z"/></template>
        <template v-else-if="language === 'es'"><path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/></template>
        <template v-else><path fill="#fff" d="M0 0h30v20H0z"/><path fill="#ce1124" d="M12 0h6v20h-6zM0 7h30v6H0z"/></template>
      </svg>
    </summary>
    <select :value="chosen" :aria-label="t('Language')" @change="change">
      <option value="auto">{{ t('Automatic (Windows language)') }}</option>
      <option value="en">English</option><option value="fr">Français</option><option value="es">Español</option>
    </select>
  </component>
</template>
<style scoped>
.language-picker { position: relative; }
select { background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; padding: .25rem .5rem; }
summary { cursor: pointer; list-style: none; padding: .25rem; border-radius: 3px; }
summary::-webkit-details-marker { display: none; }
summary:hover { background: #2a251e; }
summary:focus-visible, select:focus-visible { outline: 2px solid #c9aa71; outline-offset: 2px; }
svg { display: block; width: 24px; height: 16px; }
.compact select { position: absolute; top: 100%; left: 0; z-index: 100; width: max-content; max-width: 240px; }
</style>
