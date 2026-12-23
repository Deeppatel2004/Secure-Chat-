import { Route, Routes } from 'react-router';
import AppLayout from './layouts/AppLayout.jsx';
import EmptyPage from './pages/EmptyPage.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import CryptoTest from './pages/CryptoTest.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="register" element={<Register />} />
      <Route path="forgot-password" element={<ForgotPassword />} />

      <Route element={<AppLayout />}>
        <Route index element={<EmptyPage title="Chats" message="Messaging is not built yet. It arrives in Phase 6." />} />
        <Route path="notifications" element={<EmptyPage title="Notifications" message="Notifications are not built yet." />} />
        <Route path="settings" element={<EmptyPage title="Settings" message="Settings will be added in later phases." />} />
        <Route path="crypto-test" element={<CryptoTest />} />
        <Route path="*" element={<EmptyPage title="Page not found" message="Check the address and try again." />} />
      </Route>
    </Routes>
  );
}