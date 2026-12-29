// Notepad and the notes on screen changing the notes: each sends only what it changed, note by note.
// The same cases are applied by note_edits.rs, on the notes as they are then.
import { describe, expect, it } from "vitest";
import cases from "./note-edits.json";
import { changeNoteMode, noteDetails, withNoteDefaults, type NoteDetails } from "./note-details";
import { applyNoteEdits, newId, noteEdit, notesOf, type Note, type NoteEdits } from "./note-edits";

type Sparse = { text: string; details: object };
const notes = (list: Sparse[]): Note[] => list.map((n) => ({ text: n.text, details: withNoteDefaults(n.details as Partial<NoteDetails>) }));

describe("a change of the notes", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    expect(applyNoteEdits(notes(c.stored), { ...(c.edits as NoteEdits), add: notes(c.edits.add ?? []) })).toEqual(notes(c.expected));
  });
  // What Notepad works out from the note as it was shown and as the user left it.
  it.each(cases.filter((c) => c.edits.edit).map((c) => [c.name, c] as const))("sent: %s", (_, c) => {
    const after = notes(c.after!);
    const edit = notes(c.before!).flatMap((n) => noteEdit(n, after.find((a) => a.details.id === n.details.id)!) ?? []);
    expect(JSON.parse(JSON.stringify(edit))).toEqual(c.edits.edit);
  });
  it("is nothing when nothing changed", () => {
    const note = { text: "a", details: { ...noteDetails(), id: 1 } };
    expect(noteEdit(note, structuredClone(note))).toBeUndefined();
  });
  it("gives lines made from a text the same numbers each time: chosen twice, they come once", () => {
    const d = { ...noteDetails(), id: 1 };
    const before = { text: "x\ny", details: d };
    const edits = (["bullets", "tasks"] as const).map((mode) => noteEdit(before, { ...before, details: changeNoteMode("x\ny", d, mode) })!);
    const [note] = applyNoteEdits([before], { edit: edits });
    expect([note!.details.mode, note!.details.lines.map((l) => l.text)]).toEqual(["tasks", ["x", "y"]]);
  });
  it("numbers a new note as none is", () => {
    expect(newId([{ id: 3 }, {}])).toBeGreaterThan(3);
    expect(newId([])).not.toBe(newId([]));
    expect(newId([{ id: 9e15 }])).toBe(9e15 + 1);
    expect(notesOf({ notepad: ["a"], noteDetails: [] })).toEqual([{ text: "a", details: noteDetails() }]);
  });
});
