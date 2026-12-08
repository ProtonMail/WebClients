use super::swift_ffi::swift_can_enable_autofill_in_app;
use super::swift_ffi::swift_enable_autofill;
use super::swift_ffi::swift_is_autofill_enabled;
use super::swift_ffi::swift_is_autofill_supported;
use std::ffi::CString;

pub fn is_autofill_supported() -> bool {
    unsafe { swift_is_autofill_supported() }
}

pub fn is_autofill_enabled() -> bool {
    unsafe { swift_is_autofill_enabled() }
}

pub fn can_enable_autofill_in_app() -> bool {
    unsafe { swift_can_enable_autofill_in_app() }
}

pub fn enable_autofill() -> Result<(), String> {
    let result = unsafe { swift_enable_autofill() };
    if result.is_null() {
        Ok(())
    } else {
        let err = unsafe { CString::from_raw(result) }.to_string_lossy().into_owned();
        Err(err)
    }
}
