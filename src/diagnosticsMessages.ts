import { tr } from '@/i18n';
/**
 * Turns raw log lines (libdivecomputer, BLE, app) into short, friendly
 * explanations grouped by kind, for the diagnostics screen.
 */

export type Severity = 'info' | 'warning' | 'error';

export type MessageGroup = {
  key: string;
  severity: Severity;
  title: string;
  explanation: string;
  count: number;
  /** One raw example line. */
  example: string;
  firstTime: string | null;
  lastTime: string | null;
};

type Known = {
  pattern: RegExp;
  severity: Severity;
  title: string;
  explanation: string;
};

const KNOWN: Known[] = [
  {
    pattern: /Profiles are not continuous/,
    severity: 'info',
    title: tr('Przerwy między profilami w pamięci'),
    explanation:
      tr('i330R zapisuje każde nurkowanie w osobnym bloku pamięci, a resztę bloku wypełnia pustymi bajtami. Biblioteka to odnotowuje, ale dane są kompletne. Nic nie trzeba robić.'),
  },
  {
    pattern: /Access denied, (no|invalid) access code|Unexpected response code \(13\)/,
    severity: 'info',
    title: tr('Parowanie PIN-em'),
    explanation: tr('Komputer nie znał jeszcze telefonu (albo parowanie wygasło), więc poprosił o PIN. To normalne przy pierwszym połączeniu.'),
  },
  {
    pattern: /Flash read at .* failed, retrying/,
    severity: 'warning',
    title: tr('Ponowiony odczyt pamięci'),
    explanation:
      tr('Chwilowy błąd transmisji Bluetooth. Odczyt został automatycznie powtórzony. Jeśli zgrywanie się skończyło, dane są kompletne. Pomaga trzymanie zegarka blisko telefonu.'),
  },
  {
    pattern: /Skipping uninitialized logbook entry/,
    severity: 'info',
    title: tr('Pusty wpis w logbooku komputera'),
    explanation: tr('Komputer ma niezapisany slot w pamięci logbooka. Pomijany, bez wpływu na dane.'),
  },
  {
    pattern: /same timestamp ignored/,
    severity: 'info',
    title: tr('Powtórzona próbka profilu'),
    explanation: tr('W profilu była podwójna próbka z tym samym czasem. Druga została pominięta.'),
  },
  {
    pattern: /Komputer się rozłączył|Disconnected|disconnected/,
    severity: 'warning',
    title: tr('Komputer się rozłączył'),
    explanation: tr('Połączenie Bluetooth zostało przerwane. Zgraj ponownie, zbliżając zegarek do telefonu. Zapisane już nurkowania zostają.'),
  },
  {
    pattern: /BLE notify error: Operation was cancelled/,
    severity: 'info',
    title: tr('Zamknięcie połączenia'),
    explanation: tr('Aplikacja zakończyła nasłuch po zgraniu danych. To normalne.'),
  },
  {
    pattern: /timeout|Timeout/,
    severity: 'error',
    title: tr('Brak odpowiedzi komputera'),
    explanation: tr('Komputer nie odpowiedział na czas. Sprawdź, czy Bluetooth w zegarku jest włączony, i spróbuj ponownie.'),
  },
  {
    pattern: /BLE write/,
    severity: 'error',
    title: tr('Błąd wysyłania przez Bluetooth'),
    explanation: tr('Telefon nie mógł wysłać polecenia do komputera. Spróbuj ponownie; jeśli się powtarza, wyłącz i włącz Bluetooth w telefonie.'),
  },
  {
    pattern: /^Failed: /,
    severity: 'error',
    title: tr('Zgrywanie nie powiodło się'),
    explanation: tr('Zgrywanie zostało przerwane błędem. Szczegóły są w pełnym logu.'),
  },
  {
    pattern: /cancelled/,
    severity: 'info',
    title: tr('Przerwano'),
    explanation: tr('Zgrywanie zostało przerwane przez użytkownika lub rozłączenie.'),
  },
];

const LINE = /^(\d\d:\d\d:\d\d\.\d{3}) \[([A-Z-]+)\] (.*)$/;

function normalize(message: string): string {
  return message
    .replace(/^[a-z0-9_]+: /, '')
    .replace(/0x[0-9a-f]+/gi, '#')
    .replace(/\b[0-9a-f]{6,}\b/gi, '#')
    .replace(/\d+/g, '#');
}

function classify(message: string, tag: string): Known | null {
  const known = KNOWN.find((k) => k.pattern.test(message));
  if (known) return known;
  if (tag === 'E' || tag === 'JS-ERROR' || tag === 'JS-FATAL' || tag === 'CRASH') {
    return { pattern: /./, severity: 'error', title: tr('Błąd'), explanation: tr('Nieznany błąd. Udostępnij log, żeby go przeanalizować.') };
  }
  if (tag === 'W') {
    return { pattern: /./, severity: 'warning', title: tr('Ostrzeżenie'), explanation: tr('Komunikat biblioteki libdivecomputer.') };
  }
  return null;
}

/** Groups warning/error lines of a log file. Info lines are ignored unless known. */
export function summarizeLog(log: string): MessageGroup[] {
  const groups = new Map<string, MessageGroup>();
  for (const line of log.split('\n')) {
    const m = LINE.exec(line);
    if (!m) continue;
    const [, time, tag, message] = m;
    if (tag !== 'W' && tag !== 'E' && !tag.startsWith('JS-') && tag !== 'CRASH' && tag !== 'DL') continue;
    const known = classify(message, tag);
    if (!known) continue;
    const key = known.pattern.source === '.' ? `${known.title}:${normalize(message)}` : known.title;
    const group = groups.get(key);
    if (group) {
      group.count++;
      group.lastTime = time;
    } else {
      groups.set(key, {
        key,
        severity: known.severity,
        title: known.title,
        explanation: known.explanation,
        count: 1,
        example: message,
        firstTime: time,
        lastTime: time,
      });
    }
  }
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return [...groups.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.count - a.count);
}

/** Friendly form of one live warning (shown during a download). */
export function describe(message: string, level: 'warning' | 'error'): { severity: Severity; title: string } {
  const known = KNOWN.find((k) => k.pattern.test(message));
  return known ? { severity: known.severity, title: known.title } : { severity: level, title: message };
}
