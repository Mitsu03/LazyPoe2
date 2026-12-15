//! Configurable shortcuts: keyboard keys (RegisterHotKey, via the global-shortcut
//! plugin) and mouse buttons (low-level mouse hook). Shortcuts are only active
//! while the game (or the overlay) is in front, so they never interfere with
//! other applications.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_MENU, VK_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetMessageW, LLMHF_INJECTED, MSG, MSLLHOOKSTRUCT, SetWindowsHookExW, WH_MOUSE_LL, WM_LBUTTONDOWN,
    WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_XBUTTONDOWN, WM_XBUTTONUP,
};

use crate::overlay;
use crate::settings::{self, Binding};
use crate::win::{is_game_focused, is_key_down};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Action {
    ModCheck,
    /// Mod check whose overlay stays open when the mouse moves away.
    ModCheckSticky,
    CloseOverlay,
    ShowWindow,
}

/// Keyboard shortcuts currently registered, with their action.
#[derive(Default)]
pub struct Registered(Mutex<Vec<(Shortcut, Action)>>);

fn to_shortcut(binding: &Binding) -> Option<Shortcut> {
    if binding.is_mouse() || !binding.is_set() {
        return None;
    }
    let mut text = String::new();
    for modifier in ["Ctrl", "Alt", "Shift"] {
        if binding.has(modifier) {
            text.push_str(&modifier.to_uppercase());
            text.push('+');
        }
    }
    text.push_str(&binding.code.to_uppercase());
    text.parse().ok()
}

/// Bindings that should be active right now, with their action.
fn active_bindings(app: &AppHandle) -> Vec<(Binding, Action)> {
    let shortcuts = settings::current(app).shortcuts;
    let in_game = is_game_focused() || overlay::is_focused(app);
    let mut active = Vec::new();
    if in_game {
        active.push((shortcuts.mod_check, Action::ModCheck));
        active.push((shortcuts.mod_check_sticky, Action::ModCheckSticky));
        if overlay::is_visible(app) {
            active.push((shortcuts.close_overlay, Action::CloseOverlay));
        }
    }
    // Works anywhere, not only in the game.
    if shortcuts.show_window.is_set() {
        active.push((shortcuts.show_window, Action::ShowWindow));
    }
    active
}

pub fn run_action(app: &AppHandle, action: Action) {
    match action {
        Action::ModCheck => crate::on_mod_check(app, false),
        Action::ModCheckSticky => crate::on_mod_check(app, true),
        Action::CloseOverlay => overlay::hide(app),
        Action::ShowWindow => crate::tray::show_main_window(app),
    }
}

/// Called by the global-shortcut plugin when a registered key is pressed.
pub fn on_shortcut(app: &AppHandle, shortcut: &Shortcut) {
    let action = app.state::<Registered>().0.lock().unwrap().iter().find(|(s, _)| s == shortcut).map(|(_, a)| *a);
    if let Some(action) = action {
        run_action(app, action);
    }
}

/// Keeps the registered keyboard shortcuts in sync with focus and settings.
pub fn sync_keyboard_shortcuts(app: AppHandle) {
    loop {
        let desired: Vec<(Shortcut, Action)> = active_bindings(&app)
            .iter()
            .filter_map(|(binding, action)| to_shortcut(binding).map(|s| (s, *action)))
            .collect();
        let state = app.state::<Registered>();
        let mut registered = state.0.lock().unwrap();
        if *registered != desired {
            let shortcuts = app.global_shortcut();
            for (shortcut, _) in registered.iter() {
                let _ = shortcuts.unregister(*shortcut);
            }
            for (shortcut, action) in &desired {
                if let Err(e) = shortcuts.register(*shortcut) {
                    crate::log::line(format!("[hotkeys] cannot register {action:?}: {e}"));
                }
            }
            *registered = desired;
        }
        drop(registered);
        std::thread::sleep(Duration::from_millis(100));
    }
}

// ---- Mouse buttons -------------------------------------------------------

static HOOK_APP: OnceLock<AppHandle> = OnceLock::new();
/// Button-up message to swallow after a swallowed button-down (0 = none).
static SWALLOW_UP: AtomicU32 = AtomicU32::new(0);

/// True while a mouse button bound to a shortcut is held. Windows doesn't see a swallowed
/// button as down, so the hook keeps track of it.
pub fn action_button_held() -> bool {
    SWALLOW_UP.load(Ordering::SeqCst) != 0
}

fn modifiers_match(binding: &Binding) -> bool {
    binding.has("Ctrl") == is_key_down(VK_CONTROL)
        && binding.has("Alt") == is_key_down(VK_MENU)
        && binding.has("Shift") == is_key_down(VK_SHIFT)
}

unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0
        && let Some(app) = HOOK_APP.get()
    {
        // SAFETY: for WH_MOUSE_LL, lparam points to an MSLLHOOKSTRUCT.
        let info = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
        let msg = wparam.0 as u32;
        let x_button = || if (info.mouseData >> 16) & 0xFFFF == 1 { "MouseBack" } else { "MouseForward" };
        let (button, up_msg) = match msg {
            WM_LBUTTONDOWN => (Some("MouseLeft"), WM_LBUTTONUP),
            WM_RBUTTONDOWN => (Some("MouseRight"), WM_RBUTTONUP),
            WM_MBUTTONDOWN => (Some("MouseMiddle"), WM_MBUTTONUP),
            WM_XBUTTONDOWN => (Some(x_button()), WM_XBUTTONUP),
            _ => (None, 0),
        };
        let injected = info.flags & LLMHF_INJECTED != 0;
        if !injected {
            if let Some(button) = button {
                let action = active_bindings(app)
                    .into_iter()
                    .find(|(b, _)| b.code == button && modifiers_match(b))
                    .map(|(_, a)| a);
                if let Some(action) = action {
                    SWALLOW_UP.store(up_msg, Ordering::SeqCst);
                    let app = app.clone();
                    std::thread::spawn(move || run_action(&app, action));
                    return LRESULT(1);
                }
            } else if msg != 0 && SWALLOW_UP.load(Ordering::SeqCst) == msg {
                SWALLOW_UP.store(0, Ordering::SeqCst);
                return LRESULT(1);
            }
        }
    }
    // SAFETY: forwarding the hook call unchanged.
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

/// Installs the low-level mouse hook on its own thread (it needs a message loop).
pub fn start_mouse_hook(app: AppHandle) {
    let _ = HOOK_APP.set(app);
    std::thread::spawn(|| {
        // SAFETY: installs a global low-level hook; the message loop below keeps it alive.
        unsafe {
            if let Err(e) = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), None, 0) {
                crate::log::line(format!("[hotkeys] mouse hook failed: {e}"));
                return;
            }
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {}
        }
    });
}
