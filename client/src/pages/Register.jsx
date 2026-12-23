import AuthForm from '../components/AuthForm.jsx';
import Field from '../components/Field.jsx';

function validate({ password, confirm }) {
  return password === confirm ? '' : 'The two passwords do not match.';
}

export default function Register() {
  return (
    <AuthForm
      title="Create account"
      button="Create account"
      validate={validate}
      links={[{ to: '/login', label: 'I already have an account' }]}
    >
      <Field label="Username" name="username" autoComplete="username" minLength={3} maxLength={30} />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password (at least 12 characters)" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
      <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" />
    </AuthForm>
  );
}