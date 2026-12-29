// Privacy choices for this browser. They are not secrets and stay on this computer.
const KEY = 'securechat.privacy';
const defaults = { privacyMode: false, hideWhenInactive: true, blurImages: false, hidePreviews: false };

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

// Privacy mode turns every protection on, without forgetting your own choices.
export function inEffect(settings) {
  if (!settings.privacyMode) return settings;
  return { ...settings, hideWhenInactive: true, blurImages: true, hidePreviews: true };
}