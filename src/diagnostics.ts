import DiveComputer from '@modules/dive-computer';

type ErrorHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsType = { getGlobalHandler(): ErrorHandler; setGlobalHandler(handler: ErrorHandler): void };

export type PreviousRun = {
  log: string | null;
  /** Android 11+: why the previous run ended, e.g. "crash (native)". */
  lastExit: string | null;
  /** True if the previous run looks like it crashed. */
  crashed: boolean;
};

let previousRun: PreviousRun = { log: null, lastExit: null, crashed: false };
let started = false;

/** Writes one line to the crash-proof log file. */
export function diag(tag: string, message: string): void {
  try {
    DiveComputer.appendLog(tag, message);
  } catch {
    // Logging must never break the app.
  }
}

/** Call once at startup, before anything else. */
export function startDiagnostics(): void {
  if (started) return;
  started = true;

  try {
    const result = DiveComputer.startDiagnostics();
    const log = result?.previousLog ?? null;
    const lastExit = result?.lastExit ?? null;
    const crashed =
      /crash|ANR/i.test(lastExit ?? '') || /\*\*\* FATAL|\[CRASH\]|\[JS-FATAL\]/.test(log ?? '');
    previousRun = { log, lastExit, crashed };
    if (lastExit) diag('APP', `Previous run ended: ${lastExit}`);
  } catch (e) {
    console.warn('Diagnostics unavailable', e);
  }

  const errorUtils = (globalThis as unknown as { ErrorUtils?: ErrorUtilsType }).ErrorUtils;
  if (errorUtils) {
    const previous = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error, isFatal) => {
      const e = error as { message?: string; stack?: string } | undefined;
      diag(isFatal ? 'JS-FATAL' : 'JS-ERROR', `${e?.message ?? String(error)}\n${e?.stack ?? ''}`);
      previous(error, isFatal);
    });
  }
}

export function getPreviousRun(): PreviousRun {
  return previousRun;
}

export function readCurrentLog(): string {
  try {
    return DiveComputer.readLog() ?? '';
  } catch {
    return '';
  }
}
