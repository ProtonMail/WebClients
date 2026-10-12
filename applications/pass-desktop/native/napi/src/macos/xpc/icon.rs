use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::CStr;
use std::os::raw::c_char;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct ItemIconRequest {
    pub request_id: String,
    pub share_id: String,
    pub item_id: String,
}

type IconCallback = ThreadsafeFunction<ItemIconRequest>;
static ICON_CALLBACK: Mutex<Option<IconCallback>> = Mutex::new(None);

/// Called by Swift on the XPC reply thread — dispatches to the Node.js event loop.
#[no_mangle]
unsafe extern "C" fn rust_dispatch_icon_request(
    request_id: *const c_char,
    share_id: *const c_char,
    item_id: *const c_char,
) {
    let req = ItemIconRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        share_id: CStr::from_ptr(share_id).to_string_lossy().into_owned(),
        item_id: CStr::from_ptr(item_id).to_string_lossy().into_owned(),
    };
    if let Ok(guard) = ICON_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires when the extension requests an item icon.
/// The callback receives an `ItemIconRequest` with (requestId, shareId, itemId).
pub fn register_icon_callback(callback: ThreadsafeFunction<ItemIconRequest>) -> napi::Result<()> {
    *ICON_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_icon_dispatch_fn(Some(rust_dispatch_icon_request)) }
    Ok(())
}
