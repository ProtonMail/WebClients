use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct PasskeyData {
    pub key_id: String,
    /// Base64-encoded passkey content.
    pub content: String,
    pub domain: String,
    pub rp_id: String,
    pub rp_name: String,
    pub user_name: String,
    pub user_display_name: String,
    pub user_id: String,
    pub credential_id: String,
    /// Base64-encoded user handle.
    pub user_handle: String,
}

#[napi(object)]
pub struct PasskeyCreationRequest {
    pub request_id: String,
    pub share_id: String,
    pub item_id: String,
    pub passkey: PasskeyData,
}

type PasskeyCreationCallback = ThreadsafeFunction<PasskeyCreationRequest>;
static PASSKEY_CREATION_CALLBACK: Mutex<Option<PasskeyCreationCallback>> = Mutex::new(None);

/// Called by Swift on the XPC reply thread — dispatches to the Node.js event loop.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
unsafe extern "C" fn rust_dispatch_passkey_creation(
    request_id: *const c_char,
    share_id: *const c_char,
    item_id: *const c_char,
    key_id: *const c_char,
    content: *const c_char,
    domain: *const c_char,
    rp_id: *const c_char,
    rp_name: *const c_char,
    user_name: *const c_char,
    user_display_name: *const c_char,
    user_id: *const c_char,
    credential_id: *const c_char,
    user_handle: *const c_char,
) {
    let req = PasskeyCreationRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        share_id: CStr::from_ptr(share_id).to_string_lossy().into_owned(),
        item_id: CStr::from_ptr(item_id).to_string_lossy().into_owned(),
        passkey: PasskeyData {
            key_id: CStr::from_ptr(key_id).to_string_lossy().into_owned(),
            content: CStr::from_ptr(content).to_string_lossy().into_owned(),
            domain: CStr::from_ptr(domain).to_string_lossy().into_owned(),
            rp_id: CStr::from_ptr(rp_id).to_string_lossy().into_owned(),
            rp_name: CStr::from_ptr(rp_name).to_string_lossy().into_owned(),
            user_name: CStr::from_ptr(user_name).to_string_lossy().into_owned(),
            user_display_name: CStr::from_ptr(user_display_name).to_string_lossy().into_owned(),
            user_id: CStr::from_ptr(user_id).to_string_lossy().into_owned(),
            credential_id: CStr::from_ptr(credential_id).to_string_lossy().into_owned(),
            user_handle: CStr::from_ptr(user_handle).to_string_lossy().into_owned(),
        },
    };
    if let Ok(guard) = PASSKEY_CREATION_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires when the AutoFill extension creates a new passkey.
/// The callback receives a `PasskeyCreationRequest`. Reply with `deliver_passkey_creation_result`
/// to unblock the Swift caller with the handled status.
pub fn register_passkey_creation_callback(
    callback: ThreadsafeFunction<PasskeyCreationRequest>,
) -> napi::Result<()> {
    *PASSKEY_CREATION_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_passkey_creation_dispatch_fn(Some(rust_dispatch_passkey_creation)) }
    Ok(())
}

/// Delivers the passkey creation result back to the waiting Swift caller.
/// `handled` should be `true` if the passkey was stored successfully, `false` otherwise.
pub fn deliver_passkey_creation_result(request_id: &str, handled: bool) {
    if let Ok(rid) = CString::new(request_id) {
        unsafe { swift_ffi::swift_deliver_passkey_creation_result(rid.as_ptr(), handled) }
    }
}
