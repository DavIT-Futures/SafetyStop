import type { RawDive } from '@modules/dive-computer';

/**
 * Reads a dive as the native core sends it (and as it is stored in the
 * logbook). The core writes null for numbers a parser could not compute
 * (NaN, infinity); the app treats a missing value as undefined, so nulls are
 * dropped here instead of reaching `.toFixed()` and friends.
 */
export function parseRawDive(json: string): RawDive {
  const dive = JSON.parse(json, (_key, value: unknown) => (value === null ? undefined : value)) as Partial<RawDive>;
  return {
    ...dive,
    fingerprint: String(dive.fingerprint ?? ''),
    gasmixes: (dive.gasmixes ?? []).filter((g) => g && typeof g === 'object'),
    tanks: (dive.tanks ?? []).filter((t) => t && typeof t === 'object'),
    samples: (dive.samples ?? []).filter((s) => s && typeof s.t === 'number'),
    events: (dive.events ?? []).filter((e) => e && typeof e === 'object'),
  };
}
