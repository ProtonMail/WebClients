use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::CStr;
use std::os::raw::c_char;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct CredentialsRequest {
    pub request_id: String,
    pub share_id: String,
    pub item_id: String,
}

type CredentialsCallback = ThreadsafeFunction<CredentialsRequest>;
static CREDENTIALS_CALLBACK: Mutex<Option<CredentialsCallback>> = Mutex::new(None);

/// Called by Swift on the XPC reply thread — dispatches to the Node.js event loop.
#[no_mangle]
unsafe extern "C" fn rust_dispatch_credentials_request(
    request_id: *const c_char,
    share_id: *const c_char,
    item_id: *const c_char,
) {
    let req = CredentialsRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        share_id: CStr::from_ptr(share_id).to_string_lossy().into_owned(),
        item_id: CStr::from_ptr(item_id).to_string_lossy().into_owned(),
    };
    if let Ok(guard) = CREDENTIALS_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires when the extension requests the secret
/// material for a single login. The callback receives a `CredentialsRequest`.
pub fn register_credentials_callback(callback: ThreadsafeFunction<CredentialsRequest>) -> napi::Result<()> {
    *CREDENTIALS_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_credentials_dispatch_fn(Some(rust_dispatch_credentials_request)) }
    Ok(())
}
