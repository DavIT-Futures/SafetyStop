import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { Characteristic, Device as BleDevice, Subscription } from 'react-native-ble-plx';

import DiveComputer, { LogLevel, RawDive } from '@modules/dive-computer';

import { insertDive, setDiveGps, setMeta, updateDevice, upsertDevice, backupNow } from '@/db/database';
import { diag } from '@/diagnostics';
import { parseRawDive } from '@/dive/raw';
import { applySavedPositions } from '@/import/apply';
import { getPosition } from '@/location';

import { getBleManager } from './bleManager';

import { tr } from '@/i18n';

/**
 * Known data services of BLE dive computers (lowercase). Others are found by
 * looking for a vendor service with a writable and a notifying characteristic.
 */
const KNOWN_SERVICES: Record<string, string> = {
  'cb3c4555-d670-4670-bc20-b61dbc851e9a': 'Pelagic (Atom2)', // i770R, i300C, i200C, Pro Plus X, Geo 4.0
  'ca7b0001-f785-4c38-b599-c7c5fbadb034': 'Pelagic (i330R)', // i330R, DSX
  'fe25c237-0ece-443c-b0aa-e02033e7029d': 'Shearwater',
  '98ae7120-e62e-11e3-badd-0002a5d5c51b': 'Suunto',
  'fdcdeaaa-295d-470e-bf15-04217b7aa0a0': 'Scubapro',
  '544e326b-5b72-c6b0-1c46-41c1bc448118': 'Mares',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART',
};

/** Firmware-update and similar services: never write to them. */
const BLOCKED_SERVICES = [
  '0000fe59-0000-1000-8000-00805f9b34fb', // Nordic Secure DFU
  '00001530-1212-efde-1523-785feabcd123', // Nordic legacy DFU
  'f000ffc0-0451-4000-b000-000000000000', // TI OAD
  '8d53dc1d-1db7-4cd3-868b-8a527460aa84', // mcumgr / SMP
  '1d14d6ee-fd63-4fa1-bfa4-8f47b42119f0', // Silicon Labs OTA
];

/** Bluetooth SIG standard services (GAP, GATT, device info, battery, ...). */
const isStandard = (uuid: string) => /^0000(18|2a)[0-9a-f]{2}-0000-1000-8000-00805f9b34fb$/.test(uuid);

export type DownloadCallbacks = {
  onStatus?: (text: string) => void;
  /** 0..1, throttled to whole percents. */
  onProgress?: (fraction: number) => void;
  /** A dive arrived: total received so far and how many of them were new. */
  onDive?: (received: number, added: number, dive: RawDive) => void;
  /** Warnings and errors that still matter after filtering out normal behaviour. */
  onWarning?: (level: 'warning' | 'error', message: string) => void;
  /** The dive computer shows a PIN. Resolve with what the user typed, or null to abort. */
  requestPin: () => Promise<string | null>;
};

export type DownloadOptions = {
  /** Ignore the stored fingerprint and download every dive again. */
  fullResync?: boolean;
  /** Write every Bluetooth packet to the log (large). */
  verbose?: boolean;
};

export type SyncReport = {
  at: string;
  bleName: string;
  model: string;
  ok: boolean;
  message: string;
  received: number;
  added: number;
  warnings: number;
  errors: number;
  durationSec: number;
  incremental: boolean;
  /** Dives saved in this download (older reports don't have it). */
  newIds?: number[];
};

export type DownloadHandle = {
  promise: Promise<SyncReport>;
  cancel: () => void;
};

const accessCodeKey = (bleName: string) => `accesscode.${bleName}`;

async function findPipes(device: BleDevice): Promise<{ write: Characteristic; notify: Characteristic }> {
  const services = await device.services();
  diag('BLE', `Services: ${services.map((s) => s.uuid).join(', ')}`);

  const candidates = services
    .map((s) => ({ service: s, uuid: s.uuid.toLowerCase() }))
    .filter((s) => !BLOCKED_SERVICES.includes(s.uuid) && !isStandard(s.uuid))
    // Known dive-computer services first, then the rest in GATT order.
    .sort((a, b) => Number(!(b.uuid in KNOWN_SERVICES)) - Number(!(a.uuid in KNOWN_SERVICES)));

  for (const { service, uuid } of candidates) {
    const chars = await service.characteristics();
    const write = chars.find((c) => c.isWritableWithoutResponse || c.isWritableWithResponse);
    const notify = chars.find((c) => c.isNotifiable || c.isIndicatable);
    if (write && notify) {
      diag('BLE', `Using ${KNOWN_SERVICES[uuid] ?? 'service'} ${uuid}: write=${write.uuid} notify=${notify.uuid}`);
      return { write, notify };
    }
  }
  throw new Error(tr('Nie znaleziono usługi Bluetooth komputera nurkowego'));
}

