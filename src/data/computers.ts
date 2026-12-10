import data from './computers.json';

import { tr } from '@/i18n';

/** tested: verified on real hardware; expected: same protocol as a tested model. */
export type SupportStatus = 'tested' | 'expected' | 'experimental' | 'unsupported';
export type ComputerModel = { name: string; status: SupportStatus };
export type Vendor = { vendor: string; models: ComputerModel[] };

/** Every Bluetooth LE dive computer known to libdivecomputer (scripts/build_computers.mjs). */
export const COMPUTERS = data.vendors as Vendor[];
export const COMPUTER_COUNT: number = data.count;

export const STATUS: Record<SupportStatus, { label: string; tone: 'accent' | 'info' | 'warning' | 'error'; text: string }> = {
  tested: { label: tr('działa'), tone: 'accent', text: tr('Sprawdzone na prawdziwym komputerze.') },
  expected: { label: tr('powinien działać'), tone: 'info', text: tr('Ten sam protokół i Bluetooth co sprawdzony model.') },
  experimental: {
    label: tr('eksperymentalnie'),
    tone: 'warning',
    text: tr('Protokół z libdivecomputer, połączenie Bluetooth jeszcze nie sprawdzone. Jeśli nie zadziała, wyślij log z Diagnostyki.'),
  },
  unsupported: {
    label: tr('jeszcze nie'),
    tone: 'error',
    text: tr('Ten komputer potrzebuje funkcji Bluetooth, których aplikacja jeszcze nie obsługuje (OSTC: transmisja z kredytami, Cressi: odczyt dodatkowych charakterystyk).'),
  },
};

/** Support status for a model name from DiveComputer.identify(), e.g. "Shearwater Perdix". */
export function supportStatus(model: string): SupportStatus {
  for (const v of COMPUTERS) {
    if (!model.startsWith(v.vendor + ' ')) continue;
    const product = model.slice(v.vendor.length + 1);
    const m = v.models.find((x) => x.name === product);
    if (m) return m.status;
  }
  return 'experimental';
}
