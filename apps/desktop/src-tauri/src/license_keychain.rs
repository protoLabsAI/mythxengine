//! OS-keychain access for the activated license token.
//!
//! Three Tauri commands (`license_keychain_read` / `_write` / `_clear`)
//! wrap the `keyring::Entry` API. The web side calls these via
//! `@tauri-apps/api`'s `invoke` helper from a `LicenseStorage`
//! adapter, so the same `getLicenseStatus` / `activateLicense` code
//! works identically with WebStorage in dev preview and the
//! OS keychain on desktop.
//!
//! Service / account choice:
//!
//!   service = "studio.protolabs.mythx.license"
//!   account = "lifetime"
//!
//! The service string matches the bundle identifier convention so
//! it shows up cleanly in macOS Keychain Access ("MythX Engine
//! License"). The account is a fixed sentinel — we only ever store
//! one license per machine, multi-user support would namespace this
//! by user later.
//!
//! Error handling: keyring errors propagate as plain strings to the
//! JS side. The kit's storage interface lets adapter errors bubble;
//! `getLicenseStatus` catches at the boundary and falls back to demo
//! mode so the app still boots if the keychain is locked.

use keyring::Entry;

const SERVICE: &str = "studio.protolabs.mythx.license";
const ACCOUNT: &str = "lifetime";

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, ACCOUNT).map_err(|e| format!("keyring entry init failed: {e}"))
}

/// Read the stored token. Returns `None` if nothing is stored
/// (NoEntry), `Err` for any other failure (locked keychain,
/// permission denied, etc).
#[tauri::command]
pub fn license_keychain_read() -> Result<Option<String>, String> {
    let entry = entry()?;
    match entry.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("keyring read failed: {e}")),
    }
}

/// Persist the token, overwriting any prior value.
#[tauri::command]
pub fn license_keychain_write(token: String) -> Result<(), String> {
    let entry = entry()?;
    entry
        .set_password(&token)
        .map_err(|e| format!("keyring write failed: {e}"))
}

/// Wipe the stored token. Idempotent — clearing nothing is fine.
#[tauri::command]
pub fn license_keychain_clear() -> Result<(), String> {
    let entry = entry()?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("keyring clear failed: {e}")),
    }
}
