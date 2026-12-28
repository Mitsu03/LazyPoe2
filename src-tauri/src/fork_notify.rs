//! Fork only: a Windows notification when the original project has a newer version
//! (see src/upstream-notice.ts, which decides when). A click on it opens the releases page.
//!
//! Windows only shows notifications of apps it knows. The fork has no installer to register it,
//! so it registers itself, for this user only: a name and an icon under its own identifier.

use std::path::Path;

use tauri::{AppHandle, Manager};
use windows::Data::Xml::Dom::XmlDocument;
use windows::UI::Notifications::{NotificationSetting, ToastNotification, ToastNotificationManager};
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, REG_SZ, RegSetKeyValueW};
use windows::core::HSTRING;

const RELEASES: &str = "https://github.com/andyanthoine/LazyPoe2/releases";
const ICON: &[u8] = include_bytes!("../icons/128x128.png");

/// Digits, letters, dots, dashes and plus signs only: the version comes from the network and goes
/// into the notification's XML.
fn is_version(text: &str) -> bool {
    !text.is_empty() && text.len() <= 32 && text.chars().all(|c| c.is_ascii_alphanumeric() || ".-+".contains(c))
}

fn toast_xml(version: &str, current: &str) -> String {
    format!(
        "<toast activationType=\"protocol\" launch=\"{RELEASES}\"><visual><binding template=\"ToastGeneric\">\
         <text>LazyPoe2 {version} is out</text>\
         <text>The original project has a newer version (this fork is {current}). Sync the fork to get it.</text>\
         </binding></visual></toast>"
    )
}

fn set_value(key: &HSTRING, name: &str, value: &str) -> Result<(), String> {
    let wide: Vec<u16> = value.encode_utf16().chain(Some(0)).collect();
    // SAFETY: the buffer outlives the call, and its size in bytes includes the final zero.
    unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, key, &HSTRING::from(name), REG_SZ.0, Some(wide.as_ptr().cast()), (wide.len() * 2) as u32) }
        .ok()
        .map_err(|e| e.to_string())
}

fn register(id: &str, name: &str, icon: &Path) -> Result<(), String> {
    let key = HSTRING::from(format!("Software\\Classes\\AppUserModelId\\{id}"));
    set_value(&key, "DisplayName", name)?;
    // Without its icon, the notification still shows.
    if std::fs::write(icon, ICON).is_ok() {
        set_value(&key, "IconUri", &icon.to_string_lossy())?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn notify_upstream(app: AppHandle, version: String, current: String) -> Result<(), String> {
    if !is_version(&version) || !is_version(&current) {
        return Err("not a version".into());
    }
    let id = app.config().identifier.clone();
    let name = app.config().product_name.clone().unwrap_or_else(|| "LazyPoe2 Fork".into());
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    register(&id, &name, &dir.join("notification.png"))?;
    show(&id, &toast_xml(&version, &current)).map_err(|e| e.to_string())?
}

fn show(id: &str, xml: &str) -> windows::core::Result<Result<(), String>> {
    let document = XmlDocument::new()?;
    document.LoadXml(&HSTRING::from(xml))?;
    let toast = ToastNotification::CreateToastNotification(&document)?;
    let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(id))?;
    // Not known for an app that never sent one: only a clear refusal counts.
    if let Ok(setting) = notifier.Setting()
        && setting != NotificationSetting::Enabled
    {
        return Ok(Err(format!("notifications are off in Windows ({})", setting.0)));
    }
    notifier.Show(&toast)?;
    Ok(Ok(()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_versions_reach_the_xml() {
        assert!(is_version("0.3.53"));
        assert!(is_version("1.0.0-beta.2+5"));
        assert!(!is_version(""));
        assert!(!is_version("0.3.53<text/>"));
        assert!(!is_version("0.3.53\" launch=\"file:"));
        assert!(!is_version(&"1".repeat(33)));
    }

    #[test]
    fn windows_reads_the_xml() {
        let document = XmlDocument::new().unwrap();
        document.LoadXml(&HSTRING::from(toast_xml("0.3.53", "0.3.52"))).unwrap();
        let text = document.DocumentElement().unwrap().InnerText().unwrap().to_string_lossy();
        assert!(text.contains("LazyPoe2 0.3.53 is out") && text.contains("0.3.52"));
    }
}
