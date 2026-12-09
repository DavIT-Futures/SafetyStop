#!/usr/bin/env node
/**
 * Lists every Bluetooth LE dive computer libdivecomputer knows about
 * (native/libdivecomputer/src/descriptor.c) into src/data/computers.json,
 * used by the app ("Obsługiwane komputery") and the website.
 *
 *   node scripts/build_computers.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = 'modules/dive-computer/native/libdivecomputer/src/descriptor.c';
const TESTED = new Set(['Aqualung i330R']);
// Same protocol and GATT service as the tested i330R.
const EXPECTED_FAMILIES = new Set(['DC_FAMILY_OCEANIC_ATOM2', 'DC_FAMILY_PELAGIC_I330R']);
// Heinrichs Weikamp uses a credit-based BLE terminal (Telit TIO) that the app does not speak yet.
// Cressi reads model and firmware from extra GATT characteristics (DC_IOCTL_BLE_CHARACTERISTIC_READ), which the app's
// Bluetooth bridge does not offer yet: the download stops right away (see test/native/test_computers.c).
const UNSUPPORTED_FAMILIES = new Set(['DC_FAMILY_HW_OSTC3', 'DC_FAMILY_CRESSI_GOA']);

const re = /\{\s*"([^"]+)",\s*"([^"]+)",\s*(DC_FAMILY_\w+)\s*,[^,]+,\s*([^,]+),/;
const vendors = new Map();
for (const line of readFileSync(SRC, 'utf8').split('\n')) {
  const m = re.exec(line);
  if (!m || !m[4].includes('DC_TRANSPORT_BLE')) continue;
  const [, vendor, rawProduct, family] = m;
  const product = rawProduct.trim();
  const full = `${vendor} ${product}`;
  const status = TESTED.has(full) ? 'tested' : EXPECTED_FAMILIES.has(family) ? 'expected' : UNSUPPORTED_FAMILIES.has(family) ? 'unsupported' : 'experimental';
  if (!vendors.has(vendor)) vendors.set(vendor, []);
  if (!vendors.get(vendor).some((x) => x.name === product)) vendors.get(vendor).push({ name: product, status });
}
// Popular brands first, the rest by number of models.
const POPULAR = ['Aqualung', 'Shearwater', 'Suunto', 'Mares', 'Scubapro', 'Oceanic', 'Cressi', 'Apeks', 'Sherwood'];
const rank = (v) => (POPULAR.includes(v) ? POPULAR.indexOf(v) : POPULAR.length);
const list = [...vendors.entries()]
  .map(([vendor, models]) => ({ vendor, models }))
  .sort((a, b) => rank(a.vendor) - rank(b.vendor) || b.models.length - a.models.length || a.vendor.localeCompare(b.vendor));
const count = list.reduce((n, v) => n + v.models.length, 0);
writeFileSync('src/data/computers.json', JSON.stringify({ count, vendors: list }, null, 1) + '\n');
console.log(`${count} BLE models from ${list.length} vendors`);
for (const v of list) console.log(`  ${v.vendor}: ${v.models.map((m) => m.name + (m.status === 'experimental' ? '' : ` [${m.status}]`)).join(', ')}`);
