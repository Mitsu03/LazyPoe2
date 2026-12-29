//! Changes to the notes, one by one. Notepad and the notes on screen both change them: a window sends
//! only what it changed (src/note-edits.ts), applied under the settings lock to the notes as they are then.
use crate::note_overlay::{NoteDetails, NoteLine, TITLE_MAX};
use crate::settings::Settings;
use serde::Deserialize;
use std::collections::HashSet;

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct NoteEdits {
    edit: Vec<NoteEdit>,
    add: Vec<NewNote>,
    remove: Vec<u64>,
    /// The notes in their new order.
    order: Vec<u64>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct NewNote {
    text: String,
    details: NoteDetails,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct NoteEdit {
    id: u64,
    text: Option<TextEdit>,
    mode: Option<String>,
    title: Option<String>,
    show_title: Option<bool>,
    /// The fields changed.
    appearance: Option<serde_json::Value>,
    lines: Vec<LineEdit>,
    add_lines: Vec<NoteLine>,
    remove_lines: Vec<u64>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct LineEdit {
    id: u64,
    text: Option<TextEdit>,
    checked: Option<bool>,
    priority: Option<String>,
}

/// A text changed, and what it was when the user started: another text by then was written meanwhile.
#[derive(Debug, Deserialize)]
struct TextEdit {
    from: String,
    to: String,
}

impl TextEdit {
    /// Puts the new text; returns the one it takes the place of when the user never saw it.
    fn apply(self, text: &mut String) -> Option<String> {
        let unseen = *text != self.from && *text != self.to && !text.is_empty();
        let before = std::mem::replace(text, self.to);
        unseen.then_some(before)
    }
}

impl NoteDetails {
    /// Everything but the note's text. Fails, the note half changed, on an unreadable appearance.
    fn apply(&mut self, edit: NoteEdit) -> Result<(), String> {
        if let Some(mode) = edit.mode {
            self.mode = mode;
        }
        if let Some(title) = edit.title {
            self.title = title;
        }
        if let Some(show) = edit.show_title {
            self.show_title = show;
        }
        if let Some(changes) = edit.appearance {
            let mut value = serde_json::to_value(&self.appearance).map_err(|e| e.to_string())?;
            crate::settings::merge_json(&mut value, changes);
            self.appearance = serde_json::from_value(value).map_err(|e| e.to_string())?;
        }
        for change in edit.lines {
            let Some(i) = self.lines.iter().position(|l| l.id == change.id) else { continue };
            let line = &mut self.lines[i];
            if let Some(checked) = change.checked {
                line.checked = checked;
            }
            if let Some(priority) = change.priority {
                line.priority = priority;
            }
            if let Some(text) = change.text.and_then(|t| t.apply(&mut line.text)) {
                let other = NoteLine { id: 0, text, ..line.clone() };
                self.lines.insert(i + 1, other);
            }
        }
        for line in edit.add_lines {
            if !self.lines.iter().any(|l| l.id == line.id) {
                self.lines.push(line);
            }
        }
        self.lines.retain(|l| l.id == 0 || !edit.remove_lines.contains(&l.id));
        self.normalize();
        Ok(())
    }
}

/// Changes the notes as they are now. An edit of a note deleted meanwhile is dropped: it stays deleted.
pub fn apply(settings: &mut Settings, edits: NoteEdits) -> Result<(), String> {
    number(settings);
    let mut notes: Vec<(String, NoteDetails)> =
        std::mem::take(&mut settings.notepad).into_iter().zip(std::mem::take(&mut settings.note_details)).collect();
    for mut edit in edits.edit {
        let Some(i) = notes.iter().position(|(_, d)| d.id == edit.id) else { continue };
        let (text, details) = &mut notes[i];
        let unseen = edit.text.take().and_then(|t| t.apply(text));
        details.apply(edit)?;
        // Two texts for one note: the last one saved is the note's, the other is kept in a note after it.
        if let Some(text) = unseen {
            let mut copy = NoteDetails { id: 0, ..details.clone() };
            copy.appearance.pinned = false;
            if !copy.title.trim().is_empty() {
                copy.title = format!("{} (2)", copy.title.chars().take(TITLE_MAX - 4).collect::<String>());
            }
            notes.insert(i + 1, (text, copy));
        }
    }
    notes.retain(|(_, d)| d.id == 0 || !edits.remove.contains(&d.id));
    for mut new in edits.add {
        // Never dropped, even with the number of another one: it gets its own (`number`).
        new.details.normalize();
        notes.push((new.text, new.details));
    }
    // Those the window knew, in its order, in the places they have; the others don't move.
    let rank = |d: &NoteDetails| edits.order.iter().position(|id| *id == d.id);
    let places: Vec<usize> = (0..notes.len()).filter(|i| rank(&notes[*i].1).is_some()).collect();
    let mut moved: Vec<_> = places.iter().map(|i| notes[*i].clone()).collect();
    moved.sort_by_key(|(_, d)| rank(d));
    for (place, note) in places.into_iter().zip(moved) {
        notes[place] = note;
    }
    (settings.notepad, settings.note_details) = notes.into_iter().unzip();
    number(settings);
    Ok(())
}

/// Gives details to each text (none in the oldest files), and a number to the notes and lines without
/// one or with the number of one before them.
pub fn number(settings: &mut Settings) {
    settings.note_details.resize_with(settings.notepad.len(), NoteDetails::default);
    unique(settings.note_details.iter_mut().map(|d| &mut d.id));
    for details in &mut settings.note_details {
        unique(details.lines.iter_mut().map(|l| &mut l.id));
    }
}

fn unique<'a>(ids: impl Iterator<Item = &'a mut u64>) {
    let ids: Vec<_> = ids.collect();
    let mut next = ids.iter().map(|id| **id).max().unwrap_or(0);
    let mut seen = HashSet::from([0]);
    for id in ids {
        if !seen.insert(*id) {
            next = next.saturating_add(1);
            *id = next;
            seen.insert(next);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn notes(value: &Value) -> Settings {
        let mut s = Settings::default();
        for note in value.as_array().unwrap() {
            s.notepad.push(note["text"].as_str().unwrap().into());
            s.note_details.push(serde_json::from_value(note["details"].clone()).unwrap());
        }
        s
    }

    /// The cases of src/note-edits.json: `edits` is what Notepad sends (src/note-edits.test.ts), applied
    /// to `stored`, which a note on screen or another window changed since.
    #[test]
    fn notes_are_changed_one_by_one() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("../../src/note-edits.json")).unwrap();
        assert!(cases.len() >= 10);
        for case in cases {
            let mut s = notes(&case["stored"]);
            apply(&mut s, serde_json::from_value(case["edits"].clone()).unwrap()).unwrap();
            let expected = notes(&case["expected"]);
            assert_eq!((s.notepad, s.note_details), (expected.notepad, expected.note_details), "{}", case["name"]);
        }
    }

    #[test]
    fn a_new_note_is_never_dropped_and_numbers_stay_unique() {
        let mut s = notes(&json!([{"text": "a", "details": {"id": 5}}]));
        apply(&mut s, serde_json::from_value(json!({"add": [{"text": "b", "details": {"id": 5}}, {"text": "c"}]})).unwrap()).unwrap();
        assert_eq!(s.notepad, ["a", "b", "c"]);
        assert_eq!(s.note_details.iter().map(|d| d.id).collect::<Vec<_>>(), [5, 6, 7]);
    }

    #[test]
    fn older_notes_get_a_number_and_lose_nothing() {
        // Texts alone, then texts with fewer details, then the same number twice.
        let mut s: Settings = serde_json::from_value(json!({"notepad": [" x\n", "", "z"], "noteDetails": [
            {"mode": "tasks", "title": "T", "showTitle": true, "lines": [{"text": "l", "checked": true, "priority": "high"}, {"text": "m"}], "appearance": {"pinned": true, "x": -40.0}}]})).unwrap();
        let before = s.note_details[0].clone();
        number(&mut s);
        assert_eq!(s.notepad, [" x\n", "", "z"]);
        assert_eq!(s.note_details.iter().map(|d| d.id).collect::<Vec<_>>(), [1, 2, 3]);
        let mut first = s.note_details[0].clone();
        assert_eq!(first.lines.iter().map(|l| l.id).collect::<Vec<_>>(), [1, 2]);
        first.id = 0;
        first.lines.iter_mut().for_each(|l| l.id = 0);
        assert_eq!(first, before);
        s.note_details[2].id = 1;
        number(&mut s);
        assert_eq!(s.note_details.iter().map(|d| d.id).collect::<Vec<_>>(), [1, 2, 3]);
    }

    #[test]
    fn texts_are_never_interpreted_nor_trimmed() {
        let mut s = notes(&json!([{"text": "a", "details": {"id": 1}}]));
        let text = "  /hideout  \r\n\"x\" \\d+\\s é漢字🙂\tend ";
        apply(&mut s, serde_json::from_value(json!({"edit": [{"id": 1, "text": {"from": "a", "to": text}}]})).unwrap()).unwrap();
        assert_eq!(s.notepad, [text]);
    }
}
