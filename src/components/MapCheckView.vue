<script setup lang="ts">
// Map check: a waystone's or tablet's modifiers, the ones the profile marks dangerous in red,
// the wanted ones in green. Clicking a modifier changes its mark (saved in the profile).
import { computed, nextTick, onMounted, watch } from "vue";
import { modData } from "../mod-data";
import { t } from "../i18n";
import { knownStat } from "../item/french";
import type { ParsedItem } from "../item/parser";
import type { MapCheck } from "../settings";
import { activeProfile, mapLines, mapSummary, markCount, nextMark, withMark, withProfile, type MapLine } from "../item/map-check";

const props = defineProps<{ item: ParsedItem; check: MapCheck }>();
const emit = defineEmits<{ change: [check: MapCheck]; layout: [] }>();

const profile = computed(() => activeProfile(props.check));
const lines = computed(() => mapLines(props.item, profile.value, (line) => knownStat(line, modData, props.item)));
const bricks = computed(() => lines.value.filter((l) => l.mark === "brick").length);
const dangers = computed(() => lines.value.filter((l) => l.mark === "danger").length);
const wanted = computed(() => lines.value.filter((l) => l.mark === "wanted").length);
const summary = computed(() => mapSummary(props.item));
const noMarks = computed(() => !markCount(profile.value));

function cycle(line: MapLine) {
  emit("change", withProfile(props.check, withMark(profile.value, line.key, nextMark(line.mark))));
}

function pickProfile(index: number) {
  emit("change", { ...props.check, active: index });
}

const markTitle = (l: MapLine) =>
  l.mark === "brick"
    ? t("Brick for this profile: can't run it. Click: wanted.")
    : l.mark === "danger"
    ? t("Dangerous for this profile. Click: brick.")
    : l.mark === "wanted"
      ? t("Wanted for this profile. Click: no mark.")
      : t("Click: dangerous.");

watch([lines, () => props.check.active], () => nextTick(() => emit("layout")));
onMounted(() => nextTick(() => emit("layout")));
</script>

<template>
  <section class="map-check">
    <header class="item-head">
      <h2>{{ item.name || item.baseType }}</h2>
      <label v-if="check.profiles.length > 1" class="profile">
        {{ t("Profile") }}
        <select :value="Math.min(check.active, check.profiles.length - 1)" @change="pickProfile(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(p, i) in check.profiles" :key="i" :value="i">{{ p.name }}</option>
        </select>
      </label>
    </header>

    <p v-if="bricks" class="banner brick">⛔ {{ t("Don't run this map") }} · {{ t(bricks === 1 ? "1 brick modifier" : "{n} brick modifiers", { n: bricks }) }}</p>
    <p v-if="dangers" class="banner danger">⚠ {{ t(dangers === 1 ? "1 dangerous modifier" : "{n} dangerous modifiers", { n: dangers }) }}</p>
    <p v-else-if="!noMarks && !bricks" class="banner safe">✓ {{ t("No dangerous modifier") }}</p>
    <p v-if="wanted" class="banner wanted">★ {{ t(wanted === 1 ? "1 wanted modifier" : "{n} wanted modifiers", { n: wanted }) }}</p>

    <dl v-if="summary.length" class="pane summary">
      <template v-for="s in summary" :key="s.label">
        <dt>{{ s.label }}</dt>
        <dd>{{ s.value }}</dd>
      </template>
    </dl>

    <ul v-if="lines.length" class="lines">
      <li v-for="(l, i) in lines" :key="i">
        <!-- A button: clicking it marks the line (the overlay's drag leaves buttons alone). -->
        <button type="button" :class="[l.mark, l.kind]" :title="markTitle(l)" @click="cycle(l)">
          <span class="icon">{{ l.mark === "brick" ? "⛔" : l.mark === "danger" ? "⚠" : l.mark === "wanted" ? "★" : "" }}</span>
          <span class="text">{{ l.text }}</span>
        </button>
      </li>
    </ul>
    <p v-else class="pane none">{{ t("No modifier: copy it with the mod check shortcut (advanced copy) to see them.") }}</p>
    <p v-if="item.corrupted" class="pane corrupted">{{ t("Corrupted") }}</p>

    <p v-if="noMarks && lines.length" class="pane hint">
      {{ t("Click a modifier to mark it dangerous for your build, again for brick (can't run it), again for wanted, again to clear it. Your marks are kept for every waystone.") }}
    </p>
  </section>
</template>

<style scoped>
.map-check { display: flex; flex-direction: column; gap: 0.25em; }
/* The profile sits beside the name. (Doubled: the overlay stacks what is in a header.) */
.item-head.item-head.item-head { flex-flow: row wrap; align-items: center; justify-content: flex-start; gap: 0.2em 0.9em; margin: 0; }
h2 { font-size: calc(var(--u) * 1.3); }
.profile { display: flex; gap: 0.45em; align-items: center; font-size: calc(var(--u) * 0.9); }
/* The verdict on the map: a full pane, its sign and its words. */
.banner { margin: 0; padding: 0.35em 0.8em; border-radius: 9px; font-weight: 700; color: var(--text); }
.banner.brick { background: var(--bad-pane); box-shadow: inset 0 0 0 2px var(--bad-line); }
.banner.danger { background: var(--defence-lit); }
.banner.safe { background: var(--implicit-lit); }
.banner.wanted { background: var(--good-pane); }
.summary { display: grid; grid-template-columns: auto 1fr; gap: 0.05em 0.9em; margin: 0; font-size: calc(var(--u) * 0.93); }
.summary dt { color: var(--muted); }
.summary dd { margin: 0; font-weight: 600; }
.lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.15em; }
.lines button { display: flex; gap: 0.5em; align-items: baseline; width: 100%; padding: 0.3em 0.7em; border-radius: 5px; background: var(--pane); color: var(--current-mods); font-weight: 400; font-size: calc(var(--u) * 0.94); text-align: left; }
.lines button:hover:not(:disabled) { background: var(--btn); }
.lines button.implicit { color: var(--text2); }
.lines button:is(.brick, .danger, .wanted) { color: var(--text); font-weight: 600; box-shadow: none; }
.lines button.brick { background: var(--bad-pane); }
.lines button.danger { background: var(--defence); color: var(--defence-text); }
.lines button.wanted { background: var(--implicit); color: var(--implicit-text); }
.icon { width: 1.1em; flex: none; text-align: center; }
.none, .hint { margin: 0; color: var(--text2); font-size: calc(var(--u) * 0.9); }
.corrupted { margin: 0; color: var(--bad); font-weight: 600; }
</style>
