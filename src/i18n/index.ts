import * as SecureStore from 'expo-secure-store';

import en from './en.json';

/**
 * Language of the app. Texts are written in Polish in the code and wrapped in
 * tr(); en.json maps each Polish text to English. The language is chosen once
 * at start-up (like the colours), so switching it saves the choice and reloads
 * the app.
 */
export type Lang = 'pl' | 'en';

const KEY = 'lang';
const EN = en as Record<string, string>;

function phoneLang(): Lang {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    return locale.toLowerCase().startsWith('pl') ? 'pl' : 'en';
  } catch {
    return 'pl';
  }
}

function readLang(): Lang {
  try {
    const v = SecureStore.getItem(KEY);
    if (v === 'pl' || v === 'en') return v;
  } catch {
    // fall through to the phone's language
  }
  return phoneLang();
}

export const lang: Lang = readLang();

/** Translates a Polish text; {name} placeholders are filled from vars. */
export function tr(pl: string, vars?: Record<string, string | number | null | undefined>): string {
  const s = lang === 'en' ? (EN[pl] ?? pl) : pl;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? '') : m));
}

/** Polish has three plural forms; English uses the first and the last. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (lang === 'en') return n === 1 ? tr(one) : tr(many);
  if (n === 1) return one;
  const d = n % 10;
  const dd = n % 100;
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

/** Saves the choice; the caller reloads the app to apply it. */
export function saveLang(value: Lang): void {
  SecureStore.setItem(KEY, value);
}
