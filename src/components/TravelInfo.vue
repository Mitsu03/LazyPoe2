<script setup lang="ts">
// "More information about this", under the warning of Travel to hideout and under the offers that
// have its button: what GGG writes, word for word, apart from what we deduce. Texts: travel-info.ts.
import { nextTick, ref } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import { language, t } from "../i18n";
import { API_REFERENCE_URL, HOW, LOGIN_FACTS, MEANING, NAMED, SAFEST, SOURCES } from "../travel-info";

const emit = defineEmits<{ layout: [] }>();
const open = ref(false);
function toggle() {
  open.value = !open.value;
  nextTick(() => emit("layout"));
}
</script>

<template>
  <div class="travel-info">
    <button type="button" class="more" :aria-expanded="open" @click="toggle">
      <span class="arrow">{{ open ? "▾" : "▸" }}</span> {{ t("More information about this") }}
    </button>
    <div v-if="open" class="content">
      <h4>{{ t("Does GGG name this button?") }}</h4>
      <p>{{ t(NAMED) }}</p>

      <h4>{{ t("What GGG's rules say (exact quotes)") }}</h4>
      <div v-for="source in SOURCES" :key="source.url" class="source">
        <button type="button" class="link" :title="source.url" @click="openUrl(source.url)">{{ t(source.title) }} <AppIcon name="external-link" /></button>
        <blockquote v-for="quote in source.quotes" :key="quote">
          <p class="quote" lang="en">“{{ quote }}”</p>
          <p v-if="language !== 'en'" class="translation">{{ t("Our translation:") }} {{ t(quote) }}</p>
        </blockquote>
      </div>

      <h4>{{ t("How the button works") }}</h4>
      <ul>
        <li v-for="text in HOW" :key="text">{{ t(text) }}</li>
      </ul>
      <button type="button" class="link" :title="API_REFERENCE_URL" @click="openUrl(API_REFERENCE_URL)">{{ t("GGG's list of documented APIs") }} <AppIcon name="external-link" /></button>

      <h4>{{ t("What this means (our reading, not GGG's words)") }}</h4>
      <ul>
        <li v-for="text in MEANING" :key="text">{{ t(text) }}</li>
      </ul>

      <h4>{{ t("The safest choice") }}</h4>
      <p>{{ t(SAFEST) }}</p>

      <h4>{{ t("What LazyPoe2 does with your login") }}</h4>
      <ul>
        <li v-for="text in LOGIN_FACTS" :key="text">{{ t(text) }}</li>
      </ul>
      <p class="read">{{ t("Official pages read on 23 December 2026: they may have changed since.") }}</p>
    </div>
  </div>
</template>

<style scoped>
.travel-info { margin: 0.4rem 0; }
.more {
  background: none; border: none; padding: 0.1rem 0; color: #e8c477; cursor: pointer; text-align: left;
  font: inherit; font-size: 0.8em; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
}
.more:hover { text-decoration: underline; }
.arrow { display: inline-block; width: 1em; }
.content { margin-top: 0.3rem; border: 1px solid #3a342a; border-radius: 4px; background: #17140f; color: #c9c2ad; padding: 0.4rem 0.7rem 0.5rem; font-size: 0.88em; line-height: 1.4; }
h4 { margin: 0.7rem 0 0.2rem; color: #e8e2d0; font-size: 1em; }
h4:first-child { margin-top: 0; }
p { margin: 0.2rem 0; }
ul { margin: 0.2rem 0; padding-left: 1.2rem; }
li { margin: 0.15rem 0; }
.source { margin: 0.35rem 0 0.5rem; }
.link { background: none; border: none; padding: 0; color: #2fd6a6; text-decoration: underline; cursor: pointer; font: inherit; text-align: left; }
blockquote { margin: 0.25rem 0 0.25rem 0.2rem; padding-left: 0.6rem; border-left: 2px solid #6b5a2e; }
.quote { color: #e8e2d0; font-style: italic; }
.translation, .read { color: #a59e8a; }
</style>
