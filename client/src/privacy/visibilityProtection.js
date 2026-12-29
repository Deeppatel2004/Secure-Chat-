// Is the chat really in front of the person? Used so that messages are not marked
// as read while they are hidden.
let covered = false;

export const canSee = () => document.visibilityState === 'visible' && !covered;

export function setCovered(value) {
  if (covered === value) return;
  covered = value;
  window.dispatchEvent(new Event('privacychange'));
}

// Runs `task` whenever the chat may have come into view.
export function onViewChange(task) {
  document.addEventListener('visibilitychange', task);
  window.addEventListener('privacychange', task);
  return () => {
    document.removeEventListener('visibilitychange', task);
    window.removeEventListener('privacychange', task);
  };
}

// Tab switched or window minimized.
export function watchVisibility(onHidden) {
  const check = () => document.visibilityState === 'hidden' && onHidden();
  check();
  document.addEventListener('visibilitychange', check);
  return () => document.removeEventListener('visibilitychange', check);
}