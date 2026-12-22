<script setup lang="ts">
// Screen read: the modifiers read on screen (Well of Souls' options…), with the tier each one
// would be on the item on screen.
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { modData } from "../mod-data";
import { t } from "../i18n";
import type { ParsedItem } from "../item/parser";
import { readTiers } from "../item/screen-families";
import type { ScreenLine } from "../item/screen-read";
import { screenMessage } from "../screen-message";
import type { Settings } from "../settings";

const props = defineProps<{ lines: ScreenLine[]; error?: string | null; /** The last item checked. */ item: ParsedItem | null; settings?: Settings | null }>();
const emit = defineEmits<{ back: []; layout: [] }>();

const read = computed(() => readTiers(props.item, props.lines, modData));
const matches = computed(() => read.value.matches);
/** The item checked, when the tiers are its own. */
const checked = computed(() => read.value.target.item);
const message = computed(() => screenMessage(read.value.target, matches.value, props.settings));
const showLines = ref(false);

const pct = (roll?: number) => (roll === undefined ? "" : `${Math.round(roll * 100)}%`);

watch([matches, showLines], () => nextTick(() => emit("layout")));
onMounted(() => nextTick(() => emit("layout")));
</script>

<template>
  <section class="screen-read">
    <h2>{{ t("Read on screen") }}</h2>
    <p class="experimental">{{ t("Experimental OCR: a line may be missed or misread") }}</p>
    <p v-if="message" :class="message.kind === 'unknown' ? 'warn' : 'meta'">
      <strong>{{ message.text }}</strong
      ><template v-if="message.kind === 'item' && checked?.name"> · {{ checked.name }}</template
      ><template v-if="message.kind === 'item' && checked?.itemLevel"> · ilvl {{ checked.itemLevel }}</template>
    </p>
    <p v-if="error" class="error">{{ error }}</p>

    <ul v-if="matches.length" class="found">
      <li v-for="(m, i) in matches" :key="i">
        <span class="tier" :class="{ unknown: !m.tier }"
          >{{ m.rank ? `T${m.rank}` : "T?" }}<span v-if="m.of" class="of">/{{ m.of }}</span></span
        >
        <span class="body">
          <span class="text" :class="{ abyssal: m.family.abyssal }"
            ><span v-if="m.family.abyssal" class="mark">◆ </span>{{ m.text.replace("\n", " · ") }}</span
          >
          <span class="detail">
            <template v-if="m.tier">{{ m.tier.text.replace("\n", " · ") }}<template v-if="m.roll !== undefined"> · {{ t("roll {pct}", { pct: pct(m.roll) }) }}</template></template>
            <template v-else-if="m.unsure">{{ t("The tier depends on the item.") }}</template>
            <template v-else>{{ t("The value read fits no tier: it may be misread.") }}</template>
            <template v-if="m.family.lord"> · {{ m.family.lord }}</template>
            <template v-if="m.tier && !m.family.abyssal && checked?.itemLevel && m.tier.level > checked.itemLevel">
              · {{ t("needs item level {n}", { n: m.tier.level }) }}</template
            >
          </span>
        </span>
      </li>
    </ul>
    <p v-else-if="read.target.base && !error" class="none">
      {{ t("No modifier of this item recognised on screen ({n} lines read).", { n: lines.length }) }}
    </p>

    <footer class="actions">
      <button @click="emit('back')">{{ t("Back to the item") }}</button>
      <button v-if="lines.length" class="quiet" @click="showLines = !showLines">
        {{ t(showLines ? "Hide the text read" : "Show the text read") }}
      </button>
    </footer>
    <pre v-if="showLines" class="raw">{{ lines.map((l) => l.text).join("\n") }}</pre>
  </section>
</template>

<style scoped>
.experimental { color: #9a9283; font-size: 0.85em; margin: -0.2rem 0 0.4rem; }
.screen-read { display: flex; flex-direction: column; gap: 0.35rem; }
h2 { margin: 0; font-size: 1.15em; color: #e8c477; }
.meta { margin: 0; color: #8a8170; font-size: 0.85em; }
.meta strong { color: #c9c2ad; font-weight: 600; }
.warn { margin: 0; color: #e8c477; }
.error { margin: 0; color: #ff8a7a; font-size: 0.9em; }
.none { margin: 0; color: #a59e8a; font-size: 0.9em; }
.found { list-style: none; margin: 0.2rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
.found li { display: flex; gap: 0.5rem; align-items: baseline; }
.tier { min-width: 2.8rem; color: #e8e2d0; font-weight: 600; }
.tier .of { color: #8a8170; font-weight: 400; }
.tier.unknown { color: #d8b36a; }
.body { display: flex; flex-direction: column; }
.text { color: var(--current-mods, #8888ff); }
.text.abyssal { color: #c58ad8; }
.mark { color: #c58ad8; }
.detail { color: #8a8170; font-size: 0.82em; }
.actions { display: flex; gap: 0.4rem; margin-top: 0.3rem; }
.actions button {
  background: #1e1a15;
  color: #c9c2ad;
  border: 1px solid #3a342a;
  border-radius: 3px;
  padding: 0.15rem 0.6rem;
  font: inherit;
  cursor: pointer;
}
.actions button.quiet { color: #8a8170; }
.raw { margin: 0; max-height: 14rem; overflow: auto; color: #8a8170; font-size: 0.75em; white-space: pre-wrap; }
</style>
