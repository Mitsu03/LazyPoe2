<script setup lang="ts">
// Said with the prices when the trade site no longer knows the saved login, with a button to try that
// same login again: the user's click, one search. While it isn't sure, one quiet line.
import { t } from "../i18n";
import { loginAgain, loginDoubted, loginStopped, watchTravel } from "../travel";
import { LOGIN_CHANGED, LOGIN_DOUBT, LOGIN_STOPPED } from "../travel-info";

defineProps<{ busy: boolean }>();
/** The login goes with the next search: search again. */
const emit = defineEmits<{ again: [] }>();
watchTravel();
const again = () => loginAgain().then(() => emit("again")).catch(() => {});
</script>

<template>
  <div v-if="loginStopped()" class="login-note" role="status">
    <p>{{ t(LOGIN_STOPPED) }} {{ t(LOGIN_CHANGED) }}</p>
    <button type="button" class="login-again" :disabled="busy" :title="t('Sends this search again with the login already saved, without pasting it. One search; it counts towards the site\'s limit.')" @click="again">{{ t("Search again with my saved login") }}</button>
  </div>
  <p v-else-if="loginDoubted()" class="login-note doubt">{{ t(LOGIN_DOUBT) }}</p>
</template>

<style scoped>
.login-note { margin: 0; padding: 0 0.9em; color: var(--warn); font-size: calc(var(--u) * 0.87); line-height: 1.25; }
.login-note p { margin: 0 0 0.35em; }
.login-note.doubt { color: var(--text2); }
.login-again { padding-block: 0.15em; }
</style>
