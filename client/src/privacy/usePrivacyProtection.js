import { useEffect, useState } from 'react';
import { watchFocus } from './focusProtection.js';
import { setCovered, watchVisibility } from './visibilityProtection.js';

// Covers the screen when the app becomes inactive. It stays covered until the
// person chooses to show it again.
export function usePrivacyProtection(enabled) {
  const [hidden, setHidden] = useState(false);
  const covered = enabled && hidden;

  useEffect(() => {
    if (!enabled) return;
    const hide = () => setHidden(true);
    const stopVisibility = watchVisibility(hide);
    const stopFocus = watchFocus(hide);
    return () => {
      stopVisibility();
      stopFocus();
    };
  }, [enabled]);

  useEffect(() => {
    setCovered(covered);
    return () => setCovered(false);
  }, [covered]);

  return { covered, reveal: () => setHidden(false) };
}