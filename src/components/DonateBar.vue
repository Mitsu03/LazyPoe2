<script setup lang="ts">
// "Support LazyPoe2" bar, fixed at the bottom of the main window; hidden for donors.
import { ref } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DONATE_URL } from "../links";
import { t } from "../i18n";

defineEmits<{ enterCode: [] }>();

const open = ref(false);
</script>

<template>
  <footer class="donate-bar">
    <div v-if="open" class="more-support">
      <div class="text">
        <h3><span class="heart">♥</span> {{ t("Support LazyPoe2") }}</h3>
        <p>
          {{ t("LazyPoe2 is free. If it helps you, a small donation of any amount keeps it going, and removes this bar for good:") }}
        </p>
        <ol>
          <li>{{ t("Donate with PayPal (any amount).") }}</li>
          <li>{{ t("You'll receive a personal code by e-mail, at the address of your PayPal account.") }}</li>
          <li>{{ t('Click "I have a code" and enter that e-mail and the code.') }}</li>
        </ol>
        <p>{{ t("Thank you!") }} <span class="heart">♥</span></p>
      </div>
      <div class="buttons">
        <button class="primary" @click="openUrl(DONATE_URL)"><span class="heart white">♥</span> {{ t("Donate") }}</button>
        <button @click="open = false; $emit('enterCode')">{{ t("I have a code") }}</button>
        <button @click="open = false">{{ t("Close") }}</button>
      </div>
    </div>
    <button class="support" @click="open = !open">
      <svg viewBox="0 0 24 24" class="heart-icon" aria-hidden="true">
        <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 4.5 6.7 4.5c2.2 0 3.6 1.2 5.3 3.1 1.7-1.9 3.1-3.1 5.3-3.1 3.8 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21Z" />
      </svg>
      {{ t("Support LazyPoe2") }}
    </button>
  </footer>
</template>

<style scoped>
/* In a small window the text scrolls: the buttons, and the notice under the bar, stay visible. */
.donate-bar { display: flex; flex-direction: column; flex: 0 1 auto; min-height: 0; background: var(--pane-solid); border-radius: 5px; }
.support { flex: none; display: flex; align-items: center; gap: 0.6em; width: 100%; padding: 0.55em 1em; background: transparent; border-radius: 5px; text-align: left; }
.support:focus-visible { outline-offset: -2px; }
.heart-icon { width: 1.25em; height: 1.25em; fill: var(--heart); flex: none; }
.more-support { display: flex; flex-direction: column; min-height: 0; padding: 0.8em 1em; border-bottom: 3px solid var(--lead-solid); color: var(--text2); }
.text { min-height: 0; overflow-y: auto; }
h3 { margin: 0 0 0.4em; }
p, ol { margin: 0 0 0.4em; }
ol { padding-left: 1.4em; }
.heart { color: var(--heart); }
.heart.white { color: inherit; }
.buttons { flex: none; display: flex; flex-wrap: wrap; gap: 0.4em; margin-top: 0.5em; }
.buttons button { flex: 1; padding: 0.45em 0.7em; }
</style>
