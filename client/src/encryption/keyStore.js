// Saves this device's keys in the browser (IndexedDB), encrypted.
// The encryption key is "non-extractable": scripts can use it but cannot read it.
// This does not protect against malicious code running inside the app.

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('securechat-keys', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('wrappingKeys');
      request.result.createObjectStore('devices');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(store, mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const request = action(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function wrappingKey(userId) {
  let key = await run('wrappingKeys', 'readonly', (s) => s.get(userId));
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await run('wrappingKeys', 'readwrite', (s) => s.put(key, userId));
  }
  return key;
}

const label = (userId, deviceId) => new TextEncoder().encode(`${userId}:${deviceId}`);

export async function saveDevice(userId, deviceId, state) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: label(userId, deviceId) },
    await wrappingKey(userId),
    state,
  );
  await run('devices', 'readwrite', (s) => s.put({ deviceId, iv, data }, userId));
}

export async function loadDevice(userId) {
  const record = await run('devices', 'readonly', (s) => s.get(userId));
  if (!record) return null;
  const state = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: record.iv, additionalData: label(userId, record.deviceId) },
    await wrappingKey(userId),
    record.data,
  );
  return { deviceId: record.deviceId, state: new Uint8Array(state) };
}

export const forgetDevice = (userId) => run('devices', 'readwrite', (s) => s.delete(userId));

// Chat history is encrypted the same way as the device keys.
const chatKey = (userId, peerId) => `chat:${userId}:${peerId}`;

async function openRecord(userId, key, record) {
  const data = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: record.iv, additionalData: new TextEncoder().encode(key) },
    await wrappingKey(userId),
    record.data,
  );
  return JSON.parse(new TextDecoder().decode(data));
}

export async function saveChat(userId, chat) {
  const key = chatKey(userId, chat.peerId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(key) },
    await wrappingKey(userId),
    new TextEncoder().encode(JSON.stringify(chat)),
  );
  await run('devices', 'readwrite', (s) => s.put({ iv, data }, key));
}

export async function loadChat(userId, peerId) {
  const key = chatKey(userId, peerId);
  const record = await run('devices', 'readonly', (s) => s.get(key));
  return record ? openRecord(userId, key, record) : null;
}

export async function listChats(userId) {
  const range = IDBKeyRange.bound(chatKey(userId, ''), chatKey(userId, '\uffff'));
  const keys = await run('devices', 'readonly', (s) => s.getAllKeys(range));
  const chats = await Promise.all(keys.map((key) => loadChat(userId, key.split(':')[2])));
  return chats.filter(Boolean).sort((a, b) => b.updated - a.updated);
}