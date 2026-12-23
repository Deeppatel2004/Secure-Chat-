# Architecture
Browser <-> Node.js server <-> MongoDB and file storage.
Calls go browser to browser, or through a TURN relay server.

- The server stores message content only in encrypted form. It can see who talks to whom, and when.
- Private keys stay in the browser.
- The server delivers the app's code, so a hacked server could deliver altered code.