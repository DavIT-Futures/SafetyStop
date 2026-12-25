# SafetyStop

**Strona projektu:** https://safetystop.davit.com.pl/ · [Historia wersji](CHANGELOG.md)

Cross-platform (Android + iOS) logbook nurkowy dla komputerów Aqualung, alternatywa dla DiverLog+.

## Powstała na Malediwach

![Łódź safari o zachodzie słońca, nurek z telefonem na przystanku 5 m, manta, rekin rafowy i płaszczki](https://safetystop.davit.com.pl/maldives.svg)

SafetyStop nie powstał przy biurku. Urodził się na Malediwach, na pokładzie łodzi nurkowego safari, w grudniu 2026. Cały kod był pisany **promptami na telefonie**, w przerwach między nurkowaniami: z mokrymi włosami, ręcznikiem na ramionach i komputerem nurkowym jeszcze na nadgarstku. Rano **manty** krążące nad stacją czyszczenia, w kanale **rekiny rafowe** stojące w prądzie, na piasku **płaszczki**. Po wynurzeniu nowa wersja, a następne nurkowanie było od razu jej testem: zgrywanie z i330R jeszcze na łodzi, miejsce, profil i przystanek na 5 metrach. Stąd nazwa.

## Stan (wersja 1.6.53)

- ✅ Strona projektu pod własnym adresem safetystop.davit.com.pl (też linki zaproszeń do grup)
- ✅ PDF bez pustego pola na podpis (włączane tylko do druku)
- ✅ Mapa okolicy (satelita: rafa i najbliższa wyspa/atol z nazwą) na karcie nurkowania i przy każdym nurkowaniu w PDF
- ✅ Logbook w PDF nazwany datami nurkowań w środku (np. ostatni wyjazd: od pierwszego do ostatniego dnia)
- ✅ Szybki start: ekran startowy czeka tylko na logbook, kopie i synchronizacja w tle
- ✅ Karta „Powstała na Malediwach” w O aplikacji (ilustracja i historia), sekcja „Historia” na stronie
- ✅ Filtr Miejsc „Obecny wyjazd” (miejsca z ostatniego wyjazdu)
- ✅ Podpowiedzi przy wyborze miejsca: tylko miejsca z choć jednym wspólnym wyrazem nazwy (kraj PL/EN pomijany i zawęża), max 10; Moje, od użytkowników i baza świata
- ✅ Wybór miejsca nurkowania z pełnego ekranu Miejsc (lista, mapa, filtry), dolne menu z 5 zakładkami na każdym ekranie
- ✅ Kraje na Starcie z pozycją „Inne” (nurkowania bez znanego kraju), też jako opcja filtra kraju
- ✅ Ulubione: serduszko w prawym dolnym rogu wiersza na liście Logbooka
- ✅ Klikalny Start: kraj, kafelki, wyjazd, ulubione miejsca i wynurzanie otwierają przefiltrowany Logbook (też z Mojego świata i statystyk)
- ✅ Ulubione (serduszko, stukane też w rogu miniatury na liście) i „do poprawy” (flaga) w nurkowaniach, filtry Logbooka i Miejsc pod jedną ikonką z licznikiem aktywnych
- ✅ Pomoc w aplikacji: 20 rozdziałów z wyszukiwarką, ikonka ⓘ przy funkcjach otwiera właściwy rozdział
- ✅ Zgrywanie nurkowań z Aqualung i330R przez Bluetooth (przetestowane: 53 nurkowania), parowanie PIN-em
- ✅ Przyrostowe zgrywanie: tylko nowe nurkowania (fingerprint najnowszego nurkowania per komputer)
- ✅ Logbook w SQLite: lista z miniaturą profilu i krajem, filtry kraj/rok/zegarek/bez GPS, statystyki, numeracja, szczegóły nurkowania
- ✅ Profil nurkowania z prędkością wynurzania (limit Pelagic 9/18 m/min), alarmy komputera, przystanek 3–6 m, przerwa powierzchniowa
- ✅ Pełnoekranowa analiza profilu: celownik z odczytem wszystkich danych z danej chwili, zoom i przesuwanie dwoma palcami, nakładki temperatury, prędkości i ciśnienia
- ✅ Miejsca nurkowe z GPS (filtry kraj, stan, rodzaj): najbliższe pierwsze (5 + „Pokaż kolejne 30”, „Zwiń”), przypisanie do wszystkich nurkowań z dnia
- ✅ Miejsca od użytkowników: wspólna baza w Supabase (`community_sites`), synchronizacja dla wszystkich, osobna ikona, moderacja (walidacja, limity, zgłoszenia, moderator)
- ✅ Notatki, partner, ocena; eksport logbooka do JSON
- ✅ Kosz na usunięte nurkowania: przywracanie z ostrzeżeniem o duplikacie (porównanie profili), automatyczne usuwanie po roku; kosz nie liczy się do statystyk, map i PDF, a zgrywanie/import go nie wskrzesza
- ✅ Diagnostyka: pogrupowane komunikaty z opisami, log odporny na crash, szczegółowy log BLE na żądanie
- ✅ Aktualizacje OTA (EAS Update), splash, ikona
- ✅ Baza ~22,5 tys. miejsc nurkowych świata: OpenStreetMap (też wraki z map morskich, cenoty) + GeoNames + Wikidata (znane wraki i rafy) + ręcznie sprawdzone (`scripts/extra_sites.json`, z aliasami nazw); `scripts/build_dive_sites.py`, workflow „Dive sites dataset”, commit z `[sites]`
- ✅ Szukanie miejsc w internecie na żądanie (Photon/OpenStreetMap, `src/data/web.ts`): w Miejscach → Wszystkie i jako fallback „Znajdź GPS po nazwie”; osobna pomarańczowa ikonka
- ✅ GPS nurkowań z telefonu przy zgrywaniu, podpowiedzi miejsc po GPS i po nazwie (baza + geokodowanie)
- ✅ Mapa (Leaflet w WebView, OpenStreetMap + satelita Esri, bez klucza API): baza świata, moje miejsca, wybór punktu, niebieska kropka mojej pozycji z kołem dokładności
- ✅ 115 komputerów z Bluetooth (libdivecomputer), sprawdzony Aqualung i330R; lista w aplikacji i na stronie
- ✅ Testy automatyczne (1.6.8): ponad 370 testów jednostkowych (Jest) i test wszystkich 116 modeli Bluetooth z libdivecomputer na sztucznych komputerach (ASan/UBSan), workflow „Tests” i przed każdym `[update]`
- ✅ Pobieranie APK: https://github.com/DavIT-Futures/SafetyStop/releases/latest/download/SafetyStop.apk
- ✅ Logowanie Google i kopia na Dysku Google (1.2.0, nowy APK)
- ✅ Polski i angielski w aplikacji i na stronie, Miejsca: Moje / Wszystkie (1.3.0)
- ✅ Grupy ze znajomymi: wspólne miejsca na żądanie, uzupełnianie GPS (1.4.0)
- ✅ Mój świat: mapa odwiedzonych krajów i wykresy (1.5.0)
- ✅ Pełnoekranowa mapa moich nurkowań z zoomem (OSM/satelita), otwierana z mapy na Starcie (1.6.9)
- ✅ Pasek „Nie leć przed” (DAN) na samej górze Startu (1.6.10)
- ✅ Karta nurkowania (obrazek), logbook w PDF, nagłówek z logo (1.6.0, nowy APK)
- ✅ Konto i kopia logbooka w chmurze (Supabase), jasny i ciemny motyw
- ✅ Inne zegarki pod przełącznikiem, wykrywanie duplikatów po profilu nurkowania
- ✅ Import z DiverLog+: logowanie do DiveCloud i pobranie wszystkich plików .zxu (GPS, miejsce, godzina z telefonu), linki / .mht, dwie godziny (zegarek / telefon) z wyborem, automatyczne kopie zapasowe
- ✅ Import nurkowań (1.6.20): DiverLog+, UDDF, Subsurface, a do nich GPS z osi czasu Google Maps i pozycje zapisane na łodzi
- ✅ Ekran Start (kraje z flagami, bieżący wyjazd), wyszukiwarka miejsc
- ✅ „Nie leć przed…” (minimalne przerwy DAN), statystyki, zdjęcia do nurkowań z GPS z EXIF, ekran „Co nowego”
- ⏳ i770R na prawdziwym urządzeniu, iOS, eksport UDDF, import

## Architektura

```
React Native (TS)                     Natywnie (Swift / Kotlin)            C
─────────────────                     ─────────────────────────            ─
react-native-ble-plx  ── notify ──▶   DiveComputer.push()       ──▶  ss_session_push()
     ▲                                                                      │
     └──── write ◀── onWrite event ◀── callback ◀────────────────  libdivecomputer (wątek w tle)
                                                                            │
UI ◀── onDive / onProgress / onPincodeRequest ◀──────────────────────────────┘
```

- Aplikacja zarządza połączeniem Bluetooth (skan, połączenie, GATT), libdivecomputer obsługuje protokół komputera.
- `ss_session_run()` działa na osobnym wątku; odczyty czekają na pakiety z BLE, zapisy idą eventem do JS.
- i330R przy pierwszym połączeniu pokazuje 6-cyfrowy PIN. Aplikacja pyta o niego, a otrzymany access code zapisuje w SecureStore — kolejne połączenia są bez PIN-u.

## Wspierane komputery

| Model | BLE name | Backend libdivecomputer | Uwagi |
|---|---|---|---|
| Aqualung i330R | `GD…` | `pelagic_i330r` | Parowanie PIN-em; wymaga firmware R1.004+ (recall 2022) |
| Aqualung i770R | `FQ…` | `oceanic_atom2` | Handshake z nazwy BLE |

Inne komputery Pelagic (i300C, i200C, i470TC, Oceanic Geo 4.0, Apeks DSX…) powinny działać tym samym kodem.

## Struktura

```
src/app/                     ekrany (Expo Router)
src/ble/                     skan i zgrywanie przez BLE
modules/dive-computer/
  ios/, android/             moduł Expo (Swift, Kotlin + JNI)
  native/core/               safetystop_dc.{h,c}, config dla libdivecomputer, testy
  native/libdivecomputer/    submoduł git (LGPL-2.1)
```

## Uruchomienie

Bluetooth wymaga kodu natywnego, więc **Expo Go nie zadziała** — potrzebny jest development build.

```bash
git clone --recursive https://github.com/DavIT-Futures/SafetyStop.git
cd SafetyStop
npm install

# Android (telefon po USB, Android Studio + NDK):
npx expo run:android --device

# iOS (Mac z Xcode):
npx expo run:ios --device

# albo w chmurze:
npx eas-cli@latest build --profile development --platform android
```

### Build w chmurze Expo (bez komputera)

1. Załóż konto na [expo.dev](https://expo.dev) i utwórz token: *Account settings → Access tokens*.
2. W repo na GitHubie: *Settings → Secrets and variables → Actions → New repository secret*, nazwa `EXPO_TOKEN`.
3. *Actions → EAS build → Run workflow* (Android, `preview`).
4. Link do buildu jest w podsumowaniu joba i na expo.dev. Po ~15–20 min otwórz go na telefonie i zainstaluj APK.

### Aktualizacje bez reinstalacji (EAS Update)

Aplikacja przy każdym starcie sprawdza, czy jest nowa wersja kodu JS, pobiera ją w tle i pokazuje baner „Uruchom ponownie”.

- Zmiany tylko w TypeScript/UI → commit z `[update]` w opisie (albo *Actions → EAS update*). Pobranie to zwykle kilka MB.
- Zmiany natywne (Kotlin, Swift, C, nowe paczki natywne, `app.json`, także numer wersji) → nowy APK: commit z `[build]`.
- Zawczasu dołączone moduły natywne, żeby nowe funkcje mogły przyjść w tle: keep-awake, image-picker, document-picker, WebView (mapa OSM), clipboard, haptics.
- Wersjonowanie: `1.x` = build natywny (podbijany tylko przy nowym APK), aktualizacje JS rozpoznawane po identyfikatorze aktualizacji (Więcej → O aplikacji). `runtimeVersion` liczony z fingerprintu pilnuje, żeby aktualizacja nie trafiła do niezgodnego buildu.
- APK zawiera tylko arm64-v8a (wszystkie współczesne telefony), więc jest kilka razy mniejszy.

Testy (Linux/macOS; workflow „Tests” robi to samo przy każdym pushu):

```bash
npm run test:native                      # rdzeń natywny: emulator i330R (PIN, kod dostępu)
cmake -S test/native -B build/computers && cmake --build build/computers -j \
  && SS_JSON_OUT=build/native-json ./build/computers/test_computers   # wszystkie 116 modeli BLE
npx jest                                 # testy jednostkowe (__tests__/), też nurkowania z test_computers
```

`test_computers` sprawdza dla każdego modelu: rozpoznanie po nazwie Bluetooth, start protokołu na sztucznym komputerze (milczącym i odpowiadającym śmieciami) oraz parser z losowymi i uszkodzonymi rekordami, z AddressSanitizer i UBSan. Znane błędy libdivecomputer na uszkodzonych danych są wypisane w teście (`KNOWN_PARSER_CRASHES`). Testy Jest używają SQLite z Node (`node:sqlite`) z prawdziwymi migracjami i zapytaniami aplikacji.

## Licencje

libdivecomputer jest na licencji LGPL-2.1-or-later. Do własnego użytku nie ma to znaczenia; przed publikacją w App Store trzeba to uporządkować (na iOS biblioteka jest linkowana statycznie).
