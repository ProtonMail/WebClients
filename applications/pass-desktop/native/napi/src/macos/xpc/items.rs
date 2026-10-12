use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::CStr;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct ItemsRequest {
    pub request_id: String,
    pub passkeys_only: bool,
}

type ItemsCallback = ThreadsafeFunction<ItemsRequest>;
static ITEMS_CALLBACK: Mutex<Option<ItemsCallback>> = Mutex::new(None);

/// Called by Swift on the XPC reply thread — dispatches to the Node.js event loop.
#[no_mangle]
unsafe extern "C" fn rust_dispatch_items_request(
    request_id: *const std::os::raw::c_char,
    passkeys_only: bool,
) {
    let req = ItemsRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        passkeys_only,
    };
    if let Ok(guard) = ITEMS_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires when the extension requests items.
/// The callback receives an `ItemsRequest` with (requestId, passkeysOnly).
pub fn register_items_callback(callback: ThreadsafeFunction<ItemsRequest>) -> napi::Result<()> {
    *ITEMS_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_items_dispatch_fn(Some(rust_dispatch_items_request)) }
    Ok(())
}
