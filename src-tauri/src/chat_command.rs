//! Chat commands (Options → Chat commands): one key press (/hideout, the user's own ones) or one
//! click (/played, the Wealth panel's button) types a chat command in the game and sends it, like
//! Exiled Exchange does. /hideout and /played are constants of their callers. The user's own commands
//! and messages are saved in the settings, and only the press of their key sends one (hotkeys.rs), with the text
//! saved then: no Tauri command takes a text to send. `send` refuses anything but one command on one
//! line, or one message on one line (`checked`), whatever the settings hold. A message goes where the
//! game's chat is, public or not, unless it starts with a channel's sign: the options say so.
//!
//! It presses Enter, pastes the command and presses Enter again, once: one press or click, one
//! command. GGG's developer docs: "sending a single chat message or command counts as one action"
//! (https://www.pathofexile.com/developer/docs, read again on 27 December 2026: a macro is "invoked
//! manually by the user", has "one set function" and performs "one action"). So a key has one command,
//! never a list, no repeat while it is held, and a press made while a command is being sent is
//! dropped, not queued. Off by default, each with its own switch.

use std::sync::atomic::AtomicBool;
use std::thread::sleep;
use std::time::Duration;

use windows::Win32::UI::Input::KeyboardAndMouse::{INPUT, SendInput, VK_CONTROL, VK_MENU, VK_RETURN, VK_SHIFT, VK_V};

use crate::item_copy::key;
use crate::settings::{Binding, ChatCommand};
use crate::win::is_key_down;

/// Time for the game to read the pasted text before the clipboard gets the user's text back.
const PASTE_DELAY: Duration = Duration::from_millis(150);

/// The most commands of their own a user can have, and the longest one, in characters. Same as src/chat-commands.ts.
pub const MAX_COMMANDS: usize = 20;
pub const MAX_LENGTH: usize = 100;

/// The command ("/" and a name) or the message as it is typed, or None when it can't be sent: empty,
/// too long, "/" without a name, or not on one line. A line break would send two messages; the
/// invisible characters, some of which change the direction of the text, would show something else
/// than what is sent.
pub fn checked(text: &str) -> Option<&str> {
    let unseen = |c: char| c.is_control() || matches!(c, '\u{200B}'..='\u{200F}' | '\u{2028}'..='\u{202E}' | '\u{2060}'..='\u{2069}' | '\u{FEFF}');
    if text.chars().any(unseen) {
        return None;
    }
    let typed = text.trim();
    let complete = match typed.strip_prefix('/') {
        Some(name) => name.starts_with(|c: char| !c.is_whitespace()),
        None => !typed.is_empty(),
    };
    (complete && typed.chars().count() <= MAX_LENGTH).then_some(typed)
}

/// The text to send for the user's own command `id`, as saved now: None when it was deleted, turned
/// off or can't be sent.
pub fn own(commands: &[ChatCommand], id: u32) -> Option<&str> {
    commands.iter().find(|c| c.id == id && c.enabled).and_then(|c| checked(&c.text))
}

/// The keys `send` presses itself (Enter, Ctrl + V): bound to a chat command, each command sent would
/// press its own shortcut again.
pub fn presses_itself(binding: &Binding) -> bool {
    binding.vk == u32::from(VK_RETURN.0) || (binding.vk == u32::from(VK_V.0) && binding.has("Ctrl"))
}

/// Without the text: a command can hold a player's name, and this goes to the problem recording.
const REFUSED: &str = "not a chat command nor a message, nothing was typed";

/// Types `command` in the game's chat and sends it. The user's clipboard text is restored afterwards.
pub fn send(command: &str) -> Result<(), String> {
    static SENDING: AtomicBool = AtomicBool::new(false);
    let command = checked(command).ok_or(REFUSED)?;
    // Dropped, not queued: one press never sends later.
    let _busy = crate::Busy::start(&SENDING).ok_or("another chat command or message is being sent")?;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_one_command_or_message_on_one_line_is_typed() {
        for (text, typed) in [("/kills", "/kills"), ("  /exit ", "/exit"), ("/invite Someone", "/invite Someone"), ("/한국어", "/한국어"), (" thanks ", "thanks"), ("hello /kills", "hello /kills"), ("@Someone hi", "@Someone hi"), ("%hi", "%hi")] {
            assert_eq!(checked(text), Some(typed));
        }
        // Empty, "/" alone or apart; line breaks and other unseen characters.
        for text in ["", " ", "\u{A0}", "/", "/ ", "/ kills"] {
            assert_eq!(checked(text), None, "{text:?}");
        }
        for text in ["/kills\n/exit", "/kills\r\n", "\n/kills", "/kills\r", "/a\tb", "/a\u{0}", "/a\u{85}b", "/a\u{2028}b", "/a\u{2029}b", "/a\u{202E}b", "thanks\nbye", "\u{200B}", "a\u{200E}b", "a\u{2060}b", "a\u{FEFF}b"] {
            assert_eq!(checked(text), None, "{text:?}");
        }
        assert!(checked(&format!("/{}", "é".repeat(MAX_LENGTH - 1))).is_some());
        assert!(checked(&format!("/{}", "é".repeat(MAX_LENGTH))).is_none());
        assert!(checked(&"é".repeat(MAX_LENGTH)).is_some() && checked(&"é".repeat(MAX_LENGTH + 1)).is_none());
        for ours in ["/hideout", "/played"] {
            assert_eq!(checked(ours), Some(ours));
        }
    }

    #[test]
    fn a_refused_text_never_reaches_the_keyboard_nor_the_message() {
        let error = send("/kills Someone\n/exit").unwrap_err();
        assert_eq!(error, REFUSED);
    }

    #[test]
    fn the_text_sent_is_the_one_saved_now() {
        let mut commands = vec![
            ChatCommand { id: 4, text: "/kills".into(), enabled: true, ..Default::default() },
            ChatCommand { id: 2, text: "/exit".into(), enabled: false, ..Default::default() },
        ];
        assert_eq!(own(&commands, 4), Some("/kills"));
        assert_eq!(own(&commands, 2), None);
        assert_eq!(own(&commands, 9), None);
        commands[0].text = "/passives".into();
        assert_eq!(own(&commands, 4), Some("/passives"));
        commands.remove(0);
        assert_eq!(own(&commands, 4), None);
    }

    #[test]
    fn the_keys_it_presses_are_not_shortcuts() {
        let bind = |vk, modifiers: &[&str]| Binding { code: "x".into(), vk, modifiers: modifiers.iter().map(|m| m.to_string()).collect(), label: String::new() };
        for refused in [bind(0x0D, &[]), bind(0x0D, &["Ctrl"]), bind(0x56, &["Ctrl"]), bind(0x56, &["Ctrl", "Alt"])] {
            assert!(presses_itself(&refused));
        }
        for fine in [bind(0x56, &["Alt"]), bind(0x56, &[]), bind(0x74, &[]), Binding::none()] {
            assert!(!presses_itself(&fine));
        }
    }
}
