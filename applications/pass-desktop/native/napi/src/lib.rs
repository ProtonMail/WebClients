#[macro_use]
extern crate napi_derive;

mod autotypes;
mod clipboards;
mod macos;
mod ssh_agent;

#[cfg(windows)]
mod updater;

use autotypes::Autotype as AutotypeCore;
use napi::tokio;

#[macro_export]
macro_rules! napi_res {
    ($e:expr) => {
        $e.map_err(|e| napi::Error::from_reason(e.to_string()))
    };
}
#[napi]
pub mod biometric {
    use napi::bindgen_prelude::{Buffer, Uint8Array};

    use shared::biometrics::*;

    #[napi]
    pub async fn can_check_presence() -> napi::Result<bool> {
        napi_res!(Biometrics::can_check_presence())
    }

    /// Resolves `true` when verified and `false` when the user cancelled the prompt.
    /// Rejects with the platform message for any other failure.
    #[napi]
    pub async fn check_presence(handle: Buffer, reason: String) -> napi::Result<bool> {
        napi_res!(presence_outcome(Biometrics::check_presence(handle.into(), reason)))
    }

    #[napi]
    pub async fn get_secret(key: String) -> napi::Result<Uint8Array> {
        let vec = napi_res!(Biometrics::get_secret(key))?;
        Ok(Uint8Array::new(vec))
    }

    #[napi]
    pub async fn set_secret(key: String, secret: Uint8Array) -> napi::Result<()> {
        napi_res!(Biometrics::set_secret(key, secret.to_vec()))
    }

    #[napi]
    pub async fn delete_secret(key: String) -> napi::Result<()> {
        napi_res!(Biometrics::delete_secret(key))
    }
}

#[napi]
pub mod clipboard {
    use crate::clipboards::*;

    #[napi]
    pub async fn write_text(text: String, sensitive: bool) -> napi::Result<()> {
        napi_res!(Clipboard::write(&text, sensitive))
    }

    #[napi]
    pub async fn read() -> napi::Result<String> {
        napi_res!(Clipboard::read())
    }
}

#[napi]
pub mod napi_native_messaging {
    use shared::nm_install::{install_all, BrowserInstall, InstallOutcome};
    use std::path::Path;

    /// `installed` is false for a skipped browser (not installed on this machine) and for a failed one.
    /// A failed browser carries its `error`.
    #[napi(object)]
    pub struct BrowserInstallReport {
        pub browser: String,
        pub installed: bool,
        pub skipped: bool,
        pub error: Option<String>,
    }

    impl From<BrowserInstall> for BrowserInstallReport {
        fn from(result: BrowserInstall) -> Self {
            let (installed, skipped, error) = match result.outcome {
                InstallOutcome::Installed => (true, false, None),
                InstallOutcome::Skipped => (false, true, None),
                InstallOutcome::Failed(error) => (false, false, Some(error.to_string())),
            };

            Self {
                browser: result.browser.to_string(),
                installed,
                skipped,
                error,
            }
        }
    }

    #[napi]
    pub async fn install(chromium_binary_path: String, firefox_binary_path: String) -> Vec<BrowserInstallReport> {
        install_all(Path::new(&chromium_binary_path), Path::new(&firefox_binary_path))
            .into_iter()
            .map(BrowserInstallReport::from)
            .collect()
    }
}

#[napi]
pub mod native_macos {
    use napi::tokio;

    use crate::macos::*;

    #[napi]
    pub fn is_autofill_supported() -> napi::Result<bool> {
        run_if_mas(|| Ok(activation::is_autofill_supported()))
    }

    #[napi]
    pub fn is_autofill_enabled() -> napi::Result<bool> {
        run_if_mas(|| Ok(activation::is_autofill_enabled()))
    }

    #[napi]
    pub fn can_enable_autofill_in_app() -> napi::Result<bool> {
        run_if_mas(|| Ok(activation::can_enable_autofill_in_app()))
    }

