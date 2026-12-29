// The text being written in Notepad and not saved yet, kept on this computer when the view, the window
// or the app closes: only Save text or Cancel ends it.
import type { NoteDetails } from "./note-details";
import type { Note } from "./note-edits";

const KEY = "lazypoe2-note-draft";
/** `before`: the note edited, as it was at first; null for a new one. */
export interface NoteDraft { before: Note | null; text: string; details: NoteDetails }

export function keptDraft(): NoteDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const whole = (n: Note | null) => typeof n?.text === "string" && Array.isArray(n.details?.lines) && !!n.details.appearance;
    return whole(draft) && (draft.before === null || whole(draft.before)) ? draft : null;
  } catch {
    return null;
  }
}
export function keepDraft(draft: NoteDraft | null) {
  try {
    if (draft) localStorage.setItem(KEY, JSON.stringify(draft));
    else localStorage.removeItem(KEY);
  } catch {
    // No room or no storage: the text is still in the window.
  }
}
