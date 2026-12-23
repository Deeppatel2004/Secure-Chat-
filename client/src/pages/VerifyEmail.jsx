import { useLocation } from 'react-router';
import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';
import { post } from '../services/api.js';

export default function VerifyEmail() {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';

  async function verify({ password }) {
    const data = await post('/auth/verify-email', { token, password });
    return data.message;
  }

  return (
    <AuthForm title="Verify email" button="Verify" onSubmit={verify} links={[{ to: '/login', label: 'Go to log in' }]}>
      <Field label="Enter the password you registered with" name="password" type="password" autoComplete="current-password" />
    </AuthForm>
  );
}