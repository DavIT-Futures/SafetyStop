import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, Device, State } from 'react-native-ble-plx';

import DiveComputer from '@modules/dive-computer';

import { tr } from '@/i18n';

let manager: BleManager | null = null;

/** One shared BleManager for the whole app (ble-plx allows only one). */
export function getBleManager(): BleManager {
  if (!manager) manager = new BleManager();
  return manager;
}

/** Asks for the Bluetooth permissions the platform needs. Returns true if granted. */
export async function requestBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true; // iOS asks on first use (Info.plist text).

  if (Platform.Version >= 31) {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    return Object.values(result).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
  }

  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** Waits until the Bluetooth adapter is on (or throws after a timeout). */
export async function waitForBluetooth(timeoutMs = 5000): Promise<void> {
  const ble = getBleManager();
  if ((await ble.state()) === State.PoweredOn) return;

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      sub.remove();
      reject(new Error(tr('Bluetooth jest wyłączony')));
    }, timeoutMs);
    const sub = ble.onStateChange((state) => {
      if (state === State.PoweredOn) {
        clearTimeout(timer);
        sub.remove();
        resolve();
      }
    }, true);
  });
}

export type FoundComputer = {
  device: Device;
  /** BLE advertised name, e.g. "GD012345". */
  bleName: string;
  /** Model name from libdivecomputer, e.g. "Aqualung i330R". */
  model: string;
  rssi: number | null;
};

/**
 * Scans for supported dive computers. Calls onFound for each new or updated
 * device. Returns a function that stops the scan.
 */
export function scanForDiveComputers(
  onFound: (computer: FoundComputer) => void,
  onError: (error: Error) => void,
): () => void {
  const ble = getBleManager();

  ble
    .startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
      if (error) {
        onError(error);
        return;
      }
      const bleName = device?.localName ?? device?.name;
      if (!device || !bleName) return;

      const model = DiveComputer.identify(bleName);
      if (model) onFound({ device, bleName, model, rssi: device.rssi });
    })
    .catch(onError);

  return () => {
    ble.stopDeviceScan().catch(() => {});
  };
}
