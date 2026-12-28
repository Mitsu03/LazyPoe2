// The shortcuts of the options: their names, who already uses a key, and the keys to avoid.
import { t } from "./i18n";
import { NO_BINDING, type Binding, type Settings, type ShortcutId } from "./settings";

export interface ShortcutRow {
  id: ShortcutId;
  name: string;
  help: string;
  /** Hold-type shortcut: a single key or button, modifiers alone allowed. */
  hold: boolean;
  /** Can be left without a key. */
  optional?: boolean;
  /** Shown in Options → Chat commands instead of here. */
  chat?: boolean;
}

export const ROWS: ShortcutRow[] = [
  { id: "notepad", name: "Notepad", help: "Open saved texts and regex rules. Not set by default.", hold: false, optional: true },
  { id: "modCheck", name: "Mod check", help: "Copies the hovered item and shows the overlay.", hold: false },
  {
    id: "modCheckSticky",
    name: "Mod check (stays open)",
    help: "Same, but the overlay stays open when the mouse moves away: no key to hold.",
    hold: false,
    optional: true,
  },
  {
    id: "screenRead",
    name: "Read the screen (experimental)",
    help: "For what can't be copied: the tiers of the Well of Souls' options, the prices of the Runeshape tome's runes. Nothing is sent to the game. Turn it on or off in Options → Experimental.",
    hold: false,
    optional: true,
  },
  {
    id: "tradeSearch",
    name: "Price check",
    help: "Copies the hovered item and shows the price check in the overlay: tick what to search, then open it on the trade site.",
    hold: false,
    optional: true,
  },
  {
    id: "tradeSite",
    name: "Search on the trade site",
    help: "Copies the hovered item and opens its search straight on the official trade site, in your browser, with the price check's usual ticks.",
    hold: false,
    optional: true,
  },
  {
    id: "compare",
    name: "Compare with my gear",
    help: "Copies the hovered item and compares it with the one you saved as yours (\"This is my gear\" on an item). Not set by default: the Compare button on the item does the same.",
    hold: false,
    optional: true,
  },
  {
    id: "advancedCrafting",
    name: "Advanced Crafting",
    help: "Copies the hovered item and opens every crafting method on it, simulated: nothing is crafted in the game. Not set by default: the hammer button on the item and the price check does the same.",
    hold: false,
    optional: true,
  },
  {
    id: "advancedTrading",
    name: "Advanced Trading",
    help: "Copies the hovered item and opens every filter of the trade site, filled from it; with no item under the cursor, an empty search. Nothing is searched until you press Search. Not set by default: the button in the price check does the same.",
    hold: false,
    optional: true,
  },
  { id: "keepOpen", name: "Keep overlay open (hold)", help: "Hold it, or the mod check key, while moving the mouse away.", hold: true },
  { id: "closeOverlay", name: "Close overlay", help: "Only active while the overlay is shown.", hold: false },
  {
    id: "hideout",
    name: "Go to hideout (/hideout)",
    help: "Types /hideout in the game's chat and sends it. If Exiled Exchange also sends /hideout with this key, keep only one of them.",
    hold: false,
    optional: true,
    chat: true,
  },
  {
    id: "showWindow",
    name: "Open the LazyPoe2 window",
    help: "Works anywhere, even outside the game, and the key keeps working in other apps and in the game. Not set by default.",
    hold: false,
    optional: true,
  },
];

/** Each shortcut has a main key and an alternate one (none by default): both do the same. */
export type Slot = "main" | "alt";
export const SLOTS: Slot[] = ["main", "alt"];

export function bindingOf(s: Settings | null, id: ShortcutId, slot: Slot): Binding {
  if (!s) return NO_BINDING;
  return slot === "main" ? s.shortcuts[id] : (s.altShortcuts?.[id] ?? NO_BINDING);
}

/** How a chat command of the user's own is told from the shortcuts, whose ids are words. */
export const ownCommandId = (id: number) => `own-${id}`;

/**
 * The name of what already uses this key, or null: another shortcut or chat command, or the other
 * key of the same one. `id` and `slot`: the key being chosen, left out.
 */
export function keyOwner(s: Settings, binding: Binding, id: string, slot: Slot): string | null {
  if (!binding.code) return null;
  const taken = (b: Binding, otherId: string, otherSlot: Slot) => b.label === binding.label && !!b.code && !(otherId === id && otherSlot === slot);
  for (const row of ROWS) for (const x of SLOTS) if (!row.hold && taken(bindingOf(s, row.id, x), row.id, x)) return t(row.name);
  for (const c of s.customCommands ?? []) for (const x of SLOTS) if (taken(x === "main" ? c.key : c.altKey, ownCommandId(c.id), x)) return c.text.trim() || t("Your own command or message");
  return null;
}

/** Windows' own editing shortcuts: the game chat and other tools (Exiled Exchange pastes its chat commands with Ctrl + V) use them. */
const WINDOWS_KEYS: Record<string, string> = {
  KeyC: "copy",
  KeyV: "paste",
  KeyX: "cut",
  KeyA: "select all",
  KeyZ: "undo",
  KeyY: "redo",
};

/** One of Windows' own shortcuts (Ctrl + V…) or the game's item copy: a key to avoid, or "". */
export function reservedKeyWarning(b: Binding): string {
  const mods = [...b.modifiers].sort().join("+");
  if (mods === "Ctrl" && WINDOWS_KEYS[b.code]) {
    return t(
      "{key} is Windows' own \"{action}\" shortcut: while the game is in front, LazyPoe2 would take it from the game chat and from other tools (Exiled Exchange pastes its chat commands, like /hideout, with Ctrl + V). Pick another key.",
      { key: b.label, action: t(WINDOWS_KEYS[b.code]) },
    );
  }
  if (mods === "Alt+Ctrl" && b.code === "KeyC") {
    return t("{key} is the game's own item copy, which LazyPoe2 sends itself. Pick another key.", { key: b.label });
  }
  return "";
}
