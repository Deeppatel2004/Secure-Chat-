import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { addMember, leaveGroup, makeAdmin, removeMember } from '../encryption/groups.js';

const button = 'cursor-pointer rounded-lg border border-line px-3 py-1 disabled:opacity-60';

// The member list, with the actions this person is allowed to use.
export default function GroupMembers({ chat }) {
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const adminIds = chat.adminIds ?? [];
  const isAdmin = adminIds.includes(user.id);

  async function run(task) {
    setBusy(true);
    setError('');
    try {
      await task();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const username = new FormData(form).get('username').trim().toLowerCase();
    if (await run(() => addMember(user.id, chat.peerId, username))) form.reset();
  }

  function remove(member) {
    if (!window.confirm(`Remove ${member.username}? They keep the messages they already received.`)) return;
    run(() => removeMember(user.id, chat.peerId, member.userId));
  }

  function leave() {
    if (!window.confirm(`Leave ${chat.username}?`)) return;
    run(() => leaveGroup(user.id, chat.peerId));
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current.showModal()} className={`${button} ml-auto text-sm`}>
        Manage
      </button>
      <dialog ref={dialog} className="m-auto w-[min(90vw,28rem)] rounded-2xl border border-line bg-panel p-4 text-text backdrop:bg-black/60">
        <h3 className="text-lg font-bold">Members</h3>
        <ul className="mt-2 space-y-2">
          {chat.members.map((member) => {
            const admin = adminIds.includes(member.userId);
            const canRemove = isAdmin && member.userId !== user.id && (!admin || user.id === chat.createdBy);
            return (
              <li key={member.userId} className="flex flex-wrap items-center gap-2">
                <span className="mr-auto">
                  {member.username}
                  {admin && <span className="text-sm text-muted"> · admin</span>}
                </span>
                {isAdmin && !admin && (
                  <button type="button" disabled={busy} className={button} onClick={() => run(() => makeAdmin(user.id, chat.peerId, member.userId))}>
                    Make admin
                  </button>
                )}
                {canRemove && (
                  <button type="button" disabled={busy} className={button} onClick={() => remove(member)}>
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {isAdmin && (
          <form onSubmit={add} className="mt-3 flex gap-2">
            <input name="username" required aria-label="Username to add" placeholder="Username to add" className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-1" />
            <button type="submit" disabled={busy} className={button}>Add</button>
          </form>
        )}
        <p role="alert" className="mt-2 text-sm">{error}</p>

        <div className="mt-3 flex justify-between gap-2">
          <button type="button" disabled={busy} className={button} onClick={leave}>Leave group</button>
          <button type="button" className={button} onClick={() => dialog.current.close()}>Close</button>
        </div>
      </dialog>
    </>
  );
}