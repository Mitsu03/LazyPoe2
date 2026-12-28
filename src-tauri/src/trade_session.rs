//! The user's trade-site login (POESESSID) for the searches, and travel to a seller's hideout from the
//! trade results: two choices of Options → Price check. Travel needs the login, the login doesn't need
//! travel. The requests are in trade.rs.
//!
//! - Travel is off until the user accepts its warning. `NOTICE` is the version of that warning: when
//!   what it says changes for good, raise it, and everybody has to accept again.
//! - A login counts once saved under what the options say of it (`LOGIN_NOTICE`), or while travel is on
//!   (0.3.47 and before asked for it with travel only). One left there otherwise is deleted at startup
//!   without being read: never used again without the user knowing.
//! - The login is encrypted with Windows (DPAPI, this Windows user only), in its own file: never in
//!   settings.json, a backup, the logs or the diagnostic info, and never sent to the windows, which
//!   only know whether there is one.
//! - Sent only to www.pathofexile.com (`with_login` in trade.rs): with every search and its listings,
//!   and with a travel.
//! - What the answers say of it, and when it is stopped or tried again: trade_login.rs. Stopped, it
//!   stays saved.
//! - Signing out deletes it, and turns travel off. Turning travel off keeps it.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{HLOCAL, LocalFree};
use windows::Win32::Security::Cryptography::{CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData};

use crate::settings::{self, Settings};
use crate::trade_login::{Login, LoginState, Sign};

/// The version of the warning shown now.
const NOTICE: u32 = 1;
/// The version of what is said above the login's field.
const LOGIN_NOTICE: u32 = 1;

const FILE: &str = "travel-login.bin";
const FILES: [&str; 2] = [FILE, "travel-login.bin.tmp"];
/// The login of LazyPoe2 0.3.34 and before, given under another warning: deleted without being read.
const OLD_FILES: [&str; 2] = ["trade-login.bin", "trade-login.bin.tmp"];

/// The login is stopped (the same words as LOGIN_STOPPED in src/travel-info.ts).
pub const STOPPED: &str = "The trade site doesn't recognise your saved login at the moment: searches go without your account. LazyPoe2 keeps it, and tries it again later.";
/// Refused, but not often enough to stop it.
pub const DENIED: &str = "The trade site refused this request, sent with your login. Nothing was changed: you can try again.";

/// Read once, kept in memory while the app runs.
static SESSION: Mutex<Option<Option<String>>> = Mutex::new(None);
/// What the site's answers say of the saved login. In memory only: asked again at the next start.
static LOGIN: Mutex<Login> = Mutex::new(Login::new());

#[derive(Clone, Debug, Serialize)]
pub struct TravelStatus {
    pub on: bool,
    /// Whether a login is saved (the value itself never leaves the backend).
    pub login: bool,
    /// What the site made of it.
    pub state: LoginState,
    /// Still sent, but the last answers didn't show the account.
    pub doubt: bool,
}

fn accepted(settings: &Settings) -> bool {
    settings.travel_accepted == NOTICE
}

/// Whether travel to hideout is turned on.
pub fn on(app: &AppHandle) -> bool {
    accepted(&settings::current(app))
}

/// Whether a login found on this PC was given knowing what it is used for.
fn login_allowed(settings: &Settings) -> bool {
    settings.trade_login == LOGIN_NOTICE || accepted(settings)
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

/// The login to send, travel turned on or not: none while it is stopped.
pub fn usable(app: &AppHandle) -> Option<String> {
    // Read before: `saved` takes SESSION, which `learned` holds when it takes LOGIN.
    let stopped = login().stopped();
    to_send(login_allowed(&settings::current(app)), stopped, || saved(app))
}

/// The same for a search, which may also try a stopped login again.
pub fn usable_for_search(app: &AppHandle) -> Option<String> {
    let stopped = {
        let login = login();
        login.stopped() && !login.may_try(Instant::now())
    };
    to_send(login_allowed(&settings::current(app)), stopped, || saved(app))
}

fn to_send(allowed: bool, stopped: bool, saved: impl FnOnce() -> Option<String>) -> Option<String> {
    if allowed && !stopped { saved() } else { None }
}

fn login() -> MutexGuard<'static, Login> {
    LOGIN.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn state() -> LoginState {
    login().state()
}

/// Why this login isn't sent, in words.
pub fn stopped() -> Option<&'static str> {
    login().stopped().then_some(STOPPED)
}

/// A stopped login is due for a new try with the next search.
pub fn trying() -> bool {
    login().may_try(Instant::now())
}

fn log(line: Option<String>) {
    if let Some(line) = line {
        crate::log::line(line);
    }
}

/// A search leaves with the login.
pub fn leaves() {
    let line = login().leaves(Instant::now());
    log(line);
}

