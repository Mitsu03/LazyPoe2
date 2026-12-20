//! One ephemeral screen image per explicit Wealth button invocation. No timers or files.
//! Our windows stay on screen: Windows leaves them out of the image.
use serde::Serialize;
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowDisplayAffinity, IsWindowVisible, SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WINDOW_DISPLAY_AFFINITY,
};

#[derive(Serialize)]
pub struct Capture {
    width: i32,
    height: i32,
    data: Vec<u8>,
}

static BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Windows of this app left out of screen captures; as before when dropped, errors and panics included.
struct Excluded(Vec<(isize, u32)>);

impl Excluded {
    fn new(windows: impl IntoIterator<Item = isize>) -> Result<Self, String> {
        let mut excluded = Self(Vec::new());
        for hwnd in windows {
            let handle = HWND(hwnd as _);
            let mut before = 0;
            // SAFETY: plain Win32 calls on this process's own windows, with a valid out-pointer.
            // A failure returns early: the windows already done are restored by the drop.
            unsafe {
                if !IsWindowVisible(handle).as_bool() {
                    continue;
                }
                GetWindowDisplayAffinity(handle, &mut before)
                    .and_then(|()| SetWindowDisplayAffinity(handle, WDA_EXCLUDEFROMCAPTURE))
                    .map_err(|_| "Windows can't leave LazyPoe2 out of the screen read (Windows 10 2004 or later needed).")?;
            }
            excluded.0.push((hwnd, before));
        }
        // A bounded compositor wait, not a capture timer or a retry.
        std::thread::sleep(std::time::Duration::from_millis(80));
        Ok(excluded)
    }
}

impl Drop for Excluded {
    fn drop(&mut self) {
        for &(hwnd, before) in &self.0 {
            // SAFETY: as above; a window closed meanwhile only makes the call fail.
            let _ = unsafe { SetWindowDisplayAffinity(HWND(hwnd as _), WINDOW_DISPLAY_AFFINITY(before)) };
        }
    }
}

#[tauri::command]
pub async fn wealth_capture(app: AppHandle) -> Result<Capture, String> {
    let busy = crate::Busy::start(&BUSY).ok_or("A Refresh is already running.")?;
    tauri::async_runtime::spawn_blocking(move || {
        let _busy = busy;
        // The click gave this window the focus: the game only has to be on screen. What is read
        // must then look like the Currency tab (see reader.ts), or nothing is saved.
        if crate::win::is_game_minimized().ok_or("Path of Exile 2 isn't running.")? {
            return Err("The game is minimized. Show it with the Currency tab open.".into());
        }
        let area = crate::win::game_client_rect().ok_or("Path of Exile 2 isn't running.")?;
        if ![1080, 1440].contains(&area.height) {
            return Err(format!("The game is {} px high: only 1080 and 1440 are supported.", area.height));
        }
        let _excluded = Excluded::new(app.webview_windows().values().filter_map(|w| w.hwnd().ok()).map(|h| h.0 as isize))?;
        crate::ocr::capture(area).map(|image| Capture { width: image.width, height: image.height, data: image.pixels })
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, DispatchMessageW, LWA_ALPHA, MSG, PM_REMOVE, PeekMessageW, SW_SHOWNOACTIVATE,
        SetLayeredWindowAttributes, ShowWindow, WINDOW_EX_STYLE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
    };
    use windows::core::w;

    fn affinity(hwnd: HWND) -> u32 {
        let mut value = 99;
        unsafe { GetWindowDisplayAffinity(hwnd, &mut value) }.unwrap();
        value
    }

    /// With real windows on this screen (a white square, under a second): `cargo test wealth -- --ignored`.
    #[test]
    #[ignore]
    fn our_windows_stay_visible_but_out_of_the_image() {
        let area = crate::win::Rect { left: 40, top: 40, width: 60, height: 60 };
        let pump = || unsafe {
            let mut message = MSG::default();
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                DispatchMessageW(&message);
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        };
        // Plain, then layered (as the click-through price labels are).
        for layered in [false, true] {
            let extra = if layered { WS_EX_LAYERED } else { WINDOW_EX_STYLE(0) };
            let hwnd = unsafe {
                CreateWindowExW(WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | extra, w!("STATIC"), w!(""), WS_POPUP, 40, 40, 60, 60, None, None, None, None)
            }
            .unwrap();
            if layered {
                unsafe { SetLayeredWindowAttributes(hwnd, Default::default(), 255, LWA_ALPHA) }.unwrap();
            }
            let without = crate::ocr::capture(area).unwrap().pixels;
            let _ = unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
            pump();
            let with = crate::ocr::capture(area).unwrap().pixels;
            let excluded = Excluded::new([hwnd.0 as isize]).unwrap();
            let visible = unsafe { IsWindowVisible(hwnd) }.as_bool();
            let during = crate::ocr::capture(area).unwrap().pixels;
            let set = affinity(hwnd);
            drop(excluded);
            let restored = affinity(hwnd);
            let _ = unsafe { DestroyWindow(hwnd) };
            assert!(with != without, "the window was not on screen (layered: {layered})");
            assert!(visible && during != with, "still in the image (layered: {layered})");
            assert_eq!((set, restored), (WDA_EXCLUDEFROMCAPTURE.0, 0));
            println!("layered {layered}: left out of the image, same pixels as without it: {}", during == without);
        }
    }
}
