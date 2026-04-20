use std::ffi::CString;
use super::swift_ffi::swift_index_logins;

pub fn index_logins() -> Result<(), String> {
    let result = unsafe { swift_index_logins() };
    if result.is_null() {
        Ok(())
    } else {
        let err = unsafe { CString::from_raw(result) }
            .to_string_lossy()
            .into_owned();
        Err(err)
    }
}
