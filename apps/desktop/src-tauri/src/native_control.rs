use base64::Engine;
use serde::Serialize;
use std::sync::atomic::{AtomicU8, Ordering};

#[derive(Default)]
pub struct NavigationAuthority(AtomicU8);

impl NavigationAuthority {
    pub fn observe(&self, url: &tauri::Url) {
        if expected_origin(url) {
            let _ = self
                .0
                .compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst);
        } else {
            let _ = self
                .0
                .compare_exchange(1, 2, Ordering::SeqCst, Ordering::SeqCst);
        }
    }
    pub fn revoked(&self) -> bool {
        self.0.load(Ordering::SeqCst) == 2
    }
}

/// No Debug implementation: these values belong only to private pipes/IPC.
pub struct LaunchAuthority {
    pub nonce: String,
    capability: String,
    launch_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapView {
    launch_id: String,
    capability: String,
}

impl LaunchAuthority {
    pub fn new() -> Result<Self, &'static str> {
        let mut nonce = [0u8; 32];
        let mut capability = [0u8; 32];
        let mut launch_id = [0u8; 24];
        getrandom::fill(&mut nonce).map_err(|_| "Native control unavailable")?;
        getrandom::fill(&mut capability).map_err(|_| "Native control unavailable")?;
        getrandom::fill(&mut launch_id).map_err(|_| "Native control unavailable")?;
        Ok(Self {
            nonce: nonce.iter().map(|byte| format!("{byte:02x}")).collect(),
            capability: base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(capability),
            launch_id: base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(launch_id),
        })
    }

    pub fn start_frame(&self) -> String {
        format!(
            "MYTHX_NATIVE_START_V2 {}\n",
            serde_json::json!({
                "mode": "desktop", "nonce": self.nonce, "capability": self.capability,
                "launchId": self.launch_id,
            })
        )
    }

    pub fn view(&self) -> BootstrapView {
        BootstrapView {
            launch_id: self.launch_id.clone(),
            capability: self.capability.clone(),
        }
    }

    #[cfg(test)]
    pub fn synthetic(nonce: &str) -> Self {
        Self {
            nonce: nonce.into(),
            capability: "c".repeat(43),
            launch_id: "l".repeat(32),
        }
    }
}

pub fn expected_origin(url: &tauri::Url) -> bool {
    url.origin().ascii_serialization() == "http://127.0.0.1:3571"
        && url.username().is_empty()
        && url.password().is_none()
}

pub fn expected_webview(window: &str, webview: &str, url: &tauri::Url) -> bool {
    window == "main" && webview == "main" && expected_origin(url)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn narrowly_binds_main_webview_and_exact_origin() {
        let good: tauri::Url = "http://127.0.0.1:3571/native-setup".parse().unwrap();
        assert!(expected_webview("main", "main", &good));
        assert!(!expected_webview("other", "main", &good));
        assert!(!expected_webview("main", "other", &good));
        for wrong in [
            "http://localhost:3571/",
            "http://127.0.0.1:3001/",
            "https://127.0.0.1:3571/",
            "http://user@127.0.0.1:3571/",
            "tauri://localhost/",
            "https://example.com/",
        ] {
            assert!(!expected_origin(&wrong.parse().unwrap()));
        }
    }
    #[test]
    fn independent_random_values_and_narrow_private_projections() {
        let a = LaunchAuthority::new().unwrap();
        let b = LaunchAuthority::new().unwrap();
        assert_eq!(a.nonce.len(), 64);
        assert_eq!(a.capability.len(), 43);
        assert_eq!(a.launch_id.len(), 32);
        assert_ne!(a.capability, b.capability);
        assert_ne!(a.nonce, b.nonce);
        assert_ne!(a.launch_id, b.launch_id);
        assert!(a.start_frame().len() <= 512);
        let view = serde_json::to_value(a.view()).unwrap();
        assert_eq!(view.as_object().unwrap().len(), 2);
        assert!(view.get("nonce").is_none());
    }

    #[test]
    fn foreign_navigation_revokes_without_a_blocking_ownership_lock() {
        let state = NavigationAuthority::default();
        state.observe(&"tauri://localhost/".parse().unwrap());
        assert!(!state.revoked());
        state.observe(&"http://127.0.0.1:3571/native-setup".parse().unwrap());
        state.observe(&"https://example.com/".parse().unwrap());
        assert!(state.revoked());
        state.observe(&"http://127.0.0.1:3571/".parse().unwrap());
        assert!(state.revoked());
    }
}
