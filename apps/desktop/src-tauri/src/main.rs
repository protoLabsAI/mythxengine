// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license_keychain;

use std::sync::{Arc, Mutex};
use tauri::Manager;
use tauri_plugin_shell::ShellExt;

const SERVER_PORT: u16 = 3571;

fn tar_mtime_to_string(mtime: &std::time::SystemTime) -> String {
    mtime
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_else(|_| "0".into())
}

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

            // The Next.js standalone bundle is shipped as a tar.gz inside
            // the .app's Resources/ because Tauri's resource bundler strips
            // pnpm symlinks. On first launch we extract it into the user's
            // app_data_dir; subsequent launches reuse the extracted tree.
            let resource_dir = app
                .path()
                .resource_dir()
                .expect("could not resolve resource dir");
            let tar_gz = resource_dir
                .join("resources")
                .join("server.tar.gz");
            if !tar_gz.is_file() {
                eprintln!("[mythx] bundled server.tar.gz missing at {}", tar_gz.display());
                return Err(
                    format!("bundled server.tar.gz missing: {}", tar_gz.display()).into(),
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

            // Extract the server tar.gz on first launch (or after upgrade).
            // We key the extracted tree by tar.gz mtime so a new app version
            // re-extracts cleanly without leaving stale files behind.
            let server_root = data_dir.join("server");
            let extract_marker = data_dir.join(".server-extracted");
            let tar_mtime = std::fs::metadata(&tar_gz)
                .and_then(|m| m.modified())
                .map_err(|e| format!("failed to stat server.tar.gz: {e}"))?;
            let needs_extract = match std::fs::metadata(&extract_marker)
                .and_then(|m| m.modified())
            {
                Ok(marker_mtime) => marker_mtime < tar_mtime,
                Err(_) => true,
            };
            if needs_extract {
                eprintln!("[mythx] extracting server bundle to {}", server_root.display());
                let _ = std::fs::remove_dir_all(&server_root);
                let f = std::fs::File::open(&tar_gz)
                    .map_err(|e| format!("failed to open server.tar.gz: {e}"))?;
                let gz = flate2::read::GzDecoder::new(f);
                let mut archive = tar::Archive::new(gz);
                archive
                    .unpack(&data_dir)
                    .map_err(|e| format!("failed to extract server.tar.gz: {e}"))?;
                std::fs::write(&extract_marker, tar_mtime_to_string(&tar_mtime))
                    .map_err(|e| format!("failed to write extract marker: {e}"))?;
            }

            let server_js = server_root
                .join("apps")
                .join("web")
                .join("server.js");
            if !server_js.is_file() {
                return Err(
                    format!("server.js missing after extract: {}", server_js.display()).into(),
                );
            }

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
