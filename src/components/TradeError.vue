<script setup lang="ts">
// Why the trade site gave no price. When it asks to wait, the seconds left are counted down; at the
// end it only says so: the user searches again, nothing is sent by itself.
import { computed } from "vue";
import { t } from "../i18n";
import { waitEnd } from "../item/listing";
import { useClock } from "../clock";

/** From errorText(). Key it by its text: a new wait starts a new countdown. */
const props = defineProps<{ error: string }>();
const end = waitEnd(props.error);
const now = useClock(1000, (time) => end === undefined || time >= end);
const left = computed(() => (end === undefined ? 0 : Math.max(0, Math.ceil((end - now.value) / 1000))));
const text = computed(() => {
  if (!left.value) return t("The wait asked by the trade site is over: you can search again.");
  if (left.value < 60) return t("The trade site limits searches: try again in {secs} s.", { secs: left.value });
  return t("The trade site limits searches: try again in {min} min {secs} s.", { min: Math.floor(left.value / 60), secs: left.value % 60 });
});
</script>

<template>
  <p v-if="end === undefined" class="error note-bad" role="alert">{{ error }}</p>
  <p v-else class="error note-bad" role="timer">{{ text }}</p>
</template>
