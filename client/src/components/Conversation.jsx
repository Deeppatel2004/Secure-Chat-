import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { sendMessage } from '../encryption/chats.js';

const time = (at) => new Date(at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

export default function Conversation({ chat, onBack }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [chat.messages.length]);

  async function send(event) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setError('');
    try {
      await sendMessage(user.id, chat.peerId, text.trim());
      setText('');
    } catch (e) {
      setError(`Not sent: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line pb-2">
        <button type="button" onClick={onBack} className="cursor-pointer rounded-lg border border-line px-3 py-1 md:hidden">
          Back
        </button>
        <h2 className="text-xl font-bold">{chat.username}</h2>
      </header>

      <ol aria-live="polite" className="flex-1 space-y-2 overflow-y-auto py-3">
        {chat.messages.map((m) => (
          <li key={`${m.mine}-${m.id}`} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[80%] rounded-2xl px-4 py-2 ${
                m.mine ? 'bg-accent text-panel' : 'border border-line bg-panel'
              }`}
            >
              <p className={`break-words whitespace-pre-wrap ${m.failed ? 'italic' : ''}`}>{m.text}</p>
              <p className="text-right text-xs opacity-75">
                {time(m.at)}
                {m.mine && ` · ${m.status === 'delivered' ? 'Delivered' : 'Sent'}`}
              </p>
            </div>
          </li>
        ))}
        <li ref={end} />
      </ol>

      <p role="alert" className="text-sm">{error}</p>
      <form onSubmit={send} className="mt-1 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          aria-label="Message"
          placeholder="Write a message"
          className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2"
        />
        <button type="submit" disabled={busy} className="cursor-pointer rounded-lg bg-accent px-4 py-2 font-semibold text-panel disabled:opacity-60">
          Send
        </button>
      </form>
    </section>
  );
}