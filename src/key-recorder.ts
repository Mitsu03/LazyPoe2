// Recording a shortcut: the next key or mouse button pressed in the window. One at a time, whichever
// list of the options it is in (a key pressed once must not be given to two of them).
import { onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { t } from "./i18n";
import { bindingFromKey, bindingFromMouse, type Binding, type KeyboardLayout } from "./settings";
import type { Slot } from "./shortcuts";

const current = shallowRef<{ owner: symbol; id: unknown; slot: Slot } | null>(null);

/** `hold`: a shortcut that is held (a modifier alone is allowed). `save` calls `stop` once the key is accepted. */
export function useKeyRecorder<Id>(options: { hold?: (id: Id) => boolean; save: (id: Id, slot: Slot, binding: Binding) => void }) {
  const owner = Symbol();
  const message = ref<string | null>(null);
  const mine = () => (current.value?.owner === owner ? (current.value as { id: Id; slot: Slot }) : null);
  const isRecording = (id: Id, slot: Slot) => mine()?.id === id && mine()?.slot === slot;
  const stop = () => {
    if (mine()) current.value = null;
  };
  // Another list started recording: this one no longer waits for a key.
  watch(current, (now, before) => {
    if (before?.owner === owner && now && now.owner !== owner) message.value = null;
  });

  function toggle(id: Id, slot: Slot) {
    if (isRecording(id, slot)) {
      stop();
      message.value = null;
      return;
    }
    current.value = { owner, id, slot };
    message.value = t("Press a key or mouse button… (click the key again to cancel)");
  }

  /** Names the accent keys, which type nothing by themselves. */
  let layout: KeyboardLayout | undefined;
  function onKeyDown(e: KeyboardEvent) {
    const target = mine();
    if (!target) return;
    e.preventDefault();
    const binding = bindingFromKey(e, !!options.hold?.(target.id), layout);
    if (binding) options.save(target.id, target.slot, binding);
  }
  function onMouseDown(e: MouseEvent) {
    const target = mine();
    if (!target) return;
    // The record button's own click starts recording; ignore clicks on buttons.
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const binding = bindingFromMouse(e, !!options.hold?.(target.id));
    if (binding) options.save(target.id, target.slot, binding);
    else message.value = t("Plain left/right clicks need a modifier (Ctrl, Alt or Shift).");
  }
  /** Mouse back/forward would otherwise navigate the page. */
  const blockMouseNav = (e: MouseEvent) => (e.button === 3 || e.button === 4) && e.preventDefault();

  onMounted(() => {
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", blockMouseNav, true);
    (navigator as { keyboard?: { getLayoutMap?: () => Promise<KeyboardLayout> } }).keyboard?.getLayoutMap?.().then((map) => (layout = map), () => {});
  });
  onUnmounted(() => {
    stop();
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("mousedown", onMouseDown, true);
    window.removeEventListener("mouseup", blockMouseNav, true);
  });
  return { message, isRecording, toggle, stop };
}
