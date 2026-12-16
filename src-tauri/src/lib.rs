mod chat_command;
mod crash;
mod debug;
mod diagnostics;
mod hot_corner;
mod hotkeys;
mod item_copy;
mod log;
mod overlay;
mod prices;
mod settings;
mod supporter;
mod trade;
mod trade_session;
mod tray;
mod win;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::ShortcutState;

/// Event sent to the frontend after each mod check.
#[derive(Clone, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
enum ItemCopyEvent {
    /// trade: "panel" (price check in the overlay) or "site" (search opened in the browser).
    Copied { text: String, trade: Option<&'static str>, window: String },
    Failed { error: String, window: String },
}

/// Mod check: copies the hovered item (one in-game action) and shows the overlay.
/// A mod check closer than this to the previous trigger is the same key press repeated (key
/// repeat, or mouse software that repeats a key while its button is held): ignored, so one
/// press makes one copy. Each ignored repeat extends the wait, so a held key fires once.
const REPEAT_WINDOW: std::time::Duration = std::time::Duration::from_millis(400);
static LAST_TRIGGER: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
/// The mod check shortcut is still being repeated (mouse software repeating a key while its
/// button is held): counts as held, so the overlay stays open.
pub fn mod_check_repeating() -> bool {
    LAST_TRIGGER.lock().unwrap_or_else(|e| e.into_inner()).is_some_and(|at| at.elapsed() < REPEAT_WINDOW)
}

/// A copy is in progress: another one would fight over the clipboard.
static COPYING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// `sticky`: the overlay doesn't close when the mouse moves away (Escape or a click outside do).
/// What a mod check is for, besides showing the item.
#[derive(Clone, Copy, PartialEq)]
pub enum Trade {
    No,
    /// The price check in the overlay (stays open, to tick what to search).
    Panel,
    /// The search opened on the trade site, in the browser.
    Site,
}

pub fn on_mod_check(app: &AppHandle, sticky: bool, trade: Trade) {
    let which = match trade {
        Trade::Panel => " (price check)",
        Trade::Site => " (trade site)",
        Trade::No if sticky => " (stays open)",
        Trade::No => "",
    };
    debug::line(format!("[copy] mod check{which} pressed"));
    if !win::is_game_focused() {
        debug::line("[copy] ignored: the game isn't in front");
        return;
    }
    {
        let mut last = LAST_TRIGGER.lock().unwrap_or_else(|e| e.into_inner());
        let now = std::time::Instant::now();
        let repeat = last.is_some_and(|at| now.duration_since(at) < REPEAT_WINDOW);
        *last = Some(now);
        if repeat {
            debug::line("[copy] ignored: same key press repeated (key repeat or mouse software)");
            return;
        }
    }
    if COPYING.swap(true, std::sync::atomic::Ordering::SeqCst) {
        debug::line("[copy] ignored: a copy is already in progress");
        return;
    }
    let Some(game) = win::game_client_rect() else {
        debug::line("[copy] ignored: no game window");
        return;
    };
    debug::line(format!(
        "[copy] sending the game's item copy (Ctrl+Alt+C); cursor {:?}, game area {}x{} at {},{}",
        win::cursor_pos(),
        game.width,
        game.height,
        game.left,
        game.top
    ));
    overlay::set_anchor(app, overlay::Anchor { cursor: win::cursor_pos(), game, sticky, trade: trade != Trade::No });

    // The copy shortcuts' own keys (the D of Ctrl + D, the V of Alt + V): released before the
    // copy, as Exiled Exchange 2 does, so the game never gets them (D may move the character).
    let current = settings::current(app);
    let shortcut_keys: Vec<u16> = [current.shortcuts, current.alt_shortcuts]
        .iter()
        .flat_map(|s| [&s.mod_check, &s.mod_check_sticky, &s.trade_search, &s.trade_site])
        .filter(|b| b.is_set() && !b.is_mouse())
        .filter_map(|b| u16::try_from(b.vk).ok())
        .collect();

    let app = app.clone();
    // Clipboard polling blocks, so keep it off the shortcut thread.
    std::thread::spawn(move || {
        let copied = item_copy::copy_hovered_item(&shortcut_keys);
        COPYING.store(false, std::sync::atomic::Ordering::SeqCst);
        let event = match copied {
            Ok(text) => {
                debug::line(format!("[copy] item text received:\n{text}"));
                let trade = match trade {
                    Trade::No => None,
                    Trade::Panel => Some("panel"),
                    Trade::Site => Some("site"),
                };
                // Pinned overlay: shown in another overlay window, if the user wants the pinned one kept.
                let window = overlay::target_for_new_item(&app);
                ItemCopyEvent::Copied { text, trade, window }
            }
            Err(error) => {
                debug::line(format!("[copy] failed: {error}"));
                log::line(format!("Mod check: {error}"));
                ItemCopyEvent::Failed { error, window: overlay::current_label(&app) }
            }
        };
        let _ = app.emit("item-copy", event);
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be the first plugin: a second launch just shows the running copy's window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| tray::show_main_window(app)))
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        hotkeys::on_shortcut(app, shortcut);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .on_window_event(tray::on_window_event)
        .manage(overlay::OverlayState::default())
        .manage(settings::SettingsState::default())
        .manage(hotkeys::Registered::default())
        .invoke_handler(tauri::generate_handler![
            overlay::show_overlay,
            overlay::hide_overlay,
            overlay::overlay_max_height,
            overlay::set_overlay_pinned,
            overlay::remember_overlay_position,
            overlay::fit_overlay_height,
            overlay::overlay_ready,
            trade::trade_search,
            trade::trade_exchange,
            trade::trade_fetch,
            trade::trade_travel,
            trade_session::trade_login_status,
            trade_session::trade_login_set,
            trade_session::trade_login_clear,
            prices::price_leagues,
            prices::price_overview,
            tray::open_options,
            settings::get_settings,
            settings::save_settings,
            log::log_message,
            crash::report_crash,
            crash::take_pending_crash,
            crash::test_crash,
            diagnostics::diagnostic_info,
            diagnostics::open_log,
            debug::debug_status,
            debug::debug_record,
            debug::debug_line,
            debug::debug_report,
            debug::open_debug_report,
            supporter::supporter_status,
            supporter::unlock_supporter,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            log::init(&handle);
            log::line(format!("LazyPoe2 {} started.", handle.package_info().version));
            crash::install(&handle);
            tray::create(app)?;
            // Loaded here unless a window already asked for them (see SettingsState).
            settings::current(&handle);
            hotkeys::start_mouse_hook(handle.clone());
            hot_corner::start(handle.clone());
            let watch = handle.clone();
            std::thread::spawn(move || hotkeys::watch_show_window_key(watch));
            std::thread::spawn(move || hotkeys::sync_keyboard_shortcuts(handle));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
