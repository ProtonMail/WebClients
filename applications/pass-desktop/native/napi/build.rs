extern crate napi_build;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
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

    // Cargo exposes each enabled feature to build scripts as a `CARGO_FEATURE_<NAME>` env var,
    // so `--features mas` (Mac App Store builds) sets `CARGO_FEATURE_MAS`.
    if env::var("CARGO_CFG_TARGET_OS").unwrap_or_default() != "macos" || env::var("CARGO_FEATURE_MAS").is_err() {
        return;
    }

    let manifest_dir = env::var("CARGO_MANIFEST_DIR").unwrap();

    // The Swift bridge is a SwiftPM package (`native/swift`) so it can depend on shared
    // packages (Core, and the public Payment SDK — its Swift targets are compiled from source
    // against the prebuilt static `payment.xcframework` it ships, so no specific Swift toolchain
    // is required). We build it with `swift build` and statically link the resulting archives
    // into this crate's cdylib. The `@_cdecl` C symbols survive in the archives and are resolved
    // by the `extern "C"` declarations in `src/macos/swift_ffi.rs`.
    let package_dir = PathBuf::from(&manifest_dir).join("../swift");

    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let swift_arch = match arch.as_str() {
        "aarch64" => "arm64",
        "x86_64" => "x86_64",
        other => panic!("Unsupported macOS architecture for Swift: {other}"),
    };

    // Build a SINGLE arch matching the cargo target — `native/build.js` builds the .node
    // once per arch (x86_64 + aarch64) and lipos them with `napi universalize`.
    let common_args = [
        "build",
        "-c",
        "release",
        "--arch",
        swift_arch,
        "--package-path",
        package_dir.to_str().unwrap(),
    ];

    let ok = Command::new("swift")
        .args(common_args)
        .status()
        .expect("Failed to run `swift build` — is Xcode / the Swift toolchain installed?")
        .success();
    assert!(ok, "Swift package build failed");

    // Ask SwiftPM where it put the products for this configuration/arch.
    let bin_path_out = Command::new("swift")
        .args(common_args)
        .arg("--show-bin-path")
        .output()
        .expect("Failed to query swift build bin path");
    assert!(bin_path_out.status.success(), "`swift build --show-bin-path` failed");
    let bin_path = String::from_utf8(bin_path_out.stdout)
        .expect("non-utf8 bin path")
        .trim()
        .to_string();

    println!("cargo:rustc-link-search=native={bin_path}");

    // Link every static archive SwiftPM produced (the PassBridge target plus its module
    // dependencies — Core and the Payment SDK modules). PassBridge must come
    // first so the linker pulls its objects before resolving their dependencies.
    let mut libs = collect_static_libs(Path::new(&bin_path));
    libs.sort_by_key(|name| if name == "PassBridge" { 0 } else { 1 });
    assert!(
        libs.iter().any(|l| l == "PassBridge"),
        "libPassBridge.a not found in {bin_path}"
    );
    for lib in &libs {
        println!("cargo:rustc-link-lib=static={lib}");
    }

    // Binary targets shipped as frameworks are copied next to the archives rather than merged into
    // them (e.g. the Payment SDK's static `CPayment.framework` holding its Rust core). `napi` links
    // with `-undefined dynamic_lookup`, so a missing one would only fail at runtime — link them all.
    println!("cargo:rustc-link-search=framework={bin_path}");
    for framework in collect_frameworks(Path::new(&bin_path)) {
        println!("cargo:rustc-link-lib=framework={framework}");
    }

    // Rebuild when any bridge source, the manifest (which pins the Payment SDK version), or the
    // shared Core sources change.
    println!("cargo:rerun-if-changed={}", package_dir.join("Package.swift").display());
    rerun_for_swift_sources(&package_dir.join("Sources"));
    rerun_for_swift_sources(&PathBuf::from(&manifest_dir).join("../../macOS/Packages/Core/Sources"));
}

/// Collect the link names (archive file name without the `lib` prefix and `.a` suffix)
/// of every static archive directly in `dir`.
fn collect_static_libs(dir: &Path) -> Vec<String> {
    fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("Failed to read swift bin path {}: {e}", dir.display()))
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            let name = path.file_name()?.to_str()?;
            name.strip_prefix("lib")?
                .strip_suffix(".a")
                .map(str::to_string)
        })
        .collect()
}

/// Collect the names of every `.framework` bundle directly in `dir`.
fn collect_frameworks(dir: &Path) -> Vec<String> {
    fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("Failed to read swift bin path {}: {e}", dir.display()))
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            path.file_name()?.to_str()?.strip_suffix(".framework").map(str::to_string)
        })
        .collect()
}

/// Emit `cargo:rerun-if-changed` for every `.swift` file under `root` (recursively).
fn rerun_for_swift_sources(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            rerun_for_swift_sources(&path);
        } else if path.extension().and_then(|e| e.to_str()) == Some("swift") {
            println!("cargo:rerun-if-changed={}", path.display());
        }
    }
}
