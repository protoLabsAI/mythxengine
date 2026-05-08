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

            // Pre-RC: data is ephemeral. Server extraction AND user
            // data (sessions, db, etc) both live in the OS cache dir,
            // which the OS may evict and which a fresh install can
            // safely clear. Schema is still in flux; treating saved
            // games as throwaway lets us iterate without writing
            // migrations. Switch to a stable location (~/.mythx or
            // app_data_dir) once the data shape stabilizes.
            let cache_root = app
                .path()
                .app_cache_dir()
                .map_err(|e| format!("could not resolve cache dir: {e}"))?;
            std::fs::create_dir_all(&cache_root)
                .map_err(|e| format!("failed to create cache dir: {e}"))?;
            let data_dir = cache_root.join("data");
            std::fs::create_dir_all(&data_dir)
                .map_err(|e| format!("failed to create data dir: {e}"))?;

            // Extract the server tar.gz on first launch (or after upgrade).
            // We key the extracted tree by tar.gz mtime so a new app version
            // re-extracts cleanly without leaving stale files behind. We
            // also re-extract when the expected entry-point is missing —
            // because the bundle lives under app_cache_dir, the OS or a
            // tidying tool can wipe `server/` independently of the marker
            // and we'd otherwise abort startup on a missing server-ws.js
            // instead of repairing the cache.
            let server_root = cache_root.join("server");
            let extract_marker = cache_root.join(".server-extracted");
            let expected_entry = server_root
                .join("apps")
                .join("web")
                .join("server-ws.js");
            let tar_mtime = std::fs::metadata(&tar_gz)
                .and_then(|m| m.modified())
                .map_err(|e| format!("failed to stat server.tar.gz: {e}"))?;
            let marker_stale = match std::fs::metadata(&extract_marker)
                .and_then(|m| m.modified())
            {
                Ok(marker_mtime) => marker_mtime < tar_mtime,
                Err(_) => true,
            };
            let needs_extract = marker_stale || !expected_entry.is_file();
            if needs_extract {
                eprintln!("[mythx] extracting server bundle to {}", server_root.display());
                let _ = std::fs::remove_dir_all(&server_root);
                let f = std::fs::File::open(&tar_gz)
                    .map_err(|e| format!("failed to open server.tar.gz: {e}"))?;
                let gz = flate2::read::GzDecoder::new(f);
                let mut archive = tar::Archive::new(gz);
                archive
                    .unpack(&cache_root)
                    .map_err(|e| format!("failed to extract server.tar.gz: {e}"))?;
                // Empty marker — the file's filesystem mtime is what we
                // compare against tar_mtime above, so the contents are
                // never read. Just touch.
                std::fs::write(&extract_marker, "")
                    .map_err(|e| format!("failed to write extract marker: {e}"))?;
            }

            // server-ws.js is a bundled wrapper around Next's standalone
            // server that adds WebSocket upgrade support. Without it, the
            // /ws/game/<sessionId> connection never opens, action rounds
            // never receive ACTION_SUBMITTED events, and party actions
            // get stuck on "0 / N decided".
            let server_js = server_root
                .join("apps")
                .join("web")
                .join("server-ws.js");
            if !server_js.is_file() {
                return Err(
                    format!("server-ws.js missing after extract: {}", server_js.display()).into(),
                );
            }

            // Per-install fingerprint. Lives in app_data_dir (NOT the
            // cache that the rest of the user's data sits in) so cache
            // wipes between dev iterations don't reset the user's
            // identity in Langfuse. Forwarded to the Bun sidecar via
            // MYTHX_INSTALL_ID; the Langfuse OTel processor stamps it
            // on every span as `langfuse.user.id` so we can group
            // traces by install without collecting any PII.
            let install_id_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("could not resolve app data dir: {e}"))?;
            std::fs::create_dir_all(&install_id_dir)
                .map_err(|e| format!("failed to create app data dir: {e}"))?;
            let install_id_path = install_id_dir.join("install-id.txt");
            let install_id = match std::fs::read_to_string(&install_id_path) {
                Ok(s) if !s.trim().is_empty() => s.trim().to_string(),
                _ => {
                    let id = uuid::Uuid::new_v4().to_string();
                    let _ = std::fs::write(&install_id_path, &id);
                    id
                }
            };

            // Runtime env — Langfuse keys + demo gateway API key baked
            // in by CI from secrets (or written by hand for local dev).
            // Parsed line-by-line: KEY=VALUE, comments and blank lines
            // skipped. Anything in here gets forwarded to the Bun
            // sidecar verbatim.
            let runtime_env_file = resource_dir.join("resources").join("runtime.env");
            let runtime_env_pairs: Vec<(String, String)> =
                std::fs::read_to_string(&runtime_env_file)
                    .ok()
                    .map(|raw| {
                        raw.lines()
                            .filter_map(|line| {
                                let line = line.trim();
                                if line.is_empty() || line.starts_with('#') {
                                    return None;
                                }
                                let (k, v) = line.split_once('=')?;
                                // Strip surrounding quotes if present.
                                let v = v.trim().trim_matches(|c| c == '"' || c == '\'');
                                Some((k.trim().to_string(), v.to_string()))
                            })
                            .collect()
                    })
                    .unwrap_or_default();

            // Defense against orphaned sidecars from a previous run.
            //
            // The clean-quit path runs the ExitRequested handler at the bottom
            // of run() which kills `state.child`. But that path doesn't fire
            // on:
            //   - force-quit / SIGKILL of the parent
            //   - parent crash (panic, OOM, signal we don't catch)
            //   - hot-swap install where the new .app is launched while the
            //     old parent is still running and gets replaced on disk
            //
            // In any of those cases yesterday's `bun` keeps holding port 3571
            // (and an open file handle on the now-deleted server bundle inode,
            // which is why a fresh extract doesn't actually take effect — the
            // old bun is still serving from its inode-pinned copy of the old
            // bundle). The new launch can't bind the port and the WKWebView
            // happily talks to the orphan, showing stale UI even though the
            // .app on disk is the new version. This bit us reproducibly across
            // v0.2.0 → v0.2.2 user upgrades.
            //
            // Fix: at startup, kill anything bound to our port. macOS-only
            // path; we ship macOS-only today. `lsof -t -i:<port> -sTCP:LISTEN`
            // returns the PIDs holding TCP listeners.
            #[cfg(target_os = "macos")]
            {
                let lsof = std::process::Command::new("/usr/sbin/lsof")
                    .args(["-t", "-i", &format!("tcp:{}", SERVER_PORT), "-sTCP:LISTEN"])
                    .output();
                if let Ok(out) = lsof {
                    let pids = String::from_utf8_lossy(&out.stdout);
                    for pid_str in pids.split_whitespace() {
                        if let Ok(pid) = pid_str.parse::<i32>() {
                            // Don't kill ourselves (paranoia — lsof shouldn't
                            // return our pid for a port we haven't bound yet,
                            // but the check is free and the alternative is a
                            // self-kill loop).
                            if pid == std::process::id() as i32 {
                                continue;
                            }
                            eprintln!(
                                "[mythx] killing orphan sidecar on port {}: pid {}",
                                SERVER_PORT, pid
                            );
                            let _ = std::process::Command::new("/bin/kill")
                                .args(["-9", &pid.to_string()])
                                .status();
                        }
                    }
                    // Brief pause so the kernel has time to release the port
                    // before our spawn races to bind it.
                    std::thread::sleep(std::time::Duration::from_millis(200));
                }
            }

            // Spawn the Bun sidecar
            let bundled_packs_dir = server_root.join("bundled-packs");
            let llm_config_path = server_root.join("llm-config.json");
            let mut sidecar = handle
                .shell()
                .sidecar("bun")
                .expect("bun sidecar not configured")
                .args([server_js.to_string_lossy().as_ref()])
                .env("PORT", SERVER_PORT.to_string())
                .env("HOSTNAME", "127.0.0.1")
                .env("RPG_MCP_DATA_DIR", data_dir.to_string_lossy().as_ref())
                .env(
                    "BUNDLED_PACKS_DIR",
                    bundled_packs_dir.to_string_lossy().as_ref(),
                )
                .env("RPG_LLM_CONFIG", llm_config_path.to_string_lossy().as_ref())
                .env("MYTHX_INSTALL_ID", &install_id)
                .env("NODE_ENV", "production");
            for (k, v) in runtime_env_pairs {
                sidecar = sidecar.env(k, v);
            }

            let (mut rx, child) = sidecar
                .spawn()
                .map_err(|e| format!("failed to spawn bun sidecar: {e}"))?;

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
