use crate::macos::swift_ffi;
use std::ffi::CString;

pub fn notify_host_running(is_running: bool) {
    unsafe { swift_ffi::swift_notify_host_running(is_running) }
}

pub fn notify_host_unlocked(is_unlocked: bool) {
    unsafe { swift_ffi::swift_notify_host_unlocked(is_unlocked) }
}

pub fn deliver_items(request_id: &str, items_json: &str) -> Result<(), String> {
    let request_id = CString::new(request_id).map_err(|e| e.to_string())?;
    let items_json = CString::new(items_json).map_err(|e| e.to_string())?;
    unsafe { swift_ffi::swift_deliver_items(request_id.as_ptr(), items_json.as_ptr()) }
    Ok(())
}

pub fn deliver_credentials(request_id: &str, credentials_json: &str) -> Result<(), String> {
    let request_id = CString::new(request_id).map_err(|e| e.to_string())?;
    let credentials_json = CString::new(credentials_json).map_err(|e| e.to_string())?;
    unsafe { swift_ffi::swift_deliver_credentials(request_id.as_ptr(), credentials_json.as_ptr()) }
    Ok(())
}

pub fn deliver_item_icon(request_id: &str, icon_data_url: Option<&str>) -> Result<(), String> {
    let request_id = CString::new(request_id).map_err(|e| e.to_string())?;
    let icon_data_url_c = icon_data_url
        .map(|s| CString::new(s).map_err(|e| e.to_string()))
        .transpose()?;
    unsafe {
        swift_ffi::swift_deliver_item_icon(
            request_id.as_ptr(),
            icon_data_url_c.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
        )
    }
    Ok(())
}
