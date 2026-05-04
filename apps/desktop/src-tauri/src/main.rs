// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license_keychain;

fn main() {
    tauri::Builder::default()
        // Deep-link plugin: handles `mythxengine://activate?token=...`
        // URLs from the customer's purchase email. Schemes are
        // declared in tauri.conf.json under `plugins.deep-link.desktop`.
        // The JS-side listener (apps/web/src/components/license/
        // LicenseDeepLinkProvider.tsx) parses the token and opens the
        // activation modal.
        .plugin(tauri_plugin_deep_link::init())
        // OS-keychain commands for the license token. Wraps the
        // `keyring` crate so the web layer can read/write the token
        // through `invoke()` from a LicenseStorage adapter that
        // matches the kit's interface.
        .invoke_handler(tauri::generate_handler![
            license_keychain::license_keychain_read,
            license_keychain::license_keychain_write,
            license_keychain::license_keychain_clear,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MythX Engine");
}
