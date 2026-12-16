<script setup lang="ts">
// Map check: on/off, the profiles (one per build) and every waystone and tablet modifier, to
// mark dangerous or wanted (the same marks as clicking them in the overlay).
import { computed, onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type MapCheck, type Settings } from "../settings";
import { modData } from "../mod-data";
import { frenchModText } from "../item/french";
import { activeProfile, mapModTexts, markCount, markOf, withMark, withProfile, type Mark } from "../item/map-check";
import { language, t } from "../i18n";

const settings = ref<Settings | null>(null);
const search = ref("");
const onlyMarked = ref(false);
/** A delete or clear asks for a second click (no browser dialog in this window). */
const armed = ref<"delete" | "clear" | null>(null);
let disarm: number | undefined;
function confirmed(action: "delete" | "clear"): boolean {
  window.clearTimeout(disarm);
  if (armed.value === action) {
    armed.value = null;
    return true;
  }
  armed.value = action;
  disarm = window.setTimeout(() => (armed.value = null), 4000);
  return false;
}

const check = computed(() => settings.value!.mapCheck);
const profile = computed(() => activeProfile(check.value));
const all = computed(() => mapModTexts(modData));
const shown = (text: string) => (language.value === "fr" ? frenchModText(text, modData.fr) : text);

/** The list, filtered: the search in any word, or only the marked ones. */
const rows = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  return all.value
    .map((m) => ({ ...m, label: shown(m.text), mark: markOf(profile.value, m.key) }))
    .filter((m) => (!onlyMarked.value || m.mark) && words.every((w) => m.label.toLowerCase().includes(w) || m.key.includes(w)));
});
const groups = computed(() =>
  (["waystone", "tablet"] as const).map((g) => ({ id: g, title: g === "waystone" ? "Waystones" : "Tablets", rows: rows.value.filter((r) => r.group === g) })).filter((g) => g.rows.length),
);

async function save(next: MapCheck) {
  if (!settings.value) return;
  const fresh = { ...settings.value, mapCheck: next };
  settings.value = fresh;
  await saveSettings(fresh);
}

const setMark = (key: string, mark: Mark | undefined) => save(withProfile(check.value, withMark(profile.value, key, mark)));
const pick = (index: number) => save({ ...check.value, active: index });

