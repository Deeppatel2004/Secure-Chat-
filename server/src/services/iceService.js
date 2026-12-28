// Asks a STUN/TURN provider for the addresses and passwords that a browser uses
// for a call. The provider's secret key stays on this server.
const LIFETIME = 6 * 60 * 60; // seconds

export function createIceService({ env, fetch = globalThis.fetch }) {
  async function ask(url, options = {}) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`the provider answered ${response.status}`);
    return response.json();
  }

  // Cloudflare makes a new password that stops working after a few hours.
  async function cloudflare() {
    const id = encodeURIComponent(env.CLOUDFLARE_TURN_KEY_ID);
    const data = await ask(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CLOUDFLARE_TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: LIFETIME }),
    });
    return data.iceServers;
  }

  // Metered (Open Relay) returns the list directly.
  const metered = () =>
    ask(`https://${env.METERED_APP_NAME}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(env.METERED_API_KEY)}`);

  async function list() {
    try {
      let servers = [];
      if (env.CLOUDFLARE_TURN_KEY_ID && env.CLOUDFLARE_TURN_API_TOKEN) servers = await cloudflare();
      else if (env.METERED_APP_NAME && env.METERED_API_KEY) servers = await metered();
      return Array.isArray(servers) ? servers : [];
    } catch (error) {
      // Calls on the same network still work without it. Never print the keys.
      console.error('Could not get STUN/TURN servers:', error.name === 'Error' ? error.message : error.name);
      return [];
    }
  }

  return { list };
}