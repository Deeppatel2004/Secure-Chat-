// Sends email through Brevo's web API (free hosts often block normal email ports).
// Without a key, while developing, the link is printed instead.
export function createMailer(env, fetch = globalThis.fetch) {
  async function deliver(email, link, subject) {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { name: 'SecureChat', email: env.MAIL_FROM },
        to: [{ email }],
        subject,
        textContent: `${subject} for SecureChat.\n\nOpen this link:\n${link}\n\nIf you did not ask for this, ignore this email.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`the email service answered ${response.status}`);
  }

  return async function sendVerification(email, link, subject = 'Email verification') {
    if (env.BREVO_API_KEY && env.MAIL_FROM) {
      // Not awaited: the reply takes the same time whether or not an account exists.
      // Never print the address, the link or the key.
      deliver(email, link, subject).catch((error) => console.error('Could not send email:', error.message));
      return;
    }
    if (env.NODE_ENV === 'production') throw new Error('Email sending is not configured');
    console.log(`\n[DEV] No email is sent. ${subject} link for ${email}:\n${link}\n`);
  };
}
