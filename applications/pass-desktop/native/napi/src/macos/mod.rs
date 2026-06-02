pub mod activation;
pub mod indexation;
mod swift_ffi;
pub mod xpc;

// TODO: move this to the relevant XPC module when
// implementing the full autofill XPC flow.
#[napi(object)]
pub struct ItemAutofilledRequest {
    pub request_id: String,
    pub share_id: String,
    pub item_id: String,
    pub url: Option<String>,
}
