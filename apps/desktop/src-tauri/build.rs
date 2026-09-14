fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "native_control_bootstrap",
            "license_keychain_read",
            "license_keychain_write",
            "license_keychain_clear",
        ]),
    ))
    .expect("Could not build application command permissions")
}
