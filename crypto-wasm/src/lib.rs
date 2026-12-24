use openmls::prelude::{tls_codec::*, *};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use wasm_bindgen::prelude::*;
mod chat;
mod client;
mod message;

const SUITE: Ciphersuite = Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519;
const TEXT: &[u8] = b"hello from Alice";

type Failure = Box<dyn std::error::Error>;

/// One pretend device, with its own private keys.
struct Device {
    provider: OpenMlsRustCrypto,
    signer: SignatureKeyPair,
    credential: CredentialWithKey,
}

impl Device {
    fn new(name: &str) -> Result<Self, Failure> {
        let provider = OpenMlsRustCrypto::default();
        let signer = SignatureKeyPair::new(SUITE.signature_algorithm())?;
        let credential = CredentialWithKey {
            credential: BasicCredential::new(name.as_bytes().to_vec()).into(),
            signature_key: signer.public().into(),
        };
        Ok(Self { provider, signer, credential })
    }
}

fn self_test() -> Result<(), Failure> {
    let alice = Device::new("alice")?;
    let bob = Device::new("bob")?;

    // Bob publishes a one-time KeyPackage (public keys only).
    let bob_package = KeyPackage::builder().build(SUITE, &bob.provider, &bob.signer, bob.credential.clone())?;

    // Alice creates a chat and adds Bob.
    let config = MlsGroupCreateConfig::builder()
        .ciphersuite(SUITE)
        .use_ratchet_tree_extension(true)
        .build();
    let mut alice_group = MlsGroup::new(&alice.provider, &alice.signer, &config, alice.credential.clone())?;
    let (_commit, welcome, _info) =
        alice_group.add_members(&alice.provider, &alice.signer, &[bob_package.key_package().clone()])?;
    alice_group.merge_pending_commit(&alice.provider)?;

    // Bob joins using the Welcome message, sent as bytes like over a network.
    let welcome = MlsMessageIn::tls_deserialize_exact(welcome.tls_serialize_detached()?)?;
    let MlsMessageBodyIn::Welcome(welcome) = welcome.extract() else {
        return Err("expected a Welcome message".into());
    };
    let mut bob_group =
        StagedWelcome::new_from_welcome(&bob.provider, config.join_config(), welcome, None)?.into_group(&bob.provider)?;

    // Alice encrypts.
    let sealed = alice_group
        .create_message(&alice.provider, &alice.signer, TEXT)?
        .tls_serialize_detached()?;
    if sealed.windows(TEXT.len()).any(|part| part == TEXT) {
        return Err("the message text is visible in the ciphertext".into());
    }

    // A changed copy must be rejected.
    let mut tampered = sealed.clone();
    *tampered.last_mut().ok_or("empty message")? ^= 1;
    let accepted = match MlsMessageIn::tls_deserialize_exact(&tampered) {
        Ok(message) => bob_group.process_message(&bob.provider, message.try_into_protocol_message()?).is_ok(),
        Err(_) => false,
    };
    if accepted {
        return Err("a tampered message was accepted".into());
    }

    // Bob decrypts the untouched original.
    let message = MlsMessageIn::tls_deserialize_exact(&sealed)?.try_into_protocol_message()?;
    let processed = bob_group.process_message(&bob.provider, message)?;
    let ProcessedMessageContent::ApplicationMessage(content) = processed.into_content() else {
        return Err("expected a chat message".into());
    };
    if content.into_bytes() != TEXT {
        return Err("the decrypted text does not match".into());
    }
    Ok(())
}

/// Called from JavaScript. Throws an error if any check fails.
#[wasm_bindgen]
pub fn run_self_test() -> Result<(), JsError> {
    self_test().map_err(|e| JsError::new(&e.to_string()))
}

#[cfg(test)]
mod tests {
    #[test]
    fn encryption_round_trip() {
        super::self_test().unwrap();
    }
}
