//! Travel to a seller's hideout from the trade results: whether the user turned it on, and their
//! trade-site login (POESESSID), which the site's own button needs too. The request is in trade.rs.
//!
//! - Off until the user accepts its warning (Options → Price check). `NOTICE` is the version of that
//!   warning: when what it says changes for good, raise it, and everybody has to accept again.
//! - The login is encrypted with Windows (DPAPI, this Windows user only), in its own file: never in
//!   settings.json, a backup, the logs or the diagnostic info, and never sent to the windows, which
//!   only know whether there is one.
//! - Sent only to www.pathofexile.com (`with_login` in trade.rs): with a travel, and with every search
//!   and its listings while this is on.
//! - Turning it off or signing out deletes it. While it is off, none is kept.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{HLOCAL, LocalFree};
use windows::Win32::Security::Cryptography::{CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData};

use crate::settings::{self, Settings};

/// The version of the warning shown now.
const NOTICE: u32 = 1;

const FILE: &str = "travel-login.bin";
const FILES: [&str; 2] = [FILE, "travel-login.bin.tmp"];
/// The login of LazyPoe2 0.3.34 and before, given under another warning: deleted without being read.
const OLD_FILES: [&str; 2] = ["trade-login.bin", "trade-login.bin.tmp"];

pub const REFUSED: &str = "The trade site refused your login, so LazyPoe2 won't send it again. If it expired, save a new one in Options → Price check.";

pub const IGNORED: &str = "Login not recognised or expired: searches go without your account. Save a new one in Options → Price check.";

/// Read once, kept in memory while the app runs.
static SESSION: Mutex<Option<Option<String>>> = Mutex::new(None);
/// What the site's answers say of the saved login. In memory only: asked again at the next start.
static STATE: Mutex<LoginState> = Mutex::new(LoginState::Unknown);

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LoginState {
    /// Nothing said it yet.
    Unknown,
    /// The site gave tickets, which only a logged-in account gets.
    Recognised,
    /// The site ignored it (expired, most likely): not sent again until another one is saved.
    Ignored,
    /// 401 or 403: not sent again until another one is saved.
    Refused,
}

#[derive(Clone, Debug, Serialize)]
pub struct TravelStatus {
    pub on: bool,
    /// Whether a login is saved (the value itself never leaves the backend).
    pub login: bool,
    /// What the site made of it.
    pub state: LoginState,
}

fn accepted(settings: &Settings) -> bool {
    settings.travel_accepted == NOTICE
}

pub fn on(app: &AppHandle) -> bool {
    accepted(&settings::current(app))
}

fn folder(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok()
}

fn protect(data: &[u8], encrypt: bool) -> Option<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: valid input blob; the output is allocated by Windows and freed below.
    unsafe {
        let ok = if encrypt {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        };
        ok.ok()?;
        let bytes = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as _)));
        Some(bytes)
    }
}

fn saved(app: &AppHandle) -> Option<String> {
    let mut session = SESSION.lock().unwrap_or_else(|e| e.into_inner());
    session
        .get_or_insert_with(|| {
            let bytes = std::fs::read(folder(app)?.join(FILE)).ok()?;
            String::from_utf8(protect(&bytes, false)?).ok()
        })
        .clone()
}

/// The login to send: none while travel is off, nor once the site refused or ignored it.
pub fn usable(app: &AppHandle) -> Option<String> {
    to_send(on(app), stopped(state()).is_some(), || saved(app))
}

fn to_send(on: bool, stopped: bool, saved: impl FnOnce() -> Option<String>) -> Option<String> {
    if on && !stopped { saved() } else { None }
}

pub fn state() -> LoginState {
    *STATE.lock().unwrap_or_else(|e| e.into_inner())
}

/// Why this login isn't sent any more, in words.
pub fn stopped(state: LoginState) -> Option<&'static str> {
    match state {
        LoginState::Refused => Some(REFUSED),
        LoginState::Ignored => Some(IGNORED),
        LoginState::Unknown | LoginState::Recognised => None,
    }
}

/// What an answer to a request that carried `login` says of it. Whether that changed something: an
/// answer that comes after another login was saved doesn't count.
pub fn learned(login: &str, now: LoginState) -> bool {
    let session = SESSION.lock().unwrap_or_else(|e| e.into_inner());
    if matches!(&*session, Some(saved) if saved.as_deref() != Some(login)) {
        return false;
    }
    let mut state = STATE.lock().unwrap_or_else(|e| e.into_inner());
    if *state == now || stopped(*state).is_some() {
        return false;
    }
    *state = now;
    crate::log::line(match now {
        LoginState::Recognised => "Trade login: account recognised YES.",
        LoginState::Ignored => "Trade login: account recognised NO, not sent again: searches go without it.",
        LoginState::Refused => "Trade login: REFUSED by the trade site, not sent again: searches go without it.",
        LoginState::Unknown => "Trade login: account recognised unknown.",
    });
    true
}

