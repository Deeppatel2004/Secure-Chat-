import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { sendGroupMessage } from '../encryption/groups.js';
import GroupAvatar from './GroupAvatar.jsx';
import GroupDetails from './GroupDetails.jsx';
import GroupMembers from './GroupMembers.jsx';

const time = (at) => new Date(at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

export default function GroupConversation({ chat, onBack }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const readOnly = chat.whoCanSend === 'admins' && !chat.adminIds?.includes(user.id);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [chat.messages.length]);

  async function send(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError('');
    try {
      await sendGroupMessage(user.id, chat.peerId, value);
      setText('');
    } catch (e) {
      setError(`Not sent: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line pb-2">
        <button type="button" onClick={onBack} className="cursor-pointer rounded-lg border border-line px-3 py-1 md:hidden">
          Back
        </button>
        <GroupAvatar chat={chat} />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold break-words">{chat.username}</h2>
          {chat.description && <p className="text-sm break-words">{chat.description}</p>}
          <p className="text-sm break-words text-muted">Members: {chat.members.map((m) => m.username).join(', ')}</p>
        </div>
        {!chat.removed && (
          <div className="ml-auto flex gap-2">
            <GroupDetails chat={chat} />
            <GroupMembers chat={chat} />
          </div>
        )}
      </header>

      <ol aria-live="polite" className="flex-1 space-y-2 overflow-y-auto py-3">
        {chat.messages.map((m) => (
          <li key={`${m.senderId ?? 'me'}-${m.id}`} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2 ${m.mine ? 'bg-accent text-panel' : 'border border-line bg-panel'}`}>
              {!m.mine && <p className="text-sm font-semibold">{m.senderName}</p>}
              <p className={`break-words whitespace-pre-wrap ${m.failed ? 'italic' : ''}`}>{m.text}</p>
              <p className="text-right text-xs opacity-75">{time(m.at)}</p>
            </div>
          </li>
        ))}
        <li ref={end} />
      </ol>

      <p role="alert" className="text-sm">{error}</p>
      {chat.removed || readOnly ? (
        <p className="rounded-lg border border-line p-3 text-center text-muted">
          {chat.removed ? 'You are no longer in this group.' : 'Only admins can send messages in this group.'}
        </p>
      ) : (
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
      )}
    </section>
  );
}