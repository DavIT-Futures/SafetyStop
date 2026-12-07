import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { Characteristic, Device, Subscription } from 'react-native-ble-plx';

import DiveComputer, { LogLevel, RawDive } from '@modules/dive-computer';

import { diag } from '@/diagnostics';

import { getBleManager } from './bleManager';

/** GATT services of Pelagic dive computers (Aqualung, Oceanic, Apeks, Sherwood). */
const PELAGIC_SERVICES = [
  'cb3c4555-d670-4670-bc20-b61dbc851e9a', // i770R, i300C, i200C, Pro Plus X, Geo 4.0 (Atom2 protocol)
  'ca7b0001-f785-4c38-b599-c7c5fbadb034', // i330R, DSX
];

export type DownloadCallbacks = {
  onStatus?: (text: string) => void;
  onProgress?: (fraction: number) => void;
  onDevInfo?: (info: { model: number; firmware: number; serial: number }) => void;
  onDive?: (dive: RawDive) => void;
  onLog?: (level: LogLevel, message: string) => void;
  /** The dive computer shows a PIN. Resolve with what the user typed, or null to abort. */
  requestPin: () => Promise<string | null>;
};

export type DownloadResult = {
  ok: boolean;
  message: string;
  dives: RawDive[];
};

export type DownloadHandle = {
  promise: Promise<DownloadResult>;
  cancel: () => void;
};

const accessCodeKey = (bleName: string) => `accesscode.${bleName}`;

async function findPipes(device: Device): Promise<{ write: Characteristic; notify: Characteristic }> {
  const services = await device.services();
  diag('BLE', `Services: ${services.map((s) => s.uuid).join(', ')}`);
  const service = services.find((s) => PELAGIC_SERVICES.includes(s.uuid.toLowerCase()));
  if (!service) throw new Error('Nie znaleziono usługi Bluetooth komputera nurkowego');

  const chars = await service.characteristics();
  for (const c of chars) {
    diag(
      'BLE',
      `Char ${c.uuid}: write=${c.isWritableWithResponse} writeNoResp=${c.isWritableWithoutResponse} ` +
        `notify=${c.isNotifiable} indicate=${c.isIndicatable} read=${c.isReadable}`,
    );
  }
  const write = chars.find((c) => c.isWritableWithoutResponse || c.isWritableWithResponse);
  const notify = chars.find((c) => c.isNotifiable || c.isIndicatable);
  if (!write || !notify) throw new Error('Brak charakterystyk do zapisu/odczytu');
  diag('BLE', `Using write=${write.uuid} notify=${notify.uuid}`);
  return { write, notify };
}

/**
 * Connects to a dive computer and downloads its dives with libdivecomputer.
 * The app owns the BLE link; the native core runs the protocol.
 */
