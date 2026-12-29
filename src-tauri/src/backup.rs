//! Settings export and import (Options → Backup): every setting, or only the build profiles (to
//! share map marks and item rules). Personal data — the account name and the supporter code
//! — is left out unless the user asks for it. Nothing of the file's content is logged.
//! The trade-site login never goes in a file, whatever the user asks for, nor does "travel to
//! hideout is on": it is turned on through its warning only. A file of LazyPoe2 0.3.34 or before may
//! hold a login: it is ignored.
//! The user's own chat commands are exported with the settings, but arrive turned off: a file from
//! someone else sends nothing in the game before the user has looked at them.

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::settings::{self, MapProfile, Settings};

/// What a backup file holds.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Backup {
    /// "LazyPoe2", to recognise the file.
    pub app: String,
    pub version: String,
    /// "all" (every setting) or "profiles" (the build profiles only).
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub settings: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profiles: Option<Vec<MapProfile>>,
    /// The saved crafts and trades (saved.rs): added to the ones there, never in their place.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub saved: Option<serde_json::Value>,
}

/// What an import would bring, shown before it is applied.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub kind: String,
    pub version: String,
    pub profiles: Vec<String>,
    pub account: bool,
    /// Saved crafts and trades in the file.
    pub saved: usize,
    /// The user's own chat commands in the file: they arrive turned off.
    pub commands: usize,
}

/// The file picked, waiting for the user's "Apply".
static PENDING: Mutex<Option<Backup>> = Mutex::new(None);

/// Builds the backup of the settings as they are now.
pub fn build(app: &AppHandle, current: &Settings, profiles_only: bool, personal: bool) -> Result<Backup, String> {
    let mut backup = Backup {
        app: "LazyPoe2".into(),
        version: app.package_info().version.to_string(),
        kind: if profiles_only { "profiles" } else { "all" }.into(),
        ..Default::default()
    };
    if profiles_only {
        backup.profiles = Some(current.map_check.profiles.clone());
        return Ok(backup);
    }
    let mut copy = current.clone();
    // Local to this computer: not worth carrying over.
    copy.last_update_check = 0;
    copy.last_seen_version = String::new();
    backup.saved = Some(crate::saved::export(app, if personal { None } else { Some(&current.trade.account) })?.into());
    if !personal {
        copy.trade.account = String::new();
        copy.supporter = None;
    }
    backup.settings = Some(exported_settings(&copy)?);
    Ok(backup)
}

/// The settings as written to a file. The notepad and its screen notes (titles, lists, styles) are
/// user text local to this device, left out even when exporting every setting.
fn exported_settings(settings: &Settings) -> Result<serde_json::Value, String> {
    let mut value = serde_json::to_value(settings).map_err(|e| e.to_string())?;
    let object = value.as_object_mut().ok_or("settings are not an object")?;
    object.remove("notepad");
    object.remove("noteDetails");
    object.remove("travelAccepted");
    object.remove("tradeLogin");
    Ok(value)
}

/// Gives the profiles of a file numbers no profile here has or had, so that a change a window is still
/// sending about one of its own never lands on them.
fn renumber<'a>(profiles: impl Iterator<Item = &'a mut MapProfile>, current: &Settings) {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    let last = current.map_check.profiles.iter().map(|p| p.id).max().unwrap_or(0).max(now);
    for (profile, id) in profiles.zip(last.saturating_add(1)..) {
        profile.id = id;
    }
}

