//! Local plain-text note windows. One worker owns creation/removal; no game input synthesis.
use crate::settings;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, SW_SHOWNOACTIVATE, SetWindowLongPtrW, ShowWindow, WS_EX_NOACTIVATE,
};
static GENERATION: AtomicU64 = AtomicU64::new(0);
pub fn invalidate(app: &AppHandle) {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    for (label, w) in app.webview_windows() {
        if label.starts_with("note-") {
            let _ = w.destroy();
        }
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Appearance {
    pub pinned: bool,
    pub font: String,
    pub size: f64,
    pub color: String,
    pub background: f64,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
impl Default for Appearance {
    fn default() -> Self {
        Self {
            pinned: false,
            font: "sans-serif".into(),
            size: 20.,
            color: "#e8e2d0".into(),
            background: 0.8,
            x: 80.,
            y: 80.,
            width: 320.,
            height: 180.,
        }
    }
}
impl Appearance {
    fn normalize(&mut self) {
        let d = Self::default();
        if !["sans-serif", "serif", "monospace"].contains(&self.font.as_str()) {
            self.font = d.font;
        }
        if self.color.len() != 7
            || !self.color.starts_with('#')
            || !self.color.as_bytes()[1..].iter().all(|b| b.is_ascii_hexdigit())
        {
            self.color = d.color;
        }
        self.size = finite(self.size, 20., 12., 72.);
        self.background = finite(self.background, 0.8, 0., 1.);
        self.width = finite(self.width, 320., 160., 1600.);
        self.height = finite(self.height, 180., 80., 1200.);
        self.x = finite(self.x, 80., -100000., 100000.);
        self.y = finite(self.y, 80., -100000., 100000.);
    }
}
fn finite(v: f64, d: f64, min: f64, max: f64) -> f64 {
    if v.is_finite() { v.clamp(min, max) } else { d }
}
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NoteLine {
    pub text: String,
    pub checked: bool,
    pub priority: String,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NoteDetails {
    pub mode: String,
    pub lines: Vec<NoteLine>,
    pub appearance: Appearance,
}
impl Default for NoteDetails {
    fn default() -> Self {
        Self { mode: "text".into(), lines: vec![], appearance: Appearance::default() }
    }
}
fn identity(label: &str) -> Result<(u64, usize), String> {
    let mut parts = label.strip_prefix("note-").ok_or("not a note window")?.split('-');
    let generation = parts.next().and_then(|v| v.parse().ok()).ok_or("invalid note")?;
    let index = parts.next().and_then(|v| v.parse().ok()).ok_or("invalid note")?;
    if parts.next().is_some() {
        return Err("invalid note".into());
    }
    Ok((generation, index))
}
fn index(window: &WebviewWindow) -> Result<usize, String> {
    let (generation, index) = identity(window.label())?;
    if generation != GENERATION.load(Ordering::SeqCst) {
        return Err("removed".into());
    }
    Ok(index)
}
fn menu_editable(visible: bool, minimized: bool, foreground: bool) -> bool {
    visible && !minimized && foreground
}
pub fn unlocked(app: &AppHandle) -> bool {
    app.get_webview_window("main").is_some_and(|w| {
        menu_editable(
            w.is_visible().unwrap_or(false),
            w.is_minimized().unwrap_or(true),
            w.hwnd().is_ok_and(|h| h.0 as isize == crate::win::foreground()),
        )
    })
}
#[tauri::command]
pub fn read_note(app: AppHandle, window: WebviewWindow) -> Result<serde_json::Value, String> {
    let s = settings::current(&app);
    let i = index(&window)?;
    let text = s.notepad.get(i).ok_or("removed")?;
    let mut d = s.note_details.get(i).cloned().unwrap_or_default();
    d.appearance.normalize();
    if !d.appearance.pinned {
        return Err("hidden".into());
    }
    fit(&window, &d.appearance)?;
    if let Ok(p) = window.outer_position() {
        d.appearance.x = p.x as f64;
        d.appearance.y = p.y as f64;
    }
    lock(&window, unlocked(&app))?;
    if !window.is_visible().unwrap_or(false) {
        let h = window.hwnd().map_err(|_| "no native note handle")?;
        unsafe {
            if GetWindowLongPtrW(HWND(h.0), GWL_EXSTYLE) & WS_EX_NOACTIVATE.0 as isize == 0 {
                return Err("note activation guard missing".into());
            }
            let _ = ShowWindow(HWND(h.0), SW_SHOWNOACTIVATE);
        }
    }
    Ok(serde_json::json!({"text":text,"details":d,"unlocked":unlocked(&app)}))
}
#[tauri::command]
pub fn move_note(app: AppHandle, window: WebviewWindow, x: f64, y: f64) -> Result<(), String> {
    let i = index(&window)?;
    if !unlocked(&app) {
        return Err("locked".into());
    }
    settings::update(&app, |s| {
        index(&window)?;
        if !unlocked(&app) {
            return Err("locked".into());
        }
        if i >= s.notepad.len() {
            return Err("removed".into());
        }
        let d = s.note_details.get_mut(i).ok_or("removed")?;
        if !d.appearance.pinned {
            return Err("hidden".into());
        }
        d.appearance.x = x;
        d.appearance.y = y;
        d.appearance.normalize();
        Ok(())
    })?;
    Ok(())
}
fn lock(w: &WebviewWindow, editable: bool) -> Result<(), String> {
    // Native whole-window hit testing, including transparent pixels, labels and checkboxes.
    w.set_ignore_cursor_events(!editable).map_err(|e| e.to_string())?;
    Ok(())
}
fn fit(w: &WebviewWindow, a: &Appearance) -> Result<(), String> {
    let monitors = w.available_monitors().map_err(|e| e.to_string())?;
    let mut x = a.x;
    let mut y = a.y;
    let mut width = a.width;
    let mut height = a.height;
    let contains = |m: &&tauri::Monitor| {
        let p = m.position();
        let z = m.size();
        x >= p.x as f64
            && y >= p.y as f64
            && x + width <= p.x as f64 + z.width as f64
            && y + height <= p.y as f64 + z.height as f64
    };
    if let Some(m) = monitors.iter().find(contains).or(monitors.first()) {
        let p = m.position();
        let z = m.size();
        width = width.min(z.width as f64);
        height = height.min(z.height as f64);
        x = x.clamp(p.x as f64, p.x as f64 + z.width as f64 - width);
        y = y.clamp(p.y as f64, p.y as f64 + z.height as f64 - height);
    }
    let position = PhysicalPosition::new(x as i32, y as i32);
    let size = PhysicalSize::new(width as u32, height as u32);
    if w.outer_position().ok() != Some(position) {
        w.set_position(position).map_err(|e| e.to_string())?;
    }
    if w.inner_size().ok() != Some(size) {
        w.set_size(size).map_err(|e| e.to_string())?;
    }
    Ok(())
}
pub fn lock_all(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if label.starts_with("note-") && lock(&w, false).is_err() {
            let _ = w.hide();
        }
    }
}
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            let generation = GENERATION.load(Ordering::SeqCst);
            let s = settings::current(&app);
            let editable = unlocked(&app);
            {
                if generation != GENERATION.load(Ordering::SeqCst) {
                    std::thread::sleep(std::time::Duration::from_millis(50));
                    continue;
                }
                for (label, w) in app.webview_windows() {
                    if let Some(i) = identity(&label).ok().map(|(_, i)| i)
                        && (i >= s.notepad.len() || !s.note_details.get(i).is_some_and(|d| d.appearance.pinned))
                    {
                        let _ = w.destroy();
                    }
                }
                for (i, _) in s.notepad.iter().enumerate() {
                    let Some(d) = s.note_details.get(i) else { continue };
                    if !d.appearance.pinned {
                        continue;
                    }
                    let mut a = d.appearance.clone();
                    a.normalize();
                    let label = format!("note-{generation}-{i}");
                    let w = if let Some(w) = app.get_webview_window(&label) {
                        w
                    } else {
                        let Ok(w) =
                            WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html?view=note".into()))
                                .title("LazyPoe2 Note")
                                .visible(false)
                                .transparent(true)
                                .decorations(false)
                                .always_on_top(true)
                                .skip_taskbar(true)
                                .focused(false)
                                .focusable(false)
                                .resizable(false)
                                .shadow(false)
                                .build()
                        else {
                            continue;
                        };
                        if let Ok(h) = w.hwnd() {
                            unsafe {
                                let style = GetWindowLongPtrW(HWND(h.0), GWL_EXSTYLE);
                                SetWindowLongPtrW(HWND(h.0), GWL_EXSTYLE, style | WS_EX_NOACTIVATE.0 as isize);
                            }
                        }
                        w
                    };
                    if generation != GENERATION.load(Ordering::SeqCst) {
                        let _ = w.destroy();
                        continue;
                    }
                    // Fail closed: never show a window unless native hit testing was configured.
                    if fit(&w, &a).and_then(|_| lock(&w, editable && unlocked(&app))).is_err() {
                        let _ = w.hide();
                        continue;
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn menu_states_fail_closed() {
        assert!(menu_editable(true, false, true));
        assert!(!menu_editable(false, false, true));
        assert!(!menu_editable(true, true, true));
        assert!(!menu_editable(true, false, false));
        assert!(!menu_editable(false, true, false));
    }
    #[test]
    fn window_identity_rejects_stale_and_malformed_labels() {
        assert_eq!(identity("note-7-3").unwrap(), (7, 3));
        assert!(identity("overlay-7-3").is_err());
        assert!(identity("note-3").is_err());
        assert!(identity("note-7-3-extra").is_err());
    }
    #[test]
    fn conservative_old_settings() {
        let s: settings::Settings = serde_json::from_str(r#"{"notepad":[" [x] untouched\\n"]}"#).unwrap();
        assert!(s.note_details.is_empty());
        assert_eq!(s.notepad[0], " [x] untouched\\n");
    }
    #[test]
    fn bounds() {
        let mut a = Appearance { size: f64::NAN, background: 9., font: "url(x)".into(), ..Default::default() };
        a.normalize();
        assert_eq!(a.size, 20.);
        assert_eq!(a.background, 1.);
        assert_eq!(a.font, "sans-serif");
    }
    #[test]
    fn persistence() {
        let d = NoteDetails {
            mode: "tasks".into(),
            lines: vec![NoteLine { text: "task".into(), checked: true, priority: "high".into() }],
            ..Default::default()
        };
        let r: NoteDetails = serde_json::from_str(&serde_json::to_string(&d).unwrap()).unwrap();
        assert!(r.lines[0].checked);
        assert_eq!(r.lines[0].priority, "high");
    }
}
