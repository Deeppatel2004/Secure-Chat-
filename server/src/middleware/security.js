// Browsers say which site a request came from. Refuse other sites.
export const checkOrigin = (clientOrigin) => (req, res, next) => {
  const origin = req.get('origin');
  if (origin && origin !== clientOrigin) return res.status(403).json({ error: 'Origin not allowed' });
  next();
};

export const requireAuth = (sessions) => async (req, res, next) => {
  const token = req.cookies.sid;
  const found = await sessions.find(token);
  if (!found) return res.status(401).json({ error: 'Please log in.' });

  // Requests that change something must also carry the CSRF token.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sessions.csrfMatches(token, req.get('x-csrf-token'))) {
    return res.status(403).json({ error: 'Security check failed. Refresh the page.' });
  }

  req.user = found.user;
  req.session = found.session;
  next();
};

export const publicUser = (user) => ({ id: String(user._id), username: user.username, email: user.email });