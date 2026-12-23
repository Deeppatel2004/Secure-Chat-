import { createContext, useContext, useEffect, useState } from 'react';
import { get, post } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // undefined: still checking. null: logged out.
  const [user, setUser] = useState(undefined);

  // Asks the server who is logged in right now.
  const refresh = () =>
    get('/users/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null));

  useEffect(() => {
    refresh();
  }, []);

  async function login(email, password) {
    const data = await post('/auth/login', { email, password });
    setUser(data.user);
  }

  async function logout() {
    try {
      await post('/auth/logout');
    } catch (error) {
      // 401 means the session had already ended, which is fine.
      if (error.status !== 401) throw error;
    }
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, login, logout, refresh}}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);