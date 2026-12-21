/**
 * Interface texts added on beta that are deliberately English-only for now: French and Spanish are
 * written only during publication preparation, so features still changing on beta aren't translated
 * twice. t() already falls back to English for them. Empty this list when translating them;
 * src/i18n-sources.test.ts fails if a text here has gained a translation, or a missing one isn't here.
 */
export const PENDING_TRANSLATION: readonly string[] = [
  // Screen notes (Notepad)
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
  "Screen notes stay visible. Drag with the main menu focused; otherwise locked and clicks pass through. Edit tasks here.",
  "Save plain text, bullets or tasks locally. Pin styled screen notes; they lock and let clicks pass through when the main menu loses focus.",
  "Choose plain text, bullets or tasks with a priority per line. Show screen note keeps it visible; drag it while the main menu is focused. Otherwise the whole note is locked and clicks pass through. Edit tasks and style in Notepad; Hide screen note or Delete removes it from the screen.",
];
