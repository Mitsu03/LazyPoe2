//! Copies the hovered item's text from Path of Exile 2.
//!
//! GGG compliance: one user key press triggers exactly one in-game action,
//! the game's own advanced copy (Ctrl+Alt+C). We never read game memory or
//! network traffic; the only data source is the clipboard.

use std::thread::sleep;
use std::time::{Duration, Instant};

use windows::Win32::UI::Input::KeyboardAndMouse::{
    INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY, VK_C,
    VK_CONTROL, VK_MENU, VK_SHIFT,
};

use crate::win::is_key_down;

const CLIPBOARD_TIMEOUT: Duration = Duration::from_millis(500);
const CLIPBOARD_POLL: Duration = Duration::from_millis(10);

/// Sends Ctrl+Alt+C to the game and returns the copied item text.
/// The user's previous clipboard text is restored afterwards.
pub fn copy_hovered_item() -> Result<String, String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    let previous = clipboard.get_text().ok();
    clipboard.clear().map_err(|e| e.to_string())?;

    send_advanced_copy();

    let started = Instant::now();
    let result = loop {
        if let Ok(text) = clipboard.get_text()
            && (text.starts_with("Item Class:") || text.starts_with("Classe d"))
        {
            break Ok(text);
        }
        if started.elapsed() > CLIPBOARD_TIMEOUT {
            break Err("No item text on the clipboard (is the cursor over an item?)".to_string());
        }
        sleep(CLIPBOARD_POLL);
    };

    if let Some(previous) = previous {
        let _ = clipboard.set_text(previous);
    }
    result
}

/// Time between the injected key events. Sent all at once, the game (which reads the keyboard
/// once per frame) can miss the Alt release: it then believes Alt is still held and leaves the
/// item's detailed tooltip open and stuck. Same keys, same single copy, just spaced out.
pub(crate) const KEY_GAP: Duration = Duration::from_millis(25);

/// Presses Ctrl+Alt+C once. The user may still hold modifiers of their own
/// shortcut: Ctrl/Alt already down are reused (and left down), Shift is lifted
/// during the copy and restored afterwards.
fn send_advanced_copy() {
    let ctrl_held = is_key_down(VK_CONTROL);
    let alt_held = is_key_down(VK_MENU);
    let shift_held = is_key_down(VK_SHIFT);

    let mut inputs = Vec::new();
    if shift_held {
        inputs.push(key(VK_SHIFT, true));
    }
    if !ctrl_held {
        inputs.push(key(VK_CONTROL, false));
    }
    if !alt_held {
        inputs.push(key(VK_MENU, false));
    }
    inputs.push(key(VK_C, false));
    inputs.push(key(VK_C, true));
    if !alt_held {
        inputs.push(key(VK_MENU, true));
    }
    if !ctrl_held {
        inputs.push(key(VK_CONTROL, true));
    }
    if shift_held {
        inputs.push(key(VK_SHIFT, false));
    }

    for (i, input) in inputs.iter().enumerate() {
        if i > 0 {
            sleep(KEY_GAP);
        }
        // SAFETY: a fully initialised keyboard event.
        unsafe {
            SendInput(std::slice::from_ref(input), std::mem::size_of::<INPUT>() as i32);
        }
    }
}

pub(crate) fn key(vk: VIRTUAL_KEY, up: bool) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}
