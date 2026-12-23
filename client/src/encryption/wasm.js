let loading;

// Loads the Rust encryption code once, the first time it is needed.
export function loadCrypto() {
  loading ??= import('./pkg/securechat_crypto.js').then(async (module) => {
    await module.default();
    return module;
  });
  return loading;
}