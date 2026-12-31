import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import en from './en.json';
import hi from './hi.json';
import ta from './ta.json';

export type SupportedLang = 'en' | 'ta' | 'hi';
export const LANG_STORAGE_KEY = 'hrm_lang';

const DICTIONARIES: Record<SupportedLang, Record<string, unknown>> = {
  en,
  ta,
  hi,
};

interface I18nContextValue {
  lang: SupportedLang;
  setLang: (lang: SupportedLang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function getNested(obj: Record<string, unknown>, path: string): string | null {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const p of parts) {
    if (typeof cur !== 'object' || cur === null || !(p in cur)) {
      return null;
    }
    cur = (cur as Record<string, unknown>)[p];
  }
  return typeof cur === 'string' ? cur : null;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<SupportedLang>(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'ta' || saved === 'hi' ? saved : 'en';
  });

  const setLang = (next: SupportedLang) => {
    localStorage.setItem(LANG_STORAGE_KEY, next);
    setLangState(next);
  };

  const t = (key: string): string => {
    return (
      getNested(DICTIONARIES[lang], key) ??
      getNested(DICTIONARIES.en, key) ??
      key
    );
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
