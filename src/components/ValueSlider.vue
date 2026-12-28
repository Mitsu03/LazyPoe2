<script setup lang="ts">
// The lowest value searched, as a slider: the price check's and Advanced Trading's. Moving it only
// changes the value beside it: nothing is searched.
import { computed } from "vue";
import { sliderBounds, sliderFill, type Adjustable } from "../item/value-slider";
import { t } from "../i18n";

const props = defineProps<{ of: Adjustable; min?: number }>();
const emit = defineEmits<{ change: [min: number] }>();
const bounds = computed(() => sliderBounds(props.of, props.min));
</script>

<template>
  <input
    class="slider"
    type="range"
    :min="bounds[0]"
    :max="bounds[1]"
    :step="of.step"
    :value="min ?? of.value"
    :style="{ '--fill': sliderFill(of, min) }"
    :title="t('Lowest value searched')"
    :aria-label="t('Lowest value searched')"
    @input="emit('change', Number(($event.target as HTMLInputElement).value))"
  />
</template>

<style scoped>
.slider { --bar: var(--price-bars); display: block; box-sizing: border-box; width: calc(100% - 1.75em); height: calc(var(--u) * 0.85); margin: 0 0 0.1em 1.75em; }
</style>
