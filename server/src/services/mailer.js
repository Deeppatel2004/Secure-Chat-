// Development only: prints the link instead of sending an email.
export function createMailer(env) {
  return async function sendVerification(email, link) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Email sending is not configured yet');
    }
    console.log(`\n[DEV] No email is sent. Verification link for ${email}:\n${link}\n`);
  };
}