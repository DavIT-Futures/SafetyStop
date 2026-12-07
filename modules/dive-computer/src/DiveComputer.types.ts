type WithSession<T = object> = T & { session: number };

export type DiveComputerModuleEvents = {
  /** Bytes (base64) the core wants written to the BLE write characteristic. */
  onWrite: (event: WithSession<{ data: string }>) => void;
  /** The dive computer shows a PIN; answer with setPincode(). */
  onPincodeRequest: (event: WithSession) => void;
  /** New access code to store for this device (skips the PIN next time). */
  onAccessCode: (event: WithSession<{ accessCode: string }>) => void;
  onDevInfo: (event: WithSession<{ model: number; firmware: number; serial: number }>) => void;
  onProgress: (event: WithSession<{ current: number; maximum: number }>) => void;
  /** One dive as JSON (see RawDive). Newest dive first. */
  onDive: (event: WithSession<{ json: string }>) => void;
  onLog: (event: WithSession<{ level: LogLevel; message: string }>) => void;
};

export enum LogLevel {
  Error = 1,
  Warning = 2,
  Info = 3,
  Debug = 4,
}

export type RunResult = {
  /** 0 = success, negative = libdivecomputer error. */
  status: number;
  message: string;
};

export type RawSample = {
  /** Seconds since dive start. */
  t: number;
  depth?: number;
  temp?: number;
  ndl?: number;
  deco?: { type: 'ndl' | 'safetystop' | 'decostop' | 'deepstop' | 'unknown'; time: number; depth: number; tts: number };
  gasmix?: number;
  ppo2?: number;
  cns?: number;
  rbt?: number;
  bearing?: number;
  /** Tank pressure in bar, keyed pressure0, pressure1, ... */
  [pressure: `pressure${number}`]: number | undefined;
};

export type RawEvent = {
  t: number;
  /** e.g. "ascent" (ascent rate warning), "safetystop", "decostop", "violation". */
  type: string;
  code: number;
  flags: number;
  value: number;
};

/** A dive as produced by the native core (libdivecomputer fields). */
export type RawDive = {
  fingerprint: string;
  /** Local time of the dive computer, ISO without zone. */
  datetime?: string;
  utcOffsetSec?: number;
  durationSec?: number;
  maxDepth?: number;
  avgDepth?: number;
  tempSurface?: number;
  tempMin?: number;
  tempMax?: number;
  atmospheric?: number;
  water?: 'salt' | 'fresh';
  waterDensity?: number;
  diveMode?: 'freedive' | 'gauge' | 'oc' | 'ccr' | 'scr' | 'unknown';
  decoModel?: { type: string; conservatism: number; gfLow?: number; gfHigh?: number };
  gasmixes: { o2: number; he: number }[];
  tanks: { gasmix?: number; volume: number; workPressure: number; beginPressure: number; endPressure: number }[];
  samples: RawSample[];
  events: RawEvent[];
};