    // Runs off the Electron main thread: the system enable-AutoFill prompt needs the app's
    // main thread free, and the Swift side blocks until the user answers it.
    #[napi]
    pub async fn enable_autofill() -> napi::Result<()> {
        run_if_mas_async(|| async {
            let result = tokio::task::spawn_blocking(activation::enable_autofill)
                .await
                .map_err(|e| napi::Error::from_reason(e.to_string()))?;
            napi_res!(result)
        })
        .await
    }

    #[napi]
    pub fn index_logins(logins_json: String) -> napi::Result<()> {
        run_if_mas(|| napi_res!(indexation::index_logins(&logins_json)))
    }

    // Call when the host app starts (true) or is about to quit (false).
    #[napi]
    pub fn notify_host_running(is_running: bool) -> napi::Result<()> {
        run_if_mas(|| {
            xpc::host_state::notify_host_running(is_running);
            Ok(())
        })
    }

    // Call when the vault is unlocked (true) or locked (false).
    #[napi]
    pub fn notify_host_unlocked(is_unlocked: bool) -> napi::Result<()> {
        run_if_mas(|| {
            xpc::host_state::notify_host_unlocked(is_unlocked);
            Ok(())
        })
    }

    // Register a callback fired when the AutoFill extension requests items.
    // The host should always reply with the full set of logins it has — the
    // extension does its own matching against the active service identifiers.
    #[napi]
    pub fn on_items_requested(
        callback: napi::threadsafe_function::ThreadsafeFunction<xpc::items::ItemsRequest>,
    ) -> napi::Result<()> {
        run_if_mas(|| xpc::items::register_items_callback(callback))
    }

    // Deliver items back to a pending extension request.
    // Call this inside the onItemsRequested callback with the same requestId.
    // Pass None/null to deliver an empty result (the extension receives no items).
    #[napi]
    pub fn deliver_items(request_id: String, items_json: Option<String>) -> napi::Result<()> {
        run_if_mas(|| napi_res!(xpc::host_state::deliver_items(&request_id, items_json.as_deref())))
    }

    // Register a callback fired when the AutoFill extension asks for the secret
    // material of a single login (after the user picks it from the list).
    // Reply via `deliver_credentials` with a JSON-encoded `{ password, totpUri, passkeys }`.
    #[napi]
    pub fn on_credentials_requested(
        callback: napi::threadsafe_function::ThreadsafeFunction<xpc::credentials::CredentialsRequest>,
    ) -> napi::Result<()> {
        run_if_mas(|| xpc::credentials::register_credentials_callback(callback))
    }

    // Deliver credentials back to a pending extension request.
    // Call this inside the onCredentialsRequested callback with the same requestId.
    // Pass None/null to deliver an empty result (the extension receives no credentials).
    #[napi]
    pub fn deliver_credentials(request_id: String, credentials_json: Option<String>) -> napi::Result<()> {
        run_if_mas(|| {
            napi_res!(xpc::host_state::deliver_credentials(
                &request_id,
                credentials_json.as_deref()
            ))
        })
    }

    // Register a callback fired when the AutoFill extension requests the favicon image
    // for a single login. Respond via `deliver_item_icon` with the same requestId.
    #[napi]
    pub fn on_item_icon_requested(
        callback: napi::threadsafe_function::ThreadsafeFunction<xpc::icon::ItemIconRequest>,
    ) -> napi::Result<()> {
        run_if_mas(|| xpc::icon::register_icon_callback(callback))
    }

    // Register a callback fired when the AutoFill extension successfully autofills an item.
    #[napi]
    pub fn on_item_autofilled(
        callback: napi::threadsafe_function::ThreadsafeFunction<xpc::autofilled::ItemAutofilledRequest>,
    ) -> napi::Result<()> {
        run_if_mas(|| xpc::autofilled::register_autofilled_callback(callback))
    }

