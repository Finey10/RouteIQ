import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  LANGUAGE_OPTIONS,
  TRANSLATIONS,
  type LanguageCode,
  type TranslationDict,
} from '../i18n/translations';
import { voiceAlerts } from '../utils/voice';

const STORAGE_KEY = 'routeiq_language';

function getInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en';
  const stored = window.localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
  if (stored && stored in TRANSLATIONS) {
    return stored;
  }
  return 'en';
}

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: TranslationDict;
  speechLang: string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(getInitialLanguage);

  const speechLang = useMemo(() => {
    return LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.speechLang || 'en-IN';
  }, [language]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, language);
      document.documentElement.lang = language;
    }
    voiceAlerts.setLanguage(speechLang);
  }, [language, speechLang]);

  const setLanguage = useCallback((next: LanguageCode) => {
    if (next in TRANSLATIONS) {
      setLanguageState(next);
    }
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      t: TRANSLATIONS[language],
      speechLang,
    }),
    [language, setLanguage, speechLang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
