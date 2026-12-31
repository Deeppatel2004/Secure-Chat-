# API

Base path: `/api/v1`. JSON unless stated. All routes except health and `/auth/*`
need a login cookie. Requests that change data also need the `X-CSRF-Token` header.

| Area | Routes |
|---|---|
| Health | GET /health |
| Login | POST /auth/register, verify-email, login, logout, forgot-password, reset-password |
| Account | GET /users/me; GET, DELETE /sessions; DELETE /sessions/:id |
| Profile | GET /profile; POST /profile/picture, /profile/password; GET /profile/pictures/:username |
| Devices | GET, POST /devices; POST /devices/:deviceId/key-packages; DELETE /devices/:deviceId |
| Chat | POST /chat/lookup, claim, messages, presence, read; GET /chat/devices/:deviceId/messages; POST /chat/devices/:deviceId/ack |
| Privacy | GET, POST /users/me/privacy |
| Groups | GET, POST /groups; GET /groups/:id; POST /groups/:id/members, admins, details, permissions, leave, claim, messages; DELETE /groups/:id/members/:userId |
| Files (raw bytes) | POST /files/to/:username, /files/group/:id; GET, DELETE /files/:id |
| Safety | GET, POST /blocks; DELETE /blocks/:username; POST /reports |
| Calls | GET /calls, /calls/ice; POST /calls/seen |

## Live events (Socket.IO)
- To the server: `typing`, `call:start`, `call:accept`, `call:signal`, `call:end`
- To the browser: `inbox`, `calls`, `typing`, `call:incoming`, `call:accepted`, `call:signal`, `call:ended`