/// The settings once a backup is applied over `current`.
pub fn merged(current: &Settings, backup: &Backup) -> Result<Settings, String> {
    if backup.kind == "profiles" {
        let mut next = current.clone();
        for mut profile in backup.profiles.clone().unwrap_or_default() {
            // Same name as one already there: "Ranger (2)".
            let base = profile.name.clone();
            let mut n = 2;
            while next.map_check.profiles.iter().any(|p| p.name == profile.name) {
                profile.name = format!("{base} ({n})");
                n += 1;
            }
            next.map_check.profiles.push(profile);
        }
        renumber(next.map_check.profiles.iter_mut().skip(current.map_check.profiles.len()), current);
        return Ok(next);
    }
    let value = backup.settings.clone().ok_or("This file holds no settings.")?;
    let mut next: Settings = serde_json::from_value(value).map_err(|_| "This file's settings can't be read.".to_string())?;
    next.migrate_keys();
    next.migrate_rarity();
    next.custom_commands.truncate(crate::chat_command::MAX_COMMANDS);
    next.custom_commands.iter_mut().for_each(|c| c.enabled = false);
    next.number_commands();
    renumber(next.map_check.profiles.iter_mut(), current);
    next.notepad = current.notepad.clone();
    next.note_details = current.note_details.clone();
    next.travel_accepted = current.travel_accepted;
    next.trade_login = current.trade_login;
    next.last_update_check = current.last_update_check;
    next.last_seen_version = current.last_seen_version.clone();
    // Left out of the file: keep this computer's own.
    if next.trade.account.is_empty() {
        next.trade.account = current.trade.account.clone();
    }
    if next.supporter.is_none() {
        next.supporter = current.supporter.clone();
    }
    Ok(next)
}

/// Reads a backup file's text.
pub fn parse(text: &str) -> Result<Backup, String> {
    let mut backup: Backup = serde_json::from_str(text).map_err(|_| "This isn't a LazyPoe2 settings file.".to_string())?;
    if backup.app != "LazyPoe2" || (backup.kind != "all" && backup.kind != "profiles") {
        return Err("This isn't a LazyPoe2 settings file.".into());
    }
    if backup.kind == "profiles" {
        backup.settings = None;
        backup.saved = None;
    }
    Ok(backup)
}

/// The saved crafts and trades this backup will add.
fn saved_to_apply(backup: &Backup) -> Vec<serde_json::Value> {
    if backup.kind == "all" { crate::saved::importable(backup.saved.as_ref()) } else { Vec::new() }
}

/// Preview of what applying `backup` over `current` would change.
pub fn summarize(current: &Settings, backup: &Backup) -> Result<ImportSummary, String> {
    let (profiles, commands) = match backup.kind.as_str() {
        "profiles" => (backup.profiles.clone().unwrap_or_default(), 0),
        _ => {
            let next = merged(current, backup)?;
            (next.map_check.profiles, next.custom_commands.len())
        }
    };
    let account = backup.kind == "all"
        && backup
            .settings
            .as_ref()
            .and_then(|s| s.pointer("/trade/account"))
            .and_then(|a| a.as_str())
            .is_some_and(|a| !a.is_empty());
    Ok(ImportSummary {
        kind: backup.kind.clone(),
        version: backup.version.clone(),
        profiles: profiles.into_iter().map(|p| p.name).collect(),
        account,
        saved: saved_to_apply(backup).len(),
        commands,
    })
}

/// Asks where to save, then writes the backup. Returns false when the user cancelled.
#[tauri::command]
pub async fn export_settings(app: AppHandle, window: WebviewWindow, profiles_only: bool, personal: bool) -> Result<bool, String> {
    let backup = build(&app, &settings::current(&app), profiles_only, personal)?;
    let name = if profiles_only { "LazyPoe2-profiles.json" } else { "LazyPoe2-settings.json" };
    let picked = app
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("LazyPoe2 settings", &["json"])
        .set_file_name(name)
        .blocking_save_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(false) };
    let json = serde_json::to_string_pretty(&backup).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())?;
    crate::log::line(format!("Settings exported ({}{}).", backup.kind, if personal { ", with personal data" } else { "" }));
    Ok(true)
}

/// Asks for a file and reads it; applied only by `import_apply`. None when the user cancelled.
#[tauri::command]
pub async fn import_pick(app: AppHandle, window: WebviewWindow) -> Result<Option<ImportSummary>, String> {
    let picked = app.dialog().file().set_parent(&window).add_filter("LazyPoe2 settings", &["json"]).blocking_pick_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    let text = std::fs::read_to_string(&path).map_err(|_| "This file can't be read.".to_string())?;
    let backup = parse(&text)?;
    let summary = summarize(&settings::current(&app), &backup)?;
    *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(backup);
    Ok(Some(summary))
}

