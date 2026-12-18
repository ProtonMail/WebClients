use base64::{engine::general_purpose, Engine};
use log::info;
use shared::biometrics::*;

use crate::native_message::{NativeErrorCode, NativeMessage, NativeMessageError};

// Fallback for extensions older than the localized `reason` field
const DEFAULT_REASON: &str = "Authenticate to continue";

pub async fn unlock(msg: &NativeMessage) -> Result<String, NativeMessageError> {
    info!("Handle unlock");

    let reason = msg
        .reason
        .clone()
        .filter(|reason| !reason.is_empty())
        .unwrap_or_else(|| DEFAULT_REASON.to_string());

    Biometrics::check_presence(reason).map_err(presence_check_error)?;

    let secret_vec = msg
        .user_identifier
        .clone()
        .and_then(|user_identifier| Biometrics::get_secret(user_identifier).ok())
        .ok_or_else(|| NativeMessageError::new(NativeErrorCode::SecretNotFound))?;

    let secret = general_purpose::STANDARD.encode(secret_vec);

    let response = msg
        .secret_response(secret)
        .map_err(|_| NativeMessageError::new(NativeErrorCode::Unknown))?;

    info!("Unlock success");

    Ok(response)
}

fn presence_check_error(error: anyhow::Error) -> NativeMessageError {
    NativeMessageError::new(if error.is::<PresenceCheckCancelled>() {
        NativeErrorCode::BiometricsCancelled
    } else {
        NativeErrorCode::BiometricsFailed
    })
}

#[cfg(test)]
mod tests {
    use anyhow::anyhow;

    use super::*;

    #[test]
    fn cancelled_presence_check_maps_to_biometrics_cancelled() {
        let error = presence_check_error(PresenceCheckCancelled.into());
        assert_eq!(error.code.to_string(), "BIOMETRICS_CANCELLED");
    }

    #[test]
    fn failed_presence_check_maps_to_biometrics_failed() {
        let error = presence_check_error(anyhow!("Authentication failure -1"));
        assert_eq!(error.code.to_string(), "BIOMETRICS_FAILED");
    }
}
