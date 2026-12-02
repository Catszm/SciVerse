import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemeStyle = 'tech' | 'realistic';
export type ThemeMode = 'light' | 'dark' | 'system';

type ThemeContextValue = {
  style: ThemeStyle;
  mode: ThemeMode;
  resolvedMode: 'light' | 'dark';
  setStyle: (style: ThemeStyle) => void;
  setMode: (mode: ThemeMode) => void;
};

const STORAGE_KEY = 'sciverse.theme.v1';
const ThemeContext = createContext<ThemeContextValue | null>(null);

function readSavedTheme(): { style: ThemeStyle; mode: ThemeMode } {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    return {
      style: 'tech',
      mode: value.mode === 'dark' || value.mode === 'system' ? value.mode : 'light',
    };
  } catch {
    return { style: 'tech', mode: 'light' };
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(readSavedTheme);
  const style: ThemeStyle = 'tech';
  const setStyle = (_style: ThemeStyle) => {};
  const [mode, setMode] = useState<ThemeMode>(initial.mode);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const resolvedMode = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.style = style;
    document.documentElement.dataset.mode = resolvedMode;
    document.documentElement.style.colorScheme = resolvedMode;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ style, mode }));
  }, [style, mode, resolvedMode]);

  const value = useMemo(() => ({ style, mode, resolvedMode, setStyle, setMode }), [style, mode, resolvedMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme 必须在 ThemeProvider 内使用');
  return context;
}
