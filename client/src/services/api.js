// Kept in memory only. The session cookie itself is invisible to page scripts.
let csrfToken = '';

async function call(method, path, body, contentType = 'application/json') {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers: { 'Content-Type': contentType, 'X-CSRF-Token': csrfToken },
      body,
    });
  } catch {
    throw new Error('Cannot reach the server. Is it running?');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || 'Cannot reach the server. Is it running?');
    error.status = response.status;
    throw error;
  }
  return response;
}

async function request(method, path, body) {
  const response = await call(method, path, body && JSON.stringify(body));
  const data = await response.json().catch(() => ({}));
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

export const get = (path) => request('GET', path);
export const post = (path, body) => request('POST', path, body);
export const del = (path) => request('DELETE', path);

// Raw bytes, used for encrypted files.
export const upload = async (path, bytes) => (await call('POST', path, bytes, 'application/octet-stream')).json();
export const download = async (path) => (await call('GET', path)).arrayBuffer();