// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        // Deep-link plugin: handles `mythxengine://activate?token=...`
        // URLs from the customer's purchase email. Schemes are
        // declared in tauri.conf.json under `plugins.deep-link.desktop`.
        // The JS-side listener (apps/web/src/components/license/
        // LicenseDeepLinkProvider.tsx) parses the token and opens the
        // activation modal.
        .plugin(tauri_plugin_deep_link::init())
        .run(tauri::generate_context!())
        .expect("error while running MythX Engine");
}
