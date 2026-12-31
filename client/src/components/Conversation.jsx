import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { deleteForEveryone, deleteForMe, editMessage, markRead, openViewOnce, sendFile, sendMessage } from '../encryption/chats.js';
import { IMAGE_TYPES, MAX_FILE_SIZE } from '../encryption/files.js';
import { usePeerStatus } from '../hooks/usePeerStatus.js';
import { get } from '../services/api.js';
import { socket } from '../services/socket.js';
import ChatMenu from './ChatMenu.jsx';
import MessageBubble from './MessageBubble.jsx';
import ViewOnce from './ViewOnce.jsx';
import { canSee, onViewChange } from '../privacy/visibilityProtection.js';
import PeerAvatar from './PeerAvatar.jsx';

const keyOf = (m) => `${m.mine}-${m.id}`;

export default function Conversation({ chat, onBack }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [openKey, setOpenKey] = useState(null);
  // null, or { type: 'reply' | 'edit', message }
  const [action, setAction] = useState(null);
  // A chosen file waiting for the Send button.
  const [file, setFile] = useState(null);
  const [once, setOnce] = useState(false);
  const [viewing, setViewing] = useState('');
  const [blocked, setBlocked] = useState(false);
  const end = useRef(null);
  const input = useRef(null);
  const lastSignal = useRef(0);
  const status = usePeerStatus(chat);

  const query = search.trim().toLowerCase();
  // Searching happens here on your device. Nothing is sent to the server.
  const shown = query ? chat.messages.filter((m) => !m.deleted && !m.failed && !m.system && m.text.toLowerCase().includes(query)) : chat.messages;

  // Mark as read only while this page is actually visible.
  useEffect(() => {
    const read = () => {
      if (canSee()) markRead(user.id, chat.peerId).catch(() => {});
    };
    read();
    return onViewChange(read);
  }, [user.id, chat.peerId, chat.messages.length]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [chat.messages.length]);

  useEffect(() => {
    get('/blocks').then((data) => setBlocked(data.blocked.includes(chat.username))).catch(() => {});
  }, [chat.username]);

  // Free the picture from memory once it is closed or the chat changes.
  useEffect(() => () => viewing && URL.revokeObjectURL(viewing), [viewing]);

  async function view(message) {
    setError('');
    try {
      const blob = await openViewOnce(user.id, chat.peerId, message.id);
      if (blob) setViewing(URL.createObjectURL(blob));
      else setError('This photo is no longer available.');
    } catch (e) {
      setError(`Could not open: ${e.message}`);
    }
  }

  function type(value) {
    setText(value);
    if (value && Date.now() - lastSignal.current > 2000) {
      lastSignal.current = Date.now();
      socket.emit('typing', chat.peerId);
    }
  }

  function choose(event) {
    const chosen = event.target.files[0];
    event.target.value = ''; // lets the same file be chosen again
    if (!chosen) return;
    if (chosen.size > MAX_FILE_SIZE) return setError('Files can be 5 MB at most.');
    setError('');
    cancel();
    setOnce(false);
    setFile(chosen);
  }

  function begin(type, message) {
    setFile(null);
    setAction({ type, message });
    setText(type === 'edit' ? message.text : '');
    setOpenKey(null);
    input.current?.focus();
  }

  function cancel() {
    if (action?.type === 'edit') setText('');
    setAction(null);
  }

  async function run(task) {
    setBusy(true);
    setError('');
    try {
      await task();
      return true;
    } catch (e) {
      setError(`Not sent: ${e.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function send(event) {
    event.preventDefault();
    const value = text.trim();
    if (busy) return;
    if (file) {
      if (await run(() => sendFile(user.id, chat.peerId, file, once && IMAGE_TYPES.includes(file.type)))) setFile(null);
      return;
    }
    if (!value) return;
    const sent = await run(() =>
      action?.type === 'edit'
        ? editMessage(user.id, chat.peerId, action.message.id, value)
        : sendMessage(user.id, chat.peerId, value, action?.message),
    );
    if (sent) {
      setText('');
      setAction(null);
    }
  }

  async function remove(message, everyone) {
    const question = everyone
      ? 'Delete for both of you? Copies or screenshots already made cannot be erased.'
      : 'Delete from this browser only?';
    if (!window.confirm(question)) return;
    setOpenKey(null);
    if (action && keyOf(action.message) === keyOf(message)) cancel();
    await run(() => (everyone ? deleteForEveryone(user.id, chat.peerId, message) : deleteForMe(user.id, chat.peerId, message)));
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line pb-2">
        <button type="button" onClick={onBack} className="cursor-pointer rounded-lg border border-line px-3 py-1 md:hidden">
          Back
        </button>
        <PeerAvatar username={chat.username} />
        <div className="mr-auto">
          <h2 className="text-xl font-bold">{chat.username}</h2>
          <p className="min-h-5 text-sm text-muted">{status}</p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search messages"
          placeholder="Search messages"
          className="w-full rounded-lg border border-line bg-panel px-3 py-1 sm:w-48"
        />
        <ChatMenu chat={chat} blocked={blocked} onBlockedChange={setBlocked} />
      </header>

      <ol aria-live="polite" className="flex-1 space-y-2 overflow-y-auto py-3">
        {shown.map((m) => (
          <MessageBubble
            key={keyOf(m)}
            message={m}
            quoted={m.replyTo && chat.messages.find((q) => q.id === m.replyTo.id && q.mine === m.replyTo.mine)}
            open={openKey === keyOf(m)}
            onToggle={() => setOpenKey(openKey === keyOf(m) ? null : keyOf(m))}
            onReply={() => begin('reply', m)}
            onEdit={() => begin('edit', m)}
            onDelete={(everyone) => remove(m, everyone)}
            onViewOnce={() => view(m)}
          />
        ))}
        {query && shown.length === 0 && <li className="text-center text-muted">No messages found.</li>}
        <li ref={end} />
      </ol>

      <p role="alert" className="text-sm">{error}</p>
      {action && (
        <div className="flex items-center gap-2 rounded-lg border border-line px-3 py-1 text-sm">
          <p className="min-w-0 flex-1 truncate">
            {action.type === 'edit' ? 'Editing' : 'Replying to'}: {action.message.text}
          </p>
          <button type="button" onClick={cancel} className="cursor-pointer underline">
            Cancel
          </button>
        </div>
      )}
      {file && (
        <div className="flex items-center gap-2 rounded-lg border border-line px-3 py-1 text-sm">
          <p className="min-w-0 flex-1 truncate">
            {busy ? 'Encrypting and sending' : 'File to send'}: {file.name}
          </p>
          {IMAGE_TYPES.includes(file.type) && (
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={once} disabled={busy} onChange={(e) => setOnce(e.target.checked)} />
              View once
            </label>
          )}
          <button type="button" disabled={busy} onClick={() => setFile(null)} className="cursor-pointer underline">
            Cancel
          </button>
        </div>
      )}
      {blocked ? (
        <p className="rounded-lg border border-line p-3 text-center text-muted">You blocked {chat.username}. Unblock to send messages.</p>
      ) : (
        <form onSubmit={send} className="mt-1 flex gap-2">
          <label className="cursor-pointer rounded-lg border border-line bg-panel px-3 py-2 focus-within:outline-2">
            Attach
            <input type="file" onChange={choose} disabled={busy} className="sr-only" />
          </label>
          <input
            ref={input}
            value={text}
            onChange={(e) => type(e.target.value)}
            disabled={Boolean(file)}
            maxLength={2000}
            aria-label="Message"
            placeholder="Write a message"
            className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2"
          />
          <button type="submit" disabled={busy} className="cursor-pointer rounded-lg bg-accent px-4 py-2 font-semibold text-panel disabled:opacity-60">
            {action?.type === 'edit' ? 'Save' : 'Send'}
          </button>
        </form>
      )}
      {viewing && <ViewOnce url={viewing} onClose={() => setViewing('')} />}
    </section>
  );
}