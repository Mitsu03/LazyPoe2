import type { NoteAppearance } from './note-appearance';
import { defaultNoteAppearance } from './note-appearance';
export type NoteMode = 'text' | 'bullets' | 'tasks';
export type Priority = 'none' | 'low' | 'normal' | 'high';
export interface NoteLine { text: string; checked: boolean; priority: Priority }
export interface NoteDetails { mode: NoteMode; lines: NoteLine[]; appearance: NoteAppearance }
export const priorityIcons: Record<Priority, string> = { none: '—', low: '↓', normal: '◆', high: '↑!' };
/** Legacy content is never split or interpreted until the user explicitly selects a list. */
export function noteDetails(): NoteDetails {
  return { mode: 'text', lines: [], appearance: defaultNoteAppearance() };
}
export function changeNoteMode(text: string, details: NoteDetails, mode: NoteMode): NoteDetails {
  return { ...details, mode, lines: mode !== 'text' && !details.lines.length
    ? text.split('\n').map(text => ({ text, checked: false, priority: 'none' })) : details.lines };
}
export function copyNote(text: string, details: NoteDetails): string {
  if (details.mode === 'text') return text;
  return details.lines.map(line => `${details.mode === 'tasks' ? (line.checked ? '[x]' : '[ ]') : '•'} ${line.priority === 'none' ? '' : `${priorityIcons[line.priority]} `}${line.text}`).join('\n');
}
