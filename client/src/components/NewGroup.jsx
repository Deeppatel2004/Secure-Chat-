import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { createGroup } from '../encryption/groups.js';

const field = 'w-full rounded-lg border border-line bg-panel px-3 py-2';

export default function NewGroup({ onCreated }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const usernames = data.get('usernames').toLowerCase().split(/[\s,]+/).filter(Boolean);
    setBusy(true);
    setError('');
    try {
      const id = await createGroup(user.id, data.get('name'), usernames);
      setOpen(false);
      onCreated(id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 cursor-pointer rounded-lg border border-line px-3 py-2">
        New group
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-2 space-y-2 rounded-lg border border-line p-3">
      <input name="name" required maxLength={50} aria-label="Group name" placeholder="Group name" className={field} />
      <input name="usernames" required aria-label="Usernames" placeholder="Usernames, separated by commas" className={field} />
      <p role="alert" className="text-sm">{error}</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="cursor-pointer rounded-lg bg-accent px-3 py-2 font-semibold text-panel disabled:opacity-60">
          Create
        </button>
        <button type="button" onClick={() => setOpen(false)} className="cursor-pointer rounded-lg border border-line px-3 py-2">
          Cancel
        </button>
      </div>
    </form>
  );
}