    // Register a callback fired when the AutoFill extension creates a new passkey.
    // The callback receives a `PasskeyCreationRequest` with the full passkey data.
    // Reply with `deliver_passkey_creation_result` to unblock the Swift caller.
    #[napi]
    pub fn on_passkey_created(
        callback: napi::threadsafe_function::ThreadsafeFunction<xpc::passkey_creation::PasskeyCreationRequest>,
    ) -> napi::Result<()> {
        run_if_mas(|| xpc::passkey_creation::register_passkey_creation_callback(callback))
    }

    // Deliver the passkey creation result back to the waiting Swift caller.
    // Must be called inside the `onPasskeyCreated` callback with the same requestId.
    // Pass `true` if the passkey was stored successfully, `false` otherwise.
    #[napi]
    pub fn deliver_passkey_creation_result(request_id: String, handled: bool) -> napi::Result<()> {
        run_if_mas(|| {
            xpc::passkey_creation::deliver_passkey_creation_result(&request_id, handled);
            Ok(())
        })
    }

    // Deliver the favicon image back to a pending extension request.
    // Pass None/null to signal that no icon is available and unblock the Swift caller.
    #[napi]
    pub fn deliver_item_icon(request_id: String, icon_data_url: Option<String>) -> napi::Result<()> {
        run_if_mas(|| {
            napi_res!(xpc::host_state::deliver_item_icon(
                &request_id,
                icon_data_url.as_deref()
            ))
        })
    }

    // Register a callback fired when the Payment SDK needs an authenticated HTTP request
    // performed. The callback receives an `HttpRequest`; reply via `deliver_http_response`
    // with the same requestId.
    #[napi]
    pub fn on_http_requested(
        callback: napi::threadsafe_function::ThreadsafeFunction<xpc::http::HttpRequest>,
    ) -> napi::Result<()> {
        run_if_mas(|| xpc::http::register_http_callback(callback))
    }

    // Deliver the HTTP response back to the waiting Swift caller. Must be called inside the
    // `onHttpRequested` callback with the same requestId. `response_json` is
    // `{"status":<int>,"body":{...}}` (any status) or `{"error":"..."}` on transport failure.
    #[napi]
    pub fn deliver_http_response(request_id: String, response_json: String) -> napi::Result<()> {
        run_if_mas(|| napi_res!(xpc::http::deliver_http_response(&request_id, &response_json)))
    }

    #[napi]
    pub async fn fetch_iap_plans() -> napi::Result<String> {
        run_if_mas_async(|| async {
            tokio::task::spawn_blocking(iap::fetch_iap_plans)
                .await
                .map_err(|e| napi::Error::from_reason(e.to_string()))
        })
        .await
    }

    #[napi]
    pub async fn purchase_iap_plan(product_id: String) -> napi::Result<String> {
        run_if_mas_async(|| async move {
            tokio::task::spawn_blocking(move || iap::purchase_iap_plan(&product_id))
                .await
                .map_err(|e| napi::Error::from_reason(e.to_string()))
        })
        .await
    }

    #[napi]
    pub fn on_payment_session_state_changed(
        callback: napi::threadsafe_function::ThreadsafeFunction<bool>,
    ) -> napi::Result<()> {
        run_if_mas(|| payment_session_state::register_payment_session_state_callback(callback))
    }

    // Start (true) or stop (false) streaming Payment SDK session states to the renderer.
    #[napi]
    pub fn set_payment_session_state_streaming(enabled: bool) -> napi::Result<()> {
        run_if_mas(|| {
            payment_session_state::set_payment_session_state_streaming(enabled);
            Ok(())
        })
    }

    #[allow(unused_variables)]
    fn run_if_mas<R, F>(f: F) -> napi::Result<R>
    where
        F: FnOnce() -> napi::Result<R>,
    {
        #[cfg(all(target_os = "macos", feature = "mas"))]
        {
            f()
        }
        #[cfg(not(all(target_os = "macos", feature = "mas")))]
        {
            Err(napi::Error::from_reason("Unsupported build (Mac App Store expected)"))
        }
    }

