use super::swift_ffi::swift_index_logins;
use std::ffi::CString;

pub fn index_logins(logins_json: &str) -> Result<(), String> {
    let c_string = CString::new(logins_json).map_err(|e| e.to_string())?;
    let result = unsafe { swift_index_logins(c_string.as_ptr()) };
    if result.is_null() {
        Ok(())
    } else {
        let err = unsafe { CString::from_raw(result) }.to_string_lossy().into_owned();
        Err(err)
    }
}
