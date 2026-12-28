import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { listChats, onChatsChanged } from '../encryption/chats.js';
import { useCallHistory } from '../hooks/useCallHistory.js';
import { unreadCount } from '../encryption/unread.js';
import { enabled, setEnabled, supported } from '../services/notifications.js';

export default function Notifications() {
  const { user } = useAuth();
  const { calls } = useCallHistory();
  const missed = calls?.filter((c) => c.unseen) ?? [];
  const [chats, setChats] = useState(null);
  const [on, setOn] = useState(enabled);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => listChats(user.id).then(setChats).catch((e) => setError(e.message));
    load();
    return onChatsChanged(load);
  }, [user.id]);

  async function toggle(checked) {
    setError('');
    try {
      await setEnabled(checked);
      setOn(checked);
    } catch (e) {
      setError(e.message);
    }
  }

  const unread = chats?.filter((chat) => unreadCount(chat) > 0) ?? [];

  return (
    <section className="w-full max-w-xl">
      <h1 className="text-2xl font-bold">Notifications</h1>

      {supported() ? (
        <label className="mt-3 flex items-center gap-2">
          <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} />
          Notify me about new messages in this browser
        </label>
      ) : (
        <p className="mt-3 text-muted">This browser does not support notifications.</p>
      )}
      <p className="mt-1 text-sm text-muted">
        Notifications show no names or message text. They work only while SecureChat is open in a tab.
      </p>
      <p role="alert" className="mt-2 text-sm">{error}</p>

      {missed.length > 0 && (
        <Link to="/calls" className="mt-4 block rounded-lg border border-line bg-panel p-3 font-semibold">
          {missed.length === 1 ? `1 missed call from ${missed[0].username}` : `${missed.length} missed calls`}
        </Link>
      )}

      <h2 className="mt-4 text-xl font-bold">Unread</h2>
      {chats && unread.length === 0 && <p className="text-muted">You are all caught up.</p>}
      <ul className="mt-2 space-y-2">
        {unread.map((chat) => (
          <li key={chat.peerId}>
            <Link to={`/?with=${chat.peerId}`} className="flex items-center gap-3 rounded-lg border border-line bg-panel p-3">
              <span className="min-w-0 flex-1 truncate">{chat.username}{chat.isGroup && ' · group'}</span>
              <span className="rounded-full bg-accent px-2 text-sm text-panel">{unreadCount(chat)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}