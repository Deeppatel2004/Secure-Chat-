import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';
import { post } from '../services/api.js';

async function sendLink({ email }) {
  const data = await post('/auth/forgot-password', { email });
  return `${data.message} While developing, the link is printed in the server terminal.`;
}

export default function ForgotPassword() {
  return (
    <AuthForm title="Reset password" button="Send reset link" onSubmit={sendLink} links={[{ to: '/login', label: 'Back to log in' }]}>
      <Field label="Email" name="email" type="email" autoComplete="email" />
    </AuthForm>
  );
}