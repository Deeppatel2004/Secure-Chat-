// "Hide my IP address in calls". Saved in this browser only.
const KEY = 'securechat.hideIp';

export function hideIp() {
  try {
    return localStorage.getItem(KEY) === 'yes';
  } catch {
    return false;
  }
}

export function setHideIp(value) {
  try {
    localStorage.setItem(KEY, value ? 'yes' : 'no');
  } catch {
    throw new Error('This browser would not save the setting.');
  }
}