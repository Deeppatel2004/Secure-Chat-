import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { saveDetails, savePermissions } from '../encryption/groups.js';

const button = 'cursor-pointer rounded-lg border border-line px-3 py-1 disabled:opacity-60';
const field = 'mt-1 w-full rounded-lg border border-line bg-panel px-3 py-1';
const SIZE = 128;

// Crops and shrinks the picture in the browser. This also drops hidden photo data such as location.
async function smallPicture(file) {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new Error('That file is not a picture.');
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const draw = canvas.getContext('2d');
  draw.fillStyle = '#fff'; // JPEG has no transparency
  draw.fillRect(0, 0, SIZE, SIZE);
  draw.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

export default function GroupDetails({ chat }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const isAdmin = chat.adminIds?.includes(user.id);
  const canEdit = isAdmin || chat.whoCanEdit === 'everyone';

  async function run(task) {
    setBusy(true);
    setMessage('');
    try {
      await task();
      setMessage('Saved.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    run(async () => {
      const details = { name: data.get('name'), description: data.get('description') };
      const file = data.get('picture');
      if (file.size > 0) details.picture = await smallPicture(file);
      else if (data.has('removePicture')) details.picture = '';
      await saveDetails(user.id, chat.peerId, details);
    });
  }

  function changePermission(name, value) {
    const current = { whoCanSend: chat.whoCanSend ?? 'everyone', whoCanEdit: chat.whoCanEdit ?? 'admins' };
    run(() => savePermissions(user.id, chat.peerId, { ...current, [name]: value }));
  }

  const permission = (name, label, value) => (
    <label className="block">
      {label}
      <select value={value} disabled={busy} onChange={(e) => changePermission(name, e.target.value)} className={field}>
        <option value="everyone">Everyone</option>
        <option value="admins">Only admins</option>
      </select>
    </label>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMessage('');
          dialog.current.showModal();
        }}
        className={`${button} text-sm`}
      >
        Info
      </button>
      <dialog ref={dialog} className="m-auto w-[min(90vw,28rem)] rounded-2xl border border-line bg-panel p-4 text-text backdrop:bg-black/60">
        <h3 className="text-lg font-bold">Group info</h3>
        <p className="text-sm text-muted">The name, description and picture are not end-to-end encrypted. The server can read them.</p>

        {canEdit ? (
          // The key refills the form when someone else changes the details.
          <form key={`${chat.username}|${chat.description}|${chat.picture?.length}`} onSubmit={submit} className="mt-3 space-y-2">
            <label className="block">
              Name
              <input name="name" required maxLength={50} defaultValue={chat.username} className={field} />
            </label>
            <label className="block">
              Description
              <textarea name="description" maxLength={300} defaultValue={chat.description} className={field} />
            </label>
            <label className="block">
              New picture
              <input name="picture" type="file" accept="image/png,image/jpeg,image/webp" className={field} />
            </label>
            {chat.picture && (
              <label className="flex items-center gap-2">
                <input type="checkbox" name="removePicture" />
                Remove picture
              </label>
            )}
            <button type="submit" disabled={busy} className={`${button} font-semibold`}>Save</button>
          </form>
        ) : (
          <div className="mt-3">
            <p className="font-semibold break-words">{chat.username}</p>
            <p className="break-words">{chat.description || 'No description.'}</p>
          </div>
        )}

        {isAdmin && (
          <div className="mt-4 space-y-2 border-t border-line pt-3">
            {permission('whoCanSend', 'Who can send messages', chat.whoCanSend ?? 'everyone')}
            {permission('whoCanEdit', 'Who can edit group info', chat.whoCanEdit ?? 'admins')}
          </div>
        )}
        <p role="status" className="mt-2 text-sm">{message}</p>
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => dialog.current.close()} className={button}>Close</button>
        </div>
      </dialog>
    </>
  );
}