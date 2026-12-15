// Renders a LazyPoe2 view for a screenshot, with a fake Tauri backend.
// URL: /scripts/screenshots/index.html?view=overlay|main&item=<fixture>&lang=en|fr&pick=exalted,chaos&options=1
// Captured by scripts/screenshots.ps1.

import { createApp, nextTick } from "vue";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import App from "../../src/App.vue";

const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "overlay";
const fixtures = import.meta.glob("../../src/item/fixtures/*.txt", { query: "?raw", import: "default", eager: true });
const itemText = fixtures[`../../src/item/fixtures/${params.get("item") ?? "rare-crossbow"}.txt`] as string;

const settings = {
  shortcuts: {
    modCheck: { code: "KeyV", vk: 0x56, modifiers: ["Alt"], label: "Alt + V" },
    modCheckSticky: { code: "KeyB", vk: 0x42, modifiers: ["Alt"], label: "Alt + B" },
    keepOpen: { code: "ShiftLeft", vk: 0x10, modifiers: [], label: "Shift" },
    closeOverlay: { code: "Escape", vk: 0x1b, modifiers: [], label: "Escape" },
    showWindow: { code: "", vk: 0, modifiers: [], label: "Not set" },
  },
  hotCorner: { enabled: true, corner: "topLeft", delayMs: 450, inGame: false },
  overlay: { scale: 1, position: null, opacity: 0.96, hiddenSections: [] },
  language: params.get("lang") ?? "en",
  showChances: true,
  textColors: { currentMods: "#8888ff", possibleMods: "#c9c2ad", canRoll: "#7bc67b", destructive: "#e05a4f" },
  defaultCurrencies: (params.get("pick") ?? "").split(",").filter(Boolean),
  checkUpdates: true,
  lastUpdateCheck: Math.floor(Date.now() / 1000),
  supporter: null,
};

// The overlay view loads with ?view=overlay, like the real overlay window.
if (view === "overlay" && !location.search.includes("view=overlay")) history.replaceState(null, "", `?view=overlay&${location.search.slice(1)}`);
mockWindows(view === "overlay" ? "overlay" : "main");
mockIPC(
  (cmd) => {
    switch (cmd) {
      case "get_settings":
        return settings;
      case "overlay_max_height":
        return 4000;
      case "take_pending_crash":
        return params.get("crash") ? "called `Option::unwrap()` on a `None` value (src\\overlay.rs:120:42)" : null;
      case "supporter_status":
        return false;
      case "plugin:app|version":
        return "0.1.0";
      case "plugin:autostart|is_enabled":
        return true;
      default:
        return null;
    }
  },
  { shouldMockEvents: true },
);

document.documentElement.classList.add("screenshot", view);
createApp(App).mount("#app");

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await wait(400);
  if (params.get("options")) {
    (document.querySelector(".gear") as HTMLElement | null)?.click();
  } else {
    await emit("item-copy", { status: "copied", text: itemText });
    await wait(200);
    if (view === "overlay") (document.querySelector(".currency-toggle") as HTMLElement | null)?.click();
  }
  await nextTick();
  await wait(300);
  document.title = "ready";
})();
