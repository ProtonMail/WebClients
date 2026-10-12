use crate::macos::swift_ffi;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use std::sync::{Mutex, PoisonError};

type PaymentSessionStateCallback = ThreadsafeFunction<bool>;
static PAYMENT_SESSION_STATE_CALLBACK: Mutex<Option<PaymentSessionStateCallback>> = Mutex::new(None);

/// Called by Swift on the SDK stream task — dispatches to the Node.js event loop whether a payment
/// is actively processing (`true`) or not. Fire-and-forget: there is no reply channel.
#[no_mangle]
unsafe extern "C" fn rust_dispatch_payment_session_state(active: bool) {
    if let Ok(guard) = PAYMENT_SESSION_STATE_CALLBACK.lock() {
        if let Some(ref cb) = *guard {
            cb.call(Ok(active), ThreadsafeFunctionCallMode::NonBlocking);
        }
    }
}

/// Registers the JS callback that fires on each Payment SDK processing-state change.
/// Persistent wiring, set up once at startup; streaming is gated by `set_payment_session_state_streaming`.
pub fn register_payment_session_state_callback(
    callback: PaymentSessionStateCallback,
) -> napi::Result<()> {
    *PAYMENT_SESSION_STATE_CALLBACK.lock().unwrap_or_else(PoisonError::into_inner) = Some(callback);
    unsafe {
        swift_ffi::swift_register_payment_session_state_dispatch_fn(Some(
            rust_dispatch_payment_session_state,
        ))
    }
    Ok(())
}

/// Starts/stops the Swift session-state streaming task, scoped to the payment flow.
pub fn set_payment_session_state_streaming(enabled: bool) {
    unsafe { swift_ffi::swift_set_payment_session_state_streaming(enabled) }
}
