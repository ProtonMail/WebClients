use crate::macos::swift_ffi;
use std::ffi::CString;

pub fn notify_host_running(is_running: bool) {
    unsafe { swift_ffi::swift_notify_host_running(is_running) }
}

pub fn notify_host_state(is_unlocked: bool, passkeys_disabled: bool) {
    unsafe { swift_ffi::swift_notify_host_state(is_unlocked, passkeys_disabled) }
}

// A `None` payload is delivered as a null pointer, which the
// Swift side resolves to the request's empty response.
fn deliver(
    swift_deliver: unsafe extern "C" fn(*const std::os::raw::c_char, *const std::os::raw::c_char),
    request_id: &str,
    payload: Option<&str>,
) -> Result<(), String> {
    let request_id = CString::new(request_id).map_err(|e| e.to_string())?;
    let payload_c = payload
        .map(|s| CString::new(s).map_err(|e| e.to_string()))
        .transpose()?;
    unsafe {
        swift_deliver(
            request_id.as_ptr(),
            payload_c.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
        )
    }

    Ok(())
}

pub fn deliver_items(request_id: &str, items_json: Option<&str>) -> Result<(), String> {
    deliver(swift_ffi::swift_deliver_items, request_id, items_json)
}

pub fn deliver_credentials(request_id: &str, credentials_json: Option<&str>) -> Result<(), String> {
    deliver(swift_ffi::swift_deliver_credentials, request_id, credentials_json)
}

pub fn deliver_item_icon(request_id: &str, icon_data_url: Option<&str>) -> Result<(), String> {
    deliver(swift_ffi::swift_deliver_item_icon, request_id, icon_data_url)
}
