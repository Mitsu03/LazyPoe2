<script setup lang="ts">
// Said with the prices when the saved trade-site login no longer works: nothing else is asked.
import { t } from "../i18n";
import { loginStopped, watchTravel } from "../travel";
import { LOGIN_STOPPED } from "../travel-info";

watchTravel();
</script>

<template>
  <p v-if="loginStopped()" class="login-note" role="status">{{ t(LOGIN_STOPPED) }}</p>
</template>

<style scoped>
.login-note { margin: 0; padding: 0 0.9em; color: var(--warn); font-size: calc(var(--u) * 0.87); line-height: 1.25; }
</style>
