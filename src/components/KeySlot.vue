<script setup lang="ts">
// One key of a shortcut: a click records the next key or mouse button, the cross takes it off.
import type { Binding } from "../settings";
import { t } from "../i18n";
import AppIcon from "./AppIcon.vue";

/** `label`: what the key is for, when no column title says it. */
defineProps<{ binding: Binding; recording: boolean; clearable: boolean; label?: string }>();
const emit = defineEmits<{ record: []; clear: [] }>();
</script>

<template>
  <div class="slot">
    <span v-if="label" class="for">{{ label }}</span>
    <button
      type="button"
      class="key"
      :class="{ recording, unset: !binding.code }"
      :title="t(recording ? 'Click to cancel' : 'Click, then press the new key or mouse button')"
      @click="emit('record')"
    >
      {{ recording ? t("Press a key…") : binding.code ? binding.label : t("None") }}
    </button>
    <button v-if="clearable && binding.code && !recording" type="button" class="clear" :title="t('Clear')" :aria-label="t('Clear')" @click="emit('clear')">
      <AppIcon name="x" />
    </button>
  </div>
</template>

<style scoped>
.slot { display: flex; align-items: center; gap: 0.25em; }
.key { min-width: 8.4em; white-space: nowrap; }
.key.recording, .key.recording:hover:not(:disabled) { background: var(--sel); color: var(--sel-ink); }
.key.unset:not(.recording) { font-style: italic; font-weight: 400; background: var(--btn-off); box-shadow: inset 0 0 0 1px var(--line); }
.clear { padding: 0.32em 0.5em; }
.for { color: var(--muted); font-size: calc(var(--u) * 0.88); font-weight: 600; }
</style>
