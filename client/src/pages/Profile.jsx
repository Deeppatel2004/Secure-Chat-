import { useEffect, useState } from 'react';
import Field from '../components/Field.jsx';
import GroupAvatar from '../components/GroupAvatar.jsx';
import { get, post } from '../services/api.js';
import { smallPicture } from '../services/picture.js';

const button = 'cursor-pointer rounded-lg border border-line px-4 py-2 font-semibold disabled:opacity-60';

export default function Profile() {
  const [profile, setProfile] = useState(null);
  const [pictureNote, setPictureNote] = useState('');
  const [passwordNote, setPasswordNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get('/profile').then(setProfile).catch((e) => setPictureNote(e.message));
  }, []);

  async function savePicture(picture) {
    await post('/profile/picture', { picture });
    setProfile((old) => ({ ...old, picture }));
    setPictureNote(picture ? 'Picture saved.' : 'Picture removed.');
  }

  async function choose(event) {
    const input = event.target;
    const file = input.files[0];
    input.value = ''; // lets the same file be chosen again
    if (!file) return;
    try {
      await savePicture(await smallPicture(file));
    } catch (e) {
      setPictureNote(e.message);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, newPassword, repeat } = Object.fromEntries(new FormData(form));
    if (newPassword !== repeat) return setPasswordNote('The two new passwords are different.');
    setBusy(true);
    try {
      await post('/profile/password', { currentPassword, newPassword });
      form.reset();
      setPasswordNote('Password changed. Your other devices were logged out.');
    } catch (e) {
      setPasswordNote(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-xl">
      <h1 className="text-2xl font-bold">Profile</h1>

      {profile && (
        <>
          <div className="mt-4 flex items-center gap-3">
            <GroupAvatar chat={profile} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{profile.username}</p>
              <p className="truncate text-sm text-muted">{profile.email}</p>
              {profile.createdAt && (
                <p className="text-sm text-muted">Member since {new Date(profile.createdAt).toLocaleDateString()}</p>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <label className={`${button} focus-within:outline-2`}>
              Choose picture
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} className="sr-only" />
            </label>
            {profile.picture && (
              <button type="button" onClick={() => savePicture('').catch((e) => setPictureNote(e.message))} className={button}>
                Remove picture
              </button>
            )}
          </div>
        </>
      )}
      <p className="mt-2 text-sm text-muted">
        Your picture is not end-to-end encrypted. The server can see it, and so can people you have sent a message to.
      </p>
      <p role="status" className="text-sm">{pictureNote}</p>

      <h2 className="mt-8 text-xl font-bold">Change password</h2>
      <form onSubmit={changePassword} className="mt-2 space-y-3">
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        <Field label="Repeat new password" name="repeat" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        <button type="submit" disabled={busy} className={button}>Change password</button>
        <p role="status" className="text-sm">{passwordNote}</p>
      </form>
    </div>
  );
}