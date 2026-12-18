use log::info;
use shared::biometrics::*;

use crate::native_message::{NativeErrorCode, NativeMessage, NativeMessageError};

pub fn delete_lock_secret(msg: &NativeMessage) -> Result<String, NativeMessageError> {
    info!("Handle delete lock secret");

    msg.user_identifier
        .clone()
        .and_then(|user_identifier| Biometrics::delete_secret(user_identifier).ok())
        .ok_or_else(|| NativeMessageError::new(NativeErrorCode::SecretNotFound))?;

    msg.acknowledged_response()
        .map_err(|_| NativeMessageError::new(NativeErrorCode::Unknown))
}
