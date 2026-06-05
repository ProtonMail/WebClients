use std::os::raw::c_char;

// Centralizing all C interfaces for Swift functions
// Function names must match exported C function names by @_cdecl from Swift functions
extern "C" {
    pub fn swift_is_autofill_supported() -> bool;
    pub fn swift_is_autofill_enabled() -> bool;
    pub fn swift_can_enable_autofill_in_app() -> bool;
    pub fn swift_enable_autofill() -> *mut c_char;
    pub fn swift_index_logins(logins_json: *const c_char) -> *mut c_char;
    pub fn swift_notify_host_running(is_running: bool);
    pub fn swift_notify_host_unlocked(is_unlocked: bool);
    pub fn swift_register_items_dispatch_fn(
        fn_ptr: Option<unsafe extern "C" fn(request_id: *const c_char, passkeys_only: bool)>,
    );
    pub fn swift_deliver_items(request_id: *const c_char, items_json: *const c_char);
    pub fn swift_register_credentials_dispatch_fn(
        fn_ptr: Option<
            unsafe extern "C" fn(request_id: *const c_char, share_id: *const c_char, item_id: *const c_char),
        >,
    );
    pub fn swift_deliver_credentials(request_id: *const c_char, credentials_json: *const c_char);
    pub fn swift_register_icon_dispatch_fn(
        fn_ptr: Option<
            unsafe extern "C" fn(request_id: *const c_char, share_id: *const c_char, item_id: *const c_char),
        >,
    );
    pub fn swift_deliver_item_icon(request_id: *const c_char, icon_data_url: *const c_char);
    pub fn swift_register_item_autofilled_dispatch_fn(
        fn_ptr: Option<
            unsafe extern "C" fn(
                request_id: *const c_char,
                share_id: *const c_char,
                item_id: *const c_char,
                url: *const c_char,
            ),
        >,
    );
}
