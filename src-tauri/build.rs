fn main() {
    // Donor codes are checked with a secret key, kept out of the repository (supporter.key,
    // in .gitignore). Builds without it get a placeholder key: real codes then don't work.
    println!("cargo:rerun-if-changed=supporter.key");
    let key = std::fs::read_to_string("supporter.key")
        .map(|k| k.trim().to_string())
        .unwrap_or_else(|_| "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=".to_string());
    println!("cargo:rustc-env=LAZYPOE2_SUPPORTER_KEY={key}");

    tauri_build::build()
}
