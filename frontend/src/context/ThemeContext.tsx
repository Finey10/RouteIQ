import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'auto' | 'day' | 'night';
export type ResolvedTheme = 'day' | 'night';

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  toggleDayNight: () => void;
}

const STORAGE_KEY = 'routeiq_theme_mode';

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function getAutoThemeByTime(): ResolvedTheme {
  const hour = new Date().getHours();
  return hour >= 6 && hour < 18 ? 'day' : 'night';
}

function readStoredMode(): ThemeMode {
  if (typeof window === 'undefined') return 'auto';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'day' || stored === 'night' || stored === 'auto') {
    return stored;
  }
  return 'auto';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);
  const [autoResolved, setAutoResolved] = useState<ResolvedTheme>(getAutoThemeByTime);

  useEffect(() => {
    if (mode !== 'auto') return;
    setAutoResolved(getAutoThemeByTime());
    const timer = window.setInterval(() => {
      setAutoResolved(getAutoThemeByTime());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [mode]);

  const resolvedTheme: ResolvedTheme = mode === 'auto' ? autoResolved : mode;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'night') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme === 'night' ? '#0a0f1e' : '#f4f6fb');
    }
  }, [resolvedTheme]);

  const setMode = (nextMode: ThemeMode) => {
    setModeState(nextMode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, nextMode);
    }
  };

  const toggleDayNight = () => {
    setMode(resolvedTheme === 'night' ? 'day' : 'night');
  };

  const value = useMemo(
    () => ({ mode, resolvedTheme, setMode, toggleDayNight }),
    [mode, resolvedTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
