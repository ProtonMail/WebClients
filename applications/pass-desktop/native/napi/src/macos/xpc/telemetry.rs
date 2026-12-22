use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::ffi::CStr;
use std::os::raw::c_char;
use std::sync::{Mutex, PoisonError};

#[napi(object)]
pub struct TelemetryEventRequest {
    pub request_id: String,
    pub event_json: String,
}

type TelemetryEventCallback = ThreadsafeFunction<TelemetryEventRequest>;
static TELEMETRY_EVENT_CALLBACK: Mutex<Option<TelemetryEventCallback>> = Mutex::new(None);

#[no_mangle]
unsafe extern "C" fn rust_dispatch_telemetry_event(request_id: *const c_char, event_json: *const c_char) {
    let req = TelemetryEventRequest {
        request_id: CStr::from_ptr(request_id).to_string_lossy().into_owned(),
        event_json: CStr::from_ptr(event_json).to_string_lossy().into_owned(),
    };
    if let Ok(guard) = TELEMETRY_EVENT_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(req), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

pub fn register_telemetry_event_callback(callback: ThreadsafeFunction<TelemetryEventRequest>) -> napi::Result<()> {
    *TELEMETRY_EVENT_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe { swift_ffi::swift_register_telemetry_event_dispatch_fn(Some(rust_dispatch_telemetry_event)) }
    Ok(())
}
