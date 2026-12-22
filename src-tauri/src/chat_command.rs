//! Chat commands (Options → Chat commands): one key press (/hideout) or one click (/played, the
//! Wealth panel's button) types a chat command in the game and sends it, like Exiled Exchange does.
//! The commands are constants of the callers: no window can have other text typed.
//!
//! It presses Enter, pastes the command and presses Enter again, once: one press or click, one
//! command. GGG's developer docs: "sending a single chat message or command counts as one action"
//! (https://www.pathofexile.com/developer/docs). Off by default, each with its own switch.

use std::thread::sleep;
use std::time::Duration;

use windows::Win32::UI::Input::KeyboardAndMouse::{INPUT, SendInput, VK_CONTROL, VK_MENU, VK_RETURN, VK_SHIFT, VK_V};

use crate::item_copy::key;
use crate::win::is_key_down;

/// Time for the game to read the pasted text before the clipboard gets the user's text back.
const PASTE_DELAY: Duration = Duration::from_millis(150);

/// Types `command` in the game's chat and sends it. The user's clipboard text is restored afterwards.
pub fn send(command: &str) -> Result<(), String> {
    let (previous, sequence) = {
        let _guard = clipboard_win::Clipboard::new_attempts(10).map_err(|_| "Clipboard is busy".to_string())?;
        let mut bytes = Vec::new();
        let previous = clipboard_win::raw::get_string(&mut bytes).ok().and_then(|_| String::from_utf8(bytes).ok());
        clipboard_win::raw::set_string(command).map_err(|_| "Could not write the chat command to the clipboard".to_string())?;
        // SAFETY: metadata only; lock keeps the command and its sequence together.
        (previous, unsafe { windows::Win32::System::DataExchange::GetClipboardSequenceNumber() })
    };
    let mut inputs = Vec::new();
    // Modifiers still held from the user's shortcut would change the keys (Alt + Enter: full screen).
    for vk in [VK_CONTROL, VK_MENU, VK_SHIFT] {
        if is_key_down(vk) {
            inputs.push(key(vk, true));
        }
    }
    inputs.extend([
        key(VK_RETURN, false),
        key(VK_RETURN, true),
        key(VK_CONTROL, false),
        key(VK_V, false),
        key(VK_V, true),
        key(VK_CONTROL, true),
        key(VK_RETURN, false),
        key(VK_RETURN, true),
    ]);
    // The last check before typing: never into another application.
    if !crate::win::is_game_focused() {
        if let Some(previous) = previous {
            restore_if_owned(sequence, command, &previous);
        }
        return Err("the game isn't in front, nothing was typed".into());
    }
    // All at once, like Exiled Exchange: the game reads them in the same frame or so, and the
    // chat opens and closes before it is drawn. One SendInput call keeps them in order, with no
    // other input in between.
    // SAFETY: fully initialised keyboard events.
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    // Restore after partial SendInput too, once the game has had time to consume any paste.
    sleep(PASTE_DELAY);
    if let Some(previous) = previous {
        restore_if_owned(sequence, command, &previous);
    }
    if sent as usize != inputs.len() {
        return Err(format!("{sent} of {} key events sent", inputs.len()));
    }
    Ok(())
}

fn restore_if_owned(sequence: u32, command: &str, previous: &str) {
    // Keep the clipboard locked across comparison and replacement: no concurrent copy can
    // slip between them. Failure to acquire it leaves the user's clipboard untouched.
    let Ok(_guard) = clipboard_win::Clipboard::new_attempts(10) else { return };
    // SAFETY: metadata only, with the clipboard locked.
    if unsafe { windows::Win32::System::DataExchange::GetClipboardSequenceNumber() } != sequence { return; }
    let mut current = Vec::new();
    if clipboard_win::raw::get_string(&mut current).is_ok() && current == command.as_bytes() {
        let _ = clipboard_win::raw::set_string(previous);
    }
}
