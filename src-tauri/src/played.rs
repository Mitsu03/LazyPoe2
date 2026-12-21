//! The game's answers to /played, read from its log (Client.txt): read-only, and only those lines.
//! Nothing else of the log leaves this file.
//!
//! The user types /played in the game, or clicks "Send /played" in the Wealth panel: off by default
//! (Options → Chat commands, see chat_command.rs). One click sends it once; no read of the screen.

use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::Manager;
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_SZ, RegGetValueW};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_RETURN, VK_SPACE};
use windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow;
use windows::core::HSTRING;

use crate::win;

/// How much of the end of the log is read (it can be over 100 MB).
const TAIL: u64 = 8 * 1024 * 1024;

/// One answer: the log's local time, and the time played as the game writes it.
#[derive(Debug, PartialEq, Serialize)]
pub struct Answer {
    /// "2026/12/13 20:50:08"
    at: String,
    /// "1 day, 6 hours, 48 minutes, and 50 seconds."
    text: String,
}

/// A line of the game itself: "<date> <time> <ms> <id> [INFO Client <pid>] : You have played for …".
/// Chat has the sender's name before the colon, so nobody can write such a line.
fn answer(line: &str) -> Option<Answer> {
    let (head, rest) = line.split_once(" [INFO Client ")?;
    let (pid, message) = rest.split_once("] : ")?;
    let text = message.strip_prefix("You have played for ")?.trim_end();
    let mut words = head.split(' ');
    let (date, time) = (words.next()?, words.next()?);
    let valid = words.count() == 2 && !pid.is_empty() && pid.bytes().all(|b| b.is_ascii_digit());
    valid.then(|| Answer { at: format!("{date} {time}"), text: text.into() })
}

fn answers(path: &Path) -> std::io::Result<Vec<Answer>> {
    answers_since(path, 0)
}

/// The answers written after that many bytes of the log (in its last part at most).
fn answers_since(path: &Path, from: u64) -> std::io::Result<Vec<Answer>> {
    let mut file = std::fs::File::open(path)?;
    let start = file.metadata()?.len().saturating_sub(TAIL).max(from);
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(TAIL).read_to_end(&mut bytes)?;
    Ok(String::from_utf8_lossy(&bytes).lines().filter_map(answer).collect())
}

/// A text value of the current user's registry.
fn registry(key: &str, value: &str) -> Option<String> {
    let mut buffer = [0u16; 1024];
    let mut size = size_of_val(&buffer) as u32;
    // SAFETY: the buffer and its size in bytes are valid for the call.
    let result = unsafe {
        RegGetValueW(HKEY_CURRENT_USER, &HSTRING::from(key), &HSTRING::from(value), RRF_RT_REG_SZ, None, Some(buffer.as_mut_ptr().cast()), Some(&mut size))
    };
    result.is_ok().then(|| String::from_utf16_lossy(&buffer[..size as usize / 2]).trim_end_matches('\0').to_string())
}

/// The folders in Steam's libraryfolders.vdf: lines like `"path"  "E:\\SteamLibrary"`.
fn steam_libraries(vdf: &str) -> Vec<PathBuf> {
    vdf.lines()
        .filter_map(|line| line.trim().strip_prefix("\"path\"")?.trim().strip_prefix('"')?.strip_suffix('"'))
        .map(|path| PathBuf::from(path.replace("\\\\", "\\")))
        .collect()
}

/// The log the game wrote to last, among the places it is installed in (its own launcher, Steam).
fn client_log() -> Option<PathBuf> {
    let mut folders: Vec<PathBuf> = registry(r"Software\GrindingGearGames\Path of Exile 2", "InstallLocation").map(PathBuf::from).into_iter().collect();
    if let Some(programs) = std::env::var_os("ProgramFiles(x86)") {
        folders.push(Path::new(&programs).join(r"Grinding Gear Games\Path of Exile 2"));
    }
    if let Some(steam) = registry(r"Software\Valve\Steam", "SteamPath").map(PathBuf::from) {
        let listed = std::fs::read_to_string(steam.join(r"steamapps\libraryfolders.vdf")).unwrap_or_default();
        let libraries = steam_libraries(&listed).into_iter().chain([steam]);
        folders.extend(libraries.map(|l| l.join(r"steamapps\common\Path of Exile 2")));
    }
    folders
        .into_iter()
        .map(|folder| folder.join(r"logs\Client.txt"))
        .filter_map(|path| Some((std::fs::metadata(&path).ok()?.modified().ok()?, path)))
        .max()
        .map(|(_, path)| path)
}

