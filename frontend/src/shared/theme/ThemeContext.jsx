// Tema escuro, claro ou o do sistema: guarda a escolha no aparelho e aplica em <html data-theme>.
// Usado por:
//   - app/Providers.jsx
//   - pages/settings/Settings.jsx

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const KEY = 'theme';
const CHOICES = ['dark', 'light', 'system'];
const ThemeCtx = createContext({ choice: 'system', setChoice: () => {} });

export const useTheme = () => useContext(ThemeCtx);

function readChoice() {
  const saved = localStorage.getItem(KEY);
  return CHOICES.includes(saved) ? saved : 'system';
}

function applyTheme(choice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#151311' : '#F4F0EA');
}

export function ThemeProvider({ children }) {
  const [choice, setChoiceState] = useState(readChoice);

  useEffect(() => {
    applyTheme(choice);
    if (choice !== 'system' || !window.matchMedia) return undefined;
    // "Sistema" acompanha o celular quando ele troca de tema sozinho (ex.: à noite).
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, [choice]);

  const setChoice = useCallback((next) => {
    localStorage.setItem(KEY, next);
    setChoiceState(next);
  }, []);

  return <ThemeCtx.Provider value={{ choice, setChoice }}>{children}</ThemeCtx.Provider>;
}
