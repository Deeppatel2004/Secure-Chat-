//! Lasting encrypted chats. A chat is an MLS group holding the devices of two people.
use openmls::prelude::{tls_codec::*, *};
use wasm_bindgen::prelude::*;

use crate::{Failure, SUITE, client::Client, message::Opened};

/// The public key packages of the devices to add to a new chat.
#[wasm_bindgen]
#[derive(Default)]
pub struct Invitees(Vec<(String, Vec<u8>)>);

#[wasm_bindgen]
impl Invitees {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Invitees {
        Invitees::default()
    }

    /// `name` is who this package must belong to.
    pub fn add(&mut self, name: &str, key_package: &[u8]) {
        self.0.push((name.to_string(), key_package.to_vec()));
    }
}

#[wasm_bindgen(getter_with_clone)]
pub struct Started {
    pub group_id: Vec<u8>,
    pub welcome: Vec<u8>,
}

fn name_of(credential: Credential) -> Result<String, Failure> {
    let basic = BasicCredential::try_from(credential)?;
    Ok(String::from_utf8(basic.identity().to_vec())?)
}

fn config() -> MlsGroupCreateConfig {
    MlsGroupCreateConfig::builder()
        .ciphersuite(SUITE)
        .use_ratchet_tree_extension(true)
        .build()
}

impl Client {
    fn group(&self, group_id: &[u8]) -> Result<MlsGroup, Failure> {
        MlsGroup::load(self.provider.storage(), &GroupId::from_slice(group_id))?
            .ok_or_else(|| "this device is not in that chat".into())
    }

    fn start_inner(&self, invitees: &Invitees) -> Result<Started, Failure> {
        let mut packages = Vec::new();
        for (name, bytes) in &invitees.0 {
            let package = KeyPackageIn::tls_deserialize_exact(bytes)?
                .validate(self.provider.crypto(), ProtocolVersion::Mls10)?;
            if name_of(package.leaf_node().credential().clone())? != *name {
                return Err("the server returned keys for a different device".into());
            }
            packages.push(package);
        }
        let mut group = MlsGroup::new(&self.provider, &self.signer, &config(), self.credential())?;
        let (_commit, welcome, _info) = group.add_members(&self.provider, &self.signer, &packages)?;
        group.merge_pending_commit(&self.provider)?;
        Ok(Started {
            group_id: group.group_id().as_slice().to_vec(),
            welcome: welcome.tls_serialize_detached()?,
        })
    }

    fn join_inner(&self, welcome: &[u8]) -> Result<Vec<u8>, Failure> {
        let MlsMessageBodyIn::Welcome(welcome) = MlsMessageIn::tls_deserialize_exact(welcome)?.extract() else {
            return Err("not a welcome message".into());
        };
        let group = StagedWelcome::new_from_welcome(&self.provider, config().join_config(), welcome, None)?
            .into_group(&self.provider)?;
        Ok(group.group_id().as_slice().to_vec())
    }

    fn members_inner(&self, group_id: &[u8]) -> Result<String, Failure> {
        let names: Result<Vec<_>, _> = self.group(group_id)?.members().map(|m| name_of(m.credential)).collect();
        Ok(names?.join(","))
    }

    fn encrypt_inner(&self, group_id: &[u8], text: &str) -> Result<Vec<u8>, Failure> {
        let message = self.group(group_id)?.create_message(&self.provider, &self.signer, text.as_bytes())?;
        Ok(message.tls_serialize_detached()?)
    }

    fn decrypt_inner(&self, group_id: &[u8], message: &[u8]) -> Result<Opened, Failure> {
        let mut group = self.group(group_id)?;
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
            sender_name: name_of(member.credential)?,
            sender_key: member.signature_key,
        })
    }
}

fn js(error: Failure) -> JsError {
    JsError::new(&error.to_string())
}

#[wasm_bindgen]
impl Client {
    pub fn start_chat(&self, invitees: &Invitees) -> Result<Started, JsError> {
        self.start_inner(invitees).map_err(js)
    }

    pub fn join_chat(&self, welcome: &[u8]) -> Result<Vec<u8>, JsError> {
        self.join_inner(welcome).map_err(js)
    }

    pub fn has_chat(&self, group_id: &[u8]) -> bool {
        self.group(group_id).is_ok()
    }

    /// Member names, separated by commas.
    pub fn chat_members(&self, group_id: &[u8]) -> Result<String, JsError> {
        self.members_inner(group_id).map_err(js)
    }

    pub fn encrypt(&self, group_id: &[u8], text: &str) -> Result<Vec<u8>, JsError> {
        self.encrypt_inner(group_id, text).map_err(js)
    }

    pub fn decrypt(&self, group_id: &[u8], message: &[u8]) -> Result<Opened, JsError> {
        self.decrypt_inner(group_id, message).map_err(js)
    }

    /// Removes the keys of an old chat group.
    pub fn delete_chat(&self, group_id: &[u8]) -> Result<(), JsError> {
        if let Ok(mut group) = self.group(group_id) {
            group.delete(self.provider.storage()).map_err(|e| JsError::new(&e.to_string()))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Saving and restoring between every step, as the browser does.
    fn reload(client: Client) -> Client {
        Client::restore_inner(&client.export_inner().unwrap()).unwrap()
    }

    fn chat() -> (Client, Client, Vec<u8>) {
        let alice = Client::new_inner("alice").unwrap();
        let bob = Client::new_inner("bob").unwrap();
        let mut invitees = Invitees::new();
        invitees.add("bob", &bob.key_package_inner().unwrap());
        let started = alice.start_inner(&invitees).unwrap();
        assert_eq!(bob.join_inner(&started.welcome).unwrap(), started.group_id);
        (reload(alice), reload(bob), started.group_id)
    }

    #[test]
    fn both_sides_keep_talking_after_reloads() {
        let (mut alice, mut bob, id) = chat();
        for round in 0..8 {
            let text = format!("message {round}");
            let sealed = alice.encrypt_inner(&id, &text).unwrap();
            alice = reload(alice);
            assert_eq!(bob.decrypt_inner(&id, &sealed).unwrap().text, text);
            bob = reload(bob);
            std::mem::swap(&mut alice, &mut bob);
        }
        assert_eq!(alice.members_inner(&id).unwrap().split(',').count(), 2);
    }

    #[test]
    fn a_message_cannot_be_replayed_or_altered() {
        let (alice, bob, id) = chat();
        let mut sealed = alice.encrypt_inner(&id, "hi").unwrap();
        let original = sealed.clone();
        *sealed.last_mut().unwrap() ^= 1;
        assert!(bob.decrypt_inner(&id, &sealed).is_err());
        let bob = reload(bob);
        assert_eq!(bob.decrypt_inner(&id, &original).unwrap().text, "hi");
        assert!(bob.decrypt_inner(&id, &original).is_err());
    }

    #[test]
    fn keys_for_the_wrong_device_are_refused() {
        let alice = Client::new_inner("alice").unwrap();
        let eve = Client::new_inner("eve").unwrap();
        let mut invitees = Invitees::new();
        invitees.add("bob", &eve.key_package_inner().unwrap());
        assert!(alice.start_inner(&invitees).is_err());
    }
}