/**
 * Interface texts added on beta that are deliberately English-only for now: French and Spanish are
 * written only during publication preparation, so features still changing on beta aren't translated
 * twice. t() already falls back to English for them. Empty this list when translating them;
 * src/i18n-sources.test.ts fails if a text here has gained a translation, or a missing one isn't here.
 */
export const PENDING_TRANSLATION: readonly string[] = [
  "Theme",
  "Original",
  "Obsidian and gold",
  "Changes all windows immediately. Screen note styles and item colors stay yours.",
  "Choose Original or Obsidian and gold in Options > Language and window. The theme is saved for all windows; screen note styles and item colors are preserved.",

  // Quit with the game (Options → Startup and window)
  "Quit LazyPoe2 when Path of Exile 2 closes",
  "After the game has run, LazyPoe2 quits once it stays closed for 10 seconds, so a restart doesn't count.",
  "To have LazyPoe2 quit with the game, tick Quit LazyPoe2 when Path of Exile 2 closes in Options (off by default; it waits 10 seconds after the game closes).",
  // Screen notes (Notepad)
  "Hide from screen (stays in Notepad)",
  "Title",
  "Note {n}",
  "Show title on screen note",
  "Note format",
  "Plain text",
  "Bullet list",
  "Task list",
  "Completed",
  "List item",
  "Priority",
  "Low",
  "High",
  "Add item",
  "Hide screen note",
  "Show screen note",
  "Screen note style",
  "Font",
  "Font size",
  "Width",
  "Height",
  "Text color",
  "Sans serif",
  "Serif",
  "Monospace",
  "Drag to move · Edit in Notepad",
  "Drag the edges or this corner to resize",
  "Screen notes stay visible. Drag with the main menu focused; otherwise locked and clicks pass through. Edit tasks here.",
  "Save plain text, bullets or tasks locally, each with a title. Pin styled screen notes, with or without their title; drag or resize them while the main menu is focused; otherwise they lock and let clicks pass through.",
  "Give each note a title to recognize it in Notepad (untitled notes show as Note 1, Note 2…); tick Show title on screen note to add it as a header on the screen note. Choose plain text, bullets or tasks with a priority per line. Show screen note keeps it visible; while the main menu is focused, drag it to move it, or drag its edges or bottom-right corner to resize it (each note keeps its own size). Otherwise the whole note is locked and clicks pass through. Edit tasks and style in Notepad, or double-click an unlocked screen note to open it there; Hide screen note, the × on an unlocked screen note, or Delete removes it from the screen; only Delete erases it from Notepad.",
  "Minimal",
  "Amethyst and gold",
  "Choose Amethyst and gold (default) or Minimal in Options > Language and window. The theme is saved for all windows; screen note styles and item colors are preserved.",
];
