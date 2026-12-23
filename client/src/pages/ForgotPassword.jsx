import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';

export default function ForgotPassword() {
  return (
    <AuthForm title="Reset password" button="Send reset link" links={[{ to: '/login', label: 'Back to log in' }]}>
      <Field label="Email" name="email" type="email" autoComplete="email" />
    </AuthForm>
  );
}