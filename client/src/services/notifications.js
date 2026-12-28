// Browser notifications, saved per browser. They never contain names or message text,
// because other people may see your screen. They only work while the app is open.
const KEY = 'notify-new-messages';

export const supported = () => 'Notification' in window;

export function enabled() {
  try {
    return supported() && Notification.permission === 'granted' && localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export async function setEnabled(on) {
  if (on && (await Notification.requestPermission()) !== 'granted') {
    throw new Error('Your browser blocked notifications. Allow them in the site settings.');
  }
  localStorage.setItem(KEY, on ? 'on' : 'off');
}

export function notifyNewMessage() {
  // Only when you are looking somewhere else.
  if (!enabled() || (document.visibilityState === 'visible' && document.hasFocus())) return;
  try {
    new Notification('SecureChat', { body: 'You have a new message.', tag: 'new-message' });
  } catch {
    // Some phone browsers do not allow this.
  }
}