import { NativeModule, requireNativeModule } from 'expo';

import { DiveComputerModuleEvents, LogLevel, RunResult } from './DiveComputer.types';

declare class DiveComputerModule extends NativeModule<DiveComputerModuleEvents> {
  /** Model name ("Aqualung i330R") for a BLE advertised name, or null if unsupported. */
  identify(bleName: string): string | null;
  /** Prepare a download. Throws for unsupported devices. Returns a session id. */
  createSession(bleName: string, accessCode: string | null, fingerprint: string | null, logLevel: LogLevel | null): number;
  /** Run the download on a background thread; resolves when it ends. */
  runSession(session: number): Promise<RunResult>;
  /** Feed one BLE notification (base64). */
  push(session: number, base64: string): void;
  /** Answer onPincodeRequest; null aborts. */
  setPincode(session: number, pincode: string | null): void;
  cancel(session: number): void;
  /** Opens the crash-proof log file; returns the previous run's log and (Android 11+) why it ended. */
  startDiagnostics(): { previousLog: string | null; lastExit: string | null } | null;
  /** Appends one timestamped line to the log file (synchronous, survives crashes). */
  appendLog(tag: string, message: string): void;
  /** Current run's log file contents (tail). */
  readLog(): string | null;
}

export default requireNativeModule<DiveComputerModule>('DiveComputer');
