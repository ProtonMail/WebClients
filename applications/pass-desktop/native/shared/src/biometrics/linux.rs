use anyhow::{bail, Result};

pub struct Biometrics {}

impl super::BiometricsTrait for Biometrics {
    fn can_check_presence() -> Result<bool> {
        Ok(false)
    }

    fn check_presence(_reason: String) -> Result<()> {
        bail!("Biometrics are not supported on Linux")
    }

    fn get_secret(_key: String) -> Result<Vec<u8>> {
        bail!("Biometrics are not supported on Linux")
    }

    fn set_secret(_key: String, _data: Vec<u8>) -> Result<()> {
        bail!("Biometrics are not supported on Linux")
    }

    fn delete_secret(_key: String) -> Result<()> {
        bail!("Biometrics are not supported on Linux")
    }
}
