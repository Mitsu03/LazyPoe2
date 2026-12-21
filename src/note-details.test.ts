import { describe, it, expect } from 'vitest';
import { noteDetails, changeNoteMode, copyNote } from './note-details';
describe('note modes', () => {
  const text = '  [x] literal regex\r\n• untouched\n';
  it('preserves legacy text exactly without parsing', () => {
    expect(copyNote(text, noteDetails())).toBe(text);
    expect(noteDetails().lines).toEqual([]);
  });
  it('creates bullets only on explicit selection and retains line content', () => {
    const list = changeNoteMode(text, noteDetails(), 'bullets');
    expect(list.lines.map(line => line.text).join('\n')).toBe(text);
    expect(copyNote(text, list)).toContain('•   [x] literal regex');
  });
  it('persists tasks and priorities across mode changes without losing original text', () => {
    const tasks = changeNoteMode(text, noteDetails(), 'tasks');
    tasks.lines[0].checked = true;
    tasks.lines[0].priority = 'high';
    const saved = JSON.parse(JSON.stringify(tasks));
    expect(copyNote(text, saved)).toContain('[x] ↑!');
    const plain = changeNoteMode(text, saved, 'text');
    expect(copyNote(text, plain)).toBe(text);
    expect(changeNoteMode(text, plain, 'tasks').lines[0].checked).toBe(true);
  });
});
