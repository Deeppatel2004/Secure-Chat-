import { Navigate } from 'react-router';
import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { user, login } = useAuth();
  if (user) return <Navigate to="/" replace />;

  return (
    <AuthForm
      title="Log in"
      button="Log in"
      onSubmit={async ({ email, password }) => {
        await login(email, password);
        return '';
      }}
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