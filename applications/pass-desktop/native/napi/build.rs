extern crate napi_build;
use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    napi_build::setup();
    compile_swift();
}

fn compile_swift() {
    // Early exit if the host is not macOS because the build process needs to link against native macOS SDKs
    if !env::var("HOST").unwrap_or_default().contains("-apple-darwin") {
        return;
    }

    if env::var("CARGO_CFG_TARGET_OS").unwrap_or_default() != "macos" {
        return;
    }

    let manifest_dir = env::var("CARGO_MANIFEST_DIR").unwrap();
    let out_dir = env::var("OUT_DIR").unwrap();

    let swift_dir = PathBuf::from(&manifest_dir).join("../swift");
    let mut swift_sources: Vec<PathBuf> = fs::read_dir(&swift_dir)
        .expect("Failed to read ../swift directory")
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            if path.extension().and_then(|e| e.to_str()) == Some("swift") {
                Some(path)
            } else {
                None
            }
        })
        .collect();

    assert!(!swift_sources.is_empty(), "No .swift files found in ../swift");

    // XPC protocol and model definitions are shared with the macOS Xcode targets via the Core SPM package.
    // Compile them alongside the bridge sources so all surfaces stay in sync.
    let core_root = PathBuf::from(&manifest_dir).join("../../macOS/Packages/Core/Sources/Core");
    let shared_files = ["PassXPCProtocols.swift", "PassXPCModels.swift"];
    for name in shared_files {
        let path = core_root.join(name);
        assert!(path.exists(), "Shared Core file not found at {}", path.display());
        swift_sources.push(path);
    }

    let swift_obj = PathBuf::from(&out_dir).join("swift_bridge.o");
    let swift_lib = PathBuf::from(&out_dir).join("libswift_bridge.a");

    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let swift_arch = match arch.as_str() {
        "aarch64" => "arm64",
        "x86_64" => "x86_64",
        other => panic!("Unsupported macOS architecture for Swift: {other}"),
    };
    let deployment_target = env::var("MACOSX_DEPLOYMENT_TARGET").unwrap_or_else(|_| "11.0".to_string());
    let swift_target = format!("{swift_arch}-apple-macosx{deployment_target}");

    let ok = Command::new("swiftc")
        .arg("-c")
        .args(&swift_sources)
        .args([
            "-module-name",
            "Bridge",
            "-target",
            &swift_target,
            "-whole-module-optimization",
        ])
        .arg("-o")
        .arg(&swift_obj)
        .status()
        .expect("Failed to run swiftc — is Xcode installed?")
        .success();

    assert!(ok, "Swift compilation failed");

    let ar_status = Command::new("ar")
        .args(["rcs", swift_lib.to_str().unwrap(), swift_obj.to_str().unwrap()])
        .status()
        .expect("Failed to create static library");

    assert!(ar_status.success(), "ar failed");

    println!("cargo:rustc-link-search=native={}", out_dir);
    println!("cargo:rustc-link-lib=static=swift_bridge");
    for src in &swift_sources {
        println!("cargo:rerun-if-changed={}", src.display());
    }
}
