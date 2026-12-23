
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { ensureDevice } from '../encryption/device.js';

const links = [
  { to: '/', label: 'Chats' },
  { to: '/notifications', label: 'Notifications' },
  { to: '/secure-test', label: 'Encrypted test' },
  { to: '/settings', label: 'Settings' },
];

export default function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [error, setError] = useState('');

  // Create and publish this browser's keys as soon as someone is logged in.
  useEffect(() => {
    ensureDevice(user.id).catch((e) => setError(`Key setup failed: ${e.message}`));
  }, [user.id]);

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex flex-wrap items-center gap-2 border-b border-line bg-panel p-3 md:w-60 md:flex-col md:items-stretch md:border-r md:border-b-0">
        <p className="mr-auto text-lg font-bold text-accent md:mr-0 md:mb-4">
          SecureChat
        </p>

        <nav
          aria-label="Main"
          className="order-last flex w-full gap-1 md:order-none md:flex-col"
        >
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 ${
                  isActive
                    ? 'bg-bg font-semibold text-accent'
                    : 'text-muted hover:text-text'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <button
          type="button"
          onClick={toggleTheme}
          className="cursor-pointer rounded-lg border border-line px-3 py-2 md:mt-auto"
        >
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>

        <button
          type="button"
          onClick={() => logout().catch((e) => setError(e.message))}
          className="cursor-pointer rounded-lg border border-line px-3 py-2"
        >
          Log out ({user.username})
        </button>

        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}
      </aside>

      <main className="flex flex-1 flex-col p-6">
        <Outlet />
      </main>
    </div>
  );
}
