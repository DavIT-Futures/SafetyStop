# SafetyStop

Cross-platform (Android + iOS) logbook nurkowy dla komputerów Aqualung, alternatywa dla DiverLog+.

## Stack

- React Native + Expo (development build — Bluetooth wymaga kodu natywnego, Expo Go nie wystarczy)
- TypeScript
- libdivecomputer (C, LGPL-2.1) jako natywny moduł C++ — komunikacja i parsowanie nurkowań
- BLE po stronie aplikacji (react-native-ble-plx), podpięte do libdivecomputer przez custom I/O (`dc_custom_open`)

## Wspierane komputery (cel)

| Model | Backend libdivecomputer | Uwagi |
|---|---|---|
| Aqualung i330R | `i330r` (od v0.9.0) | Osobny protokół; wymaga firmware R1.004+ (recall 2022) |
| Aqualung i770R | `atom2` (rodzina Oceanic Atom2) | Parser uzupełniany w 2026 |

## MVP

1. Zgrywanie nurkowań przez Bluetooth (i330R, i770R)
2. Baza dive sites z GPS + podpowiadanie najbliższego miejsca; lista startowa z OpenStreetMap (`sport=scuba_diving`)
3. Profil nurkowania z zaznaczonymi alarmami prędkości wynurzania
4. Import / eksport UDDF

## Uruchomienie

```bash
npm install
npx expo start
```
