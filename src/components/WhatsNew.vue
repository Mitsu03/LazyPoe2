<script setup lang="ts">
// "What's new": once, the first time an updated version starts. The main window opens for it.
import { onMounted, ref } from "vue";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getSettings, saveSettings } from "../settings";
import { unseenNotes, type ReleaseNotes, type Text } from "../whats-new";
import { language, t } from "../i18n";

const notes = ref<ReleaseNotes[]>([]);
let version = "";

const say = (text: Text) => (language.value === "fr" ? text.fr : text.en);

/** Remembers this version as seen (from the settings saved now: the user may have changed some). */
async function markSeen() {
  const settings = await getSettings();
  if (settings.lastSeenVersion !== version) await saveSettings({ ...settings, lastSeenVersion: version });
}

async function close() {
  notes.value = [];
  await markSeen();
}

onMounted(async () => {
  try {
    version = await getVersion();
    const settings = await getSettings();
    if (settings.lastSeenVersion === version) return;
    const unseen = unseenNotes(settings.lastSeenVersion, version);
    if (!unseen.length) {
      await markSeen();
      return;
    }
    notes.value = unseen;
    const window = getCurrentWindow();
    await window.unminimize();
    await window.show();
    await window.setFocus();
  } catch {
    // Never in the way: without it, the app works as before.
  }
});
</script>

<template>
  <div v-if="notes.length" class="backdrop" @click.self="close">
    <div class="dialog" role="dialog">
      <article v-for="n in notes" :key="n.version">
        <p class="kind" :class="n.kind">
          {{ n.kind === "features" ? t("New features") : t("Bug fixes") }} · {{ n.version }}
        </p>
        <h2>{{ say(n.title) }}</h2>
        <p v-if="n.intro" class="intro">{{ say(n.intro) }}</p>
        <section v-for="(s, i) in n.sections" :key="i">
          <h3 v-if="s.heading">{{ say(s.heading) }}</h3>
          <ul>
            <li v-for="(item, j) in s.items" :key="j">{{ say(item) }}</li>
          </ul>
        </section>
      </article>
      <div class="buttons">
        <button class="accent" @click="close">{{ t("Got it") }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 890;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
}
.dialog {
  width: min(38em, calc(100vw - 2em));
  max-height: calc(100vh - 3em);
  overflow: auto;
  background: #1b1713;
  border: 1px solid #2fd6a6;
  border-radius: 6px;
  padding: 1em 1.3em;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.7);
}
article + article { margin-top: 1.2em; padding-top: 1em; border-top: 1px solid #3a342a; }
.kind { margin: 0; font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.06em; }
.kind.features { color: #2fd6a6; }
.kind.fixes { color: #e0b44f; }
h2 { margin: 0.2em 0 0.4em; font-size: 1.3em; color: #e8c77a; }
h3 { margin: 0.9em 0 0.3em; font-size: 0.95em; color: #e8e2d0; }
.intro { margin: 0 0 0.3em; color: #e8e2d0; }
ul { margin: 0; padding-left: 1.2em; }
li { margin: 0.25em 0; color: #c9c2ad; line-height: 1.4; }
.buttons { display: flex; justify-content: flex-end; margin-top: 1em; }
button {
  background: #10302a;
  color: #2fd6a6;
  border: 1px solid #2fd6a6;
  border-radius: 4px;
  padding: 0.35em 1.2em;
  font: inherit;
  cursor: pointer;
}
button:hover { background: #154038; }
</style>