/// What an answer to a request that carried `sent` says of it. Whether a window has something new to
/// show: an answer that comes after another login was saved doesn't count.
pub fn learned(sent: &str, sign: Sign) -> bool {
    let session = SESSION.lock().unwrap_or_else(|e| e.into_inner());
    if matches!(&*session, Some(saved) if saved.as_deref() != Some(sent)) {
        return false;
    }
    let mut login = login();
    let before = (login.state(), login.doubt());
    let line = login.hears(sign, Instant::now());
    let changed = before != (login.state(), login.doubt());
    drop(login);
    log(line);
    changed
}

/// The user asks for the login already saved to be tried again: it goes with their next search.
#[tauri::command]
pub fn travel_login_again(app: AppHandle) -> TravelStatus {
    let asked = login().ask_again(Instant::now());
    if asked {
        crate::log::line("Trade login: a new try asked for by the user, with the next search.");
    }
    status(&app)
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

/// The login files to delete at startup: the old one always, today's unless it was given for this use.
fn unused_files(allowed: bool) -> Vec<&'static str> {
    OLD_FILES.into_iter().chain(FILES.into_iter().filter(|_| !allowed)).collect()
}

pub fn delete_unused_logins(app: &AppHandle) {
    let Some(dir) = folder(app) else { return };
    match delete_in(&dir, &unused_files(login_allowed(&settings::current(app)))) {
        Ok(true) => crate::log::line("Unused trade-site login deleted."),
        Ok(false) => {}
        Err(e) => crate::log::line(format!("Unused trade-site login NOT deleted: {e}")),
    }
}

fn delete_login(app: &AppHandle) -> Result<(), String> {
    // Forgotten at once, even if the file can't be deleted.
    *SESSION.lock().unwrap_or_else(|e| e.into_inner()) = Some(None);
    *login() = Login::new();
    delete_in(&folder(app).ok_or("no settings folder")?, &FILES).map(drop).map_err(|e| e.to_string())
}

fn status(app: &AppHandle) -> TravelStatus {
    let settings = settings::current(app);
    let saved = login_allowed(&settings) && saved(app).is_some();
    let login = login();
    TravelStatus { on: accepted(&settings), login: saved, state: login.state(), doubt: login.doubt() }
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
    // A login left on this PC that isn't to be used: turning travel on must not bring it back.
    if accepted && !login_allowed(&settings::current(&app)) {
        delete_login(&app)?;
    }
    settings::update(&app, |s| turn_on(s, accepted))?;
    crate::log::line("Travel to hideout turned on.");
    Ok(tell(&app))
}

/// `login`: whether one is saved, kept for the searches.
fn turn_off(settings: &mut Settings, login: bool) {
    // One given with travel, by 0.3.47 or before: its warning said it goes with the searches too.
    if login && login_allowed(settings) {
        settings.trade_login = LOGIN_NOTICE;
    }
    settings.travel_accepted = 0;
}

/// Travel only: the login stays saved, and the searches keep going with it.
#[tauri::command]
pub fn travel_turn_off(app: AppHandle) -> Result<TravelStatus, String> {
    let login = saved(&app).is_some();
    settings::update(&app, |s| {
        turn_off(s, login);
        Ok(())
    })?;
    crate::log::line("Travel to hideout turned off.");
    Ok(tell(&app))
}

/// The login in what the user pasted.
fn login_in(text: &str) -> Result<String, String> {
    let id = text.trim().trim_start_matches("POESESSID=");
    if id.len() < 16 || id.len() > 128 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("This doesn't look like a POESESSID (32 letters and digits).".into());
    }
    Ok(id.into())
}

/// For the log: whether the site gave the user another login since the last one, without either of them.
fn compared(before: Option<&str>, now: &str) -> &'static str {
    match before {
        None => "none was saved before",
        Some(before) if before.eq_ignore_ascii_case(now) => "the SAME as before",
        Some(_) => "DIFFERENT from the one before",
    }
}

/// Saves the login the user pasted, travel turned on or not. Nothing is sent to the site.
#[tauri::command]
pub fn travel_sign_in(app: AppHandle, id: String) -> Result<TravelStatus, String> {
    let id = login_in(&id)?;
    let encrypted = protect(id.as_bytes(), true).ok_or("Windows could not encrypt it.")?;
    let dir = folder(&app).ok_or("no settings folder")?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // One left there that isn't to be used goes first: what comes next must not bring it back.
    if !login_allowed(&settings::current(&app)) {
        delete_login(&app)?;
    }
    settings::update(&app, |s| {
        s.trade_login = LOGIN_NOTICE;
        Ok(())
    })?;
    let comparison = compared(saved(&app).as_deref(), &id);
    replace_file(&dir.join(FILE), &encrypted)?;
    crate::log::line(format!("Trade login: saved by the user, {comparison}."));
    *SESSION.lock().unwrap_or_else(|e| e.into_inner()) = Some(Some(id));
    *login() = Login::new();
    Ok(tell(&app))
}

fn sign_out(settings: &mut Settings) {
    settings.trade_login = 0;
    settings.travel_accepted = 0;
}

