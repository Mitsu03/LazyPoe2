//! Chat commands (Options → Chat commands): one key types a chat command (/hideout) in the game
//! and sends it, like Exiled Exchange does.
//!
//! NOT compliant with GGG's rule "one key press = one action in the game": it presses Enter,
//! pastes the command and presses Enter again. Off by default; the user turns it on, after a
//! warning, at their own risk. The rest of LazyPoe2 keeps to the rule.

use std::thread::sleep;
use std::time::Duration;

use windows::Win32::UI::Input::KeyboardAndMouse::{INPUT, SendInput, VK_CONTROL, VK_MENU, VK_RETURN, VK_SHIFT, VK_V};

use crate::item_copy::key;
use crate::win::is_key_down;

/// Time for the game to read the pasted text before the clipboard gets the user's text back.
const PASTE_DELAY: Duration = Duration::from_millis(150);

/// Types `command` in the game's chat and sends it. The user's clipboard text is restored afterwards.
pub fn send(command: &str) -> Result<(), String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    let previous = clipboard.get_text().ok();
    clipboard.set_text(command.to_string()).map_err(|e| e.to_string())?;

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
    // All at once, like Exiled Exchange: the game reads them in the same frame or so, and the
    // chat opens and closes before it is drawn. One SendInput call keeps them in order, with no
    // other input in between.
    // SAFETY: fully initialised keyboard events.
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    if sent as usize != inputs.len() {
        return Err(format!("{sent} of {} key events sent", inputs.len()));
    }

    sleep(PASTE_DELAY);
    if let Some(previous) = previous {
        let _ = clipboard.set_text(previous);
    }
    Ok(())
}
