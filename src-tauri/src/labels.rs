//! Price labels drawn over the game, beside the lines a screen read found (the Runeshape
//! tome's runes…): a transparent window the mouse goes through, kept until those lines leave
//! the screen. Nothing is sent to the game.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, HWND_TOPMOST, SW_HIDE, SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    SetWindowLongPtrW, SetWindowPos, ShowWindow, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TRANSPARENT,
};

use crate::{ocr, win};

pub const LABELS: &str = "labels";

/// One label: its text at the right of a line read, in screen pixels.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Label {
    pub x: i32,
    pub y: i32,
    pub height: i32,
    pub text: String,
    /// Greyed: a reward without a price ("no price").
    #[serde(default)]
    pub muted: bool,
    /// The note of a list read again by itself: a green "OCR ON" dot shows it's running.
    #[serde(default)]
    pub live: bool,
    /// The most expensive line of the list: drawn in the chosen colour.
    #[serde(default)]
    pub best: bool,
}

/// The screen area to read again, in screen pixels.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Clone, Serialize)]
struct LabelsEvent {
    /// Positions relative to the labels window (the game's client area).
    labels: Vec<Label>,
    /// The lines' area, for the window to check they're still there; screen pixels.
    watch: Option<Area>,
    /// The names read, to find them again.
    names: Vec<String>,
}

fn hwnd(window: &WebviewWindow) -> Option<HWND> {
    window.hwnd().ok().map(|h| HWND(h.0 as _))
}

/// Shows the labels over the game window, the mouse going through them.
#[tauri::command]
pub fn show_labels(app: AppHandle, labels: Vec<Label>, watch: Area, names: Vec<String>) -> Result<(), String> {
    let window = app.get_webview_window(LABELS).ok_or("labels window missing")?;
    let game = win::game_client_rect().ok_or("no game window")?;
    window.set_size(PhysicalSize::new(game.width, game.height)).map_err(|e| e.to_string())?;
    window.set_position(PhysicalPosition::new(game.left, game.top)).map_err(|e| e.to_string())?;
    let relative = labels.into_iter().map(|l| Label { x: l.x - game.left, y: l.y - game.top, ..l }).collect();
    let _ = app.emit_to(LABELS, "labels", LabelsEvent { labels: relative, watch: Some(watch), names });
    let hwnd = hwnd(&window).ok_or("no labels window handle")?;
    // SAFETY: a live window handle of this app. Click-through (transparent to the mouse) and
    // never activated: the game keeps the focus and every click.
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let wanted = (WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as isize;
        if style & wanted != wanted {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | wanted);
        }
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
    crate::debug::line("[labels] shown");
    Ok(())
}

#[tauri::command]
pub fn hide_labels(app: AppHandle) {
    if let Some(window) = app.get_webview_window(LABELS) {
        if let Some(hwnd) = hwnd(&window) {
            // SAFETY: a live window handle of this app.
            let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
        }
        let _ = app.emit_to(LABELS, "labels", LabelsEvent { labels: Vec::new(), watch: None, names: Vec::new() });
        crate::debug::line("[labels] hidden");
    }
}

#[derive(Serialize)]
pub struct RegionRead {
    /// The game is in front: when it isn't, nothing is read.
    focused: bool,
    lines: Vec<ocr::Line>,
}

/// Legacy tracking commands cannot capture the screen without a manual key press.
#[tauri::command]
pub async fn region_signature(area: Area) -> Result<Vec<u8>, String> {
    let _ = area;
    Ok(Vec::new())
}

#[tauri::command]
pub async fn read_region(area: Area) -> Result<RegionRead, String> {
    let _ = area;
    Ok(RegionRead { focused: false, lines: Vec::new() })
}
