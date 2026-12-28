import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { IMAGE_TYPES, MAX_FILE_SIZE } from '../encryption/files.js';
import {
  authorOf,
  deleteGroupMessage,
  deleteGroupMessageForMe,
  editGroupMessage,
  sendGroupFile,
  sendGroupMessage,
} from '../encryption/groups.js';
import GroupAvatar from './GroupAvatar.jsx';
import GroupDetails from './GroupDetails.jsx';
import GroupMembers from './GroupMembers.jsx';
import MessageBubble from './MessageBubble.jsx';

export default function GroupConversation({ chat, onBack }) {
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
  const end = useRef(null);
  const input = useRef(null);
  const readOnly = chat.whoCanSend === 'admins' && !chat.adminIds?.includes(user.id);
  const closed = chat.removed || readOnly;

  const keyOf = (m) => `${authorOf(user.id, m)}-${m.id}`;
  const query = search.trim().toLowerCase();
  // Searching happens here on your device. Nothing is sent to the server.
  const shown = query ? chat.messages.filter((m) => !m.deleted && !m.failed && m.text.toLowerCase().includes(query)) : chat.messages;
  const quoted = (m) => chat.messages.find((q) => q.id === m.replyTo.id && authorOf(user.id, q) === m.replyTo.author);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [chat.messages.length]);

  function choose(event) {
    const chosen = event.target.files[0];
    event.target.value = ''; // lets the same file be chosen again
    if (!chosen) return;
    if (chosen.size > MAX_FILE_SIZE) return setError('Files can be 5 MB at most.');
    setError('');
    cancel();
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
      if (await run(() => sendGroupFile(user.id, chat.peerId, file))) setFile(null);
      return;
    }
    if (!value) return;
    const sent = await run(() =>
      action?.type === 'edit'
        ? editGroupMessage(user.id, chat.peerId, action.message.id, value)
        : sendGroupMessage(user.id, chat.peerId, value, action?.message),
    );
    if (sent) {
      setText('');
      setAction(null);
    }
  }

  async function remove(message, everyone) {
    const question = everyone
      ? 'Delete for everyone? Copies or screenshots already made cannot be erased.'
      : 'Delete from this browser only?';
    if (!window.confirm(question)) return;
    setOpenKey(null);
    if (action && keyOf(action.message) === keyOf(message)) cancel();
    const task = everyone ? deleteGroupMessage : deleteGroupMessageForMe;
    await run(() => task(user.id, chat.peerId, message));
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
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search messages"
          placeholder="Search messages"
          className="w-full rounded-lg border border-line bg-panel px-3 py-1 sm:w-48"
        />
        {!chat.removed && (
          <div className="ml-auto flex gap-2">
            <GroupDetails chat={chat} />
            <GroupMembers chat={chat} />
          </div>
        )}
      </header>

      <ol aria-live="polite" className="flex-1 space-y-2 overflow-y-auto py-3">
        {shown.map((m) => (
          <MessageBubble
            key={keyOf(m)}
            message={m}
            quoted={m.replyTo && quoted(m)}
            open={openKey === keyOf(m)}
            readOnly={closed}
            onToggle={() => setOpenKey(openKey === keyOf(m) ? null : keyOf(m))}
            onReply={() => begin('reply', m)}
            onEdit={() => begin('edit', m)}
            onDelete={(everyone) => remove(m, everyone)}
          />
        ))}
        {query && shown.length === 0 && <li className="text-center text-muted">No messages found.</li>}
        <li ref={end} />
      </ol>

      <p role="alert" className="text-sm">{error}</p>
      {closed ? (
        <p className="rounded-lg border border-line p-3 text-center text-muted">
          {chat.removed ? 'You are no longer in this group.' : 'Only admins can send messages in this group.'}
        </p>
      ) : (
        <>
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
                {busy ? 'Encrypting and sending' : IMAGE_TYPES.includes(file.type) ? 'Picture to send' : 'File to send'}: {file.name}
              </p>
              <button type="button" disabled={busy} onClick={() => setFile(null)} className="cursor-pointer underline">
                Cancel
              </button>
            </div>
          )}
          <form onSubmit={send} className="mt-1 flex gap-2">
            <label className="cursor-pointer rounded-lg border border-line bg-panel px-3 py-2 focus-within:outline-2">
              Attach
              <input type="file" onChange={choose} disabled={busy} className="sr-only" />
            </label>
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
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
        </>
      )}
    </section>
  );
}