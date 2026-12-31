# Security

Reviewed by the project itself in Phase 11. This is **not** an independent audit.

## What is protected
- Message text and shared files are end-to-end encrypted (MLS with OpenMLS; files with AES-256-GCM).
- Passwords are hashed with Argon2id. Reset and verification tokens are stored only as hashes.
- Logins use HttpOnly, SameSite=Strict cookies plus a CSRF token. Ending a login closes its live connection.
- Every route checks who is asking. Input is checked with Zod. Mongoose filter sanitising is on.
- Request limits slow down guessing and spam.
- Keys and history are stored encrypted in the browser.

## What the server can see
- Usernames, emails, profile pictures.
- Group names, descriptions, pictures and member lists.
- Who messages whom and when, message and file sizes.
- Call history (who, when, how long), and IP addresses.
- Text that a user chooses to include in a report.

## Known limits
- **Identities are not verified by users yet.** A dishonest server could hand out false
  public keys and read new messages (machine-in-the-middle). Comparing safety numbers is not built.
- The server that sends the website could send changed code. This is true of all web encryption.
- Calls are encrypted by WebRTC, but call setup passes through the server and is not verified.
- Direct calls reveal your IP address to the other person. "Hide my IP" needs a TURN server.
- Screenshots and screen recording cannot be blocked or reliably detected. A camera can photograph a screen.
- The privacy cover may not hide a small floating video window or a taskbar preview.
- Logging out keeps the encrypted history in that browser. Do not use shared computers.
- Anyone who knows your username can message you (you can block them), and could use up
  your one-time keys so new chats cannot start for a while.
- Registration can reveal to a determined person whether an email is already used.
- Login limits count by IP address only, not by account.

## Before going online (Phase 12)
HTTPS, `NODE_ENV=production`, a real email service, a Content-Security-Policy for the
website, the correct proxy setting so request limits see real IP addresses, and a TURN server.

## Reporting
Never put passwords, keys, tokens or `.env` contents in code, commits or issues.
If one is committed, change it at once. Deleting the line does not remove it from history.
