import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import Conversation from '../components/Conversation.jsx';
import GroupAvatar from '../components/GroupAvatar.jsx';
import GroupConversation from '../components/GroupConversation.jsx';
import NewGroup from '../components/NewGroup.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { listChats, onChatsChanged, openChat } from '../encryption/chats.js';
import { markSeen, unreadCount } from '../encryption/unread.js';
import { canSee, onViewChange } from '../privacy/visibilityProtection.js';
import { usePrivacy } from '../privacy/PrivacyProvider.jsx';
import PeerAvatar from '../components/PeerAvatar.jsx';

const preview = (message, hidden) => {
  if (!message) return 'No messages yet';
  if (hidden) return 'Message hidden';
  return message.deleted ? 'Message deleted' : message.text;
};

export default function Chats() {
  const { user } = useAuth();
    const { active } = usePrivacy();
  const [params, setParams] = useSearchParams();
  const [chats, setChats] = useState(null);
  const [error, setError] = useState('');
  const selected = chats?.find((c) => c.peerId === params.get('with'));

  useEffect(() => {
    const load = () => listChats(user.id).then(setChats).catch((e) => setError(e.message));
    load();
    return onChatsChanged(load);
  }, [user.id]);

  // The open chat counts as read, but only while you can see the page.
  useEffect(() => {
    if (!selected) return;
    const seen = () => {
      if (canSee()) markSeen(user.id, selected.peerId).catch(() => {});
    };
    seen();
    return onViewChange(seen);
  }, [user.id, selected?.peerId, selected?.messages.length]);

  async function start(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const username = new FormData(form).get('username').trim().toLowerCase();
    try {
      const peerId = await openChat(user.id, username);
      setError('');
      setParams({ with: peerId });
      form.reset();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <section className={`w-full flex-col md:flex md:w-72 ${selected ? 'hidden' : 'flex'}`}>
        <h1 className="text-2xl font-bold">Chats</h1>
        <form onSubmit={start} className="mt-3 flex gap-2">
          <input
            name="username"
            required
            aria-label="Username to chat with"
            placeholder="Username"
            className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2"
          />
          <button type="submit" className="cursor-pointer rounded-lg bg-accent px-3 py-2 font-semibold text-panel">
            Start
          </button>
        </form>
        <p role="alert" className="mt-2 text-sm">{error}</p>
        <NewGroup onCreated={(id) => setParams({ with: id })} />
        {chats?.length === 0 && <p className="mt-2 text-muted">No chats yet. Enter a username above.</p>}

        <ul className="mt-2 space-y-1 overflow-y-auto">
          {chats?.map((chat) => (
            <li key={chat.peerId}>
              <button
                type="button"
                onClick={() => setParams({ with: chat.peerId })}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border border-line p-3 text-left ${
                  chat === selected ? 'bg-bg' : 'bg-panel'
                }`}
              >
                {chat.isGroup ? <GroupAvatar chat={chat} /> : <PeerAvatar username={chat.username} />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{chat.username}{chat.isGroup && <span className="text-sm font-normal text-muted"> · group</span>}</p>
                  <p className="truncate text-sm text-muted">{preview(chat.messages.at(-1), active.hidePreviews)}</p>
                </div>
                {chat !== selected && unreadCount(chat) > 0 && (
                  <span aria-label={`${unreadCount(chat)} unread`} className="rounded-full bg-accent px-2 text-sm text-panel">
                    {unreadCount(chat)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {selected?.isGroup ? (
        <GroupConversation key={selected.peerId} chat={selected} onBack={() => setParams({})} />
      ) : selected ? (
        <Conversation key={selected.peerId} chat={selected} onBack={() => setParams({})} />
      ) : (
        <p className="m-auto hidden text-muted md:block">Choose a chat.</p>
      )}
    </div>
  );
}