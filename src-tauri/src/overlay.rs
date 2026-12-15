//! Overlay window behaviour, modelled on Exiled Exchange 2:
//! - shown over the game without taking keyboard focus;
//! - placed on the same side of the game window as the cursor, next to the game's side panel;
//! - hidden on a click outside it, when the cursor moves away from where the hotkey was
//!   pressed (unless the keep-open key is held or the cursor is over the overlay), with the
//!   close shortcut, or when the game loses focus.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::thread::sleep;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, HWND_TOPMOST, SW_HIDE, SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    SetWindowLongPtrW, SetWindowPos, ShowWindow, WS_EX_NOACTIVATE,
};

use crate::settings;
use crate::win::{self, Rect, cursor_pos, foreground, is_key_down};

pub const OVERLAY_LABEL: &str = "overlay";
/// Cursor distance, in logical pixels, that hides the overlay (EE2: 2.5rem).
const CLOSE_DISTANCE: f64 = 40.0;
const WATCH_INTERVAL: Duration = Duration::from_millis(16);

/// Where the hotkey was pressed, captured before showing the overlay.
#[derive(Clone, Copy)]
pub struct Anchor {
    pub cursor: (i32, i32),
    pub game: Rect,
    /// Opened with the "stays open" mod check: moving the mouse away doesn't close it.
    pub sticky: bool,
    /// Opened with a price check shortcut (the panel when sticky, the trade site otherwise).
    pub trade: bool,
}

#[derive(Default)]
pub struct OverlayState {
    anchor: Mutex<Option<Anchor>>,
    /// Bumped on each show/hide; stops stale cursor watchers.
    generation: AtomicU64,
    /// Pinned by the user: stays open until closed with its close button.
    pinned: AtomicBool,
    visible: AtomicBool,
}

pub fn is_visible(app: &AppHandle) -> bool {
    app.state::<OverlayState>().visible.load(Ordering::SeqCst)
}

/// True when the overlay window itself is in front (the user clicked into it).
pub fn is_focused(app: &AppHandle) -> bool {
    app.get_webview_window(OVERLAY_LABEL).and_then(|w| overlay_hwnd(&w)).is_some_and(|hwnd| hwnd == foreground())
}

pub fn set_anchor(app: &AppHandle, anchor: Anchor) {
    *app.state::<OverlayState>().anchor.lock().unwrap() = Some(anchor);
}

fn overlay_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(OVERLAY_LABEL).ok_or_else(|| "overlay window missing".into())
}

fn overlay_hwnd(window: &WebviewWindow) -> Option<isize> {
    window.hwnd().ok().map(|h| h.0 as isize)
}

fn mouse_button_down() -> bool {
    is_key_down(VK_LBUTTON) || is_key_down(VK_RBUTTON)
}

/// Height, in logical pixels, available to the overlay (the game window's height).
#[tauri::command]
pub fn overlay_max_height(app: AppHandle) -> Result<f64, String> {
    let window = overlay_window(&app)?;
    let anchor = app.state::<OverlayState>().anchor.lock().unwrap().ok_or("no anchor")?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    Ok(anchor.game.height as f64 / scale)
}

/// Positions and shows the overlay, sized to its content (logical pixels).
#[tauri::command]
pub fn show_overlay(app: AppHandle, content_width: f64, content_height: f64) -> Result<(), String> {
    let window = overlay_window(&app)?;
    let state = app.state::<OverlayState>();
    let anchor = state.anchor.lock().unwrap().ok_or("no anchor")?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let game = anchor.game;

    // The game's side panels (inventory/stash) are 370/600 of the game height wide.
    let panel = game.height * 370 / 600;
    let width = ((content_width * scale).round() as i32).min(game.width).max(1);
    let height = ((content_height * scale).ceil() as i32).min(game.height).max(1);
    let (x, y) = match settings::current(&app).overlay.position {
        // Where the user last put it, kept inside the game window.
        Some(p) => (
            (game.left + p.x).clamp(game.left, (game.left + game.width - width).max(game.left)),
            (game.top + p.y).clamp(game.top, (game.top + game.height - height).max(game.top)),
        ),
        // Default: same side as the cursor, next to the game's side panel.
        None if anchor.cursor.0 - game.left > game.width / 2 => (game.left + game.width - panel - width, game.top),
        None => (game.left + panel, game.top),
    };

    crate::debug::line(format!(
        "[overlay] shown{}: {width}x{height} at {x},{y} (content {content_width:.0}x{content_height:.0}, display scale {scale}, position {})",
        if state.pinned.load(Ordering::SeqCst) { " (pinned, kept as is)" } else { "" },
        if settings::current(&app).overlay.position.is_some() { "saved by the user" } else { "default" }
    ));
    // A pinned overlay keeps the position and size the user gave it.
    if !state.pinned.load(Ordering::SeqCst) {
        window.set_size(PhysicalSize::new(width, height)).map_err(|e| e.to_string())?;
        window.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    }
    let hwnd = HWND(overlay_hwnd(&window).ok_or("no overlay handle")? as _);
    // SAFETY: valid window handle; show and raise without activating (the game keeps focus).
    // WS_EX_NOACTIVATE also keeps clicks on the overlay from activating it: the game stays in
    // front, so its "mute in background" option doesn't cut the sound.
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        if style & WS_EX_NOACTIVATE.0 as isize == 0 {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | WS_EX_NOACTIVATE.0 as isize);
        }
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    state.visible.store(true, Ordering::SeqCst);
    let generation = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || watch_cursor(app, generation, anchor, scale));
    Ok(())
}

