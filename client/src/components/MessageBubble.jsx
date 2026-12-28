import FileContent from './FileContent.jsx';

const time = (at) => new Date(at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
const statusLabel = { sent: 'Sent', delivered: 'Delivered', read: 'Read' };

function Action({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="cursor-pointer rounded-lg border border-line bg-panel px-2 py-1 text-xs">
      {children}
    </button>
  );
}

export default function MessageBubble({ message: m, quoted, open, onToggle, onReply, onEdit, onDelete, onViewOnce, readOnly }) {
  const usable = !m.deleted && !m.failed;

  if (m.system) return <li className="text-center text-sm text-muted">{m.text}</li>;

  let content;
  if (m.deleted || m.failed) {
    content = <p className="break-words italic">{m.deleted ? 'Message deleted' : m.text}</p>;
  } else if (m.once && !m.mine) {
    content = m.file ? (
      <button type="button" onClick={onViewOnce} className="cursor-pointer font-semibold underline">
        Open view once photo
      </button>
    ) : (
      <p className="italic">View once photo: opened</p>
    );
  } else if (m.file && !m.once) {
    content = <FileContent file={m.file} />;
  } else {
    content = <p className="break-words whitespace-pre-wrap">{m.text}</p>;
  }

  return (
    <li className={`flex flex-col gap-1 ${m.mine ? 'items-end' : 'items-start'}`}>
      <div className={`max-w-[80%] rounded-2xl px-4 py-2 ${m.mine ? 'bg-accent text-panel' : 'border border-line bg-panel'}`}>
        {!m.mine && m.senderName && <p className="text-sm font-semibold">{m.senderName}</p>}
        {m.replyTo && (
          <p className="mb-1 truncate border-l-2 border-current pl-2 text-sm opacity-75">
            {!quoted ? 'Original message not available' : quoted.deleted ? 'Message deleted' : quoted.text}
          </p>
        )}
        {content}
        <p className="flex items-center justify-end gap-2 text-xs opacity-75">
          <span>
            {m.edited && !m.deleted && 'Edited · '}
            {m.expiresAt && '⏱ '}
            {time(m.at)}
            {m.mine && ` · ${statusLabel[m.status]}`}
          </span>
          <button type="button" onClick={onToggle} aria-label="Message options" aria-expanded={open} className="cursor-pointer px-1 text-base">
            ⋯
          </button>
        </p>
      </div>

      {open && (
        <div className="flex flex-wrap gap-1">
          {usable && !readOnly && <Action onClick={onReply}>Reply</Action>}
          {usable && !readOnly && m.mine && !m.file && !m.once && <Action onClick={onEdit}>Edit</Action>}
          <Action onClick={() => onDelete(false)}>Delete for me</Action>
          {usable && !readOnly && m.mine && <Action onClick={() => onDelete(true)}>Delete for everyone</Action>}
        </div>
      )}
    </li>
  );
}