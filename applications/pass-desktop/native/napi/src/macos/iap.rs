use std::ffi::CString;

use super::swift_ffi::{swift_fetch_iap_plans, swift_purchase_iap_plan};

// Returns the plans JSON, or an `{"error":...}` JSON the renderer parses.
pub fn fetch_iap_plans() -> String {
    unsafe { CString::from_raw(swift_fetch_iap_plans()) }.to_string_lossy().into_owned()
}

// Returns an outcome JSON the renderer parses:
// `{"status":"success"|"cancelled"|"error","message"?:...}`.
pub fn purchase_iap_plan(product_id: &str) -> String {
    let c_product_id = match CString::new(product_id) {
        Ok(value) => value,
        Err(_) => return String::from(r#"{"status":"error","message":"Invalid product id"}"#),
    };
    unsafe { CString::from_raw(swift_purchase_iap_plan(c_product_id.as_ptr())) }
        .to_string_lossy()
        .into_owned()
}
