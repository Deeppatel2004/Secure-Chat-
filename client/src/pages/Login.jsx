import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';

export default function Login() {
  return (
    <AuthForm
      title="Log in"
      button="Log in"
      links={[
        { to: '/forgot-password', label: 'Forgot your password?' },
        { to: '/register', label: 'Create an account' },
      ]}
    >
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
    </AuthForm>
  );
}