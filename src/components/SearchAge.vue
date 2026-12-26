<script setup lang="ts">
// How old the listings shown are, and the button that asks the trade site for them again. The same
// search asked again within two minutes isn't sent (trade_cache.rs): said here.
import { computed } from "vue";
import { t } from "../i18n";
import { elapsed } from "../item/listing";
import { useClock } from "../clock";

const props = defineProps<{
  /** When the trade site answered. */
  at: number;
  /** Shown again without being sent. */
  reused: boolean;
  busy: boolean;
  /** The search changed since: it has to be searched, not refreshed. */
  stale: boolean;
}>();
const emit = defineEmits<{ refresh: [] }>();
const now = useClock(5000);
const age = computed(() => elapsed(Math.max(now.value, Date.now()) - props.at));
</script>

<template>
  <p class="search-age">
    <span>{{ reused ? t("Same search as {age} ago: result reused, nothing sent.", { age }) : t("Searched {age} ago.", { age }) }}</span>
    <button v-if="!stale" type="button" class="search-refresh" :disabled="busy" :title="t('Sends this search to the trade site again, for the current offers. It counts towards the site\'s limit.')" @click="emit('refresh')">
      {{ t("Refresh") }}
    </button>
  </p>
</template>

<style scoped>
.search-age { display: flex; align-items: center; gap: 0.6em; margin: 0; color: var(--text2); font-size: calc(var(--u) * 0.9); line-height: 1.2; }
.search-age > span { flex: 0 1 auto; min-width: 0; }
.search-refresh { flex: none; padding-block: 0.15em; }
</style>
