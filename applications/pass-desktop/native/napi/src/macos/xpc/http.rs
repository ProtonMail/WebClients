use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct HttpRequest {
    pub request_id: String,
    pub method: String,
    pub endpoint: String,
    pub body: Option<String>,
}

type HttpCallback = ThreadsafeFunction<HttpRequest>;
static HTTP_CALLBACK: Mutex<Option<HttpCallback>> = Mutex::new(None);

/// Called by Swift (on a payment worker thread) — dispatches to the Node.js event loop so the
/// renderer's authenticated api client can perform the request. The reply comes back via
/// `deliver_http_response`, correlated by `request_id`.
#[no_mangle]
unsafe extern "C" fn rust_dispatch_http_request(
    request_id: *const c_char,
    method: *const c_char,
    endpoint: *const c_char,
    body: *const c_char,
) {
    let req = HttpRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        method: CStr::from_ptr(method).to_string_lossy().into_owned(),
        endpoint: CStr::from_ptr(endpoint).to_string_lossy().into_owned(),
        body: if body.is_null() {
            None
        } else {
            Some(CStr::from_ptr(body).to_string_lossy().into_owned())
        },
    };
    if let Ok(guard) = HTTP_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires when the Payment SDK needs an HTTP request performed.
/// The callback receives an `HttpRequest`; reply via `deliver_http_response` with the same requestId.
pub fn register_http_callback(callback: ThreadsafeFunction<HttpRequest>) -> napi::Result<()> {
    *HTTP_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_http_dispatch_fn(Some(rust_dispatch_http_request)) }
    Ok(())
}

/// Delivers the HTTP response JSON back to the waiting Swift continuation.
/// `response_json` is `{"status":<int>,"body":{...}}` (any status) or `{"error":"..."}`.
pub fn deliver_http_response(request_id: &str, response_json: &str) -> Result<(), String> {
    let request_id = CString::new(request_id).map_err(|e| e.to_string())?;
    let response_json = CString::new(response_json).map_err(|e| e.to_string())?;
    unsafe { swift_ffi::swift_deliver_http_response(request_id.as_ptr(), response_json.as_ptr()) }
    Ok(())
}
