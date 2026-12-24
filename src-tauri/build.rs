fn main() {
    println!("cargo:rustc-check-cfg=cfg(voice)");
    #[cfg(target_os = "macos")]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_voice();
    }
    tauri_build::build()
}

#[cfg(target_os = "macos")]
fn build_voice() {
    use std::{env, path::PathBuf, process::Command};

    fn xcrun(args: &[&str]) -> String {
        let result = Command::new("xcrun").args(args).output().unwrap();
        assert!(result.status.success(), "xcrun {args:?} failed");
        String::from_utf8(result.stdout).unwrap().trim().to_owned()
    }

    println!("cargo:rerun-if-changed=src/Voice.swift");
    println!("cargo:rerun-if-changed=Info.plist");
    println!("cargo:rerun-if-env-changed=DEVELOPER_DIR");
    println!("cargo:rerun-if-env-changed=SDKROOT");
    println!("cargo:rerun-if-env-changed=KITCHEN_BUILD_SDK");
    let sdk_version = xcrun(&["--show-sdk-version"]);
    let major = sdk_version
        .split('.')
        .next()
        .unwrap()
        .parse::<u32>()
        .unwrap_or(0);
    if major < 14 {
        println!("cargo:warning=Building without voice commands (requires macOS SDK 14)");
        return;
    }
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "aarch64" => "arm64",
        "x86_64" => "x86_64",
        _ => return,
    };
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let compiler = PathBuf::from(xcrun(&["-f", "swiftc"]));
    let mut swift = Command::new("xcrun");
    swift.arg("swiftc");
    if major >= 26 {
        swift.args(["-D", "KITCHEN_DICTATION"]);
    }
    let result = swift
        .args(["-parse-as-library", "-emit-library", "-static", "-O"])
        .args(["-target", &format!("{arch}-apple-macosx12.0")])
        .arg("-module-cache-path")
        .arg(out.join("swift-cache"))
        .args(["src/Voice.swift", "-o"])
        .arg(out.join("libKitchenVoice.a"))
        .status()
        .unwrap();
    assert!(result.success(), "Failed to build KitchenVoice");
    println!("cargo:rustc-cfg=voice");
    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-lib=static=KitchenVoice");
    // Rust invokes the system linker, which needs the Swift compatibility libraries too.
    let runtime = compiler.parent().unwrap().join("../lib/swift/macosx");
    println!("cargo:rustc-link-search=native={}", runtime.display());
    let sdk = xcrun(&["--show-sdk-path"]);
    println!("cargo:rustc-link-search=native={sdk}/usr/lib/swift");
    // Cargo's test binary runs outside the application bundle. The SDK may
    // emit @rpath references to the Swift concurrency runtime there.
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
}