/// Applies the file picked by `import_pick` (or forgets it when `apply` is false).
#[tauri::command]
pub fn import_apply(app: AppHandle, apply: bool) -> Result<(), String> {
    let Some(backup) = PENDING.lock().unwrap_or_else(|e| e.into_inner()).take() else {
        return Err("No file to import.".into());
    };
    if !apply {
        return Ok(());
    }
    // First, as they only add: when it fails, nothing else changes; tried again, nothing comes twice.
    crate::saved::import(&app, saved_to_apply(&backup))?;
    settings::update(&app, |s| {
        *s = merged(s, &backup)?;
        Ok(())
    })?;
    crate::log::line(format!("Settings imported ({}).", backup.kind));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile(name: &str) -> MapProfile {
        MapProfile { name: name.into(), ..Default::default() }
    }

    #[test]
    fn profiles_are_added_with_new_names() {
        let mut current = Settings::default();
        current.map_check.profiles = vec![profile("Ranger")];
        let backup = Backup { app: "LazyPoe2".into(), kind: "profiles".into(), profiles: Some(vec![profile("Ranger"), profile("Witch")]), ..Default::default() };
        let names: Vec<_> = merged(&current, &backup).unwrap().map_check.profiles.into_iter().map(|p| p.name).collect();
        assert_eq!(names, ["Ranger", "Ranger (2)", "Witch"]);
    }

    #[test]
    fn imported_profiles_get_numbers_of_their_own() {
        let ids = |s: &Settings| s.map_check.profiles.iter().map(|p| p.id).collect::<Vec<_>>();
        let current = Settings::default();
        // A file from before the numbers, and one with this computer's own.
        for profiles in [serde_json::json!([{"name": "A"}, {"name": "B"}]), serde_json::json!([{"id": 1, "name": "A"}, {"id": 2, "name": "B"}])] {
            let shared: Backup = serde_json::from_value(serde_json::json!({"app": "LazyPoe2", "kind": "profiles", "profiles": profiles})).unwrap();
            let next = merged(&current, &shared).unwrap();
            assert_eq!(ids(&next)[0], ids(&current)[0]);
            let all = Backup { kind: "all".into(), settings: Some(serde_json::json!({"mapCheck": {"active": 1, "profiles": profiles}})), ..shared };
            let replaced = merged(&current, &all).unwrap();
            assert_eq!((replaced.map_check.active, replaced.map_check.profiles.len()), (1, 2));
            for new in [&ids(&next)[1..], &ids(&replaced)] {
                assert!(new.len() == 2 && new[0] != new[1] && new.iter().all(|id| *id > 1), "{new:?}");
            }
        }
    }

    #[test]
    fn personal_data_left_out_is_kept_from_this_computer() {
        let mut file = Settings::default();
        file.language = "fr".into();
        let backup = Backup { app: "LazyPoe2".into(), kind: "all".into(), settings: Some(serde_json::to_value(&file).unwrap()), ..Default::default() };
        let mut current = Settings::default();
        current.trade.account = "Me#1234".into();
        current.last_seen_version = "0.3.12".into();
        let next = merged(&current, &backup).unwrap();
        assert_eq!(next.language, "fr");
        assert_eq!(next.trade.account, "Me#1234");
        assert_eq!(next.last_seen_version, "0.3.12");
    }

    #[test]
    fn an_older_file_gets_the_new_rarity_filter_and_a_newer_one_keeps_its_choice() {
        for (settings, expected) in [
            (serde_json::json!({"trade": {"rarityFilter": "none"}}), "normal-magic"),
            (serde_json::json!({"trade": {"rarityFilter": "item"}}), "item"),
            (serde_json::json!({"trade": {"rarityFilter": "none"}, "rarityMigrated": true}), "none"),
        ] {
            let backup = Backup { app: "LazyPoe2".into(), kind: "all".into(), settings: Some(settings), ..Default::default() };
            let next = merged(&Settings::default(), &backup).unwrap();
            assert_eq!((next.trade.rarity_filter.as_str(), next.rarity_migrated), (expected, true));
        }
    }

    #[test]
    fn an_older_file_gets_the_defaults_of_uniques_and_waystones_and_a_newer_one_keeps_its_choices() {
        for (trade, expected) in [(serde_json::json!({"listings": 20}), ("item", "stats")), (serde_json::json!({"uniqueCorrupted": "any", "waystoneTicks": "mods"}), ("any", "mods"))] {
            let backup = Backup { app: "LazyPoe2".into(), kind: "all".into(), settings: Some(serde_json::json!({"trade": trade})), ..Default::default() };
            let trade = merged(&Settings::default(), &backup).unwrap().trade;
            assert_eq!((trade.unique_corrupted.as_str(), trade.waystone_ticks.as_str()), expected);
        }
    }

    #[test]
    fn exports_leave_out_note_titles_and_content() {
        let note = crate::note_overlay::NoteDetails { title: "Secret route".into(), show_title: true, ..Default::default() };
        let settings = Settings { notepad: vec!["private text".into()], note_details: vec![note], ..Default::default() };
        let value = exported_settings(&settings).unwrap();
        let json = value.to_string();
        assert!(!json.contains("Secret route") && !json.contains("private text"));
        assert!(value.get("noteDetails").is_none() && value.get("notepad").is_none());
    }

    #[test]
    fn importing_settings_never_replaces_local_notepad() {
        let current = Settings { notepad: vec!["  local ".into()], note_details: vec![Default::default()], ..Default::default() };
        let foreign = Settings { notepad: vec!["foreign".into()], ..Default::default() };
        let backup = Backup { kind: "all".into(), settings: Some(serde_json::to_value(foreign).unwrap()), ..Default::default() };
        let next = merged(&current, &backup).unwrap();
        assert_eq!(next.notepad, current.notepad);
        assert_eq!(next.note_details, current.note_details);
    }

    #[test]
    fn saved_crafts_and_trades_travel_with_a_full_backup_only() {
        let settings = serde_json::to_value(Settings::default()).unwrap();
        let entry = serde_json::json!({ "id": "a", "kind": "craft", "name": "Gloves", "data": {} });
        let file = |kind: &str, saved: serde_json::Value| serde_json::json!({ "app": "LazyPoe2", "kind": kind, "settings": settings, "saved": saved }).to_string();
        let count = |text: String| summarize(&Settings::default(), &parse(&text).unwrap()).unwrap().saved;
        assert_eq!(count(file("all", serde_json::json!([entry, 5, { "id": "b" }]))), 1);
        assert_eq!(count(file("profiles", serde_json::json!([entry]))), 0);
        // A file from before them, or a damaged list: the settings still load.
        assert_eq!(count(serde_json::json!({ "app": "LazyPoe2", "kind": "all", "settings": settings }).to_string()), 0);
        assert_eq!(count(file("all", serde_json::json!("damaged"))), 0);
    }

    #[test]
    fn other_files_are_refused() {
        assert!(parse("{}").is_err());
        assert!(parse("not json").is_err());
        assert!(parse(r#"{"app":"LazyPoe2","kind":"profiles","profiles":[]}"#).is_ok());
    }

    #[test]
    fn profiles_backup_strips_settings() {
        let json = r#"{
            "app": "LazyPoe2",
            "version": "0.3.23",
            "kind": "profiles",
            "profiles": [{"name": "Monk"}],
            "settings": {"language": "fr", "trade": {"account": "Other#9999"}}
        }"#;
        let parsed = parse(json).unwrap();
        assert!(parsed.settings.is_none());

        let current = Settings::default();
        let summary = summarize(&current, &parsed).unwrap();
        assert_eq!(summary.kind, "profiles");
        assert_eq!(summary.profiles, ["Monk"]);
        assert!(!summary.account);

        // Even if constructed directly without parse(), profiles backup never applies an account.
        let direct = Backup {
            app: "LazyPoe2".into(),
            kind: "profiles".into(),
            profiles: Some(vec![profile("Monk")]),
            settings: Some(serde_json::json!({"trade": {"account": "Other#9999"}})),
            ..Default::default()
        };
        let direct_summary = summarize(&current, &direct).unwrap();
        assert!(!direct_summary.account);
    }

    /// Exported as they are; imported, they wait for the user to turn them on.
    #[test]
    fn own_chat_commands_arrive_turned_off() {
        use crate::settings::{Binding, ChatCommand};
        let f7 = Binding { code: "F7".into(), vk: 0x76, modifiers: Vec::new(), label: "F7".into() };
        let command = ChatCommand { id: 3, text: "/kills".into(), enabled: true, key: f7, ..Default::default() };
        let theirs = Settings { chat_commands: true, custom_commands: vec![command.clone(), command.clone()], ..Default::default() };
        let exported = exported_settings(&theirs).unwrap();
        assert_eq!(exported["customCommands"][0]["text"], "/kills");
        assert_eq!(exported["customCommands"][0]["enabled"], true);
        let backup = Backup { app: "LazyPoe2".into(), kind: "all".into(), settings: Some(exported), ..Default::default() };
        assert_eq!(summarize(&Settings::default(), &backup).unwrap().commands, 2);
        let next = merged(&Settings::default(), &backup).unwrap();
        assert!(next.chat_commands); // its own rule, unchanged
        assert_eq!(next.custom_commands[0], ChatCommand { enabled: false, ..command });
        assert!(next.custom_commands.iter().all(|c| !c.enabled && crate::chat_command::own(&next.custom_commands, c.id).is_none()));
        assert_ne!(next.custom_commands[0].id, next.custom_commands[1].id);
        // Only the profiles: the commands here stay as they are.
        let profiles = Backup { kind: "profiles".into(), ..backup };
        assert_eq!(merged(&theirs, &profiles).unwrap().custom_commands, theirs.custom_commands);
        assert_eq!(summarize(&theirs, &profiles).unwrap().commands, 0);
    }

    /// Neither exported, nor turned on or off by a file.
    #[test]
    fn travel_to_hideout_never_goes_through_a_backup() {
        let on = Settings { travel_accepted: 1, trade_login: 1, ..Default::default() };
        let exported = exported_settings(&on).unwrap().to_string();
        assert!(!exported.contains("travel") && !exported.contains("tradeLogin"));
        let file = |settings: serde_json::Value| Backup { app: "LazyPoe2".into(), kind: "all".into(), settings: Some(settings), ..Default::default() };
        let forged = file(serde_json::json!({ "travelAccepted": 1, "tradeLogin": 1 }));
        let both = |s: Settings| (s.travel_accepted, s.trade_login);
        assert_eq!(both(merged(&Settings::default(), &forged).unwrap()), (0, 0));
        assert_eq!(both(merged(&on, &file(exported_settings(&Settings::default()).unwrap())).unwrap()), (1, 1));
    }

    /// A full backup of 0.3.34, with the trade-site login of that time and the chat command.
    #[test]
    fn an_old_backup_with_a_trade_login_still_loads_without_it() {
        let json = r#"{
            "app": "LazyPoe2",
            "version": "0.3.34",
            "kind": "all",
            "settings": {
                "language": "fr",
                "chatCommands": true,
                "shortcuts": {"hideout": {"code": "F6", "vk": 117, "modifiers": [], "label": "F6"}},
                "trade": {"account": "Me#1234", "listings": 20}
            },
            "saved": [{"id": "a", "kind": "craft", "name": "Gloves", "data": {}}],
            "poesessid": "0123456789abcdef0123456789abcdef"
        }"#;
        let parsed = parse(json).unwrap();
        let summary = summarize(&Settings::default(), &parsed).unwrap();
        assert_eq!((summary.account, summary.saved), (true, 1));
        let next = merged(&Settings::default(), &parsed).unwrap();
        assert_eq!((next.language.as_str(), next.trade.account.as_str(), next.trade.listings), ("fr", "Me#1234", 20));
        assert!(next.chat_commands);
        assert_eq!(next.shortcuts.hideout.code, "F6");
        assert!(!serde_json::to_string(&parsed).unwrap().contains("0123456789abcdef"));
    }
}
