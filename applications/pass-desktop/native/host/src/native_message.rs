use std::fmt;

use anyhow::Result;
use serde::{Deserialize, Serialize};

#[derive(Debug, PartialEq, Deserialize)]
#[serde(from = "String")]
pub enum MessageType {
    Unlock,
    DeleteLockSecret,
    Other(String),
}

impl From<String> for MessageType {
    fn from(value: String) -> Self {
        match value.as_str() {
            "unlock" => Self::Unlock,
            "delete-lock-secret" => Self::DeleteLockSecret,
            _ => Self::Other(value),
        }
    }
}

impl MessageType {
    fn as_str(&self) -> &str {
        match self {
            Self::Unlock => "unlock",
            Self::DeleteLockSecret => "delete-lock-secret",
            Self::Other(value) => value,
        }
    }
}

// Unknown fields are ignored so a newer extension can add fields without breaking an older host.
// `reason` is only sent with `unlock`.
#[derive(Debug, Deserialize)]
pub struct NativeMessage {
    #[serde(rename = "messageId")]
    pub message_id: String,
    #[serde(rename = "type")]
    pub message_type: MessageType,
    #[serde(rename = "userIdentifier", default)]
    pub user_identifier: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
}

impl TryFrom<&str> for NativeMessage {
    type Error = anyhow::Error;

    fn try_from(request: &str) -> Result<Self> {
        Ok(serde_json::from_str(request)?)
    }
}

impl fmt::Display for NativeMessage {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "[type={}, message_id={}]",
            self.message_type.as_str(),
            self.message_id
        )
    }
}

#[derive(Debug)]
pub enum NativeErrorCode {
    HostNotResponding,
    DesktopAppNotLoggedIn,
    BiometricsFailed,
    BiometricsCancelled,
    SecretNotFound,
    Unknown,
}

impl fmt::Display for NativeErrorCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let code = match self {
            Self::HostNotResponding => "HOST_NOT_RESPONDING",
            Self::DesktopAppNotLoggedIn => "DESKTOP_APP_NOT_LOGGED_IN",
            Self::BiometricsFailed => "BIOMETRICS_FAILED",
            Self::BiometricsCancelled => "BIOMETRICS_CANCELLED",
            Self::SecretNotFound => "SECRET_NOT_FOUND",
            Self::Unknown => "UNKNOWN",
        };
        write!(f, "{}", code)
    }
}

#[derive(Serialize)]
#[serde(untagged)]
enum ResponsePayload {
    Secret { secret: String },
    Error { error: String },
    Acknowledged {},
}

#[derive(Serialize)]
struct Response<'a> {
    #[serde(rename = "messageId")]
    message_id: &'a str,
    #[serde(rename = "type")]
    response_type: &'a str,
    #[serde(flatten)]
    payload: ResponsePayload,
}

impl NativeMessage {
    pub fn secret_response(&self, secret: String) -> Result<String> {
        self.respond(ResponsePayload::Secret { secret })
    }

    pub fn acknowledged_response(&self) -> Result<String> {
        self.respond(ResponsePayload::Acknowledged {})
    }

    fn respond(&self, payload: ResponsePayload) -> Result<String> {
        Ok(serde_json::to_string(&Response {
            message_id: &self.message_id,
            response_type: self.message_type.as_str(),
            payload,
        })?)
    }
}

#[derive(Debug)]
pub struct NativeMessageError {
    pub code: NativeErrorCode,
}

impl NativeMessageError {
    pub fn new(code: NativeErrorCode) -> Self {
        Self { code }
    }

    pub fn to_response(&self, msg: &NativeMessage) -> Result<String> {
        msg.respond(ResponsePayload::Error {
            error: self.code.to_string(),
        })
    }
}

impl fmt::Display for NativeMessageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "NativeMessageError: {}", self.code)
    }
}

impl std::error::Error for NativeMessageError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unlock_request_is_parsed() {
        let msg = NativeMessage::try_from(r#"{"messageId":"m1","type":"unlock","userIdentifier":"user-1"}"#).unwrap();
        assert_eq!(msg.message_id, "m1");
        assert_eq!(msg.message_type, MessageType::Unlock);
        assert_eq!(msg.user_identifier.as_deref(), Some("user-1"));
    }

    #[test]
    fn unknown_type_is_kept_and_unknown_fields_are_ignored() {
        let msg = NativeMessage::try_from(r#"{"messageId":"m2","type":"setup","encrypted":"abc","future":1}"#).unwrap();
        assert_eq!(msg.message_type, MessageType::Other("setup".to_string()));
        assert_eq!(msg.user_identifier, None);
    }

    #[test]
    fn request_without_message_id_is_rejected() {
        assert!(NativeMessage::try_from(r#"{"type":"unlock"}"#).is_err());
    }

    #[test]
    fn error_response_echoes_the_request_type() {
        let msg = NativeMessage::try_from(r#"{"messageId":"m3","type":"setup"}"#).unwrap();
        let response = NativeMessageError::new(NativeErrorCode::HostNotResponding)
            .to_response(&msg)
            .unwrap();
        assert_eq!(
            response,
            r#"{"messageId":"m3","type":"setup","error":"HOST_NOT_RESPONDING"}"#
        );
    }

    #[test]
    fn delete_request_is_acknowledged_with_its_type() {
        let msg = NativeMessage::try_from(r#"{"messageId":"m5","type":"delete-lock-secret","userIdentifier":"u"}"#).unwrap();
        assert_eq!(msg.message_type, MessageType::DeleteLockSecret);
        assert_eq!(
            msg.acknowledged_response().unwrap(),
            r#"{"messageId":"m5","type":"delete-lock-secret"}"#
        );
    }

    #[test]
    fn secret_response_carries_the_secret() {
        let msg = NativeMessage::try_from(r#"{"messageId":"m4","type":"unlock","userIdentifier":"u"}"#).unwrap();
        assert_eq!(
            msg.secret_response("c2VjcmV0".to_string()).unwrap(),
            r#"{"messageId":"m4","type":"unlock","secret":"c2VjcmV0"}"#
        );
    }
}
