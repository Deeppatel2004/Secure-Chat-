//! A device that keeps its keys between visits.
use openmls::prelude::{tls_codec::*, *};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use wasm_bindgen::prelude::*;

use crate::{Failure, SUITE};

#[wasm_bindgen]
pub struct Client {
    pub(crate) provider: OpenMlsRustCrypto,
    pub(crate) signer: SignatureKeyPair,
    name: String,
}

fn put(out: &mut Vec<u8>, part: &[u8]) {
    out.extend_from_slice(&(part.len() as u32).to_le_bytes());
    out.extend_from_slice(part);
}

fn take<'a>(input: &mut &'a [u8]) -> Result<&'a [u8], Failure> {
    let (size, rest) = input.split_first_chunk::<4>().ok_or("saved keys are damaged")?;
    let (part, rest) = rest
        .split_at_checked(u32::from_le_bytes(*size) as usize)
        .ok_or("saved keys are damaged")?;
    *input = rest;
    Ok(part)
}

impl Client {
    pub(crate) fn new_inner(name: &str) -> Result<Self, Failure> {
        let provider = OpenMlsRustCrypto::default();
        let signer = SignatureKeyPair::new(SUITE.signature_algorithm())?;
        signer.store(provider.storage())?;
        Ok(Self { provider, signer, name: name.to_string() })
    }

    /// Everything, private keys included. The browser must encrypt it before saving.
    pub(crate) fn export_inner(&self) -> Result<Vec<u8>, Failure> {
        let mut out = Vec::new();
        put(&mut out, self.name.as_bytes());
        put(&mut out, self.signer.public());
        let values = self.provider.storage().values.read().map_err(|_| "storage is locked")?;
        for (key, value) in values.iter() {
            put(&mut out, key);
            put(&mut out, value);
        }
        Ok(out)
    }

    pub(crate) fn restore_inner(mut input: &[u8]) -> Result<Self, Failure> {
        let name = String::from_utf8(take(&mut input)?.to_vec())?;
        let public = take(&mut input)?.to_vec();
        let provider = OpenMlsRustCrypto::default();
        {
            let mut values = provider.storage().values.write().map_err(|_| "storage is locked")?;
            while !input.is_empty() {
                let key = take(&mut input)?.to_vec();
                let value = take(&mut input)?.to_vec();
                values.insert(key, value);
            }
        }
        let signer = SignatureKeyPair::read(provider.storage(), &public, SUITE.signature_algorithm())
            .ok_or("the signing key is missing")?;
        Ok(Self { provider, signer, name })
    }

    pub(crate) fn credential(&self) -> CredentialWithKey {
        CredentialWithKey {
            credential: BasicCredential::new(self.name.as_bytes().to_vec()).into(),
            signature_key: self.signer.public().into(),
        }
    }

    /// A one-time public package. Its private half stays in this device's storage.
    pub(crate) fn key_package_inner(&self) -> Result<Vec<u8>, Failure> {
        let bundle = KeyPackage::builder().build(SUITE, &self.provider, &self.signer, self.credential())?;
        Ok(bundle.key_package().tls_serialize_detached()?)
    }
}

fn js(error: Failure) -> JsError {
    JsError::new(&error.to_string())
}

#[wasm_bindgen]
impl Client {
    pub fn create(name: &str) -> Result<Client, JsError> {
        Self::new_inner(name).map_err(js)
    }

    pub fn restore(state: &[u8]) -> Result<Client, JsError> {
        Self::restore_inner(state).map_err(js)
    }

    pub fn export_state(&self) -> Result<Vec<u8>, JsError> {
        self.export_inner().map_err(js)
    }

    pub fn public_key(&self) -> Vec<u8> {
        self.signer.public().to_vec()
    }

    pub fn new_key_package(&self) -> Result<Vec<u8>, JsError> {
        self.key_package_inner().map_err(js)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restored_device_can_still_join_a_chat() {
        let bob = Client::new_inner("bob").unwrap();
        let package = bob.key_package_inner().unwrap();
        let saved = bob.export_inner().unwrap();
        drop(bob);
        let bob = Client::restore_inner(&saved).unwrap();

        let alice = Client::new_inner("alice").unwrap();
        let config = MlsGroupCreateConfig::builder().ciphersuite(SUITE).use_ratchet_tree_extension(true).build();
        let mut group = MlsGroup::new(&alice.provider, &alice.signer, &config, alice.credential()).unwrap();
        let package = KeyPackageIn::tls_deserialize_exact(package)
            .unwrap()
            .validate(alice.provider.crypto(), ProtocolVersion::Mls10)
            .unwrap();
        let (_, welcome, _) = group.add_members(&alice.provider, &alice.signer, &[package]).unwrap();

        let welcome = MlsMessageIn::tls_deserialize_exact(welcome.tls_serialize_detached().unwrap()).unwrap();
        let MlsMessageBodyIn::Welcome(welcome) = welcome.extract() else { panic!("no welcome") };
        StagedWelcome::new_from_welcome(&bob.provider, config.join_config(), welcome, None)
            .unwrap()
            .into_group(&bob.provider)
            .unwrap();
    }

    #[test]
    fn damaged_state_is_an_error() {
        assert!(Client::restore_inner(&[9, 0, 0, 0, 1]).is_err());
    }
}