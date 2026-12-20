//! One ephemeral screen image per explicit Wealth button invocation. No timers or files.
use serde::Serialize;
use tauri::{AppHandle, WebviewWindow};

#[derive(Serialize)]
pub struct Capture {
    width: i32,
    height: i32,
    data: Vec<u8>,
}

static BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
pub async fn wealth_capture(app: AppHandle, window: WebviewWindow) -> Result<Capture, String> {
    let busy = crate::Busy::start(&BUSY).ok_or("A Wealth scan is already running.")?;
    tauri::async_runtime::spawn_blocking(move || {
        let _busy = busy;
        let area = crate::win::game_client_rect().ok_or("Open the game and its Currency tab first.")?;
        if ![1080, 1440].contains(&area.height) {
            return Err("Only full 1080p and 1440p clients at default UI scale are supported.".into());
        }
        let was_visible = window.is_visible().unwrap_or(false);
        window.hide().map_err(|e| e.to_string())?;
        let hidden = crate::overlay::hide_for_capture(&app);
        // A bounded compositor wait, not a capture timer or a retry.
        std::thread::sleep(std::time::Duration::from_millis(80));
        let result = if crate::win::is_game_focused() {
            crate::ocr::capture(area).map(|image| Capture { width: image.width, height: image.height, data: image.pixels })
        } else {
            Err("The game must be visible directly behind Wealth. No screen image was read.".into())
        };
        crate::overlay::show_after_capture(&app, &hidden);
        if was_visible { let _ = window.show(); }
        result
    }).await.map_err(|e| e.to_string())?
}
