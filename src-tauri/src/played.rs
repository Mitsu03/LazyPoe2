//! The game's answers to /played, read from its log (Client.txt): read-only, and only those lines.
//! Nothing is sent to the game: the user types /played. Nothing else of the log leaves this file.

use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde::Serialize;
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_SZ, RegGetValueW};
use windows::core::HSTRING;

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
    let mut file = std::fs::File::open(path)?;
    let start = file.metadata()?.len().saturating_sub(TAIL);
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

#[cfg(test)]
mod tests {
    use super::*;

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
