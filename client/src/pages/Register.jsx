import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';
import { post } from '../services/api.js';

function validate({ password, confirm }) {
  return password === confirm ? '' : 'The two passwords do not match.';
}

async function register({ username, email, password }) {
  const data = await post('/auth/register', { username, email, password });
  return `${data.message} While developing, the link is printed in the server terminal.`;
}

export default function Register() {
  return (
    <AuthForm
      title="Create account"
      button="Create account"
      validate={validate}
      onSubmit={register}
      links={[{ to: '/login', label: 'I already have an account' }]}
    >
      <Field label="Username (letters, numbers, _)" name="username" autoComplete="username" pattern="[A-Za-z0-9_]{3,30}" />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password (at least 12 characters)" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
      <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" />
    </AuthForm>
  );
}