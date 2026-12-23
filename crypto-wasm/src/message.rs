//! One encrypted message to one device.
//! Each message creates a new two-device MLS group. Lasting chats come in Phase 6.
use openmls::prelude::{tls_codec::*, *};
use wasm_bindgen::prelude::*;

use crate::{Failure, SUITE, client::Client};

/// What the sender hands to the server.
#[wasm_bindgen(getter_with_clone)]
pub struct Sealed {
    pub welcome: Vec<u8>,
    pub message: Vec<u8>,
    pub recipient_name: String,
    pub recipient_key: Vec<u8>,
}

/// What the recipient gets after all checks pass.
#[wasm_bindgen(getter_with_clone)]
pub struct Opened {
    pub text: String,
    pub sender_name: String,
    pub sender_key: Vec<u8>,
}

fn identity(credential: Credential) -> Result<String, Failure> {
    let basic = BasicCredential::try_from(credential)?;
    Ok(String::from_utf8(basic.identity().to_vec())?)
}

impl Client {
    pub(crate) fn seal_inner(&self, key_package: &[u8], text: &str) -> Result<Sealed, Failure> {
        // Checks the signature and lifetime of the recipient's package.
        let package = KeyPackageIn::tls_deserialize_exact(key_package)?
            .validate(self.provider.crypto(), ProtocolVersion::Mls10)?;
        let recipient_name = identity(package.leaf_node().credential().clone())?;
        let recipient_key = package.leaf_node().signature_key().as_slice().to_vec();

        let config = MlsGroupCreateConfig::builder()
            .ciphersuite(SUITE)
            .use_ratchet_tree_extension(true)
            .build();
        let mut group = MlsGroup::new(&self.provider, &self.signer, &config, self.credential())?;
        let (_commit, welcome, _info) = group.add_members(&self.provider, &self.signer, &[package])?;
        group.merge_pending_commit(&self.provider)?;
        let message = group.create_message(&self.provider, &self.signer, text.as_bytes())?;

        let sealed = Sealed {
            welcome: welcome.tls_serialize_detached()?,
            message: message.tls_serialize_detached()?,
            recipient_name,
            recipient_key,
        };
        group.delete(self.provider.storage())?;
        Ok(sealed)
    }

    pub(crate) fn open_inner(&self, welcome: &[u8], message: &[u8]) -> Result<Opened, Failure> {
        let MlsMessageBodyIn::Welcome(welcome) = MlsMessageIn::tls_deserialize_exact(welcome)?.extract() else {
            return Err("not a welcome message".into());
        };
        let join = MlsGroupJoinConfig::default();
        let mut group =
            StagedWelcome::new_from_welcome(&self.provider, &join, welcome, None)?.into_group(&self.provider)?;

        let result = (|| -> Result<Opened, Failure> {
            if group.members().count() != 2 {
                return Err("unexpected members".into());
            }
            let message = MlsMessageIn::tls_deserialize_exact(message)?.try_into_protocol_message()?;
            let processed = group.process_message(&self.provider, message)?;
            let Sender::Member(index) = processed.sender().clone() else {
                return Err("unexpected sender".into());
            };
            // The key that really signed the message, taken from the group itself.
            let member = group.member_at(index).ok_or("unknown sender")?;
            let ProcessedMessageContent::ApplicationMessage(content) = processed.into_content() else {
                return Err("expected a chat message".into());
            };
            Ok(Opened {
                text: String::from_utf8(content.into_bytes())?,
                sender_name: identity(member.credential)?,
                sender_key: member.signature_key,
            })
        })();
        group.delete(self.provider.storage())?;
        result
    }
}

#[wasm_bindgen]
impl Client {
    pub fn seal(&self, key_package: &[u8], text: &str) -> Result<Sealed, JsError> {
        self.seal_inner(key_package, text).map_err(|e| JsError::new(&e.to_string()))
    }

    pub fn open(&self, welcome: &[u8], message: &[u8]) -> Result<Opened, JsError> {
        self.open_inner(welcome, message).map_err(|e| JsError::new(&e.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair() -> (Client, Client) {
        (Client::new_inner("alice").unwrap(), Client::new_inner("bob").unwrap())
    }

    #[test]
    fn saved_devices_exchange_a_message() {
        let (alice, bob) = pair();
        let package = bob.key_package_inner().unwrap();
        let bob = Client::restore_inner(&bob.export_inner().unwrap()).unwrap();

        let sealed = alice.seal_inner(&package, "secret words").unwrap();
        assert_eq!(sealed.recipient_name, "bob");
        assert!(!sealed.message.windows(12).any(|w| w == b"secret words"));

        let opened = bob.open_inner(&sealed.welcome, &sealed.message).unwrap();
        assert_eq!(opened.text, "secret words");
        assert_eq!(opened.sender_name, "alice");
        assert_eq!(opened.sender_key, alice.public_key());
    }

    #[test]
    fn altered_message_is_rejected() {
        let (alice, bob) = pair();
        let mut sealed = alice.seal_inner(&bob.key_package_inner().unwrap(), "hi").unwrap();
        *sealed.message.last_mut().unwrap() ^= 1;
        assert!(bob.open_inner(&sealed.welcome, &sealed.message).is_err());
    }

    #[test]
    fn someone_else_cannot_open_it() {
        let (alice, bob) = pair();
        let eve = Client::new_inner("eve").unwrap();
        let sealed = alice.seal_inner(&bob.key_package_inner().unwrap(), "hi").unwrap();
        assert!(eve.open_inner(&sealed.welcome, &sealed.message).is_err());
    }
}