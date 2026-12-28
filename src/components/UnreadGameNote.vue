<script setup lang="ts">
// What a Russian, Korean or Chinese game can't be read for yet: Windows OCR runs in a Latin language, and the text
// /played is looked for in English.
import { language, t } from "../i18n";
</script>

<template>
  <p v-if="language === 'ru'" class="help">
    {{ t("With the game in Russian, LazyPoe2 can't read the texts on screen yet (Well of Souls, Runeshape tome), nor the time given by /played. The Currency tab's counters don't depend on the language.") }}
  </p>
  <p v-else-if="language === 'ko'" class="help">
    {{ t("With the game in Korean, LazyPoe2 can't read the texts on screen yet (Well of Souls, Runeshape tome), nor the time given by /played. The Currency tab's counters don't depend on the language.") }}
  </p>
  <p v-else-if="language === 'zh-Hant'" class="help">
    {{ t("With the game in Traditional Chinese, LazyPoe2 can't read the texts on screen yet (Well of Souls, Runeshape tome), nor the time given by /played. The Currency tab's counters don't depend on the language.") }}
  </p>
</template>
