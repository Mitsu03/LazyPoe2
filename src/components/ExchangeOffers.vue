<script setup lang="ts">
// The sellers of the trade site's exchange: unit price, stock, age, seller and the site's Travel to
// Hideout for the user's login. The currency price view and Advanced Trading show the same.
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import AppIcon from "./AppIcon.vue";
import { t } from "../i18n";
import { formatPrice } from "../prices";
import { age, currencyIcon, currencyName, errorText } from "../item/listing";
import type { Offer } from "../item/market";

defineProps<{
  offers: Offer[];
  /** The name of what is sold, when the search is for several items. */
  itemName?: (id: string) => string;
}>();
const emit = defineEmits<{ layout: []; error: [text: string] }>();

const loggedIn = ref(false);
invoke<boolean>("trade_login_status").then((v) => (loggedIn.value = v), () => {});
const travelled = ref<Record<string, string>>({});

/** Travel to the seller's hideout, as the trade site's button (one click, one request). */
async function travel(o: Offer) {
  if (!loggedIn.value || !o.hideoutToken) {
    emit("error", loggedIn.value
      ? t("This seller can't be visited from here: open the exchange on the trade site.")
      : t("To travel to hideouts from here, add your pathofexile.com login in Options → Price check."));
    emit("layout");
    return;
  }
  travelled.value[o.id] = "…";
  try {
    await invoke("trade_travel", { token: o.hideoutToken });
    travelled.value[o.id] = t("Travelling…");
    await invoke("hide_overlay");
  } catch (e) {
    travelled.value[o.id] = "";
    emit("error", errorText(e));
    emit("layout");
  }
}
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
      <td class="go">
        <span v-if="travelled[o.id]" class="travelled">{{ travelled[o.id] }}</span>
        <button
          v-else
          class="hideout"
          :class="{ off: !loggedIn || !o.hideoutToken }"
          :title="t(loggedIn ? 'Travel to the seller\'s hideout (with your trade-site login)' : 'Travel to the seller\'s hideout: needs your pathofexile.com login (Options → Price check)')"
          @click="travel(o)"
        >
          <AppIcon name="house" style="width:13px;height:13px" />
        </button>
      </td>
    </tr>
  </table>
</template>

<style scoped>
.offers { width: 100%; border-collapse: collapse; font-size: 0.85em; }
td { padding: 0.12rem 0.25rem; border-bottom: 1px solid #241f18; color: #c9c2ad; }
.amount { text-align: right; color: #e8e2d0; font-weight: 600; width: 3.5rem; }
.currency { white-space: nowrap; }
.currency img { width: 1.4em; height: 1.4em; vertical-align: middle; margin-right: 0.25rem; }
.stock, .age { color: #8a8170; white-space: nowrap; }
.seller { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #a59e8a; }
.go { width: 2rem; text-align: right; white-space: nowrap; }
.go button { background: #1e1a15; color: #e8c477; border: 1px solid #3a342a; border-radius: 3px; cursor: pointer; padding: 0.1rem 0.3rem; line-height: 1; }
.go .hideout.off { opacity: 0.45; }
.travelled { color: #2fd6a6; font-size: 0.85em; }
.wanted { color: #e8e2d0; }
</style>
