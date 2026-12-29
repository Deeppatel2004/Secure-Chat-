import { createContext, useContext, useState } from 'react';
import PrivacyOverlay from './PrivacyOverlay.jsx';
import { loadPrivacy, savePrivacy } from './privacySettings.js';
import { usePrivacyProtection } from './usePrivacyProtection.js';

const PrivacyContext = createContext(null);
export const usePrivacy = () => useContext(PrivacyContext);

export default function PrivacyProvider({ children }) {
  const [settings, setSettings] = useState(loadPrivacy);
  const { covered, reveal } = usePrivacyProtection(settings.hideWhenInactive);

  function change(changes) {
    const next = { ...settings, ...changes };
    savePrivacy(next);
    setSettings(next);
  }

  return (
    <PrivacyContext.Provider value={{ settings, change }}>
      {children}
      {covered && <PrivacyOverlay onShow={reveal} />}
    </PrivacyContext.Provider>
  );
}