import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { get } from '../services/api.js';
import GroupAvatar from './GroupAvatar.jsx';

// Remembered for a minute, so the chat list does not ask again and again.
const cache = new Map();

function load(key, username) {
  const saved = cache.get(key);
  if (saved && Date.now() - saved.at < 60_000) return saved.request;
  const request = get(`/profile/pictures/${encodeURIComponent(username)}`)
    .then((data) => data.picture)
    .catch(() => '');
  cache.set(key, { at: Date.now(), request });
  return request;
}

// Another person's picture, or their first letter.
export default function PeerAvatar({ username }) {
  const { user } = useAuth();
  const [picture, setPicture] = useState('');

  useEffect(() => {
    let open = true;
    load(`${user.id}:${username}`, username).then((value) => open && setPicture(value));
    return () => {
      open = false;
    };
  }, [user.id, username]);

  return <GroupAvatar chat={{ username, picture }} />;
}