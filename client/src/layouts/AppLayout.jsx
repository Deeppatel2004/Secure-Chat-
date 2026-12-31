import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useChatSync } from '../hooks/useChatSync.js';
import CallPanel from '../components/CallPanel.jsx';
import PrivacyProvider from '../privacy/PrivacyProvider.jsx';

const links = [
  { to: '/', label: 'Chats' },
  { to: '/calls', label: 'Calls' },
  { to: '/notifications', label: 'Notifications' },
  { to: '/secure-test', label: 'Encrypted test' },
    { to: '/profile', label: 'Profile' },
  { to: '/settings', label: 'Settings' },
];

export default function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');

  // Sets up this browser's keys and receives messages while logged in.
  useChatSync(user.id, setSyncError);

  return (
    <PrivacyProvider>
    <div className="flex h-dvh flex-col md:flex-row">
      <aside className="flex flex-wrap items-center gap-2 border-b border-line bg-panel p-3 md:w-60 md:flex-col md:items-stretch md:border-r md:border-b-0">
        <p className="mr-auto text-lg font-bold text-accent md:mr-0 md:mb-4">SecureChat</p>

        <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-1 md:order-none md:flex-col">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 ${isActive ? 'bg-bg font-semibold text-accent' : 'text-muted hover:text-text'}`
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
        {(error || syncError) && <p role="alert" className="text-sm">{error || syncError}</p>}
      </aside>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 md:p-6">
        <Outlet />
      </main>
    <CallPanel />
    </div>
    </PrivacyProvider>
  );
}