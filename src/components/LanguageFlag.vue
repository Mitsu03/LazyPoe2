<script setup lang="ts">
// The flag standing for a language of the interface.
import type { Language } from "../i18n";
defineProps<{ code: Language }>();
</script>
<template>
  <svg aria-hidden="true" viewBox="0 0 30 20">
    <template v-if="code === 'fr'"><path fill="#fff" d="M0 0h30v20H0z"/><path fill="#2449a4" d="M0 0h10v20H0z"/><path fill="#da2938" d="M20 0h10v20H20z"/></template>
    <template v-else-if="code === 'es'"><path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/></template>
    <template v-else-if="code === 'ru'"><path fill="#fff" d="M0 0h30v7H0z"/><path fill="#0039a6" d="M0 6.67h30v6.67H0z"/><path fill="#d52b1e" d="M0 13.33h30V20H0z"/></template>
    <template v-else-if="code === 'ko'">
      <path fill="#fff" d="M0 0h30v20H0z"/>
      <g transform="rotate(33.69 15 10)"><path fill="#cd2e3a" d="M10 10a5 5 0 0 1 10 0z"/><path fill="#0047a0" d="M10 10a5 5 0 0 0 10 0z"/><circle fill="#cd2e3a" cx="12.5" cy="10" r="2.5"/><circle fill="#0047a0" cx="17.5" cy="10" r="2.5"/></g>
      <g stroke="#000" stroke-width=".85">
        <path transform="translate(6.68 4.45) rotate(-56.31)" d="M-2.5-1.25h5M-2.5 0h5M-2.5 1.25h5"/>
        <path transform="translate(23.32 15.55) rotate(-56.31)" d="M-2.5-1.25h2.3M.2-1.25h2.3M-2.5 0h2.3M.2 0h2.3M-2.5 1.25h2.3M.2 1.25h2.3"/>
        <path transform="translate(23.32 4.45) rotate(56.31)" d="M-2.5-1.25h2.3M.2-1.25h2.3M-2.5 0h5M-2.5 1.25h2.3M.2 1.25h2.3"/>
        <path transform="translate(6.68 15.55) rotate(56.31)" d="M-2.5-1.25h5M-2.5 0h2.3M.2 0h2.3M-2.5 1.25h5"/>
      </g>
    </template>
    <!-- A script, not a country: the character for "traditional". -->
    <template v-else-if="code === 'zh-Hant'"><path fill="#1f6b5a" d="M0 0h30v20H0z"/><text x="15" y="15.6" text-anchor="middle" fill="#fff" font-size="15.5" font-weight="700" font-family="Microsoft JhengHei UI, Microsoft JhengHei">繁</text></template>
    <template v-else><path fill="#fff" d="M0 0h30v20H0z"/><path stroke="#b22234" stroke-width="1.54" d="M0 .77h30M0 3.85h30M0 6.92h30M0 10h30M0 13.08h30M0 16.15h30M0 19.23h30"/><path fill="#3c3b6e" d="M0 0h13v10.77H0z"/><path fill="#fff" d="m2 2 .4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM6 2l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM10 2l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM4 6l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM8 6l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1z"/></template>
  </svg>
</template>
<style scoped>
svg { display: block; width: 24px; height: 16px; border-radius: 2px; }
</style>
