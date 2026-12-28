import { locked } from './device.js';
import { listChats, loadChat, saveChat } from './keyStore.js';

// "readSent" was set by private chats before unread counts existed.
const isUnread = (m) => !m.mine && !m.system && !m.seen && !m.readSent;

export const unreadCount = (chat) => chat.messages.filter(isUnread).length;

export async function totalUnread(userId) {
  return (await listChats(userId)).reduce((total, chat) => total + unreadCount(chat), 0);
}

export async function markSeen(userId, peerId) {
  const dirty = await locked(userId, async () => {
    const chat = await loadChat(userId, peerId);
    const unread = chat?.messages.filter(isUnread) ?? [];
    if (unread.length === 0) return false;
    for (const message of unread) message.seen = true;
    await saveChat(userId, chat);
    return true;
  });
  if (dirty) window.dispatchEvent(new Event('chats-changed'));
}