    #[allow(unused_variables)]
    async fn run_if_mas_async<R, F, Fut>(f: F) -> napi::Result<R>
    where
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = napi::Result<R>>,
    {
        #[cfg(all(target_os = "macos", feature = "mas"))]
        {
            f().await
        }
        #[cfg(not(all(target_os = "macos", feature = "mas")))]
        {
            Err(napi::Error::from_reason("Unsupported build (Mac App Store expected)"))
        }
    }
}

#[napi]
pub struct Autotype {
    autotype: AutotypeCore,
}

#[napi]
// If you have the rust-analyzer error "Did not find struct `Autotype` parsed before expand #[napi] for impl"
// then add this line to your settings.json:
// "rust-analyzer.procMacro.ignored": { "napi-derive": ["napi"] }
// (See https://github.com/napi-rs/napi-rs/issues/2390)
impl Autotype {
    #[napi(factory)]
    pub async fn create() -> napi::Result<Self> {
        napi_res!(
            // Use spawn_blocking to avoid app being unresponsive while Linux OS permission prompt is not closed
            tokio::task::spawn_blocking(move || {
                let autotype = AutotypeCore::new().map_err(|e| napi::Error::from_reason(e.to_string()))?;
                Ok(Autotype { autotype })
            })
            .await
        )?
    }

    #[napi]
    pub fn perform_autotype(&mut self, fields: Vec<String>, enter_at_the_end: Option<bool>) -> napi::Result<()> {
        napi_res!(self.autotype.perform_autotype(fields, enter_at_the_end))
    }
}

#[napi]
pub mod msix_updater {
    #[napi]
    pub async fn install_update(
        package_uri: String,
        on_progress: napi::threadsafe_function::ThreadsafeFunction<u32>,
    ) -> napi::Result<()> {
        #[cfg(windows)]
        {
            use super::updater;
            use napi::tokio;

            // Register for restart before updating
            updater::register_for_restart().map_err(|e| napi::Error::from_reason(e.to_string()))?;

            // Install the update (spawn blocking since Windows APIs are synchronous)
            tokio::task::spawn_blocking(move || {
                updater::install_update(package_uri, on_progress).map_err(|e| napi::Error::from_reason(e.to_string()))
            })
            .await
            .map_err(|e| napi::Error::from_reason(e.to_string()))??;

            Ok(())
        }

        #[cfg(not(windows))]
        {
            let _ = package_uri; // Avoid unused variable warning
            let _ = on_progress; // Avoid unused variable warning
            Err(napi::Error::from_reason("MSIX updates are only supported on Windows"))
        }
    }
}

#[napi]
pub mod ssh_agent_napi {
    use napi::bindgen_prelude::Promise;
    use napi::threadsafe_function::ThreadsafeFunction;

    use super::ssh_agent::*;

    #[napi(object)]
    pub struct SshAgentStatus {
        pub socket_path: Option<String>,
    }

    #[napi]
    pub async fn start_agent(
        is_unlocked_callback: ThreadsafeFunction<Option<String>, Promise<bool>>,
    ) -> napi::Result<()> {
        napi_res!(SshAgentManager::start_agent(is_unlocked_callback).await)
    }

    #[napi]
    pub async fn destroy_agent() -> napi::Result<()> {
        napi_res!(SshAgentManager::destroy_agent().await)
    }

    #[napi]
    pub async fn set_keys(keys: Vec<SshKeyData>) -> napi::Result<()> {
        napi_res!(SshAgentManager::set_keys(keys).await)
    }

    #[napi]
    pub async fn remove_all_keys() -> napi::Result<()> {
        napi_res!(SshAgentManager::remove_all_keys().await)
    }

    #[napi]
    pub async fn get_status() -> napi::Result<SshAgentStatus> {
        let status = napi_res!(SshAgentManager::get_status().await)?;
        Ok(SshAgentStatus {
            socket_path: status.socket_path,
        })
    }
}
