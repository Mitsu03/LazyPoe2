<script setup lang="ts">
import { computed, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { prices } from "../prices";
import { readCurrency } from "../wealth/reader";
import { comparePoints, emptyArchive, finishPoint, historicalSeries, loadArchive, replaceScan, sameOwner, savePoint, startPoint, type Archive, type Identity, type Point } from "../wealth/history";

const error = ref("");
const busy = ref(false);
const archive = ref<Archive>(emptyArchive());
const damaged = ref(false);
try { archive.value = loadArchive(localStorage); } catch (e) { error.value = String(e); damaged.value = true; }
const newId = () => crypto.randomUUID();
const profile = ref(archive.value.tabs[0]?.owner.profile ?? crypto.randomUUID());
const mode = ref<Identity["mode"]>("trade");
const league = ref(prices.snapshot?.league ?? "Standard");
const owner = computed<Identity>(() => ({ profile: profile.value, league: league.value, mode: mode.value }));
const tabs = computed(() => archive.value.tabs.filter(t => sameOwner(t.owner, owner.value)));
const selected = ref("");
const tabDraft = ref("");
const session = computed(() => [...archive.value.points].reverse().find(p => !p.complete && sameOwner(p.owner, owner.value)));
const points = computed(() => archive.value.points.filter(p => sameOwner(p.owner, owner.value)));
const last = computed(() => points.value[points.value.length - 1]);
const completed = computed(() => points.value.filter(p => p.complete));
const subtotal = (p: Point) => p.scans.reduce((sum, s) => sum + s.knownSubtotal, 0);
const chart = computed(() => {
  const list = historicalSeries(archive.value, owner.value);
  const max = Math.max(1, ...list.map(p => p.value));
  const first = list[0]?.at ?? 0, end = list[list.length-1]?.at ?? first;
  return list.map(p => `${20 + (p.at-first) * 560 / Math.max(1, end-first)},${180 - p.value / max * 160}`).join(" ");
});
const comparison = computed(() => completed.value.length >= 2 ? comparePoints(completed.value[completed.value.length - 2]!, completed.value[completed.value.length - 1]!) : null);
const profiles = computed(() => [...new Set([profile.value, ...archive.value.tabs.map(t => t.owner.profile)])]);
const tabName = (id: string) => archive.value.tabs.find(t => t.id === id)?.name ?? id;
const date = (n: number) => new Date(n).toLocaleString();
function persist(next: Archive) {
  if (damaged.value) throw new Error("Export the damaged archive, then explicitly delete all Wealth data before saving.");
  localStorage.setItem("lazypoe2-wealth-v1", JSON.stringify(next));
  archive.value = next;
}
function run(action: () => void) { error.value = ""; try { action(); } catch (e) { error.value = String(e); } }
function addTab() {
  const name = tabDraft.value;
  if (!name?.trim()) return;
  run(() => {
    const id = crypto.randomUUID();
    persist({ ...archive.value, tabs: [...archive.value.tabs, { id, name: name.trim(), owner: { ...owner.value } }] });
    selected.value = id;
    tabDraft.value = "";
  });
}
function begin() {
  run(() => {
    if (!tabs.value.length) throw new Error("Declare at least one Currency tab first.");
    persist(savePoint(archive.value, startPoint(owner.value, tabs.value.map(t => t.id), prices.snapshot)));
    selected.value = tabs.value[0]!.id;
  });
}
async function scan() {
  if (busy.value) return;
  busy.value = true; error.value = "";
  const point = session.value;
  const tab = selected.value;
  try {
    if (!point || !point.expected.includes(tab)) throw new Error("Select the declared tab that is visible in game.");
    // This invocation is only reached from the explicit button handler. No watcher or retry.
    const image = await invoke<{ width: number; height: number; data: number[] }>("wealth_capture");
    const rows = readCurrency({ width: image.width, height: image.height, data: new Uint8Array(image.data) });
    persist(savePoint(archive.value, replaceScan(point, tab, rows)));
  } catch (e) { error.value = String(e); }
  finally { busy.value = false; }
}
function finish() { run(() => { if (session.value) persist(savePoint(archive.value, finishPoint(session.value))); }); }
function exportArchive() {
  const url = URL.createObjectURL(new Blob([damaged.value ? localStorage.getItem("lazypoe2-wealth-v1") ?? "" : JSON.stringify(archive.value, null, 2)], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = "lazypoe2-wealth.json"; link.click(); URL.revokeObjectURL(url);
}
function erase(all: boolean) {
  if (!confirm(all ? "Delete all local Wealth data? This cannot be undone." : "Delete all Wealth data for this profile in every league and mode?")) return;
  run(() => { if (all) damaged.value = false; persist(all ? emptyArchive() : { ...archive.value, tabs: archive.value.tabs.filter(t => t.owner.profile !== profile.value), points: archive.value.points.filter(p => p.owner.profile !== profile.value) }); });
}
</script>

<template>
  <section class="wealth" :aria-busy="busy">
    <h1>Wealth · visible Currency</h1>
    <p>Manual, local screen reading. Open Currency behind this window, keep the game unobstructed and move the pointer away from counters. Each Scan button press reads one image. Images are discarded, never saved or uploaded.</p>
    <p>Known subtotal only, never an exact stash value. Unreadable, empty-looking and unmapped slots stay unknown. Default UI scale and full 1080p/1440p clients only; other layouts are rejected.</p>
    <fieldset :disabled="busy">
      <legend>Separate inventory context</legend>
      <label>Profile ID <select v-model="profile"><option v-for="id in profiles" :key="id">{{ id }}</option></select></label>
      <button @click="profile = newId()">New profile</button>
      <label>League <input v-model="league" /></label>
      <label>Mode <select v-model="mode"><option>trade</option><option>SSF</option><option>hardcore trade</option><option>hardcore SSF</option></select></label>
      <p>Declare each physical tab separately. Names do not identify tabs automatically. In SSF, prices are market references only.</p>
      <label>New Currency tab name <input v-model="tabDraft" maxlength="80" :disabled="!!session" /></label>
      <button @click="addTab" :disabled="!!session || !tabDraft.trim()">Declare Currency tab</button>
      <button @click="begin" :disabled="!!session || !tabs.length">Begin survey (all declared tabs)</button>
      <template v-if="session">
        <p>Provisional survey: {{ session.scans.length }} / {{ session.expected.length }} tabs read.</p>
        <label>Visible tab <select v-model="selected"><option value="" disabled>Select the tab visible in game</option><option v-for="id in session.expected" :key="id" :value="id">{{ tabName(id) }}</option></select></label>
        <button @click="scan" :disabled="!selected">{{ busy ? 'Reading…' : 'Scan visible Currency once' }}</button>
        <button @click="finish" :disabled="session.scans.length !== session.expected.length">Finish survey</button>
      </template>
    </fieldset>
    <p>Rescanning replaces that tab. Tabs are read at different times: transfers can be counted twice. Reread the affected tabs; physical deduplication cannot be guaranteed.</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <template v-if="last">
      <h2>Last survey · {{ last.complete ? 'Finished' : 'Provisional' }}</h2>
      <p>{{ date(last.at) }} · Known subtotal {{ subtotal(last).toLocaleString() }} exalted (approximate counters use their lower bound).</p>
      <p>Prices: {{ last.source }} · {{ last.quote?.league ?? 'unavailable' }} · {{ last.quote ? date(last.quote.fetchedAt) : 'no matching league quote' }}. {{ !last.quote || Date.now()-last.quote.fetchedAt > 3600000 ? 'Missing or stale prices.' : '' }}</p>
      <details v-for="scan in last.scans" :key="scan.tabId">
        <summary>{{ tabName(scan.tabId) }} · {{ date(scan.at) }} · {{ scan.priced }}/{{ scan.slots.length }} priced counters · {{ scan.unknown }} unknown/unpriced</summary>
        <div class="scroll"><table><thead><tr><th>Slot / item</th><th>Quantity</th><th>Exalted per item</th></tr></thead><tbody>
          <tr v-for="s in scan.slots" :key="s.slot"><td>{{ s.slot }} · {{ s.name ?? 'Unmapped' }}</td><td>{{ s.count.kind === 'exact' ? s.count.value : s.count.kind === 'approximate' ? `Approximately ${s.count.lower}–<${s.count.upperExclusive}` : 'Unknown' }}</td><td>{{ s.unitPrice ?? 'Missing price' }}</td></tr>
        </tbody></table></div>
      </details>
    </template>
    <h2>Historical known subtotal · exalted</h2>
    <p>Finished surveys only. Each point uses its archived prices and conversion rate. Changing coverage makes totals less comparable.</p>
    <svg v-if="completed.length" viewBox="0 0 600 210" role="img" aria-label="Known subtotal at archived prices. Exact dates and values are in the following table."><path d="M20 10V180H590" fill="none" stroke="currentColor"/><polyline :points="chart" fill="none" class="trend-line" stroke-width="3"/></svg>
    <p v-if="comparison">Comparable exact counters: {{ comparison.comparable }}. Quantity effect at previous prices: {{ comparison.quantities.toFixed(2) }} ex; price effect at latest quantities: {{ comparison.prices.toFixed(2) }} ex. {{ comparison.coverageChanged ? 'Coverage changed.' : 'Comparable coverage unchanged.' }} These differences do not establish farming profit.</p>
    <div class="scroll"><table><caption>Local history, newest last (maximum 200 surveys)</caption><thead><tr><th>Date</th><th>Status</th><th>Known subtotal (ex)</th><th>Coverage</th></tr></thead><tbody><tr v-for="point in points" :key="point.id"><td>{{ date(point.at) }}</td><td>{{ point.complete ? 'Finished' : 'Provisional' }}</td><td>{{ subtotal(point) }}</td><td>{{ point.scans.reduce((n,s) => n+s.priced,0) }} priced counters</td></tr></tbody></table></div>
    <p>Stored locally in this app only. No cloud sync or telemetry. Retention: last 200 surveys across contexts. Export explicitly before deleting or clearing app data.</p>
    <button @click="exportArchive">Export local JSON</button> <button @click="erase(false)" :disabled="busy">Delete profile data…</button> <button @click="erase(true)" :disabled="busy">Delete all Wealth data…</button>
  </section>
</template>

<style scoped>
.wealth { max-width: 100%; color: #e8e2d0; line-height: 1.5; }
fieldset { display:flex; flex-wrap:wrap; gap:.7rem; border:1px solid #3a342a; border-radius:4px; padding:.75rem; background:#1e1a15; min-width:0; }
label { display:flex; flex-direction:column; max-width:100%; } select,input { max-width:100%; min-width:0; }
button { background:#3a342a; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.4rem .7rem; cursor:pointer; font:inherit; }
button:hover:not(:disabled) { border-color:#8a7c60; }
button:disabled { cursor:default; opacity:.6; }
input,select { box-sizing:border-box; background:#14110e; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.35rem .5rem; font:inherit; }
button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible { outline:2px solid #d8b36a; outline-offset:3px; }
h1,h2,legend { color:#d8b36a; } h1 { font-size:1.5rem; } h2 { font-size:1.15rem; margin-top:1.4rem; }
caption { text-align:left; color:#a59d8a; padding:.5rem 0; }
thead { background:#1e1a15; } th { color:#d8b36a; }
.trend-line { stroke:#d8b36a; }
svg { background:#1e1a15; border:1px solid #3a342a; border-radius:4px; box-sizing:border-box; }
@media(max-width:600px) { fieldset label { flex:1 1 100%; } fieldset button { flex:1 1 auto; } th,td { font-size:.9rem; } }
fieldset p { flex-basis:100%; } .scroll { overflow-x:auto; } table { width:100%; border-collapse:collapse; }
th,td { text-align:left; padding:.4rem; border-bottom:1px solid #3a342a; overflow-wrap:anywhere; }
svg { width:100%; max-height:260px; } .error { color:#ff8a7e; } summary { cursor:pointer; padding:.5rem 0; }
</style>
