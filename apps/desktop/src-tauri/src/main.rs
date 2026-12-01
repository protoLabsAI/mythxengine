// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license_keychain;
mod native_control;
mod owned_server;

use std::sync::{Arc, Mutex};
use tauri::Manager;
use tauri_plugin_shell::ShellExt;

const SERVER_PORT: u16 = 3571;

/// Where the desktop build stages the server's runtime GM skill playbooks
/// (scripts/build-desktop-local.sh, .github/workflows/build-desktop.yml).
/// The packaged server cannot find them on its own: webpack bakes the
/// prompts loader's `import.meta.url` as the BUILD machine's path, so the
/// launcher hands this directory over via MYTHX_SKILLS_DIR (#1350).
fn skills_dir(server_root: &std::path::Path) -> std::path::PathBuf {
    server_root.join("apps").join("web").join("skills")
}

/// Where the desktop build stages the image prompt templates (tsup copies
/// them to packages/tools/dist/templates; the build scripts stage that dir).
/// Same build-path bake as skills_dir: the imagegen prompt loader resolves
/// them from `import.meta.url`, so the launcher hands this directory over
/// via MYTHX_IMAGEGEN_TEMPLATES_DIR (#1350).
fn imagegen_templates_dir(server_root: &std::path::Path) -> std::path::PathBuf {
    server_root
        .join("packages")
        .join("tools")
        .join("dist")
        .join("templates")
}

/// Where the desktop build stages the GM prompt markdown (tsup copies
/// packages/prompts/src/raw to dist/raw; the build scripts stage that dir).
/// Same build-path bake as skills_dir: without MYTHX_PROMPTS_DIR every frame
/// turn fails with ENOENT on raw/frame/gm.md once the build tree is gone.
fn prompts_dir(server_root: &std::path::Path) -> std::path::PathBuf {
    server_root
        .join("packages")
        .join("prompts")
        .join("dist")
        .join("raw")
}

struct SidecarState {
    child: Option<owned_server::OwnedServer>,
}

