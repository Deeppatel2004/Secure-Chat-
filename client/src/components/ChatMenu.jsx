import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { setTimer, TIMERS } from '../encryption/chats.js';
import { del, post } from '../services/api.js';
import { startCall } from '../services/call.js';

const reasons = [
  ['spam', 'Spam'],
  ['harassment', 'Harassment'],
  ['impersonation', 'Pretending to be someone else'],
  ['illegal', 'Illegal content'],
  ['other', 'Other'],
];
const field = 'w-full rounded-lg border border-line bg-panel px-3 py-2';
const button = 'cursor-pointer rounded-lg border border-line px-3 py-1';

// Disappearing timer, block and report for the open chat.
export default function ChatMenu({ chat, blocked, onBlockedChange }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const dialog = useRef(null);

  async function run(task, done = '') {
    setMessage('');
    try {
      await task();
      setMessage(done);
    } catch (e) {
      setMessage(e.message);
    }
  }

  function toggleBlock() {
    if (!blocked && !window.confirm(`Block ${chat.username}? Neither of you will be able to send messages.`)) return;
    run(async () => {
      await (blocked ? del(`/blocks/${chat.username}`) : post('/blocks', { username: chat.username }));
      onBlockedChange(!blocked);
    });
  }

  function report(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    // Shared only if the box is ticked.
    const messages = data.has('share')
      ? chat.messages
          .filter((m) => !m.mine && !m.system && !m.deleted && !m.failed && !m.once && !m.file)
          .slice(-10)
          .map((m) => m.text)
      : [];
    run(async () => {
      await post('/reports', { username: chat.username, reason: data.get('reason'), details: data.get('details'), messages });
      form.reset();
      dialog.current.close();
    }, 'Report sent.');
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2 text-sm">
            <button type="button" disabled={blocked} onClick={() => startCall(chat.peerId, chat.username)} className={button}>
        Voice call
      </button>
            <button type="button" disabled={blocked} onClick={() => startCall(chat.peerId, chat.username, true)} className={button}>
        Video call
      </button>
      <label className="flex items-center gap-1">
        Disappearing
        <select
          value={chat.ttl ?? 0}
          disabled={blocked}
          onChange={(e) => run(() => setTimer(user.id, chat.peerId, Number(e.target.value)))}
          className="rounded-lg border border-line bg-panel px-2 py-1"
        >
          {TIMERS.map(([seconds, label]) => (
            <option key={seconds} value={seconds}>{label}</option>
          ))}
        </select>
      </label>
      <button type="button" onClick={toggleBlock} className={button}>{blocked ? 'Unblock' : 'Block'}</button>
      <button type="button" onClick={() => dialog.current.showModal()} className={button}>Report</button>
      <span role="status">{message}</span>
      {chat.ttl > 0 && <p className="w-full text-muted">Screenshots, cameras or changed apps can still keep copies.</p>}

      <dialog ref={dialog} className="m-auto w-[min(90vw,28rem)] rounded-2xl border border-line bg-panel p-4 text-text backdrop:bg-black/60">
        <form onSubmit={report} className="space-y-3">
          <h3 className="text-lg font-bold">Report {chat.username}</h3>
          <select name="reason" aria-label="Reason" className={field}>
            {reasons.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <textarea name="details" aria-label="Details" placeholder="Details (optional)" maxLength={500} className={field} />
          <label className="flex items-start gap-2">
            <input type="checkbox" name="share" className="mt-1" />
            <span>Share their last 10 text messages. They will be readable by whoever reviews the report.</span>
          </label>
          <p role="alert">{message}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => dialog.current.close()} className={button}>Cancel</button>
            <button type="submit" className={`${button} font-semibold`}>Send report</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}