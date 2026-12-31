# Going online

One service on Render (built from the `Dockerfile`) serves the website and the API.

| Need | Service | Settings |
|---|---|---|
| Hosting | Render, Docker web service | health check path `/api/v1/health` |
| Database | MongoDB Atlas | `MONGODB_URI` (its own database and user) |
| Email | Brevo | `BREVO_API_KEY`, `MAIL_FROM` |
| Calls | Metered or Cloudflare TURN | `METERED_*` or `CLOUDFLARE_TURN_*` |

Also set `CSRF_SECRET` (new, at least 32 random characters) and `TRUST_PROXY`.
`CLIENT_ORIGIN` is taken from Render's own address; set it if you add a domain.

**After the first deploy**, open `/api/v1/health/ip`. It must show your own public
address. If it does not, change `TRUST_PROXY` (on Render, try 3).

Never commit real values. Put them only in the host's environment settings.

## Limits of free hosting
- The server sleeps after 15 minutes without traffic and takes about a minute to wake.
- Calls in progress and request limits are kept in memory, so a restart resets them.
- Without your own domain, email may arrive from a Brevo address and land in spam.
- Read [security.md](security.md) before inviting anyone.
