import { useState } from 'react';
import { Link } from 'react-router';

export default function AuthForm({ title, button, links, validate, onSubmit, children }) {
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault(); // stops the browser reloading the page
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const problem = validate?.(values);
    if (problem) return setNotice(problem);
    if (!onSubmit) return setNotice('This is not built yet. Nothing was sent.');

    setBusy(true);
    setNotice('Please wait...');
    try {
      setNotice(await onSubmit(values));
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6">
        <p className="font-bold text-accent">SecureChat</p>
        <h1 className="mt-1 text-2xl font-bold">{title}</h1>

        <form onSubmit={handleSubmit} onChange={() => setNotice('')} className="mt-5 space-y-4">
          {children}
          <button type="submit" disabled={busy} className="w-full cursor-pointer disabled:opacity-60 rounded-lg bg-accent px-3 py-2 font-semibold text-panel">
            {button}
          </button>
          <p role="status" className="text-sm text-muted">{notice}</p>
        </form>

        <ul className="mt-2 space-y-1 text-sm">
          {links.map((link) => (
            <li key={link.to}>
              <Link to={link.to} className="text-accent underline">{link.label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}