/// Writes `bytes` to a temporary file, then moves it over `file`: a write that fails leaves the
/// login saved before as it was.
fn replace_file(file: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = file.with_extension("bin.tmp");
    let written = std::fs::write(&tmp, bytes).and_then(|()| std::fs::rename(&tmp, file));
    if written.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    written.map_err(|e| e.to_string())
}

/// Whether there was one to delete. Tries them all, even when one can't be deleted.
fn delete_in(dir: &Path, names: &[&str]) -> std::io::Result<bool> {
    let mut deleted = false;
    let mut failed = None;
    for name in names {
        match std::fs::remove_file(dir.join(name)) {
            Ok(()) => deleted = true,
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => failed = Some(e),
        }
    }
    failed.map_or(Ok(deleted), Err)
}

/// The login files to delete at startup: the old one always, today's while travel is off.
fn unused_files(on: bool) -> Vec<&'static str> {
    OLD_FILES.into_iter().chain(FILES.into_iter().filter(|_| !on)).collect()
}

pub fn delete_unused_logins(app: &AppHandle) {
    let Some(dir) = folder(app) else { return };
    match delete_in(&dir, &unused_files(on(app))) {
        Ok(true) => crate::log::line("Unused trade-site login deleted."),
        Ok(false) => {}
        Err(e) => crate::log::line(format!("Unused trade-site login NOT deleted: {e}")),
    }
}

fn delete_login(app: &AppHandle) -> Result<(), String> {
    // Forgotten at once, even if the file can't be deleted.
    *SESSION.lock().unwrap_or_else(|e| e.into_inner()) = Some(None);
    *STATE.lock().unwrap_or_else(|e| e.into_inner()) = LoginState::Unknown;
    delete_in(&folder(app).ok_or("no settings folder")?, &FILES).map(drop).map_err(|e| e.to_string())
}

fn status(app: &AppHandle) -> TravelStatus {
    let on = on(app);
    TravelStatus { on, login: on && saved(app).is_some(), state: state() }
}

/// Every window hears of it: the buttons come and go at once.
pub fn tell(app: &AppHandle) -> TravelStatus {
    let status = status(app);
    let _ = app.emit("travel-changed", &status);
    status
}

#[tauri::command]
pub fn travel_status(app: AppHandle) -> TravelStatus {
    status(&app)
}

fn turn_on(settings: &mut Settings, accepted: bool) -> Result<(), String> {
    if !accepted {
        return Err("Tick the box first.".into());
    }
    settings.travel_accepted = NOTICE;
    Ok(())
}

/// `accepted`: the box under the warning is ticked.
#[tauri::command]
pub fn travel_turn_on(app: AppHandle, accepted: bool) -> Result<TravelStatus, String> {
    settings::update(&app, |s| turn_on(s, accepted))?;
    crate::log::line("Travel to hideout turned on.");
    Ok(tell(&app))
}

#[tauri::command]
pub fn travel_turn_off(app: AppHandle) -> Result<TravelStatus, String> {
    let turned_off = settings::update(&app, |s| {
        s.travel_accepted = 0;
        Ok(())
    });
    // Deleted even if the settings couldn't be saved.
    let deleted = delete_login(&app);
    let status = tell(&app);
    turned_off?;
    deleted?;
    crate::log::line("Travel to hideout turned off, login deleted.");
    Ok(status)
}

/// The login in what the user pasted.
fn login_in(text: &str) -> Result<String, String> {
    let id = text.trim().trim_start_matches("POESESSID=");
    if id.len() < 16 || id.len() > 128 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("This doesn't look like a POESESSID (32 letters and digits).".into());
    }
    Ok(id.into())
}

/// Saves the login the user pasted. Nothing is sent to the site.
#[tauri::command]
pub fn travel_sign_in(app: AppHandle, id: String) -> Result<TravelStatus, String> {
    if !on(&app) {
        return Err("Turn it on first.".into());
    }
    let id = login_in(&id)?;
    let encrypted = protect(id.as_bytes(), true).ok_or("Windows could not encrypt it.")?;
    let dir = folder(&app).ok_or("no settings folder")?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    replace_file(&dir.join(FILE), &encrypted)?;
    *SESSION.lock().unwrap_or_else(|e| e.into_inner()) = Some(Some(id));
    *STATE.lock().unwrap_or_else(|e| e.into_inner()) = LoginState::Unknown;
    Ok(tell(&app))
}

