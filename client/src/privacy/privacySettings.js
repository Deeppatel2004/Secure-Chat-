// Privacy choices for this browser. They are not secrets and stay on this computer.
const KEY = 'securechat.privacy';
const defaults = { hideWhenInactive: true };

export function loadPrivacy() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return { ...defaults };
  }
}

export function savePrivacy(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    throw new Error('This browser would not save the setting.');
  }
}