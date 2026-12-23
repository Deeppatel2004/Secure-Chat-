# Security rules
- Hash passwords with Argon2id. Never store private keys on the server.
- Check permission on every route and live event.
- Validate all input. No homemade encryption. No secrets in Git.
- Never log decrypted messages.

# What a web app cannot do
- Block or reliably detect screenshots.
- Block or reliably detect external screen recorders.
- Stop another device photographing the screen.