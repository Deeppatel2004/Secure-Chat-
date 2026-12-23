import { useState } from 'react';

export default function CryptoTest() {
  const [result, setResult] = useState('Not run yet.');

  async function run() {
    setResult('Running...');
    try {
      // Loaded only when needed, because the file is large.
      const crypto = await import('../encryption/pkg/securechat_crypto.js');
      await crypto.default();
      crypto.run_self_test();
      setResult('Passed: Bob decrypted the message, and a changed copy was rejected.');
    } catch (error) {
      setResult(`Failed: ${error.message}`);
    }
  }

  return (
    <section className="m-auto max-w-sm text-center">
      <h1 className="text-2xl font-bold">Encryption test</h1>
      <p className="mt-2 text-muted">A test with two pretend users. Your chats are not encrypted yet.</p>
      <button type="button" onClick={run} className="mt-4 cursor-pointer rounded-lg bg-accent px-4 py-2 font-semibold text-panel">
        Run test
      </button>
      <p role="status" className="mt-4">{result}</p>
    </section>
  );
}