// Centralizing all C interfaces for Swift functions
// Function names must match exported C function names by @_cdecl from Swift functions
extern "C" {
    pub fn swift_is_autofill_supported() -> bool;
    pub fn swift_is_autofill_enabled() -> bool;
    pub fn swift_can_enable_autofill_in_app() -> bool;
    pub fn swift_enable_autofill() -> *mut std::os::raw::c_char;
    pub fn swift_index_logins(logins_json: *const std::os::raw::c_char) -> *mut std::os::raw::c_char;
}