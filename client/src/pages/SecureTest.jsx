import { useState } from 'react';
import Field from '../components/Field.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { receiveTests, sendTest } from '../encryption/testMessages.js';

export default function SecureTest() {
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const [received, setReceived] = useState([]);
  const [busy, setBusy] = useState(false);

  async function run(task) {
    setBusy(true);
    setStatus('Please wait...');
    try {
      setStatus(await task());
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  function send(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async () => {
      const prints = await sendTest(user.id, form.get('username').trim().toLowerCase(), form.get('text'), form.has('alter'));
      return `Sent encrypted. Recipient fingerprint: ${prints.join(', ')}`;
    });
  }

  function check() {
    run(async () => {
      const results = await receiveTests(user.id);
      setReceived((old) => [...results, ...old]);
      return results.length ? `${results.length} new.` : 'No new messages.';
    });
  }

  const button = 'cursor-pointer rounded-lg px-4 py-2 font-semibold disabled:opacity-60';

  return (
    <section className="w-full max-w-xl">
      <h1 className="text-2xl font-bold">Encrypted test</h1>
      <p className="mt-1 text-muted">Send a test message to another user. This is not the chat yet.</p>

      <form onSubmit={send} className="mt-4 space-y-3">
        <Field label="Recipient username" name="username" />
        <Field label="Message" name="text" maxLength={500} />
        <label className="flex items-center gap-2">
          <input type="checkbox" name="alter" /> Damage the message on purpose (it should be rejected)
        </label>
        <button type="submit" disabled={busy} className={`${button} bg-accent text-panel`}>Send</button>
      </form>

      <button type="button" disabled={busy} onClick={check} className={`${button} mt-4 border border-line`}>
        Check for messages
      </button>
      <p role="status" className="mt-3 break-words">{status}</p>

      <ul className="mt-3 space-y-2">
        {received.map((m) => (
          <li key={m.id} className="rounded-lg border border-line bg-panel p-3 break-words">
            {m.ok ? (
              <>
                <p><strong>{m.from}:</strong> {m.text}</p>
                <p className="font-mono text-sm text-muted">Sender fingerprint: {m.fingerprint}</p>
              </>
            ) : (
              <p>Rejected a message from {m.from}: it was damaged or could not be verified.</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}