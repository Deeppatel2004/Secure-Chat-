import { del, download, upload } from '../services/api.js';
import { fromBase64, toBase64 } from './device.js';

export const MAX_FILE_SIZE = 5 * 1024 * 1024;

// Only these are shown inside the chat. SVG is left out because it can contain scripts.
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

// Every file gets its own random key. The key travels inside the encrypted message,
// so the server stores the file but cannot open it.
// "path" says where to upload. Group chats pass their own.
export async function encryptAndUpload(username, file, once = false, path = `/files/to/${username}${once ? '?once=1' : ''}`) {
  if (file.size === 0) throw new Error('That file is empty.');
  if (file.size > MAX_FILE_SIZE) throw new Error('Files can be 5 MB at most.');

  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await file.arrayBuffer());
  const { id } = await upload(path, sealed);

  return {
    id,
    key: toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', key))),
    iv: toBase64(iv),
    name: file.name.slice(-200),
    mime: file.type.slice(0, 100),
    size: file.size,
    once,
  };
}

// Downloads and unlocks a file. AES-GCM also fails if the file was changed.
export async function openFile(meta) {
  const sealed = await download(`/files/${meta.id}`);
  const key = await crypto.subtle.importKey('raw', fromBase64(meta.key), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(meta.iv) }, key, sealed);
  // Never trust the sender's type: anything that is not a listed image is just bytes.
  const type = IMAGE_TYPES.includes(meta.mime) ? meta.mime : 'application/octet-stream';
  return new Blob([plain], { type });
}

export const removeFile = (id) => del(`/files/${id}`);

// The sender chooses these values, so check them before using them.
export function readFileInfo(file) {
  const ok =
    file &&
    /^[a-f0-9]{1,24}$/.test(file.id) &&
    [file.key, file.iv, file.name, file.mime].every((v) => typeof v === 'string') &&
    Number.isFinite(file.size);
  if (!ok) return null;
  // Removes path characters and invisible characters that can disguise a file type.
  const name = file.name.replace(/[\\/\p{Cc}\p{Cf}]/gu, '_').slice(-200) || 'file';
  const once = file.once === true && IMAGE_TYPES.includes(file.mime);
  return { id: file.id, key: file.key, iv: file.iv, mime: file.mime, size: file.size, name, once };
}