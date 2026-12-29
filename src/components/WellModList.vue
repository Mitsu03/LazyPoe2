<script setup lang="ts">
// Every modifier a unique can be offered at the Well of Souls (Heart of the Well), one side at a time, the
// ones read on screen first. It scrolls by itself: the window stays small enough to leave the options in sight.
import { computed, nextTick, ref, watch } from "vue";
import { t } from "../i18n";
import type { AffixKind, ModFamily } from "../item/possible-mods";
import { wellFamilies, wellText, type TierMatch } from "../item/screen-families";
import type { ScreenLanguage } from "../item/screen-language";
import { values } from "../item/screen-read";
import { modData } from "../mod-data";

const props = defineProps<{
  unique: string;
  /** The options read on screen, marked in the list. */
  matches: TierMatch[];
  /** The game's language. */
  language: ScreenLanguage;
}>();
const emit = defineEmits<{ layout: [] }>();

const SIDES: { kind: AffixKind; title: string }[] = [{ kind: "prefix", title: "Prefixes" }, { kind: "suffix", title: "Suffixes" }];
/** The options are all of one side: that one first, again at each new read. */
const side = ref<AffixKind>("prefix");
const pane = ref<HTMLElement>();
watch(() => props.matches, (matches) => {
  if (!matches[0]) return;
  side.value = matches[0].family.kind as AffixKind;
  nextTick(() => { if (pane.value) pane.value.scrollTop = 0; }); // They are at its top.
}, { immediate: true });
watch(side, () => emit("layout"));

const all = computed(() => wellFamilies(props.unique, modData));
const of = (kind: AffixKind) => all.value.filter((f) => f.kind === kind);
/** The words alone, for the order: every text begins with its values. */
const words = (f: ModFamily) => f.allTiers[0]!.text.replace(/[+(]*[\d.]+(?:-[\d.]+)?\)?%?/g, "").trim();
const rows = computed(() =>
  of(side.value)
    .map((family) => ({ family, text: wellText(family, props.language), read: props.matches.find((m) => m.family.type === family.type) }))
    .sort((a, b) => Number(!!b.read) - Number(!!a.read) || Number(!!a.family.well?.off) - Number(!!b.family.well?.off) || words(a.family).localeCompare(words(b.family))),
);
/** "57 · 85%": the value read, and where it falls in the range. */
const valueRead = (m: TierMatch) => [values(m.text)[0], m.roll === undefined ? "" : `${Math.round(m.roll * 100)}%`].filter((v) => v !== "" && v !== undefined).join(" · ");
</script>

<template>
  <div class="well-list">
    <div class="sides">
      <button v-for="s in SIDES" :key="s.kind" class="tab-label" :data-role="s.kind" :class="{ on: side === s.kind }" :aria-pressed="side === s.kind" @click="side = s.kind">
        {{ t(s.title) }} ({{ of(s.kind).length }})
      </button>
    </div>
    <ul ref="pane" class="mods pane" :data-role="side" tabindex="0" :aria-label="t(side === 'prefix' ? 'Prefixes' : 'Suffixes')">
      <li v-for="row in rows" :key="row.family.type" :class="{ read: row.read, off: row.family.well?.off && !row.read }">
        <span class="mod">{{ row.text }}<span v-if="row.family.well?.off && !row.read" class="why"> · {{ t("not offered: weight 0 in the game's data") }}</span></span>
        <span v-if="row.read" class="value" :title="t('Read on screen')">◀ {{ valueRead(row.read) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.well-list { display: flex; flex-direction: column; gap: 0.25em; }
.sides { display: flex; flex-wrap: wrap; gap: 0.25em; }
.mods { list-style: none; margin: 0; max-height: 20em; overflow-y: auto; }
.mods:focus-visible { outline-offset: -2px; }
li { display: flex; justify-content: space-between; gap: 0.8em; padding: 0.12em 0.4em; line-height: 1.24; border-radius: 3px; color: var(--possible-mods); }
/* The options on screen: a lit pane, a bar and their value, never the colour alone. */
li.read { background: var(--lit); box-shadow: inset 3px 0 0 var(--accent); color: var(--current-mods-lit); font-weight: 700; padding-left: 0.7em; }
li.off { color: var(--muted); }
.why { font-size: calc(var(--u) * 0.87); }
.value { flex: none; }
</style>
