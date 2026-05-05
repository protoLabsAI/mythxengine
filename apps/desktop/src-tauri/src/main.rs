// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license_keychain;

use std::sync::{Arc, Mutex};
use tauri::Manager;
use tauri_plugin_shell::ShellExt;

const SERVER_PORT: u16 = 3571;

struct SidecarState {
    child: Option<tauri_plugin_shell::process::CommandChild>,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .manage(Arc::new(Mutex::new(SidecarState { child: None })))
        .setup(|app| {
            let handle = app.handle().clone();

            // Resolve the bundled server.js path inside the app resource dir.
            // tauri.conf.json bundles `resources/server/` as an array entry,
            // which preserves directory structure under
            // Contents/Resources/resources/server/. Next.js standalone keeps
            // the monorepo path (apps/web/server.js) so Node's require chain
            // walks up to the hoisted node_modules.
            let resource_dir = app
                .path()
                .resource_dir()
                .expect("could not resolve resource dir");
            let server_js = resource_dir
                .join("resources")
                .join("server")
                .join("apps")
                .join("web")
                .join("server.js");
            if !server_js.is_file() {
                eprintln!(
                    "[mythx] bundled server.js missing at {}",
                    server_js.display()
                );
                eprintln!("[mythx] resource_dir = {}", resource_dir.display());
                if let Ok(entries) = std::fs::read_dir(&resource_dir) {
                    eprintln!("[mythx] resource_dir contents:");
                    for e in entries.flatten() {
                        eprintln!("  - {}", e.path().display());
                    }
                }
                return Err(
                    format!("bundled server entrypoint missing: {}", server_js.display()).into(),
                );
            }

            // Data dir: use the OS-appropriate app data dir so each user
            // gets their own isolated database (not the dev-time ./data/).
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("could not resolve app data dir");
            std::fs::create_dir_all(&data_dir)
                .map_err(|e| format!("failed to create app data dir: {e}"))?;

            // Spawn the Bun sidecar
            let sidecar = handle
                .shell()
                .sidecar("bun")
                .expect("bun sidecar not configured")
                .args([server_js.to_string_lossy().as_ref()])
                .env("PORT", SERVER_PORT.to_string())
                .env("HOSTNAME", "127.0.0.1")
                .env("RPG_MCP_DATA_DIR", data_dir.to_string_lossy().as_ref())
                .env("NODE_ENV", "production");

            let (mut rx, child) = sidecar.spawn().expect("failed to spawn bun sidecar");

            // Forward Bun's stdout/stderr to our stderr so failures are
            // visible when the user runs the app from a terminal.
            tauri::async_runtime::spawn(async move {
                use tauri_plugin_shell::process::CommandEvent;
                while let Some(event) = rx.recv().await {
                    match event {
                        CommandEvent::Stdout(line) => {
                            eprintln!("[bun] {}", String::from_utf8_lossy(&line));
                        }
                        CommandEvent::Stderr(line) => {
                            eprintln!("[bun:err] {}", String::from_utf8_lossy(&line));
                        }
                        CommandEvent::Terminated(payload) => {
                            eprintln!("[bun] sidecar exited with {:?}", payload.code);
                        }
                        _ => {}
                    }
                }
            });

            handle
                .state::<Arc<Mutex<SidecarState>>>()
                .lock()
                .unwrap()
                .child = Some(child);

            // Poll the server in a background thread; navigate on first 200
            std::thread::spawn(move || {
                let url = format!("http://127.0.0.1:{}/", SERVER_PORT);
                let deadline =
                    std::time::Instant::now() + std::time::Duration::from_secs(60);

                loop {
                    if std::time::Instant::now() > deadline {
                        eprintln!("[sidecar] server did not respond within 60s");
                        break;
                    }

                    // Use absolute path — macOS GUI apps get a minimal PATH
                    let ready = std::process::Command::new("/usr/bin/curl")
                        .args(["-s", "-o", "/dev/null", "-w", "%{http_code}", &url])
                        .output()
                        .map(|o| {
                            let code = String::from_utf8_lossy(&o.stdout);
                            let code = code.trim();
                            !code.is_empty() && code != "000"
                        })
                        .unwrap_or(false);

                    if ready {
                        if let Some(window) = handle.get_webview_window("main") {
                            let _ = window.navigate(url.parse().unwrap());
                        }
                        break;
                    }

                    std::thread::sleep(std::time::Duration::from_secs(1));
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            license_keychain::license_keychain_read,
            license_keychain::license_keychain_write,
            license_keychain::license_keychain_clear,
        ])
        .build(tauri::generate_context!())
        .expect("error building MythX Engine")
        .run(|app_handle, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                // Kill the sidecar so it doesn't outlive the app.
                // Use method chaining so the MutexGuard is released
                // before the Arc binding is dropped (avoids E0597).
                let arc = Arc::clone(&*app_handle.state::<Arc<Mutex<SidecarState>>>());
                if let Some(child) = arc.lock().ok().and_then(|mut s| s.child.take()) {
                    let _ = child.kill();
                }
            }
        });
}
