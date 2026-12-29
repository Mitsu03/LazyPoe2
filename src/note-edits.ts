// Notepad and the notes on screen both change the notes. Notepad sends only what it changed, note by
// note (each has its number); note_edits.rs applies it to the notes as they are then.
import { withNoteDefaults, type NoteDetails, type NoteLine } from "./note-details";
import { applyChanges, type Changes, type Settings } from "./settings";

export interface Note { text: string; details: NoteDetails }
/** `from`: the text when the user started. If it has changed since, the other one is kept too. */
export interface TextEdit { from: string; to: string }
export interface LineEdit { id: number; text?: TextEdit; checked?: boolean; priority?: NoteLine["priority"] }
/** What changed in one note. */
export interface NoteEdit {
  id: number;
  text?: TextEdit;
  mode?: NoteDetails["mode"];
  title?: string;
  showTitle?: boolean;
  appearance?: Partial<NoteDetails["appearance"]>;
  lines?: LineEdit[];
  addLines?: NoteLine[];
  removeLines?: number[];
}
export interface NoteEdits { edit?: NoteEdit[]; add?: Note[]; remove?: number[]; order?: number[] }

/** The notes of the settings, each text with its details. */
export const notesOf = (s: Pick<Settings, "notepad" | "noteDetails">): Note[] =>
  s.notepad.map((text, i) => ({ text, details: withNoteDefaults(s.noteDetails?.[i]) }));

/** A number none of these has or had: two windows can add one. */
export const newId = (all: { id?: number }[]) => (lastId = Math.max(Date.now(), lastId + 1, ...all.map((x) => (x.id ?? 0) + 1)));
let lastId = 0;

const textEdit = (from: string, to: string): TextEdit | undefined => (from === to ? undefined : { from, to });
/** Without what is empty; undefined when nothing is left. */
function filled<T extends object>(edit: T): T | undefined {
  const kept = Object.entries(edit).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length));
  return kept.length ? (Object.fromEntries(kept) as T) : undefined;
}
/** The fields of `after` that `before` hasn't. */
const changed = <T extends object>(before: T, after: T, keys: readonly (keyof T)[]): Partial<T> | undefined =>
  filled(Object.fromEntries(keys.filter((k) => before[k] !== after[k]).map((k) => [k, after[k]])) as Partial<T>);

/** What turns the note `before`, as the user saw it, into `after`; undefined when nothing does. */
export function noteEdit(before: Note, after: Note): NoteEdit | undefined {
  const [a, b] = [before.details, after.details];
  const edit = filled<Omit<NoteEdit, "id">>({
    ...changed(a, b, ["mode", "title", "showTitle"]) as object,
    text: textEdit(before.text, after.text),
    appearance: changed(a.appearance, b.appearance, Object.keys(b.appearance) as (keyof NoteDetails["appearance"])[]),
    lines: b.lines.flatMap((line) => {
      const old = a.lines.find((l) => l.id === line.id);
      const fields = old && filled<Omit<LineEdit, "id">>({ ...changed(old, line, ["checked", "priority"]) as object, text: textEdit(old.text, line.text) });
      return fields ? [{ id: line.id!, ...fields }] : [];
    }),
    addLines: b.lines.filter((line) => !a.lines.some((l) => l.id === line.id)),
    removeLines: a.lines.filter((line) => !b.lines.some((l) => l.id === line.id)).map((l) => l.id!),
  });
  return edit && { id: a.id!, ...edit };
}

/** note_edits.rs again, for the demo page and the tests: the same cases check both (note-edits.json). */
export function applyNoteEdits(notes: Note[], edits: NoteEdits): Note[] {
  const all = structuredClone(notes);
  const put = (edit: TextEdit, now: string) => (now !== edit.from && now !== edit.to && now ? now : undefined);
  const next = (list: { id?: number }[]) => Math.max(0, ...list.map((x) => x.id ?? 0)) + 1;
  for (const e of edits.edit ?? []) {
    const i = all.findIndex((n) => n.details.id === e.id);
    if (i < 0) continue;
    const note = all[i]!;
    const d = note.details;
    const unseen = e.text && put(e.text, note.text);
    if (e.text) note.text = e.text.to;
    if (e.mode !== undefined) d.mode = e.mode;
    if (e.title !== undefined) d.title = e.title;
    if (e.showTitle !== undefined) d.showTitle = e.showTitle;
    Object.assign(d.appearance, e.appearance);
    for (const { id, text, ...fields } of e.lines ?? []) {
      const at = d.lines.findIndex((l) => l.id === id);
      if (at < 0) continue;
      const line = Object.assign(d.lines[at]!, fields);
      const other = text && put(text, line.text);
      if (text) line.text = text.to;
      if (other) d.lines.splice(at + 1, 0, { ...line, id: next(d.lines), text: other });
    }
    d.lines.push(...(e.addLines ?? []).filter((line) => !d.lines.some((l) => l.id === line.id)));
    d.lines = d.lines.filter((l) => !e.removeLines?.includes(l.id!));
    if (unseen) {
      const copy = structuredClone(d);
      all.splice(i + 1, 0, { text: unseen, details: { ...copy, id: next(all.map((n) => n.details)), title: d.title.trim() && `${d.title} (2)`, appearance: { ...copy.appearance, pinned: false } } });
    }
  }
  const kept = all.filter((n) => !edits.remove?.includes(n.details.id!));
  for (const note of edits.add ?? []) {
    const taken = kept.some((n) => n.details.id === note.details.id);
    kept.push(taken ? { ...note, details: { ...note.details, id: next(kept.map((n) => n.details)) } } : note);
  }
  const rank = (n: Note) => (edits.order ?? []).indexOf(n.details.id!);
  const moved = kept.filter((n) => rank(n) >= 0).sort((a, b) => rank(a) - rank(b));
  return kept.map((n) => (rank(n) >= 0 ? moved.shift()! : n));
}

/** The settings once `save_settings` has these changes, as above. */
export function applyWithNotes<T extends Pick<Settings, "notepad" | "noteDetails">>(settings: T, changes: Changes<Settings> & { noteEdits?: NoteEdits }): T {
  const { noteEdits, ...others } = changes;
  const next = applyChanges(settings, others as Changes<NoInfer<T>>);
  if (!noteEdits) return next;
  const notes = applyNoteEdits(notesOf(next), noteEdits);
  return { ...next, notepad: notes.map((n) => n.text), noteDetails: notes.map((n) => n.details) };
}