/// The answers in the end of the log, oldest first (none: no log, or /played not typed lately).
#[tauri::command]
pub async fn played_answers() -> Result<Vec<Answer>, String> {
    tauri::async_runtime::spawn_blocking(|| match client_log() {
        Some(path) => answers(&path).map_err(|e| format!("The game's log can't be read: {e}")),
        None => Ok(Vec::new()),
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A completed manual request may return only from the game, never from another application.
fn return_from_played(app: tauri::AppHandle) {
    if win::find_game_window().is_some_and(|game| win::foreground() == game.0 as isize && win::is_game_process(game))
        && let Some(window) = app.get_webview_window("main")
    {
        // No unminimize: minimizing is an explicit choice to leave.
        if window.is_minimized().unwrap_or(true) { return; }
        let _ = window.show();
        let _ = window.set_focus();
    }
}

const COMMAND: &str = "/played";
/// How long the game has to come to the front, and then to answer.
const FOCUS_WAIT: Duration = Duration::from_millis(1500);
const ANSWER_WAIT: Duration = Duration::from_secs(5);

/// What one click does, apart so that its order can be tested without a game.
trait Game {
    /// The log and its length: only what comes after it can be the answer.
    fn log_end(&self) -> Option<(PathBuf, u64)>;
    fn is_minimized(&self) -> Option<bool>;
    /// Brings the game to the front; false when it isn't there in the end.
    fn bring_to_front(&self) -> bool;
    fn send(&self) -> Result<(), String>;
    /// Waits for an answer written after that point; false when there is none in time.
    fn answered(&self, log: &Path, from: u64) -> bool;
}

/// One click: sends the command once at most, and only to the game.
fn send_once(busy: &'static AtomicBool, enabled: bool, game: &impl Game) -> Result<(), String> {
    if !enabled {
        return Err("Turn on the /played button in Options, Chat commands.".into());
    }
    // A second click while the first one is being done: refused, not queued.
    let _busy = crate::Busy::start(busy).ok_or("/played is already being sent.")?;
    if game.is_minimized().ok_or("Path of Exile 2 isn't running. Nothing was sent.")? {
        return Err("The game is minimized. Nothing was sent.".into());
    }
    let (log, end) = game.log_end().ok_or("The game's log wasn't found. Nothing was sent.")?;
    if !game.bring_to_front() {
        return Err("The game didn't come to the front. Nothing was sent.".into());
    }
    game.send().map_err(|e| format!("/played wasn't sent: {e}."))?;
    if game.answered(&log, end) { Ok(()) } else { Err("/played was sent, but the game's log shows no answer.".into()) }
}

struct RealGame;

impl Game for RealGame {
    fn log_end(&self) -> Option<(PathBuf, u64)> {
        let path = client_log()?;
        let end = std::fs::metadata(&path).ok()?.len();
        Some((path, end))
    }

    fn is_minimized(&self) -> Option<bool> {
        win::is_game_minimized()
    }

    fn bring_to_front(&self) -> bool {
        let Some(game) = win::find_game_window().filter(|&w| win::is_game_process(w)) else { return false };
        let start = Instant::now();
        let mut ready_since = None;
        while start.elapsed() < FOCUS_WAIT {
            // Only from our own window (the click's): never takes the front from another application.
            if win::foreground_is_ours() {
                // SAFETY: plain Win32 call on the game's window handle.
                let _ = unsafe { SetForegroundWindow(game) };
            }
            // The key that pressed the button must be released, or the game would get it too.
            if win::foreground() == game.0 as isize && ![VK_RETURN, VK_SPACE].into_iter().any(win::is_key_down) {
                // A moment in front: the game ignores keys while it is being activated.
                if ready_since.get_or_insert_with(Instant::now).elapsed() >= Duration::from_millis(120) {
                    return true;
                }
            } else {
                ready_since = None;
            }
            std::thread::sleep(Duration::from_millis(15));
        }
        false
    }

    fn send(&self) -> Result<(), String> {
        crate::chat_command::send(COMMAND)
    }

    fn answered(&self, log: &Path, from: u64) -> bool {
        let start = Instant::now();
        while start.elapsed() < ANSWER_WAIT {
            if answers_since(log, from).is_ok_and(|found| !found.is_empty()) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        false
    }
}

/// Window phases of the same manual request. Neither phase sends any game input.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlayedWindowAction { Hide, Return }

/// Only the default phase sends the constant /played; no caller can supply game text.
/// The existing IPC also handles temporary dismissal/return without adding window permissions.
#[tauri::command]
pub async fn send_played(app: tauri::AppHandle, window_action: Option<PlayedWindowAction>) -> Result<(), String> {
    if let Some(action) = window_action {
        match action {
            PlayedWindowAction::Hide => {
                // Ignore a queued outside-focus event after the window has already returned.
                if !win::foreground_is_ours() && let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }
            PlayedWindowAction::Return => return_from_played(app),
        }
        return Ok(());
    }
    static SENDING: AtomicBool = AtomicBool::new(false);
    tauri::async_runtime::spawn_blocking(move || {
        let result = send_once(&SENDING, crate::settings::current(&app).played_command, &RealGame);
        crate::debug::line(format!("[chat] /played button: {}", result.as_ref().err().map_or("answered", |e| e)));
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    /// A game that counts what is sent to it.
    struct Fake { running: Option<bool>, log: bool, front: bool, types: bool, answers: bool, sent: Cell<u32>, waited: Cell<u32>, during: fn(&Fake) }
    const FINE: Fake = Fake { running: Some(false), log: true, front: true, types: true, answers: true, sent: Cell::new(0), waited: Cell::new(0), during: |_| {} };
    impl Game for Fake {
        fn log_end(&self) -> Option<(PathBuf, u64)> { self.log.then(|| (PathBuf::new(), 7)) }
        fn is_minimized(&self) -> Option<bool> { self.running }
        fn bring_to_front(&self) -> bool { self.front }
        fn send(&self) -> Result<(), String> {
            self.sent.set(self.sent.get() + 1);
            (self.during)(self);
            if self.types { Ok(()) } else { Err("the game isn't in front, nothing was typed".into()) }
        }
        fn answered(&self, _: &Path, from: u64) -> bool {
            assert_eq!(from, 7);
            self.waited.set(self.waited.get() + 1);
            self.answers
        }
    }

    #[test]
    fn one_click_sends_once_and_only_to_the_game_in_front() {
        static BUSY: AtomicBool = AtomicBool::new(false);
        // (enabled, game, times sent, times the answer is waited for, part of the error)
        for (enabled, game, sent, waited, error) in [
            (true, FINE, 1, 1, ""),
            (false, FINE, 0, 0, "Turn on"),
            (true, Fake { running: None, ..FINE }, 0, 0, "isn't running"),
            (true, Fake { running: Some(true), ..FINE }, 0, 0, "minimized"),
            (true, Fake { log: false, ..FINE }, 0, 0, "log wasn't found"),
            (true, Fake { front: false, ..FINE }, 0, 0, "didn't come to the front"),
            (true, Fake { types: false, ..FINE }, 1, 0, "wasn't sent"),
            (true, Fake { answers: false, ..FINE }, 1, 1, "no answer"),
        ] {
            let result = send_once(&BUSY, enabled, &game);
            assert_eq!((game.sent.get(), game.waited.get()), (sent, waited), "{error}");
            match result {
                Ok(()) => assert!(error.is_empty()),
                Err(e) => assert!(!error.is_empty() && e.contains(error), "{e}"),
            }
        }
    }

    #[test]
    fn a_double_click_sends_once() {
        static BUSY: AtomicBool = AtomicBool::new(false);
        let game = Fake { during: |game| assert!(send_once(&BUSY, true, game).unwrap_err().contains("already")), ..FINE };
        assert!(send_once(&BUSY, true, &game).is_ok());
        assert_eq!(game.sent.get(), 1);
    }

    #[test]
    fn only_an_answer_written_after_the_click_counts() {
        let path = std::env::temp_dir().join(format!("lazypoe2-played-new-{}.txt", std::process::id()));
        std::fs::write(&path, format!("{LINE}\r\n")).unwrap();
        let end = std::fs::metadata(&path).unwrap().len();
        assert!(answers_since(&path, end).unwrap().is_empty());
        std::fs::write(&path, format!("{LINE}\r\nother\r\n{LINE}\r\n")).unwrap();
        let found = answers_since(&path, end).unwrap().len();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(found, 1);
    }

    const LINE: &str = "2026/12/13 20:50:08 166149328 3ef23181 [INFO Client 13532] : You have played for 1 day, 6 hours, 48 minutes, and 50 seconds.";

    #[test]
    fn keeps_only_the_games_own_answers() {
        let found = answer(LINE).unwrap();
        assert_eq!(found, Answer { at: "2026/12/13 20:50:08".into(), text: "1 day, 6 hours, 48 minutes, and 50 seconds.".into() });
        for other in [
            "2026/12/13 20:50:08 166149328 3ef23181 [INFO Client 13532] Someone: You have played for 9 hours.",
            "2026/12/13 20:50:08 166149328 3ef23181 [INFO Client 13532] #Someone: x [INFO Client 1] : You have played for 9 hours.",
            "2026/12/13 20:50:08 166149328 3ef23181 [INFO Client 13532] : AFK mode is now ON.",
            "You have played for 9 hours.",
            "",
        ] {
            assert_eq!(answer(other), None, "{other}");
        }
    }

    #[test]
    fn reads_the_end_of_a_log_cut_anywhere() {
        let path = std::env::temp_dir().join(format!("lazypoe2-played-{}.txt", std::process::id()));
        // Longer than what is read, with text that isn't UTF-8 at the cut.
        let mut log = vec![0xE9u8; TAIL as usize];
        log.extend_from_slice(format!("\r\n{LINE}\r\nother\r\n{LINE}\r\n").as_bytes());
        std::fs::write(&path, log).unwrap();
        let found = answers(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(found.len(), 2);
        assert!(found[0].text.ends_with("50 seconds."));
    }

    #[test]
    fn finds_steams_other_libraries() {
        let vdf = "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"C:\\\\Games\\\\Steam\"\n\t\t\"label\"\t\t\"\"\n\t}\n}";
        assert_eq!(steam_libraries(vdf), [PathBuf::from(r"C:\Games\Steam")]);
    }

    /// This PC's log, counts only: `cargo test played -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn finds_this_pcs_log() {
        let path = client_log().expect("no game log found");
        println!("log found, {} answers in its end", answers(&path).unwrap().len());
    }
}