/**
 * Connects to a dive computer, downloads new dives with libdivecomputer and
 * saves them in the logbook. The app owns the BLE link; the native core runs
 * the protocol.
 */
export function downloadDives(
  bleDeviceId: string,
  bleName: string,
  model: string,
  cb: DownloadCallbacks,
  options: DownloadOptions = {},
): DownloadHandle {
  let cancelled = false;
  let session: number | null = null;

  const cancel = () => {
    cancelled = true;
    if (session !== null) DiveComputer.cancel(session);
  };

  const run = async (): Promise<SyncReport> => {
    const started = Date.now();
    const ble = getBleManager();
    const subs: { remove(): void }[] = [];
    let monitor: Subscription | null = null;
    let device: BleDevice | null = null;
    let finished = false;

    let received = 0;
    let added = 0;
    let warnings = 0;
    let errors = 0;
    let newestFingerprint: string | null = null;
    let lastPercent = -1;
    let saveChain: Promise<unknown> = Promise.resolve();
    const newDives: { id: number; datetime: string | undefined }[] = [];
    // Phone position at download time: dives from the last hours were made
    // nearby (most people download on the boat or at the hotel).
    const phonePosition = getPosition().catch(() => null);

    const step = (text: string) => diag('DL', text);
    const guard = <T>(name: string, fn: (e: T) => void) => (e: T) => {
      try {
        fn(e);
      } catch (err) {
        diag('JS-ERROR', `${name}: ${(err as Error).message}\n${(err as Error).stack ?? ''}`);
      }
    };

    if (options.fullResync) await backupNow('before-resync');
    const record = await upsertDevice(bleName, model);
    const fingerprint = options.fullResync ? null : record.fingerprint;

    const report = (ok: boolean, message: string): SyncReport => ({
      at: new Date().toISOString(),
      bleName,
      model,
      ok,
      message,
      received,
      added,
      warnings,
      errors,
      durationSec: Math.round((Date.now() - started) / 1000),
      incremental: !!fingerprint,
      newIds: newDives.map((d) => d.id),
    });

    try {
      step(`Start: ${model} ${bleName} (${bleDeviceId}), ${fingerprint ? 'only new dives' : 'all dives'}`);
      cb.onStatus?.(tr('Łączenie…'));
      // Larger MTU: the i330R sends packets of up to 260 bytes. iOS negotiates it itself.
      device = await ble.connectToDevice(bleDeviceId, Platform.OS === 'android' ? { requestMTU: 517 } : undefined);
      step(`Connected, MTU ${device.mtu}`);
      await device.discoverAllServicesAndCharacteristics();
      const { write, notify } = await findPipes(device);
      if (cancelled) throw new Error(tr('Anulowano'));

      const accessCode = await SecureStore.getItemAsync(accessCodeKey(bleName));
      step(`Stored access code: ${accessCode ? 'yes' : 'no'}`);
      const id = DiveComputer.createSession(bleName, accessCode, fingerprint, options.verbose ? LogLevel.Info : LogLevel.Warning);
      session = id;

      // Writes must reach the device in order, one at a time.
      let writeChain: Promise<unknown> = Promise.resolve();
      const mine = <T extends { session: number }>(fn: (e: T) => void) => (e: T) => {
        if (e.session === id) fn(e);
      };

      subs.push(
        DiveComputer.addListener('onWrite', mine(guard('onWrite', (e) => {
          writeChain = writeChain
            .then(() => (write.isWritableWithoutResponse ? write.writeWithoutResponse(e.data) : write.writeWithResponse(e.data)))
            .catch((err: Error) => {
              step(`BLE write failed: ${err.message}`);
              errors++;
              cb.onWarning?.('error', `BLE write: ${err.message}`);
              DiveComputer.cancel(id);
            });
        }))),
        DiveComputer.addListener('onPincodeRequest', mine(guard('onPincodeRequest', () => {
          step('PIN requested');
          cb.onStatus?.(tr('Wpisz PIN z ekranu komputera'));
          cb.requestPin().then((pin) => {
            step(pin ? 'PIN entered' : 'PIN cancelled');
            if (pin) cb.onStatus?.(tr('Zgrywanie…'));
            DiveComputer.setPincode(id, pin);
          });
        }))),
        DiveComputer.addListener('onAccessCode', mine(guard('onAccessCode', (e) => {
          step('New access code received');
          SecureStore.setItemAsync(accessCodeKey(bleName), e.accessCode).catch(() => {});
        }))),
        DiveComputer.addListener('onDevInfo', mine(guard('onDevInfo', (e) => {
          step(`Device: model 0x${e.model.toString(16)}, firmware ${e.firmware}, serial ${e.serial}`);
          updateDevice(record.id, { serial: e.serial, firmware: e.firmware }).catch(() => {});
        }))),
        DiveComputer.addListener('onProgress', mine(guard('onProgress', (e) => {
          if (e.maximum <= 0) return;
          const percent = Math.floor((e.current / e.maximum) * 100);
          if (percent !== lastPercent) {
            lastPercent = percent;
            cb.onProgress?.(percent / 100);
          }
        }))),
        DiveComputer.addListener('onDive', mine(guard('onDive', (e) => {
          const dive = parseRawDive(e.json);
          received++;
          // Dives arrive newest first: the first one is the next stop point.
          if (!newestFingerprint) newestFingerprint = dive.fingerprint;
          const n = received;
          saveChain = saveChain
            .then(async () => {
              const newId = await insertDive(record.id, dive);
              if (newId !== null) {
                added++;
                newDives.push({ id: newId, datetime: dive.datetime });
              }
              cb.onDive?.(n, added, dive);
            })
            .catch((err: Error) => diag('JS-ERROR', `Saving dive ${n}: ${err.message}`));
          step(`Dive ${received}: ${dive.datetime} ${dive.maxDepth} m`);
        }))),
        DiveComputer.addListener('onLog', mine(guard('onLog', (e) => {
          if (e.level === LogLevel.Error) errors++;
          else warnings++;
          cb.onWarning?.(e.level === LogLevel.Error ? 'error' : 'warning', e.message);
        }))),
      );

      monitor = notify.monitor((error, c) => {
        if (error) {
          if (finished) return; // Normal: we stop listening at the end.
          step(`BLE notify error: ${error.message} (code ${error.errorCode})`);
          DiveComputer.cancel(id);
          return;
        }
        if (c?.value) DiveComputer.push(id, c.value);
      });

      subs.push(
        device.onDisconnected((error) => {
          if (finished) return;
          step(`Disconnected${error ? `: ${error.message}` : ''}`);
          warnings++;
          cb.onWarning?.('warning', tr('Komputer się rozłączył'));
          DiveComputer.cancel(id);
        }),
      );

      cb.onStatus?.(fingerprint ? tr('Szukam nowych nurkowań…') : tr('Zgrywanie wszystkich nurkowań…'));
      const result = await DiveComputer.runSession(id);
      finished = true;
      await saveChain;

      await tagRecentDives(newDives, await phonePosition);
      await applySavedPositions().catch((e: Error) => diag('GPS', `Saved positions: ${e.message}`));

      const ok = result.status === 0;
      step(`Session finished: ${result.status} ${result.message}, received ${received}, new ${added}`);
      if (ok) {
        await updateDevice(record.id, {
          lastSync: new Date().toISOString(),
          ...(newestFingerprint ? { fingerprint: newestFingerprint } : {}),
        });
      }
      const message = ok
        ? added === 0
          ? tr('Brak nowych nurkowań')
          : tr('Nowe nurkowania: {added}', { added })
        : cancelled
          ? tr('Przerwano. Zapisane nurkowania: {added}', { added })
          : tr('Błąd: {message}. Zapisane nurkowania: {added}', { message: result.message, added });
      return report(ok, message);
    } catch (err) {
      finished = true;
      await saveChain.catch(() => {});
      step(`Failed: ${(err as Error).message}`);
      errors++;
      return report(false, (err as Error).message);
    } finally {
      finished = true;
      session = null;
      monitor?.remove();
      subs.forEach((s) => s.remove());
      if (device) await device.cancelConnection().catch(() => {});
    }
  };

  const promise = run()
    .catch(
      (err: Error): SyncReport => ({
        at: new Date().toISOString(),
        bleName,
        model,
        ok: false,
        message: err.message,
        received: 0,
        added: 0,
        warnings: 0,
        errors: 1,
        durationSec: 0,
        incremental: false,
      }),
    )
    .then(async (r) => {
    await setMeta('lastSyncReport', JSON.stringify(r)).catch(() => {});
    return r;
  });
  return { promise, cancel };
}

/** Dives that started within this many hours before the download get the phone's GPS. */
const RECENT_HOURS = 12;

async function tagRecentDives(dives: { id: number; datetime: string | undefined }[], pos: { lat: number; lon: number; accuracy: number | null } | null) {
  if (!pos || !dives.length) return;
  const now = Date.now();
  // Dive times are the computer's local time; JS parses them as phone local time.
  const recent = dives
    .filter((d) => d.datetime && now - Date.parse(d.datetime) < RECENT_HOURS * 3600 * 1000 && Date.parse(d.datetime) <= now + 3600 * 1000)
    .map((d) => d.id);
  if (!recent.length) return;
  await setDiveGps(recent, pos.lat, pos.lon, 'phone');
  diag('DL', `GPS ${pos.lat.toFixed(4)},${pos.lon.toFixed(4)} (±${Math.round(pos.accuracy ?? 0)} m) set for ${recent.length} recent dives`);
}

/** Forget the stored PIN pairing, e.g. after the computer was reset. */
export async function forgetPairing(bleName: string): Promise<void> {
  await SecureStore.deleteItemAsync(accessCodeKey(bleName));
}
