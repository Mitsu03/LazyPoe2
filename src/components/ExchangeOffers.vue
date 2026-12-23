<script setup lang="ts">
// The sellers of the trade site's exchange: unit price, stock, age, seller and, once the user turned it
// on, the site's Travel to Hideout. The currency price view and Advanced Trading show the same.
import TravelButton from "./TravelButton.vue";
import TravelInfo from "./TravelInfo.vue";
import { t } from "../i18n";
import { formatPrice } from "../prices";
import { age, currencyIcon, currencyName } from "../item/listing";
import type { Offer } from "../item/market";
import { travelState, watchTravel } from "../travel";

defineProps<{
  offers: Offer[];
  /** The name of what is sold, when the search is for several items. */
  itemName?: (id: string) => string;
}>();
const emit = defineEmits<{ layout: []; error: [text: string] }>();
watchTravel();
</script>

<template>
  <table class="offers">
    <tr v-for="o in offers" :key="o.id">
      <td class="amount" :title="t('{pay} {currency} for {get}', { pay: o.pay, currency: currencyName(o.currency), get: o.get })">
        {{ formatPrice(o.price) }}
      </td>
      <td class="currency"><img v-if="currencyIcon(o.currency)" :src="currencyIcon(o.currency)" alt="" />{{ currencyName(o.currency) }}</td>
      <td v-if="itemName" class="wanted">{{ itemName(o.item) }}</td>
      <td class="stock" :title="t('In stock')">×{{ o.stock.toLocaleString() }}</td>
      <td class="age">{{ age(o.indexed) }}</td>
      <td class="seller" :title="o.seller">{{ o.seller }}</td>
      <td v-if="travelState.on" class="go"><TravelButton :ticket="o.hideoutToken" @layout="emit('layout')" @error="(text) => emit('error', text)" /></td>
    </tr>
  </table>
  <!-- Its risk and its explanation, wherever the button is. -->
  <template v-if="travelState.on">
    <p class="note-bad risk">⚠ {{ t("The house button travels to the seller's hideout: at your own risk.") }}</p>
    <TravelInfo @layout="emit('layout')" />
  </template>
</template>

<style scoped>
.offers { width: 100%; border-collapse: separate; border-spacing: 0 0.15em; font-size: calc(var(--u) * 0.93); }
td { padding: 0.2em 0.35em; background: var(--pane); color: var(--text2); }
tr > td:first-child { border-radius: 5px 0 0 5px; }
tr > td:last-child { border-radius: 0 5px 5px 0; }
.amount { text-align: right; color: var(--text); font-weight: 800; width: 3.5em; }
.currency { white-space: nowrap; }
.currency img { width: 1.4em; height: 1.4em; vertical-align: -0.32em; margin-right: 0.25em; }
.stock, .age { color: var(--muted); white-space: nowrap; }
.seller { max-width: 9em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wanted { color: var(--text); }
.go { width: 2em; text-align: right; white-space: nowrap; }
.risk { margin: 0.1em 0 0; font-size: calc(var(--u) * 0.9); }
</style>