#[tauri::command]
pub fn travel_sign_out(app: AppHandle) -> Result<TravelStatus, String> {
    let deleted = delete_login(&app);
    let status = tell(&app);
    deleted.map(|()| status)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOGIN: &str = "0123456789abcdef0123456789abcdef";

    fn test_folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lazypoe2-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn off_by_default_and_on_only_once_accepted() {
        let mut settings = Settings::default();
        assert!(!accepted(&settings));
        assert!(turn_on(&mut settings, false).is_err());
        assert!(!accepted(&settings));
        turn_on(&mut settings, true).unwrap();
        assert!(accepted(&settings));
        // Another version of the warning: not the one accepted.
        settings.travel_accepted = NOTICE + 1;
        assert!(!accepted(&settings));
        // The settings of 0.3.34, where a saved login was enough: off.
        assert!(!accepted(&serde_json::from_str(r#"{"trade":{"account":"Me#1234"}}"#).unwrap()));
    }

    #[test]
    fn the_login_is_sent_only_while_on_saved_and_not_refused() {
        let saved = || Some(LOGIN.to_string());
        assert_eq!(to_send(true, false, saved), saved());
        assert_eq!(to_send(true, false, || None), None);
        // Not even read otherwise.
        for (on, stopped) in [(false, false), (false, true), (true, true)] {
            assert_eq!(to_send(on, stopped, || panic!("read")), None);
        }
    }

    /// The one test that changes the state of the login (shared by the whole app).
    #[test]
    fn a_login_the_site_ignores_or_refuses_stops_until_another_is_saved() {
        use LoginState::*;
        let save = |login: &str| {
            *SESSION.lock().unwrap() = Some(Some(login.into()));
            *STATE.lock().unwrap() = Unknown;
        };
        for (end, why) in [(Ignored, IGNORED), (Refused, REFUSED)] {
            save(LOGIN);
            assert!(learned(LOGIN, Recognised));
            // Recognised, then expired.
            assert!(learned(LOGIN, end));
            assert_eq!(stopped(state()), Some(why));
            // An answer still on its way changes nothing, and the login is still saved.
            assert!(!learned(LOGIN, Recognised));
            assert_eq!(state(), end);
            assert!(SESSION.lock().unwrap().as_ref().unwrap().is_some());
            // Another one: sent again. A late answer about the old one says nothing of it.
            save("another");
            assert_eq!(stopped(state()), None);
            assert!(!learned(LOGIN, end));
            assert_eq!(state(), Unknown);
        }
        *SESSION.lock().unwrap() = None;
    }

    #[test]
    fn encrypts_for_this_windows_user_only() {
        let encrypted = protect(LOGIN.as_bytes(), true).expect("encrypt");
        assert!(!encrypted.windows(LOGIN.len()).any(|w| w == LOGIN.as_bytes()));
        assert_eq!(protect(&encrypted, false).expect("decrypt"), LOGIN.as_bytes());
    }

    #[test]
    fn reads_a_pasted_login_and_never_repeats_a_bad_one() {
        assert_eq!(login_in(&format!("  POESESSID={LOGIN}\n")).unwrap(), LOGIN);
        for bad in ["", "abc", "0123456789abcdef; other=1", &LOGIN.repeat(5), "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"] {
            let error = login_in(bad).unwrap_err();
            assert!(bad.is_empty() || !error.contains(bad));
        }
    }

    /// The write fails (injected: a folder where its temporary file goes): the saved login is untouched.
    #[test]
    fn a_failed_write_leaves_the_saved_login_as_it_was() {
        let dir = test_folder("travel-login-write-test");
        let file = dir.join(FILE);
        std::fs::write(&file, b"synthetic old").unwrap();
        let blocker = dir.join(FILES[1]);
        std::fs::create_dir_all(&blocker).unwrap();
        assert!(replace_file(&file, b"synthetic new").is_err());
        assert_eq!(std::fs::read(&file).unwrap(), b"synthetic old");

        std::fs::remove_dir_all(&blocker).unwrap();
        assert!(replace_file(&file, b"synthetic new").is_ok());
        assert_eq!(std::fs::read(&file).unwrap(), b"synthetic new");
        assert!(!blocker.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn startup_deletes_the_old_login_and_todays_while_off() {
        let dir = test_folder("travel-login-delete-test");
        for (on, left) in [(true, vec!["saved.json", "settings.json", FILE, FILES[1]]), (false, vec!["saved.json", "settings.json"])] {
            for name in OLD_FILES.into_iter().chain(FILES).chain(["settings.json", "saved.json"]) {
                std::fs::write(dir.join(name), b"synthetic").unwrap();
            }
            assert!(delete_in(&dir, &unused_files(on)).unwrap());
            let mut files: Vec<_> = std::fs::read_dir(&dir).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
            files.sort();
            assert_eq!(files, left);
        }
        // Nothing left to delete: no error at the next start.
        assert!(!delete_in(&dir, &unused_files(false)).unwrap());
        // One that can't be deleted is said, and doesn't keep the others.
        std::fs::create_dir_all(dir.join(FILE)).unwrap();
        std::fs::write(dir.join(FILES[1]), b"synthetic").unwrap();
        assert!(delete_in(&dir, &FILES).is_err());
        assert!(!dir.join(FILES[1]).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