export function downloadDives(
  deviceId: string,
  bleName: string,
  cb: DownloadCallbacks,
  options: { fingerprint?: string | null; logLevel?: LogLevel } = {},
): DownloadHandle {
  let cancelled = false;
  let session: number | null = null;

  const cancel = () => {
    cancelled = true;
    if (session !== null) DiveComputer.cancel(session);
  };

  const run = async (): Promise<DownloadResult> => {
    const ble = getBleManager();
    const dives: RawDive[] = [];
    const subs: { remove(): void }[] = [];
    let monitor: Subscription | null = null;
    let device: Device | null = null;

    // Every step goes to the crash-proof log file.
    const step = (text: string) => diag('DL', text);
    const guard = <T>(name: string, fn: (e: T) => void) => (e: T) => {
      try {
        fn(e);
      } catch (err) {
        diag('JS-ERROR', `${name}: ${(err as Error).message}\n${(err as Error).stack ?? ''}`);
      }
    };
    let writes = 0;
    let notifications = 0;

    try {
      step(`Start: ${bleName} (${deviceId})`);
      cb.onStatus?.('Łączenie…');
      // Larger MTU: the i330R sends packets of up to 260 bytes. iOS negotiates it itself.
      device = await ble.connectToDevice(deviceId, Platform.OS === 'android' ? { requestMTU: 517 } : undefined);
      step(`Connected, MTU ${device.mtu}`);
      await device.discoverAllServicesAndCharacteristics();
      step('Services discovered');
      const { write, notify } = await findPipes(device);
      if (cancelled) throw new Error('Anulowano');

      const accessCode = await SecureStore.getItemAsync(accessCodeKey(bleName));
      step(`Stored access code: ${accessCode ? 'yes' : 'no'}`);
      const id = DiveComputer.createSession(
        bleName,
        accessCode,
        options.fingerprint ?? null,
        options.logLevel ?? LogLevel.Info,
      );
      session = id;
      step(`Session ${id} created`);

      // Writes must reach the device in order, one at a time.
      let writeChain: Promise<unknown> = Promise.resolve();
      const mine = <T extends { session: number }>(fn: (e: T) => void) => (e: T) => {
        if (e.session === id) fn(e);
      };

      subs.push(
        DiveComputer.addListener('onWrite', mine(guard('onWrite', (e) => {
          if (++writes <= 20) step(`→ write #${writes}: ${e.data}`);
          writeChain = writeChain
            .then(() =>
              write.isWritableWithoutResponse
                ? write.writeWithoutResponse(e.data)
                : write.writeWithResponse(e.data),
            )
            .catch((err: Error) => {
              step(`BLE write failed: ${err.message}`);
              cb.onLog?.(LogLevel.Error, `BLE write: ${err.message}`);
              DiveComputer.cancel(id);
            });
        }))),
        DiveComputer.addListener('onPincodeRequest', mine(guard('onPincodeRequest', () => {
          step('PIN requested');
          cb.onStatus?.('Wpisz PIN z ekranu komputera');
          cb.requestPin().then((pin) => {
            step(pin ? 'PIN entered' : 'PIN cancelled');
            DiveComputer.setPincode(id, pin);
          });
        }))),
        DiveComputer.addListener('onAccessCode', mine(guard('onAccessCode', (e) => {
          step('New access code received');
          SecureStore.setItemAsync(accessCodeKey(bleName), e.accessCode).catch(() => {});
        }))),
        DiveComputer.addListener('onDevInfo', mine(guard('onDevInfo', (e) => {
          step(`Device: model 0x${e.model.toString(16)}, firmware ${e.firmware}, serial ${e.serial}`);
          cb.onDevInfo?.(e);
        }))),
        DiveComputer.addListener('onProgress', mine(guard('onProgress', (e) => {
          if (e.maximum > 0) cb.onProgress?.(e.current / e.maximum);
        }))),
        DiveComputer.addListener('onDive', mine(guard('onDive', (e) => {
          const dive = JSON.parse(e.json) as RawDive;
          dives.push(dive);
          step(`Dive ${dives.length}: ${dive.datetime} ${dive.maxDepth} m`);
          cb.onDive?.(dive);
        }))),
        DiveComputer.addListener('onLog', mine(guard('onLog', (e) => cb.onLog?.(e.level, e.message)))),
      );

      monitor = notify.monitor((error, c) => {
        if (error) {
          step(`BLE notify error: ${error.message} (code ${error.errorCode})`);
          cb.onLog?.(LogLevel.Error, `BLE notify: ${error.message}`);
          DiveComputer.cancel(id);
          return;
        }
        if (c?.value) {
          if (++notifications <= 20) step(`← notify #${notifications}: ${c.value}`);
          DiveComputer.push(id, c.value);
        }
      });
      step('Notifications enabled');

      subs.push(
        device.onDisconnected((error) => {
          step(`Disconnected${error ? `: ${error.message}` : ''}`);
          cb.onLog?.(LogLevel.Warning, 'Komputer się rozłączył');
          DiveComputer.cancel(id);
        }),
      );

      cb.onStatus?.('Zgrywanie…');
      step('Running session');
      const result = await DiveComputer.runSession(id);
      const ok = result.status === 0;
      step(`Session finished: ${result.status} ${result.message}, dives ${dives.length}, writes ${writes}, notifications ${notifications}`);
      return { ok, message: ok ? `Zgrano ${dives.length} nurkowań` : `Błąd: ${result.message}`, dives };
    } catch (err) {
      step(`Failed: ${(err as Error).message}`);
      return { ok: false, message: (err as Error).message, dives };
    } finally {
      session = null;
      monitor?.remove();
      subs.forEach((s) => s.remove());
      if (device) await device.cancelConnection().catch(() => {});
    }
  };

  return { promise: run(), cancel };
}

/** Forget the stored access code, e.g. after the user re-paired the computer. */
export async function forgetDevice(bleName: string): Promise<void> {
  await SecureStore.deleteItemAsync(accessCodeKey(bleName));
}