/// Deletes the login. Travel, which can't do without it, is turned off with it.
#[tauri::command]
pub fn travel_sign_out(app: AppHandle) -> Result<TravelStatus, String> {
    let signed_out = settings::update(&app, |s| {
        sign_out(s);
        Ok(())
    });
    // Deleted even if the settings couldn't be saved.
    let deleted = delete_login(&app);
    let status = tell(&app);
    signed_out?;
    deleted?;
    crate::log::line("Travel to hideout turned off, login deleted.");
    Ok(status)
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
    fn the_login_and_travel_are_two_choices() {
        let with = |travel_accepted, trade_login| Settings { travel_accepted, trade_login, ..Default::default() };
        // (travel on, login used), also what a restart keeps: `unused_files` follows the login's.
        let of = |s: &Settings| (accepted(s), login_allowed(s));
        assert_eq!(of(&Settings::default()), (false, false));
        assert_eq!(of(&with(0, LOGIN_NOTICE)), (false, true));
        assert_eq!(of(&with(NOTICE, LOGIN_NOTICE)), (true, true));
        // Settings of 0.3.47, without the new field: travel on, the login goes on as before; off, one left
        // on the PC isn't used, and goes at startup.
        let old = |travel: u32| serde_json::from_value::<Settings>(serde_json::json!({ "travelAccepted": travel })).unwrap();
        assert_eq!(of(&old(NOTICE)), (true, true));
        assert_eq!(of(&old(0)), (false, false));
        assert!(unused_files(login_allowed(&old(0))).contains(&FILE));
        assert!(!unused_files(login_allowed(&old(NOTICE))).contains(&FILE));

        // Turned off: the login stays, one given in 0.3.47 included.
        for mut s in [old(NOTICE), with(NOTICE, LOGIN_NOTICE)] {
            turn_off(&mut s, true);
            assert_eq!(of(&s), (false, true));
            // The same after a restart.
            let read: Settings = serde_json::from_value(serde_json::to_value(&s).unwrap()).unwrap();
            assert_eq!(of(&read), (false, true));
        }
        // No login: none is allowed by turning travel off, nor by turning off what was already off.
        let mut s = old(NOTICE);
        turn_off(&mut s, false);
        assert_eq!(of(&s), (false, false));
        turn_off(&mut s, true);
        assert_eq!(of(&s), (false, false));
        // Signed out: both, and a later login doesn't bring travel back.
        let mut s = with(NOTICE, LOGIN_NOTICE);
        sign_out(&mut s);
        assert_eq!(of(&s), (false, false));
        s.trade_login = LOGIN_NOTICE;
        assert_eq!(of(&s), (false, true));
    }

    #[test]
    fn the_login_is_sent_only_while_allowed_saved_and_not_refused() {
        let saved = || Some(LOGIN.to_string());
        assert_eq!(to_send(true, false, saved), saved());
        assert_eq!(to_send(true, false, || None), None);
        // Not even read otherwise.
        for (on, stopped) in [(false, false), (false, true), (true, true)] {
            assert_eq!(to_send(on, stopped, || panic!("read")), None);
        }
    }

    /// The one test that changes the login of the whole app.
    #[test]
    fn a_stopped_login_stays_saved_and_works_again_without_being_pasted() {
        use Sign::*;
        let save = |id: &str| {
            *SESSION.lock().unwrap() = Some(Some(id.into()));
            *login() = Login::new();
        };
        for (signs, end) in [(vec![NoAccountLimits, NoTickets, NoAccountLimits], LoginState::Ignored), (vec![Denied(401), Denied(403)], LoginState::Refused)] {
            save(LOGIN);
            // The first one is shown as a doubt; the login still goes.
            assert!(learned(LOGIN, signs[0]));
            assert!(login().doubt() && stopped().is_none());
            for &sign in &signs[1..] {
                learned(LOGIN, sign);
            }
            assert_eq!((state(), stopped()), (end, Some(STOPPED)));
            assert!(SESSION.lock().unwrap().as_ref().unwrap().is_some());
            // Not sent until a try is due, or asked for.
            assert!(!trying());
            assert!(login().ask_again(Instant::now()));
            assert!(trying());
            leaves();
            assert!(!trying());
            assert!(learned(LOGIN, AccountLimits));
            assert_eq!((state(), stopped()), (LoginState::Recognised, None));
            // Another one saved: a late answer about the old one says nothing of it.
            save("another");
            assert!(!learned(LOGIN, signs[0]));
            assert!(state() == LoginState::Unknown && !login().doubt());
        }
        *SESSION.lock().unwrap() = None;
    }

    #[test]
    fn the_log_says_if_the_login_changed_and_never_which_it_is() {
        assert_eq!(compared(None, LOGIN), "none was saved before");
        assert_eq!(compared(Some(LOGIN), &LOGIN.to_uppercase()), "the SAME as before");
        assert_eq!(compared(Some("fedcba9876543210fedcba9876543210"), LOGIN), "DIFFERENT from the one before");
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
    fn startup_deletes_the_old_login_and_todays_unless_allowed() {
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
