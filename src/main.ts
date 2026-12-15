import { createApp } from "vue";
import { invoke } from "@tauri-apps/api/core";
import App from "./App.vue";

/** An unexpected error in this window: logged and shown in the main window (crash.rs). */
function reportCrash(error: unknown) {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const details = error instanceof Error ? (error.stack ?? "") : "";
  invoke("report_crash", { message, details }).catch(() => {});
}

const app = createApp(App);
app.config.errorHandler = (error) => {
  console.error(error);
  reportCrash(error);
};
window.addEventListener("error", (event) => reportCrash(event.error ?? event.message));
// A failed promise is often expected (no network…): only logged.
window.addEventListener("unhandledrejection", (event) => {
  invoke("log_message", { message: `Unhandled: ${String(event.reason)}` }).catch(() => {});
});
app.mount("#app");
