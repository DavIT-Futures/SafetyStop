import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

/**
 * Colours of the app. The palette is chosen once at start-up (screens build
 * their styles when they load), so switching it saves the choice and reloads
 * the app.
 */
export type ThemeMode = 'light' | 'dark' | 'system';

const DARK = {
  background: '#06141F',
  surface: '#0E2433',
  surfaceAlt: '#12303F',
  border: '#1C3A4F',
  text: '#E8F4FA',
  muted: '#7FA3B8',
  accent: '#2EC4B6',
  onAccent: '#04211E',
  warning: '#FFB020',
  error: '#FF5A5F',
  info: '#5AA9E6',
  /** Events of the dive itself (ascent alarms, too fast): information, not something to fix. */
  dive: '#B48CFF',
  depth: '#2EC4B6',
  depthFill: 'rgba(46,196,182,0.18)',
  temp: '#FF8C42',
  /** Semi-transparent panels over the map. */
  overlay: 'rgba(14,36,51,0.92)',
};

const LIGHT: typeof DARK = {
  background: '#F3F6F9',
  surface: '#FFFFFF',
  surfaceAlt: '#E6EEF3',
  border: '#D3DEE6',
  text: '#0B1F2C',
  muted: '#5A7184',
  accent: '#0B8F84',
  onAccent: '#FFFFFF',
  warning: '#B86E00',
  error: '#D1343A',
  info: '#2A74B5',
  dive: '#7446D1',
  depth: '#0B8F84',
  depthFill: 'rgba(11,143,132,0.14)',
  temp: '#D9661F',
  overlay: 'rgba(255,255,255,0.94)',
};

const KEY = 'themeMode';

function readMode(): ThemeMode {
  try {
    const v = SecureStore.getItem(KEY);
    return v === 'dark' || v === 'system' ? v : 'light';
  } catch {
    return 'light';
  }
}

export const themeMode: ThemeMode = readMode();
export const scheme: 'light' | 'dark' =
  themeMode === 'system' ? (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light') : themeMode;
export const colors = { ...(scheme === 'dark' ? DARK : LIGHT) };

/** Saves the choice; the caller reloads the app to apply it. */
export function saveThemeMode(mode: ThemeMode): void {
  SecureStore.setItem(KEY, mode);
}

export const radius = { s: 8, m: 12, l: 16 };
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };
