export function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Express recognises an error handler by its four arguments.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  // CastError: an id in the address was not a real database id.
  if (err.name === 'CastError') return res.status(404).json({ error: 'Not found' });
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  // Log the kind of error only, never request bodies.
  if (status === 500) console.error(err.name, err.message);
  res.status(status).json({ error: status === 500 ? 'Something went wrong' : 'Bad request' });
}