/// Saves the overlay's current position (relative to the game window) for next time.
#[tauri::command]
pub fn remember_overlay_position(app: AppHandle) -> Result<(), String> {
    let window = overlay_window(&app)?;
    let game = win::game_client_rect().ok_or("game window not found")?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let mut current = settings::current(&app);
    current.overlay.position = Some(settings::Offset { x: pos.x - game.left, y: pos.y - game.top });
    settings::persist(&app, current)
}

/// Pinned overlay whose content changed (a currency ticked…): its height follows the content
/// (logical pixels), as far as the bottom of the game window. Position and width are kept.
#[tauri::command]
pub fn fit_overlay_height(app: AppHandle, content_height: f64) -> Result<(), String> {
    let window = overlay_window(&app)?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let room = win::game_client_rect().map_or(i32::MAX, |game| game.top + game.height - pos.y).max(1);
    let height = ((content_height * scale).ceil() as i32).clamp(1, room) as u32;
    if height != size.height {
        window.set_size(PhysicalSize::new(size.width, height)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn set_overlay_pinned(app: AppHandle, pinned: bool) {
    app.state::<OverlayState>().pinned.store(pinned, Ordering::SeqCst);
}

#[tauri::command]
pub fn hide_overlay(app: AppHandle) {
    hide(&app);
}

pub fn hide(app: &AppHandle) {
    if is_visible(app) {
        crate::debug::line("[overlay] hidden");
    }
    let state = app.state::<OverlayState>();
    state.generation.fetch_add(1, Ordering::SeqCst);
    state.pinned.store(false, Ordering::SeqCst);
    state.visible.store(false, Ordering::SeqCst);
    let _ = app.emit_to(OVERLAY_LABEL, "overlay-hidden", ());
    let Some(window) = app.get_webview_window(OVERLAY_LABEL) else { return };
    // Shown with ShowWindow (to avoid stealing focus), so Tauri doesn't know it is
    // visible and its hide() would be a no-op: hide it the same way.
    if let Some(hwnd) = overlay_hwnd(&window) {
        // SAFETY: valid window handle.
        let _ = unsafe { ShowWindow(HWND(hwnd as _), SW_HIDE) };
    }
}

fn watch_cursor(app: AppHandle, generation: u64, anchor: Anchor, scale: f64) {
    let Some(window) = app.get_webview_window(OVERLAY_LABEL) else { return };
    let overlay = overlay_hwnd(&window).unwrap_or_default();
    let game = win::find_game_window().map(|h| h.0 as isize).unwrap_or_default();
    let threshold = CLOSE_DISTANCE * scale;
    let shortcuts = settings::current(&app).shortcuts;
    let keep_open = VIRTUAL_KEY(shortcuts.keep_open.vk as u16);
    // Holding the shortcut that opened the overlay keeps it open too (a mouse button bound to
    // a key, for instance): a mouse button is swallowed by the hook, so the hook tracks it.
    let opener = if anchor.trade {
        if anchor.sticky { &shortcuts.trade_search } else { &shortcuts.trade_site }
    } else if anchor.sticky {
        &shortcuts.mod_check_sticky
    } else {
        &shortcuts.mod_check
    };
    let opener_key = (!opener.is_mouse() && opener.is_set()).then_some(VIRTUAL_KEY(opener.vk as u16));
    let opener_held = || opener_key.map_or_else(crate::hotkeys::action_button_held, is_key_down);
    let state = app.state::<OverlayState>();
    let is_current = || state.generation.load(Ordering::SeqCst) == generation;
    // Ignore a button already down when the overlay appears.
    let mut was_down = mouse_button_down();
    let mut origin = anchor.cursor;
    // A drag that began on the overlay (moving or resizing it) keeps it open until released,
    // even when the cursor goes past its edges.
    let mut drag_from_inside = false;
    let reason;

    loop {
        sleep(WATCH_INTERVAL);
        if !is_current() {
            return;
        }
        if state.pinned.load(Ordering::SeqCst) {
            // Pinned: only the close button hides it. Once unpinned, measure
            // the "moved away" distance from where the cursor is then.
            origin = cursor_pos();
            was_down = mouse_button_down();
            continue;
        }
        let fg = foreground();
        if fg != game && fg != overlay {
            reason = "focus left the game"; // Alt-Tab or another window took focus.
            break;
        }
        let (cx, cy) = cursor_pos();
        let rect = win::window_rect(overlay); // Live: the user may have moved or resized it.
        let inside = cx >= rect.left && cx < rect.right && cy >= rect.top && cy < rect.bottom;
        let down = mouse_button_down();
        let clicked = down && !was_down;
        was_down = down;
        if clicked && !inside {
            reason = "click outside";
            break;
        }
        if clicked {
            drag_from_inside = true;
        }
        if !down {
            drag_from_inside = false;
        }
        if drag_from_inside {
            // Moved away from the item meanwhile: measure the distance from where the drag ended.
            origin = (cx, cy);
            continue;
        }
        let held = is_key_down(keep_open) || opener_held() || crate::mod_check_repeating();
        if fg == overlay || inside || anchor.sticky || held {
            continue; // Interacting with the overlay, opened to stay, or a keep-open key held.
        }
        let distance = (((cx - origin.0).pow(2) + (cy - origin.1).pow(2)) as f64).sqrt();
        if distance > threshold {
            reason = "cursor moved away";
            break;
        }
    }
    // Development only (cfg! rather than #[cfg], so release builds don't warn about `reason`).
    if cfg!(debug_assertions) {
        eprintln!("[overlay] hidden: {reason}");
    }
    crate::debug::line(format!("[overlay] closing: {reason}"));
    if is_current() {
        hide(&app);
    }
}