function addProfile(copy: boolean) {
  const name = t("Profile {n}", { n: check.value.profiles.length + 1 });
  const p = profile.value;
  const fresh = copy
    ? { ...p, name, brick: [...(p.brick ?? [])], danger: [...p.danger], wanted: [...p.wanted] }
    : { name, brick: [], danger: [], wanted: [] };
  save({ ...check.value, profiles: [...check.value.profiles, fresh], active: check.value.profiles.length });
}
function rename(name: string) {
  const trimmed = name.trim();
  if (trimmed) save(withProfile(check.value, { ...profile.value, name: trimmed }));
}
function removeProfile() {
  if (check.value.profiles.length < 2) return;
  const index = Math.min(check.value.active, check.value.profiles.length - 1);
  if (!confirmed("delete")) return;
  save({ ...check.value, profiles: check.value.profiles.filter((_, i) => i !== index), active: 0 });
}
function clearMarks() {
  if (!confirmed("clear")) return;
  save(withProfile(check.value, { ...profile.value, brick: [], danger: [], wanted: [] }));
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="map-check">
    <h2>{{ t("Map check") }}</h2>
    <label class="check">
      <input type="checkbox" :checked="check.enabled" @change="save({ ...check, enabled: !check.enabled })" />
      <span>
        <span class="name">{{ t("Show the map check for waystones and tablets") }}</span>
        <span class="help">{{
          t("With the mod check shortcut, a waystone or tablet opens on its map check: bricks (can't run it) in red, dangerous modifiers in orange, wanted ones in green. Tabs switch to crafting or price. Click a modifier in the overlay, or here, to mark it.")
        }}</span>
      </span>
    </label>

    <template v-if="check.enabled">
      <div class="row">
        <span class="label">{{ t("Profile") }}</span>
        <select :value="Math.min(check.active, check.profiles.length - 1)" @change="pick(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(p, i) in check.profiles" :key="i" :value="i">{{ p.name }}</option>
        </select>
        <input class="rename" :value="profile.name" :title="t('Name of this profile')" @change="rename(($event.target as HTMLInputElement).value)" />
        <button @click="addProfile(false)">{{ t("New") }}</button>
        <button @click="addProfile(true)">{{ t("Copy") }}</button>
        <button :disabled="check.profiles.length < 2" :class="{ armed: armed === 'delete' }" @click="removeProfile">
          {{ armed === "delete" ? t("Click again to delete") : t("Delete") }}
        </button>
      </div>
      <p class="help">{{ t("One profile per build: what's dangerous for one character may be fine for another. The overlay uses the one picked here, and can switch.") }}</p>

      <div class="row">
        <input v-model="search" class="search" type="search" :placeholder="t('Search a modifier…')" />
        <label class="check small"><input v-model="onlyMarked" type="checkbox" /> {{ t("Only marked") }}</label>
        <span class="count">⛔ {{ profile.brick?.length ?? 0 }} · ⚠ {{ profile.danger.length }} · ★ {{ profile.wanted.length }}</span>
        <button :disabled="!markCount(profile)" :class="{ armed: armed === 'clear' }" @click="clearMarks">
          {{ armed === "clear" ? t("Click again to clear") : t("Clear marks") }}
        </button>
      </div>

      <div v-for="g in groups" :key="g.id" class="group">
        <h3>{{ t(g.title) }}</h3>
        <div v-for="r in g.rows" :key="r.key" class="mod" :class="r.mark">
          <span class="marks">
            <button class="brick" :class="{ on: r.mark === 'brick' }" :title="t('Brick: can\'t run it with this build')" @click="setMark(r.key, r.mark === 'brick' ? undefined : 'brick')">⛔</button>
            <button class="danger" :class="{ on: r.mark === 'danger' }" :title="t('Dangerous')" @click="setMark(r.key, r.mark === 'danger' ? undefined : 'danger')">⚠</button>
            <button class="wanted" :class="{ on: r.mark === 'wanted' }" :title="t('Wanted')" @click="setMark(r.key, r.mark === 'wanted' ? undefined : 'wanted')">★</button>
          </span>
          <span class="text">{{ r.label }}</span>
        </div>
      </div>
      <p v-if="!groups.length" class="help">{{ t("No modifier matches.") }}</p>
    </template>
  </section>
</template>

<style scoped>
.map-check { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
h3 { font-size: 0.95rem; color: #c9b27a; margin: 0.6rem 0 0.2rem; }
.check { display: flex; align-items: flex-start; gap: 0.5rem; cursor: pointer; color: #c9c2ad; }
.check input { margin-top: 0.25rem; }
.check.small { align-items: center; }
.check.small input { margin-top: 0; }
.name { display: block; color: #e8e2d0; }
.help { display: block; color: #8a8170; font-size: 0.85em; max-width: 42rem; margin: 0.2rem 0 0.4rem; }
.row { display: flex; align-items: center; gap: 0.5rem; margin: 0.5rem 0 0.2rem; flex-wrap: wrap; }
.label { color: #e8e2d0; }
select, input.rename, input.search {
  background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.4rem; font: inherit;
}
input.rename { width: 9rem; }
input.search { width: 16rem; }
button.armed { color: #ff9a8a; border-color: #b0453a; }
.count { color: #a59e8a; font-size: 0.9em; }
.group { max-width: 46rem; }
.mod { display: flex; align-items: center; gap: 0.5rem; padding: 0.1rem 0.3rem; border-radius: 3px; color: #b8b0e8; }
.mod.brick { color: #ff6b6b; background: rgba(170, 20, 30, 0.3); font-weight: 600; }
.mod.danger { color: #f0a65a; background: rgba(200, 120, 40, 0.12); }
.mod.wanted { color: #8fd6a8; background: rgba(60, 140, 90, 0.1); }
.marks { display: flex; gap: 0.2rem; flex: none; }
.marks button {
  width: 1.7rem; padding: 0; background: #1e1a15; color: #5f584a; border: 1px solid #3a342a; border-radius: 3px; cursor: pointer; font: inherit;
}
/* Emojis keep their colour: the ones not chosen are dimmed. */
.marks button:not(.on) { opacity: 0.35; filter: grayscale(1); }
.marks button:not(.on):hover { opacity: 0.8; filter: none; }
.marks button.brick.on { color: #ff6b6b; border-color: #c0303a; background: rgba(170, 20, 30, 0.3); }
.marks button.danger.on { color: #f0a65a; border-color: #a8692c; }
.marks button.wanted.on { color: #8fd6a8; border-color: #3f7d58; }
</style>
