import { Route, Routes } from 'react-router';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import CryptoTest from './pages/CryptoTest.jsx';
import EmptyPage from './pages/EmptyPage.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Settings from './pages/Settings.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import SecureTest from './pages/SecureTest.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="register" element={<Register />} />
      <Route path="verify-email" element={<VerifyEmail />} />
      <Route path="forgot-password" element={<ForgotPassword />} />
      <Route path="reset-password" element={<ResetPassword />} />
      <Route path="secure-test" element={<SecureTest />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<EmptyPage title="Chats" message="Messaging is not built yet. It arrives in Phase 6." />} />
          <Route path="notifications" element={<EmptyPage title="Notifications" message="Notifications are not built yet." />} />
          <Route path="settings" element={<Settings />} />
          <Route path="crypto-test" element={<CryptoTest />} />
          <Route path="*" element={<EmptyPage title="Page not found" message="Check the address and try again." />} />
        </Route>
      </Route>
    </Routes>
  );
}