// Centralizing all C interfaces for Swift functions
// Function names must match exported C function names by @_cdecl from Swift functions
extern "C" {
    pub fn swift_index_logins() -> *mut std::os::raw::c_char;
}