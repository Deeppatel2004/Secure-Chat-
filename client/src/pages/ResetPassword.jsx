import { useLocation } from 'react-router';
import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { post } from '../services/api.js';

function validate({ password, confirm }) {
  return password === confirm ? '' : 'The two passwords do not match.';
}

export default function ResetPassword() {
  const { hash } = useLocation();
  const { refresh } = useAuth();
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';

  async function reset({ password }) {
    const data = await post('/auth/reset-password', { token, password });
    await refresh(); // this browser may have just been logged out
    return data.message;
  }

  return (
    <AuthForm title="Choose a new password" button="Change password" validate={validate} onSubmit={reset} links={[{ to: '/login', label: 'Go to log in' }]}>
      <Field label="New password (at least 12 characters)" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
      <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" />
    </AuthForm>
  );
}