#[tauri::command]
fn native_control_bootstrap(
    webview: tauri::Webview,
    state: tauri::State<'_, Arc<Mutex<SidecarState>>>,
    navigation: tauri::State<'_, native_control::NavigationAuthority>,
) -> Result<native_control::BootstrapView, &'static str> {
    // The shipping macOS webview enforces requesting-frame origins through
    // the native-only remote capability. Do not claim other iframe runtimes.
    if !cfg!(target_os = "macos") {
        return Err("Native control unavailable");
    }
    let url = webview.url().map_err(|_| "Native control unavailable")?;
    if !native_control::expected_webview(webview.window().label(), webview.label(), &url) {
        return Err("Native control unavailable");
    }
    if navigation.revoked() {
        return Err("Native control unavailable");
    }
    let mut state = state.try_lock().map_err(|_| "Native control unavailable")?;
    state
        .child
        .as_mut()
        .ok_or("Native control unavailable")?
        .bootstrap()
        .map_err(|_| "Native control unavailable")
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        // Registration only: no check runs at startup, so a missing or
        // unreachable update feed cannot block launch.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Arc::new(Mutex::new(SidecarState { child: None })))
        .manage(native_control::NavigationAuthority::default())
        .on_page_load(|webview, payload| {
            if webview.label() == "main" {
                // Never block the main thread on the navigation ownership lock.
                webview
                    .state::<native_control::NavigationAuthority>()
                    .observe(payload.url());
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            // Never evict another launcher or an unrelated listener. The child's
            // successful bind + private proof also guards a later bind race.
            if owned_server::check_port(SERVER_PORT).is_err() {
                if let Some(window) = handle.get_webview_window("main") {
                    let mut url = window.url()?;
                    url.set_fragment(Some("port-unavailable"));
                    window.navigate(url)?;
                }
                return Ok(());
            }

            // The Next.js standalone bundle is shipped as a tar.gz inside
            // the .app's Resources/ because Tauri's resource bundler strips
            // pnpm symlinks. On first launch we extract it into the user's
            // app_data_dir; subsequent launches reuse the extracted tree.
            let resource_dir = app
                .path()
                .resource_dir()
                .expect("could not resolve resource dir");
            let tar_gz = resource_dir.join("resources").join("server.tar.gz");
            if !tar_gz.is_file() {
                eprintln!(
                    "[mythx] bundled server.tar.gz missing at {}",
                    tar_gz.display()
                );
                return Err(format!("bundled server.tar.gz missing: {}", tar_gz.display()).into());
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
            let expected_entry = server_root.join("apps").join("web").join("server-ws.js");
            let tar_mtime = std::fs::metadata(&tar_gz)
                .and_then(|m| m.modified())
                .map_err(|e| format!("failed to stat server.tar.gz: {e}"))?;
            let marker_stale = match std::fs::metadata(&extract_marker).and_then(|m| m.modified()) {
                Ok(marker_mtime) => marker_mtime < tar_mtime,
                Err(_) => true,
            };
            let needs_extract = marker_stale || !expected_entry.is_file();
            if needs_extract {
                eprintln!(
                    "[mythx] extracting server bundle to {}",
                    server_root.display()
                );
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
            let server_js = server_root.join("apps").join("web").join("server-ws.js");
            if !server_js.is_file() {
                return Err(format!(
                    "server-ws.js missing after extract: {}",
                    server_js.display()
                )
                .into());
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

            // Spawn the Bun sidecar
            let bundled_packs_dir = server_root.join("bundled-packs");
            let llm_config_path = server_root.join("llm-config.json");
            let skills_path = skills_dir(&server_root);
            let templates_path = imagegen_templates_dir(&server_root);
            let prompts_path = prompts_dir(&server_root);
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
            // These launch-owned values cannot be overridden by bundled config.
            sidecar = sidecar
                .env("PORT", SERVER_PORT.to_string())
                .env("HOSTNAME", "127.0.0.1")
                .env("MYTHX_SKILLS_DIR", skills_path.to_string_lossy().as_ref())
                .env(
                    "MYTHX_IMAGEGEN_TEMPLATES_DIR",
                    templates_path.to_string_lossy().as_ref(),
                )
                .env("MYTHX_PROMPTS_DIR", prompts_path.to_string_lossy().as_ref())
                .env("MYTHX_NATIVE_MODE", "desktop");
            let authority = native_control::LaunchAuthority::new()?;
            // Keep Tauri's absolute bundled executable resolution, but retain a
            // std Child so try_wait can invalidate proof before navigation.
            let child = owned_server::OwnedServer::spawn(
                sidecar.into(),
                authority,
                SERVER_PORT,
                std::time::Duration::from_secs(60),
            )
            .map_err(|_| "Could not start the owned desktop server")?;

            handle
                .state::<Arc<Mutex<SidecarState>>>()
                .lock()
                .unwrap()
                .child = Some(child);

            // No HTTP-any-status readiness: only this child's private pipe proof
            // can authorize navigation. Keep checking death after readiness too.
            std::thread::spawn(move || {
                let url = format!("http://127.0.0.1:{}/", SERVER_PORT);
                let splash = handle
                    .get_webview_window("main")
                    .and_then(|window| window.url().ok());
                let arc = Arc::clone(&*handle.state::<Arc<Mutex<SidecarState>>>());
                let mut navigated = false;
                loop {
                    {
                        let Ok(mut state) = arc.lock() else { break };
                        if handle
                            .state::<native_control::NavigationAuthority>()
                            .revoked()
                        {
                            state.child.take();
                            break;
                        }
                        let Some(child) = state.child.as_mut() else {
                            break;
                        };
                        match child.poll() {
                            Ok(owned_server::Status::Ready) if !navigated => {
                                // The exit check and navigation share the ownership
                                // lock with shutdown; observed death never navigates.
                                if let Some(window) = handle.get_webview_window("main") {
                                    if window.navigate(url.parse().unwrap()).is_ok() {
                                        navigated = true;
                                    } else {
                                        state.child.take();
                                        break;
                                    }
                                }
                            }
                            Ok(_) => {}
                            Err(failure) => {
                                eprintln!("[sidecar] desktop server unavailable: {:?}", failure);
                                // Drop kills/reaps only the child spawned here.
                                state.child.take();
                                if let (Some(window), Some(mut splash)) =
                                    (handle.get_webview_window("main"), splash.clone())
                                {
                                    splash.set_fragment(Some(if navigated {
                                        "server-stopped"
                                    } else {
                                        "startup-failed"
                                    }));
                                    let _ = window.navigate(splash);
                                }
                                break;
                            }
                        }
                    }
                    std::thread::sleep(std::time::Duration::from_millis(20));
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            native_control_bootstrap,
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
                drop(arc.lock().ok().and_then(|mut s| s.child.take()));
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn skills_dir_is_derived_from_the_extracted_server_root() {
        let server_root = Path::new("/Users/someone/Library/Caches/app/server");
        assert_eq!(
            skills_dir(server_root),
            Path::new("/Users/someone/Library/Caches/app/server/apps/web/skills")
        );
    }

    #[test]
    fn skills_dir_sits_beside_the_server_entry_point() {
        let server_root = Path::new("/tmp/any/server");
        let entry = server_root.join("apps").join("web").join("server-ws.js");
        assert_eq!(skills_dir(server_root).parent(), entry.parent());
    }

    #[test]
    fn imagegen_templates_dir_is_derived_from_the_extracted_server_root() {
        let server_root = Path::new("/Users/someone/Library/Caches/app/server");
        assert_eq!(
            imagegen_templates_dir(server_root),
            Path::new("/Users/someone/Library/Caches/app/server/packages/tools/dist/templates")
        );
    }

    #[test]
    fn prompts_dir_is_derived_from_the_extracted_server_root() {
        let server_root = Path::new("/Users/someone/Library/Caches/app/server");
        assert_eq!(
            prompts_dir(server_root),
            Path::new("/Users/someone/Library/Caches/app/server/packages/prompts/dist/raw")
        );
    }
}
