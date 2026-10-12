use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::CStr;
use std::os::raw::c_char;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct ItemAutofilledRequest {
    pub request_id: String,
    pub share_id: String,
    pub item_id: String,
    pub url: Option<String>,
}

type AutofilledCallback = ThreadsafeFunction<ItemAutofilledRequest>;
static AUTOFILLED_CALLBACK: Mutex<Option<AutofilledCallback>> = Mutex::new(None);

/// Called by Swift on the XPC reply thread — dispatches to the Node.js event loop.
#[no_mangle]
unsafe extern "C" fn rust_dispatch_item_autofilled(
    request_id: *const c_char,
    share_id: *const c_char,
    item_id: *const c_char,
    url: *const c_char,
) {
    let req = ItemAutofilledRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        share_id: CStr::from_ptr(share_id).to_string_lossy().into_owned(),
        item_id: CStr::from_ptr(item_id).to_string_lossy().into_owned(),
        url: if url.is_null() {
            None
        } else {
            Some(CStr::from_ptr(url).to_string_lossy().into_owned())
        },
    };
    if let Ok(guard) = AUTOFILLED_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires when the AutoFill extension successfully autofills an item.
/// The callback receives an `ItemAutofilledRequest` with (requestId, shareId, itemId, url?).
pub fn register_autofilled_callback(
    callback: ThreadsafeFunction<ItemAutofilledRequest>,
) -> napi::Result<()> {
    *AUTOFILLED_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_item_autofilled_dispatch_fn(Some(rust_dispatch_item_autofilled)) }
    Ok(())
}
