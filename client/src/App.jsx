import { Route, Routes } from 'react-router';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import Chats from './pages/Chats.jsx';
import CryptoTest from './pages/CryptoTest.jsx';
import EmptyPage from './pages/EmptyPage.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Login from './pages/Login.jsx';
import Notifications from './pages/Notifications.jsx';
import Register from './pages/Register.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import SecureTest from './pages/SecureTest.jsx';
import Settings from './pages/Settings.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import Calls from './pages/Calls.jsx';
import Profile from './pages/Profile.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="register" element={<Register />} />
      <Route path="verify-email" element={<VerifyEmail />} />
      <Route path="forgot-password" element={<ForgotPassword />} />
      <Route path="reset-password" element={<ResetPassword />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Chats />} />
           <Route path="notifications" element={<Notifications />} />
        <Route path="calls" element={<Calls />} />
        <Route path="profile" element={<Profile />} />
          <Route path="settings" element={<Settings />} />
          <Route path="crypto-test" element={<CryptoTest />} />
          <Route path="secure-test" element={<SecureTest />} />
          <Route path="*" element={<EmptyPage title="Page not found" message="Check the address and try again." />} />
        </Route>
      </Route>
    </Routes>
  );
}