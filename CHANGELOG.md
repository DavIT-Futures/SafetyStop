# Historia wersji

Pełna historia z funkcjami i commitami jest na stronie projektu:
https://safetystop.davit.com.pl/#wersje

Źródło danych: [`src/data/changelog.json`](src/data/changelog.json) (ten sam plik zasila ekran „Co nowego” w aplikacji).

Numeracja: `1.1.x` = build APK 1.1.0 + aktualizacje w tle (x). Pierwsze buildy miały domyślny numer 1.0.0 z szablonu, dlatego 0.2.0 jest późniejsza.

## 1.6.53 — Nowy adres strony: safetystop.davit.com.pl

_2026-12-25 · aktualizacja w tle_

- Strona projektu ma własny adres safetystop.davit.com.pl; prowadzą do niego O aplikacji, Pomoc i zaproszenia do grup znajomych (stare linki dalej działają)

## 1.6.52 — PDF bez pustych pól na podpis

_2026-12-19 · aktualizacja w tle_

- Logbook w PDF domyślnie nie ma już pustego pola na podpis partnera / pieczątkę centrum; można je włączyć przełącznikiem, gdy drukujesz logbook do podbicia

## 1.6.51 — Mapa okolicy na karcie i w PDF

_2026-12-19 · aktualizacja w tle_

- Karta nurkowania (obrazek) ma na górze zdjęcie satelitarne okolicy: punkt nurkowania na rafie i najbliższa wyspa albo atol z nazwą
- Logbook w PDF ma przy każdym nurkowaniu z GPS małą mapę: zbliżenie na rafę i najbliższą wyspę z nazwą (nie mapa świata)
- Przełącznik „Mapa okolicy” na karcie i w PDF; mapy pobierają się z internetu i zostają w pamięci telefonu, bez sieci karta i PDF powstają bez mapy

## 1.6.50 — Nazwa PDF z datami nurkowań

_2026-12-19 · aktualizacja w tle_

- Plik logbooka PDF ma w nazwie daty nurkowań, które są w środku (od pierwszego do ostatniego, np. SafetyStop-logbook-2026-12-05_2026-12-12.pdf), a nie dzień eksportu

## 1.6.49 — Szybsze uruchamianie

_2026-12-19 · aktualizacja w tle_

- Aplikacja otwiera się od razu po wczytaniu logbooka: codzienna kopia, logowanie Google i wysyłka kopii na Dysk idą w tle kilka sekund później, zamiast trzymać ekran startowy (przy słabym internecie na wyjeździe trwało to kilkanaście sekund)
- Szukanie duplikatów na Starcie i w Logbooku czyta profil tylko nurkowań o podobnym czasie, głębokości i temperaturze, a nie wszystkich
- Nurkowania z nieczytelnymi danymi nie są już analizowane od nowa przy każdym starcie

## 1.6.48 — Powstała na Malediwach

_2026-12-17 · aktualizacja w tle_

- Nowa karta „Powstała na Malediwach” w O aplikacji: ilustracja (łódź safari, nurek z telefonem na przystanku 5 m, manta, rekin rafowy, płaszczki) i krótka historia
- SafetyStop powstał na Malediwach podczas nurkowego safari, pisany promptami na telefonie w przerwach między nurkowaniami
- Ta sama historia na stronie projektu (sekcja „Historia”), w README i w Pomocy (Problemy i pytania)

## 1.6.47 — Podpowiedzi tylko ze zgodną nazwą

_2026-12-11 · aktualizacja w tle_

- Podpowiedzi miejsca na górze to tylko miejsca, których nazwa ma choć jeden wyraz wspólny z nazwą nurkowania, najlepiej pasujące pierwsze, najwyżej 10. Pod nimi jest cała zwykła lista
- Wyraz z krajem jest pomijany i zawęża podpowiedzi do tego kraju, np. „Malediwy Bathala Thila” szuka „Bathala” i „Thila” na Malediwach
- Charakterystyczne wyrazy ważą więcej niż ogólne (thila, reef, point); miejsca z okolicy GPS i z wyjazdu bez zgodności nazwy nie trafiają już na górę

## 1.6.46 — Jedna lista podpowiedzi i filtr wyjazdu

_2026-12-11 · aktualizacja w tle_

- Podpowiedzi przy wyborze miejsca to jedna lista bez podziału na sekcje, a skąd jest miejsce, widać po ikonce
- Nowy filtr w Miejscach pod lejkiem: Wyjazd → Obecny wyjazd (miejsca z ostatniego wyjazdu), także na ekranie wyboru miejsca

## 1.6.45 — Podpowiedzi z miejscami użytkowników

_2026-12-11 · aktualizacja w tle_

- Podpowiedzi miejsca szukają też w miejscach od innych użytkowników (fioletowe), tak jak wyszukiwarka: z nazwy i w pobliżu GPS nurkowania
- Miejsca użytkowników, które już masz u siebie, nie powtarzają się

## 1.6.44 — Podpowiedzi miejsca zawsze

_2026-12-11 · aktualizacja w tle_

- Podpowiedzi przy wyborze miejsca są zawsze, także gdy nurkowanie ma GPS albo już ma miejsce
- Trzy źródła: z nazwy nurkowania (kraj po polsku lub angielsku + nazwa, a gdy cała nazwa nie pasuje, pojedyncze charakterystyczne wyrazy), w pobliżu GPS nurkowania i z innych nurkowań z tego samego wyjazdu (±4 dni)
- Gdy nic nie pasuje, widać krótkie wyjaśnienie dlaczego

## 1.6.43 — Podpowiedzi miejsca z nazwy

_2026-12-11 · aktualizacja w tle_

- Nurkowanie bez GPS: przy wyborze miejsca na górze są „Podpowiedzi z nazwy”. Słowo z nazwą kraju (po polsku lub angielsku, też „w Egipcie”) zawęża wyszukiwanie do kraju, reszta nazwy jest dopasowana do nazw miejsc z bazy i Twoich
- To tylko podpowiedź: miejsce przypisze się dopiero po stuknięciu

## 1.6.42 — Wybór miejsca z ekranu Miejsc i stałe menu

_2026-12-11 · aktualizacja w tle_

- Stuknięcie miejsca albo „Gdzie to było?” na nurkowaniu otwiera pełny ekran Miejsc: Moje/Wszystkie, lista i mapa, filtry i licznik. Stuknięte miejsce trafia do nurkowania
- Miejsca z bazy świata, od użytkowników i z internetu wybierasz jednym stuknięciem (same dodają się do Twoich)
- Ręcznie wpisany GPS nurkowania zmienia się dopiero po pytaniu, jak dotąd
- Dolne menu z 5 zakładkami jest widoczne na każdym ekranie, także na nurkowaniu, profilu, mapie i w pomocy

## 1.6.39 — Klikalne kraje i statystyki na Starcie

_2026-12-11 · aktualizacja w tle_

- Start: stuknij kraj na liście, a od razu otworzy się Logbook z nurkowaniami z tego kraju
- Klikalne są też inne elementy Startu: kafelki (najgłębsze nurkowanie, kraje, miejsca, dni), ostatni wyjazd (nurkowania z wyjazdu), ulubione miejsca (nurkowania w miejscu) i wynurzanie (nurkowania z alarmem, rekordy)
- Mój świat: stuknięcie kraju na mapie otwiera jego nurkowania, a przy wybranym słupku miesiąca lub roku jest link „Pokaż nurkowania”
- Statystyki: lata, kraje i najczęstsze miejsca prowadzą do przefiltrowanego Logbooka
- Ustawiony filtr widać pod ikonką lejka i w liczniku „Pokazano X z Y”, a krzyżyk go czyści
- Nowy filtr w Oznaczeniach: Alarmy wynurzania

## 1.6.41 — „Inne” w krajach

_2026-12-11 · aktualizacja w tle_

- Start: w Krajach jest pozycja „Inne” z liczbą nurkowań bez znanego kraju. Stuknięcie otwiera Logbook z tymi nurkowaniami
- Filtr kraju w Logbooku ma na końcu opcję „Inne”

## 1.6.40 — Serduszko w rogu wiersza

_2026-12-11 · aktualizacja w tle_

- Serduszko na liście Logbooka jest teraz w prawym dolnym rogu wiersza nurkowania, a nie na miniaturze profilu

## 1.6.38 — Serduszko na liście nurkowań

_2026-12-11 · aktualizacja w tle_

- Serduszko w rogu miniatury na liście Logbooka: stuknij, żeby dodać nurkowanie do ulubionych albo je usunąć, bez wchodzenia w nurkowanie
- Przełącznik na ekranie nurkowania zostaje

## 1.6.37 — Ulubione, „do poprawy” i jedna ikonka filtrów

_2026-12-11 · aktualizacja w tle_

- Serduszko na ekranie nurkowania: dodaj nurkowanie do ulubionych
- Flaga „Do poprawy”: zaznacz nurkowanie, w którym jest coś do uzupełnienia
- Na liście w Logbooku ulubione mają czerwone serduszko, a „do poprawy” pomarańczową flagę
- Filtry w Logbooku i w Miejscach są teraz pod jedną ikonką lejka, która otwiera okienko. Liczba na ikonce pokazuje, ile filtrów jest włączonych, a licznik „Pokazano X z Y” zostaje
- Nowy filtr Oznaczenia w Logbooku: Ulubione, Do poprawy i Bez GPS
- Oznaczenia są w kopiach (telefon i Dysk Google) i przechodzą na zostawione nurkowanie przy scalaniu duplikatów
- Pomoc: nowa część „Ulubione i do poprawy” w rozdziale Logbook

## 1.6.36 — Pomoc w aplikacji

_2026-12-10 · aktualizacja w tle_

- Nowy ekran Pomoc (Więcej → Pomoc): 20 rozdziałów, od zgrywania przez Bluetooth i importu z DiverLog+ po kopie, grupy, prywatność oraz problemy i pytania, z wyszukiwarką
- Ikonka ⓘ przy funkcjach (w nagłówkach ekranów i przy sekcjach) otwiera Pomoc od razu na właściwym rozdziale
- Instrukcja DiverLog+ w 5 krokach jest też w Pomocy
- Ekran „Pomoc i informacje” nazywa się teraz „O aplikacji”

## 1.6.35 — Pomoc: import z DiverLog+ krok po kroku

_2026-12-10 · aktualizacja w tle_

- Import nurkowań: przy DiverLog+ (DiveCloud) instrukcja w 5 krokach, od synchronizacji w DiverLog+ do gotowego logbooka
- Ekran logowania DiveCloud: „Jak to zrobić? Krok po kroku”
- Te same kroki na stronie projektu (sekcja „Jak działa”)

## 1.6.34 — Licznik „Pokazano X z Y”

_2026-12-10 · aktualizacja w tle_

- Logbook i Miejsca: licznik „Pokazano X z Y” pod filtrami (nurkowań i miejsc), uwzględnia filtry, „bez GPS” i wyszukiwanie

## 1.6.33 — Filtry w Miejscach

_2026-12-10 · aktualizacja w tle_

- Miejsca: filtr Kraj na liście „Moje” i „Wszystkie”; w „Wszystkie” pokazuje całą bazę miejsc wybranego kraju (najbliższe pierwsze)
- Moje miejsca: filtr Stan (z moimi nurkowaniami, bez nurkowań, bez GPS), działa też na mapie
- Wszystkie miejsca: filtr Rodzaj (wrak, rafa, jaskinia, z brzegu) z liczbą miejsc

## 1.6.32 — Wybór miejsca ustawia GPS, filtry w Logbooku

_2026-12-10 · aktualizacja w tle_

- Wybór miejsca z bazy w nurkowaniu ustawia też jego GPS, gdy dotychczasowy GPS był w innym miejscu (ponad 10 km). GPS wpisany ręcznie albo ze zdjęcia zmieniam dopiero po pytaniu
- Import z DiveCloud/DiverLog+: GPS w innym kraju niż podany w pliku (np. Yolanda Reef w Egipcie z GPS w USA) jest pomijany, a miejsce bierze GPS z bazy miejsc
- Nurkowanie z GPS w innym kraju niż kraj miejsca pokazuje ostrzeżenie; stuknięcie otwiera wyszukiwarkę z nazwą miejsca
- Kraj nurkowania na liście bierze się najpierw z kraju miejsca, a dopiero potem z GPS
- Logbook: filtry Kraj, Rok i Zegarek (z liczbą nurkowań), łączą się z filtrem „bez GPS”

## 1.6.31 — Small Maagiri pod lokalną nazwą

_2026-12-10 · aktualizacja w tle_

- Miejsce przy Furanafushi (North Malé) nazywa się teraz „Small Maagiri”, jak mówią lokalni nurkowie; „Maagiri” zostaje jako druga nazwa w wyszukiwaniu

## 1.6.30 — DiveCloud: zaloguj się raz i czekaj

_2026-12-10 · aktualizacja w tle_

- Po zalogowaniu strona DiveCloud chowa się, a import rusza sam, gdy lista nurkowań się wczyta
- Logowanie zapamiętane tylko na tym telefonie (bezpieczny magazyn Androida): następnym razem aplikacja loguje się sama, z opcją „Zapomnij”
- Zapis pokazuje „X/58 zapisane nurkowania” z paskiem, a na końcu „Wszystkie nurkowania zapisane. Jeszcze chwila”
- Sprawdzone na prawdziwym koncie: automatyczne logowanie i 58 plików pobranych w około 5 sekund

## 1.6.29 — Maagiri w bazie miejsc

_2026-12-10 · aktualizacja w tle_

- Maagiri (North Malé, Malediwy) w bazie miejsc; znajdziesz je też jako „Small Maagiri”, „Maa Giri” albo „Maagiri Thila”

## 1.6.28 — DiveCloud działa bez ręcznego kroku

_2026-12-10 · aktualizacja w tle_

- Pliki pobierane tak, jak robi to sama strona DiveCloud (download.py z zalogowaną sesją): sprawdzone na prawdziwym koncie, 58 z 58 plików
- Bez ręcznego pobierania jednego nurkowania: jeden przycisk pobiera i zapisuje całą historię
- Podgląd nurkowania na stronie nie jest już brany za pobieranie pliku
- Nowy logbook z konta z kilkoma zegarkami: wszystkie nurkowania są widoczne od razu

## 1.6.27 — DiveCloud: pobieranie u nowych kont

_2026-12-10 · aktualizacja w tle_

- Naprawione: na niektórych kontach aplikacja brała zwykłe zapytanie strony DiveCloud za pobieranie pliku i wszystkie pliki kończyły się błędem („Pobrane: 0”)
- Gdy DiveCloud nie daje plików bezpośrednio, aplikacja prosi o jedno ręczne pobranie (Options → Download), a potem sama pobiera i zapisuje resztę
- Szczegółowe logi pobierania w Diagnostyce, a w komunikacie „Nic do zapisania” widać przyczynę

## 1.6.26 — DiveCloud: koniec z „Zaloguj się” po zalogowaniu

_2026-12-10 · aktualizacja w tle_

- Po zalogowaniu do DiveCloud znika podpowiedź „Zaloguj się”, a w jej miejscu jest „Zalogowano do DiveCloud” i następny krok

## 1.6.25 — DiveCloud jednym przyciskiem

_2026-12-10 · aktualizacja w tle_

- Naprawione: pobrane nurkowania z DiveCloud nie zapisywały się, bo punkty z mapy DiveCloud zasłaniały pliki z profilem
- Naprawione: pliki bez numeru seryjnego zegarka (albo z numerem tylko w nazwie pliku) są zapisywane
- Jeden przycisk „Importuj wszystkie nurkowania”: pobiera wszystko i od razu zapisuje do logbooka
- GPS z mapy DiveCloud trafia do nurkowania z pliku, jeśli plik go nie ma

## 1.6.24 — DiveCloud w dwóch krokach

_2026-12-10 · aktualizacja w tle_

- Import z DiveCloud to dwa przyciski: „Pobierz wszystkie”, potem „Zapisz wszystkie”
- „Pobierz wszystkie” bierze każdy plik widoczny na liście w chwili stuknięcia, także doczytany po otwarciu strony
- Sprawdzone od pustego logbooka: cała historia z DiveCloud trafia do logbooka z profilami, a ponowny import nic nie dubluje

## 1.6.23 — DiveCloud bez zgrywania z zegarka

_2026-12-10 · aktualizacja w tle_

- Przy pustym logbooku import z DiveCloud tworzy pełne nurkowania z profilem, bez wcześniejszego zgrywania z zegarka
- Zegarek z największą liczbą plików w DiveCloud jest traktowany jako Twój, a jego nurkowania liczą się jako „nowe”, nie „inne zegarki”
- Duplikaty przy późniejszym zgraniu z zegarka wykrywają się jak dotąd

## 1.6.22 — DiveCloud: jasne „Zapisz”

_2026-12-10 · aktualizacja w tle_

- Po wejściu na listę nurkowań podpowiedź mówi, żeby stuknąć „Pobierz wszystkie” (wcześniej wyglądało to jak trwające dopasowanie)
- Gdy znalezione nurkowania nie dają się zapisać (np. tylko punkty z mapy, bez profilu), aplikacja mówi, co zrobić
- „Zapisz pobrane” działa też w trakcie pobierania
- Szybsze dopasowanie po czasie trwania i głębokości przy dużym logbooku

## 1.6.21 — Szybszy import z DiveCloud

_2026-12-10 · aktualizacja w tle_

- Pliki nurkowań z DiveCloud pobierają się po 6 naraz zamiast po jednym
- Aplikacja zapamiętuje, który sposób pobierania działa, i nie próbuje już dla każdego pliku tych, które zawodzą
- Przeglądanie stron DiveCloud idzie po 4 strony naraz
- Zapis do logbooka w paczkach (transakcje SQLite), dużo szybszy przy setkach nurkowań
- Kopia logbooka przed importem i ochrona ręcznie wpisanych danych bez zmian

## 1.6.20 — Import nurkowań

_2026-12-10 · aktualizacja w tle_

- „Import GPS i miejsc” nazywa się teraz „Import nurkowań” i jest pierwszy w Więcej → Nurkowania
- Ekran importu zaczyna się od nurkowań (DiverLog+, pliki UDDF i Subsurface), a GPS i miejsca są niżej jako uzupełnienie
- Pusty Start i Logbook mają przycisk „Import nurkowań” obok „Zgraj nurkowania”
- Logbook, filtr „bez GPS”: przycisk „Uzupełnij GPS”

## 1.6.19 — Usuwanie nurkowania z analizy i z listy

_2026-12-10 · aktualizacja w tle_

- Ikona kosza także w pełnoekranowej analizie profilu (dla nurkowania w koszu: przycisk Przywróć)
- Logbook: przytrzymaj nurkowanie na liście, żeby przenieść je do kosza

## 1.6.18 — Kosz na usunięte nurkowania

_2026-12-10 · aktualizacja w tle_

- Ikona kosza na ekranie nurkowania przenosi je do kosza zamiast kasować
- Więcej → Kosz: lista usuniętych nurkowań, przywracanie i usuwanie na zawsze; po roku kosz usuwa je sam
- Przy przywracaniu aplikacja sprawdza profil i ostrzega, jeśli w logbooku jest już to samo nurkowanie (np. zgrane ponownie albo z DiverLog+)
- Nurkowania w koszu nie liczą się do statystyk, numeracji, map, Mojego świata, PDF i eksportu JSON
- Zgrywanie z komputera i import z DiverLog+ nie przywracają nurkowań z kosza jako nowych
- Kopia logbooka przed przeniesieniem do kosza, przywróceniem i usunięciem na zawsze

## 1.6.17 — Większa baza miejsc i szukanie w internecie

_2026-12-10 · aktualizacja w tle_

- Baza świata: 22 499 miejsc (było 19 771): doszły znane wraki, rafy i cenoty z Wikidata (CC0) oraz nazwane wraki z map morskich OpenStreetMap
- Shark Tank (Hulhumalé, Malediwy) w bazie; znajdziesz go też jako „Tiger Port” albo „Foah Male”
- Miejsca → Wszystkie: gdy czegoś nie ma w bazie, „Szukaj w internecie (OpenStreetMap)” pokazuje miejsca spoza baz nurkowych z osobną pomarańczową ikonką; „+” dodaje je do moich miejsc
- Przy miejscach spoza oznaczonych miejsc nurkowych widać źródło (Wikidata, GeoNames, OSM)
- „Znajdź GPS po nazwie” przy imporcie: gdy baza i mapy telefonu nic nie znajdą, pyta wyszukiwarkę OpenStreetMap
- Atrybucja licencji: Wikidata (CC0), Photon (komoot) / © OpenStreetMap contributors

## 1.6.16 — Poprawka tłumaczenia listy komputerów

_2026-12-10 · aktualizacja w tle_

- Lista obsługiwanych komputerów po angielsku pokazuje „experimental” zamiast polskiego „eksperymentalnie”
- Strona projektu: zrzut ekranu przy każdej funkcji w „Co jest w logbooku”

## 1.6.15 — Wybór miejsca: 5 najbliższych, potem po 30

_2026-12-10 · aktualizacja w tle_

- Przy wyborze miejsca nurkowania widać 5 najbliższych miejsc, „Pokaż kolejne 30” dokłada po 30, a „Zwiń” wraca do 5 (na ekranie nurkowania i w „Wybierz miejsce”)

## 1.6.14 — Przyciski nad paskiem nawigacji Androida

_2026-12-10 · aktualizacja w tle_

- Dolne przyciski (np. „Udostępnij kartę nurkowania”) i końce list nie chowają się już pod 3 przyciskami nawigacji Androida ani pod paskiem gestów

## 1.6.13 — Miejsca od użytkowników dla wszystkich

_2026-12-10 · aktualizacja w tle_

- Przy wyborze miejsca nurkowania „Pokaż więcej”: po 4 najbliższych kolejne 50 (Twoje, z bazy świata i od użytkowników)
- Miejsca dodane przez użytkowników są wspólne dla wszystkich i synchronizują się z serwerem, także bez logowania i offline
- Różne ikony: pinezka (Twoje), globus (baza miejsc), ludzie (od użytkowników); na mapie fioletowe kropki
- Nowe miejsce ma przełącznik „Pokaż wszystkim użytkownikom” (wysyłane: nazwa, region i GPS; notatki zostają u Ciebie). Starsze miejsca można pokazać jednym przyciskiem w Ustawieniach
- Moderacja: sprawdzanie nazwy i GPS, limity na konto, zgłaszanie przytrzymaniem miejsca (po 3 zgłoszeniach znika), ekran moderatora

## 1.6.12 — Liczby w kafelkach w jednej linii

_2026-12-10 · aktualizacja w tle_

- Wartości w kafelkach (np. przerwa „3 h 38 min”) zawsze mieszczą się w jednej linii, przy dużej czcionce telefonu czcionka się lekko zmniejsza
- Strona projektu: zrzuty z realistycznymi profilami nurkowań (poszarpane dno, stopniowe wynurzanie, przystanek na 5 m)

## 1.6.11 — Przerwa powierzchniowa mieści się w kafelku

_2026-12-10 · aktualizacja w tle_

- Długa przerwa powierzchniowa w nurkowaniu jest w pełnych godzinach („30 h” zamiast „29 h 56 min”), więc nie łamie się na dwie linie
- Przerwa dłuższa niż 2 doby ma poprawną odmianę i tłumaczenie („3 dni”, po angielsku „3 days”)
- Strona projektu: prawdziwe zrzuty aplikacji z emulatora Androida (PL i EN), robione automatycznie w GitHub Actions

## 1.6.10 — „Nie leć przed” na samej górze Startu

_2026-12-10 · aktualizacja w tle_

- Pasek „Nie leć przed” jest teraz pierwszy na ekranie Start, nad mapą „Mój świat” i krajami, więc widać go od razu po otwarciu aplikacji

## 1.6.9 — Mapa moich nurkowań z zoomem

_2026-12-09 · aktualizacja w tle_

- Stuknięcie mapy „Mój świat” na Starcie otwiera pełnoekranową mapę (OSM albo satelita) z zoomem, Twoją pozycją, miejscami i nurkowaniami
- Stuknięcie miejsca pokazuje liczbę nurkowań i listę dat: każda otwiera nurkowanie; nurkowania z GPS bez miejsca też się otwierają
- Miejsca: „Moje” mają opis, co liczą (wszystkie miejsca w logbooku: z nurkowaniami i bez), a kropki nurkowań na mapie otwierają nurkowanie

## 1.6.8 — Testy i poprawki z nich

_2026-12-09 · aktualizacja w tle_

- Ekran nurkowania nie zamyka się, gdy komputer nie zapisał jakiejś wartości (np. temperatury na powierzchni)
- Wyszukiwanie miejsc rozumie „ł” i podobne litery: „Łódź” znajduje „Lodz”, „Łebsko” znajduje „Lebsko”
- Kraj miejsca wpisany małymi literami (np. „eg”) pokazuje się z nazwą i flagą
- Cressi oznaczone na liście komputerów jako „jeszcze nie”: aplikacja nie umie jeszcze odczytać ich danych przez Bluetooth
- Ponad 370 testów automatycznych i test wszystkich 116 modeli komputerów z Bluetooth, uruchamiane przed każdą aktualizacją

## 1.6.7 — Niebieski znacznik mojej pozycji na mapie

_2026-12-09 · aktualizacja w tle_

- Przycisk „moja pozycja” na mapie pokazuje teraz niebieską kropkę z kołem dokładności i odświeża ją przy każdym użyciu
- Kropka pozycji widoczna też przy wybieraniu miejsca na mapie

## 1.6.6 — Przełącznik Lista/Mapa z podpisami

_2026-12-09 · aktualizacja w tle_

- W Miejscach przełącznik widoku ma teraz podpisy „Lista” i „Mapa”, więc mapę łatwo znaleźć

## 1.6.5 — Mapa i kraje na początku Startu

_2026-12-09 · aktualizacja w tle_

- Mapa „Mój świat” i lista krajów są teraz na samej górze ekranu Start

## 1.6.4 — Analiza profilu na pełnym ekranie

_2026-12-09 · aktualizacja w tle_

- Stuknięcie wykresu profilu otwiera pełnoekranową analizę
- Przesuwanie palcem po wykresie pokazuje celownik i wszystkie dane z danej chwili: czas, głębokość, prędkość, temperaturę, ciśnienie w butli, NDL/deko, gaz i godzinę
- Dwoma palcami przybliżasz i przesuwasz oś czasu, oś głębokości dopasowuje się do widoku
- Nakładki temperatury, prędkości wynurzania i ciśnienia, zdarzenia komputera na wykresie

## 1.6.3 — Miniatura profilu i kraj na liście nurkowań

_2026-12-09 · aktualizacja w tle_

- Każde nurkowanie w Logbooku ma małą miniaturę profilu
- Pod nazwą miejsca widać flagę i kraj nurkowania
- Numer nurkowania jest mniejszy, obok nazwy miejsca
- Miniatury są liczone raz i zapisywane, więc długa lista działa płynnie

## 1.6.2 — Krótsze menu „Więcej”

_2026-12-09 · aktualizacja w tle_

- „Więcej” ma teraz trzy krótkie grupy: Nurkowania, Znajomi i kopie, Aplikacja
- Język, wygląd i komputery nurkowe są w nowym ekranie Ustawienia
- Aktualizacje, diagnostyka i szczegóły techniczne są w ekranie Pomoc i informacje
- Eksport logbooka do JSON przeniesiony do Kopii zapasowych

## 1.6.1 — Mniejsze „Nie leć przed”, raport zgrywania otwiera nurkowanie

_2026-12-09 · aktualizacja w tle_

- „Nie leć przed” to teraz mały pasek na Starcie; stuknięcie pokazuje szczegóły
- Stuknięcie raportu ostatniego zgrywania otwiera nowe nurkowanie (przy kilku nowych: Logbook); Diagnostyka ma osobny link
- Lista nowych nurkowań działa też dla zgrywań sprzed wersji 1.6.0

## 1.6.0 — Karta nurkowania, logbook w PDF, nowy nagłówek

_2026-12-09 · nowy APK (build 5)_

- Nowy APK (moduł do PDF)
- Logo SafetyStop: nurek na przystanku 5 m; nagłówek na każdym ekranie z logo, wersją i „by DavIT Futures” (link do davit.com.pl)
- Karta nurkowania jako obrazek 1080×1350: miejsce, data, liczby, profil z przystankiem 5 m; GPS na karcie tylko, jeśli chcesz; udostępnianie na WhatsApp, Instagram
- Logbook w PDF (A4): okładka z podsumowaniem, każde nurkowanie z profilem, miejscem, GPS, notatkami i polem na podpis partnera albo pieczątkę centrum; wszystkie, ostatni wyjazd albo ten rok
- Po zgraniu lista nowych nurkowań; stuknięcie otwiera nurkowanie, a na górze jest od razu wybór miejsca i GPS
- W nurkowaniu położenie jest pierwsze, z informacją skąd jest GPS
- „Bez GPS” to teraz mały przełącznik w Logbooku (filtruje listę), a nie duża karta na Starcie

## 1.5.0 — Mój świat: mapa i wykresy

_2026-12-09 · aktualizacja w tle_

- Nowy ekran Mój świat (Start → mapa albo Więcej → Mój świat)
- Mapa świata: kraje, w których nurkowałeś, w odcieniach zależnych od liczby nurkowań, i punkt dla każdego miejsca (także małe kraje jak Malediwy)
- Stuknięcie kraju albo punktu pokazuje liczbę nurkowań i miejsc; przybliżenie na kontynent jednym stuknięciem
- Kafelki: kraje, kontynenty, miejsca na mapie, procent świata
- Wykresy: nurkowania w ostatnich 12 miesiącach albo w latach, maksymalna głębokość, długość nurkowania, temperatura wody; stuknięcie słupka pokazuje liczbę
- Mała mapa na ekranie Start

## 1.4.0 — Grupy ze znajomymi

_2026-12-09 · aktualizacja w tle_

- Grupy znajomych (Więcej → Grupy znajomych albo ikona osób w Miejscach): tworzenie, dołączanie kodem, opuszczanie
- Zaproszenie: kod i link; link otwiera aplikację, a bez aplikacji prowadzi do pobrania APK
- Udostępnianie na żądanie: sam zaznaczasz, które miejsca widzi grupa (nazwa, region, GPS, notatki); nurkowania zostają prywatne
- Od znajomych: „Uzupełnij GPS” dla Twoich miejsc bez pozycji i „Dodaj nowe miejsca”, także pojedynczo; Twoje GPS nigdy nie jest nadpisywane, a przed zmianą jest kopia
- Lista osób w grupie, Twoja nazwa widoczna dla znajomych, zmiana nazwy i usuwanie grupy przez założyciela
- Grupy działają na koncie Google, tym samym co kopia na Dysku

## 1.3.0 — Polski i angielski, Moje / Wszystkie miejsca

_2026-12-09 · aktualizacja w tle_

- Język aplikacji: polski albo angielski (Więcej → Ustawienia), domyślnie język telefonu
- Strona projektu po polsku i po angielsku, z przełącznikiem PL / EN
- Miejsca: przełącznik Moje / Wszystkie. Domyślnie widać tylko Twoje miejsca, baza świata po przełączeniu albo z wyszukiwania
- W trybie Wszystkie bez wpisywania nazwy: miejsca w pobliżu
- Mapa pokazuje bazę świata tylko w trybie Wszystkie
- Nowe przełączniki w stylu pigułek (Lista / Mapa, Moje / Wszystkie, wygląd, język)
- Ustawienia na górze ekranu Więcej: język i wygląd bez okienek
- Nazwy krajów, miesięcy i dni tygodnia po angielsku w wersji angielskiej

## 1.2.1 — Włączone logowanie Google

_2026-12-08 · aktualizacja w tle_

- Przycisk „Zaloguj przez Google” w Więcej → Konto i chmura (wymaga APK 1.2.0)

## 1.2.0 — Logowanie Google i kopia na Dysku Google

_2026-12-08 · nowy APK (build 4)_

- Nowy APK: logowanie kontem Google w telefonie (biblioteka Google Sign-In)
- Kopia całego logbooka na Twoim Dysku Google, w widocznym folderze „SafetyStop”, raz dziennie i ręcznie; 30 ostatnich kopii, przywracanie także na nowym telefonie
- Dostęp tylko do plików utworzonych przez aplikację (zakres drive.file); tokeny zostają w telefonie
- To samo konto Google loguje do wspólnej części w Supabase (grupy i udostępnianie, w przygotowaniu)
- Logowanie Google włączy się, gdy projekt w Google Cloud będzie gotowy (bez kolejnego APK)

## 1.1.19 — Konto i kopia w chmurze

_2026-12-08 · aktualizacja w tle_

- Konto SafetyStop (Supabase): logowanie linkiem z maila, bez hasła; link otwiera aplikację
- Kopia całego logbooka w chmurze raz dziennie, gdy jesteś zalogowany i jest internet; ręcznie „Wyślij kopię teraz”
- Lista kopii w chmurze i przywracanie, także na nowym telefonie po zalogowaniu tym samym e-mailem; trzymane 20 ostatnich
- Kopie są prywatne: zasady dostępu w bazie pozwalają je czytać tylko właścicielowi

## 1.1.18 — Jasny motyw

_2026-12-08 · aktualizacja w tle_

- Jasny motyw jako domyślny, z ciemnym i „jak w telefonie” do wyboru: Więcej → Wygląd
- Mapa w jasnym motywie bez przyciemniania, pasek statusu dopasowany do motywu
- Okienka z wyborem mają najwyżej trzy przyciski (Android pokazuje tylko trzy), np. „Zmień nazwę” zegarka jest zawsze widoczne
- Przygotowana chmura SafetyStop na Supabase: schemat bazy z prywatnymi kopiami, grupami i udostępnianiem oraz automat zakładania i podtrzymywania projektu

## 1.1.17 — GPS po nazwie miejsca

_2026-12-08 · aktualizacja w tle_

- „Znajdź GPS po nazwie” dla miejsc, które mają nazwę, ale nie mają pozycji: baza miejsc świata (z krajem z regionu i odległością od innych nurkowań z wyjazdu), a gdy tam nie ma, wyszukiwarka map w telefonie
- Propozycje do zaznaczenia; pewne dopasowania zaznaczone od razu, niepewne oznaczone „sprawdź”, nieznalezione prowadzą do wskazania na mapie
- Import z DiveCloud sam uzupełnia GPS miejsc po nazwie, gdy dopasowanie w bazie jest pewne
- Karta stanu GPS rozdziela nurkowania bez GPS na te z nazwą miejsca i bez nazwy

## 1.1.16 — Czytelny stan GPS

_2026-12-08 · aktualizacja w tle_

- Karta na ekranie importu pokazuje „GPS ma X z Y” z paskiem i podpisem, że to stan logbooka, a nie postęp zapisu
- Lista nurkowań bez pozycji (stuknij, żeby przypisać miejsce); pozycja miejsca liczy się jak GPS nurkowania
- Liczone są tylko nurkowania widoczne w logbooku (bez ukrytych duplikatów i, domyślnie, innych zegarków)

## 1.1.15 — Zapis importu bez zawieszania

_2026-12-08 · aktualizacja w tle_

- Naprawione zawieszanie zapisu importu (np. na 19 z 53): każde zapisane nurkowanie odświeżało wszystkie ekrany i za każdym razem od nowa czytało profile wszystkich nurkowań
- Profile nurkowań do wykrywania duplikatów są czytane raz i zapamiętywane
- Błąd w trakcie zapisu pokazuje się na ekranie (logbook ma kopię sprzed importu), a postęp co 10 nurkowań trafia do diagnostyki

## 1.1.14 — Widoczny zapis importu z DiveCloud

_2026-12-08 · aktualizacja w tle_

- Po „Zapisz” przeglądarka DiveCloud się zamyka, a ekran pokazuje licznik nurkowań do zapisania, pasek postępu i bieżący etap
- Podsumowanie na ekranie zamiast okienka: co uzupełniono, co dodano, propozycja poprawy godzin dla wyjazdów, przyciski Logbook i Gotowe
- Szybszy zapis: ekrany odświeżają się raz na końcu importu, a nie po każdym nurkowaniu

## 1.1.13 — Pobieranie z DiveCloud: każdy sposób pobierania

_2026-12-08 · aktualizacja w tle_

- Ręczne pobranie jednego nurkowania uczy aplikację, jak DiveCloud pobiera pliki (formularz, XHR, fetch, link, nowe okno, iframe lub zwykłe pobranie pliku), a potem powtarza to dla wszystkich
- Pobranie pliku w przeglądarce w aplikacji jest przechwytywane i od razu importowane
- Mapa aktywności DiveCloud (refreshLocation) jest odczytywana i zapisywana w diagnostyce

## 1.1.12 — Nazwy zegarków, zdarzenia nurkowe osobno

_2026-12-08 · aktualizacja w tle_

- Zdarzenia z nurkowania (alarmy wynurzania, za szybkie wynurzanie) mają własny, fioletowy kolor i znak ↑, żeby nie mylić ich z rzeczami do naprawy
- Na ekranie Start sekcja „Do zrobienia”: dwie różne godziny, potencjalne duplikaty, nurkowania bez GPS
- Własna nazwa komputera nurkowego (Więcej → komputer → Zmień nazwę), widoczna w Zgraj, Logbooku i duplikatach
- Komputery z importu DiverLog+ nie pojawiają się w Zgraj (nie da się ich połączyć przez Bluetooth)

## 1.1.11 — Inne zegarki i potencjalne duplikaty

_2026-12-08 · aktualizacja w tle_

- Główny zegarek to ten z największą liczbą nurkowań; nurkowania z innych zegarków (np. żony) są w logbooku pod przełącznikiem „Inne zegarki” i z plakietką modelu
- Statystyki, numeracja i „Nie leć przed…” liczą tylko Twoje nurkowania (statystyki i numeracja uwzględniają inne zegarki po włączeniu przełącznika)
- Import z DiveCloud dodaje nurkowania, których brakuje w logbooku: z Twojego zegarka i z innych zegarków na tym samym koncie, z profilem, GPS i miejscem
- Rozpoznawanie własnego zegarka po numerze seryjnym albo po dopasowaniu większości nurkowań
- Sekcja „Potencjalne duplikaty”: porównanie profilu nurkowania (nałożone wykresy), czasu, głębokości maks. i średniej, temperatury wody i miejsca; data tylko pomaga, bo zegar mógł być zły
- „Zostaw A / Zostaw B” ukrywa kopię i przenosi GPS, miejsce, notatki i zdjęcia; „To dwa różne nurkowania” usuwa ostrzeżenie; ukryte można przywrócić

## 1.1.10 — Pliki DiverLog+ (.zxu) z DiveCloud

_2026-12-08 · aktualizacja w tle_

- Odczyt plików nurkowań DiverLog+ (.zxu): godzina, miejsce (LOCNAME), GPS, region, notatka, numer seryjny komputera
- Ekran DiveCloud rozpoznaje listę plików i pobiera wszystkie nurkowania z Twojego zegarka sam, bez zaznaczania i klikania Download dla każdego
- Nurkowania z innych komputerów na tym samym koncie (np. zegarek żony) są pomijane po numerze seryjnym
- Jeśli bezpośrednie pobieranie nie działa, wystarczy raz pobrać jedno nurkowanie ręcznie: aplikacja powtórzy to dla reszty
- Import pojedynczych plików .zxu z telefonu w ekranie importu

## 1.1.9 — Cały DiverLog+ jednym przyciskiem

_2026-12-08 · aktualizacja w tle_

- Logowanie do DiveCloud (konto DiverLog+) w przeglądarce w aplikacji i pobranie wszystkich nurkowań naraz: godzina z telefonu, miejsce, GPS, notatka
- Działa i ze stronami nurkowań, i z danymi ładowanymi przez stronę w tle; aplikacja tylko czyta, nigdy nie otwiera linków zmieniających konto (usuń, edytuj, udostępnij)
- Różnica zegara z DiverLog+ liczona osobno dla każdego wyjazdu i proponowana dla nurkowań, których nie ma w DiveCloud
- Hasło wpisujesz tylko na stronie DiveCloud; aplikacja go nie widzi i nie zapisuje

## 1.1.8 — DiverLog+, dwie godziny, kopie zapasowe

_2026-12-08 · aktualizacja w tle_

- Import z DiverLog+ przez DiveCloud: wklej link udostępnionego nurkowania (kilka naraz) albo wybierz zapisaną stronę .mht; przychodzi godzina z telefonu, miejsce, GPS i notatka
- Dopasowanie po czasie trwania i głębokości, więc działa też przy złym zegarze w komputerze
- Dwie godziny nurkowania: z zegarka i z telefonu. Godzina z telefonu ma pierwszeństwo, a przy różnicy pojawia się ostrzeżenie z wyborem właściwej
- Poprawienie godziny o ±15 min / ±1 h dla jednego nurkowania albo całego wyjazdu; różnica z DiverLog+ może objąć cały wyjazd
- Automatyczne kopie zapasowe logbooka: codziennie, przed aktualizacją bazy, importem, ponownym pobraniem i usunięciem nurkowania
- Ekran „Kopie zapasowe”: udostępnianie (Dysk, e-mail) i przywracanie, także z pliku; przywrócenie zawsze da się cofnąć
- Ręcznie wpisane dane (GPS, miejsca, notatki) nigdy nie są nadpisywane przez import bez Twojej zgody

## 1.1.7 — Import GPS i miejsc

_2026-12-08 · aktualizacja w tle_

- Import GPS z osi czasu Google Maps (eksport Timeline.json z telefonu, iPhone i Google Takeout): pozycja telefonu z czasu nurkowania
- Import UDDF i Subsurface XML: GPS i nazwa miejsca dopasowane po godzinie startu nurkowania
- Podgląd przed zapisem: ile nurkowań dostanie GPS i miejsce, przykładowe dopasowania
- „Zapisz pozycję nurkowania” na łodzi: nurkowania z ±3 godzin dostają tę pozycję, także zgrane później
- Kafelek na ekranie Start z liczbą nurkowań bez GPS

## 1.1.6 — Powiadomienie o nowej wersji

_2026-12-08 · aktualizacja w tle_

- Aplikacja sprawdza nowe wersje także w trakcie działania: co 10 minut i po powrocie do aplikacji
- Baner u góry każdego ekranu: numer i nazwa nowej wersji, pobieranie w tle, „Uruchom ponownie” jednym stuknięciem
- Gdy wyjdzie nowy APK (zmiany natywne), baner z przyciskiem „Pobierz”

## 1.1.5 — 115 komputerów nurkowych, pobieranie APK

_2026-12-08 · aktualizacja w tle_

- Obsługa 115 komputerów z Bluetooth od 21 producentów: Shearwater, Suunto, Mares, Scubapro, Oceanic, Cressi, Apeks, Sherwood, Ratio i inne (libdivecomputer)
- Automatyczne wyszukiwanie usługi Bluetooth komputera (znane usługi + bezpieczne wykrywanie, z pominięciem usług aktualizacji firmware)
- Ekran „Obsługiwane komputery” z wyszukiwarką i statusem: działa / powinien działać / eksperymentalnie
- Status modelu przy wyszukiwaniu komputera w zakładce Zgraj
- Link „Pobierz najnowszy APK” w aplikacji i na stronie; APK publikowany automatycznie w wydaniach na GitHubie

## 1.1.4 — Ekran Start, wyszukiwarka miejsc, nowe mapy

_2026-12-08 · aktualizacja w tle_

- Nowa zakładka Start: liczba nurkowań, czas pod wodą, rekord głębokości, kraje, miejsca i dni nurkowe
- Kraje z flagami i liczbą nurkowań; kraj liczony też z GPS nurkowania, gdy nie ma przypisanego miejsca
- Karta „Ten wyjazd”: nurkowania, czas i głębokość z bieżącego wyjazdu
- Ostatnie nurkowanie, ulubione miejsca i podsumowanie wynurzania na starcie
- Wyszukiwarka w Miejscach: Twoje miejsca i baza świata, dodawanie jednym stuknięciem, pokazanie na mapie
- Mapa bez klucza API: OpenStreetMap w ciemnym motywie i zdjęcia satelitarne (Esri) z przełącznikiem; zapamiętany wybór
- Automatyczne przełączenie podkładu, gdy jeden z nich nie działa

## 1.1.3 — No-fly, statystyki, zdjęcia

_2026-12-08 · aktualizacja w tle_

- Karta „Nie leć przed…” z odliczaniem po nurkowaniach (minimalne przerwy wg DAN: 12 h, 18 h, 24 h po dekompresji)
- Ekran statystyk: podsumowanie, rekordy (najgłębsze, najdłuższe, najzimniejsze, najszybsze wynurzanie), lata, kraje, najczęstsze miejsca
- Statystyki wynurzania: odsetek nurkowań z alarmem i za szybkim wynurzaniem, ostatnie 10 nurkowań na tle całości
- Zdjęcia do nurkowań: z galerii lub aparatu, podgląd pełnoekranowy, usuwanie
- Położenie nurkowania z GPS zapisanego w zdjęciu (EXIF), gdy nurkowanie nie ma GPS
- Ekran „Co nowego” z historią wersji i numer wersji aplikacji (1.1.x) w zakładce Więcej

## 1.1.2 — Baza ~20 tys. miejsc nurkowych

_2026-12-07 · aktualizacja w tle_

- 19 771 miejsc: OpenStreetMap + GeoNames (rafy, wraki) + ręcznie sprawdzone
- Lankan Manta Point z aliasami (Lankan Paradise Manta Point, Lankanfinolhu Faru)
- Wyszukiwanie po aliasach nazw, ~5 ms na wyszukiwanie, bez przycinania przy pisaniu

## 1.1.1 — Miejsca nurkowe świata, GPS i mapa

_2026-12-07 · aktualizacja w tle_

- Wbudowana baza miejsc nurkowych świata z OpenStreetMap, z krajem każdego miejsca (Natural Earth)
- GPS telefonu przy zgrywaniu zapisywany nurkowaniom z ostatnich 12 godzin
- „Gdzie to było?” — podpowiedzi najbliższych miejsc w szczegółach nurkowania
- Podpowiedź położenia i kraju po nazwie miejsca (baza + geokodowanie)
- Mapa OpenStreetMap (Leaflet): baza świata w klastrach, moje miejsca, nurkowania bez miejsca, wybór punktu

## 1.1.0 — Moduły natywne na zapas, wersjonowanie 1.x

_2026-12-07 · nowy APK (build 3)_

- Ekran nie gaśnie podczas zgrywania (Bluetooth się nie zrywa)
- Wibracja przy prośbie o PIN i po zgraniu
- „Kopiuj log” w diagnostyce
- Moduły natywne na zapas: zdjęcia, pliki, WebView (mapa), schowek, wibracje — kolejne funkcje mogą przychodzić w tle

## 0.2.0 — Logbook, profil nurkowania, miejsca, diagnostyka

_2026-12-07 · nowy APK (build 2)_

- Logbook w SQLite z numeracją i statystykami
- Przyrostowe zgrywanie — tylko nowe nurkowania
- Wykres profilu z prędkością wynurzania (limit Aqualung 9/18 m/min), alarmami komputera i strefą 3–6 m
- Przerwa powierzchniowa, przystanek bezpieczeństwa, notatki, partner, ocena
- Miejsca nurkowe z GPS, przypisywanie do wszystkich nurkowań z dnia
- Diagnostyka: pogrupowane komunikaty z opisami po polsku, „Profiles are not continuous” jako informacja, nie ostrzeżenie
- Eksport logbooka do JSON, ikona, splash screen, ciemny motyw

## 1.0.0 — Pierwsze zgrywanie nurkowań z i330R

_2026-12-07 · nowy APK (build 1)_

- Zgrywanie nurkowań przez Bluetooth z Aqualung i330R i i770R (libdivecomputer)
- Parowanie PIN-em i zapamiętany kod dostępu
- Log odporny na crash z natywnym backtrace
- Naprawa crasha (R8 zmieniał nazwy metod JNI)
- Aktualizacje w tle (EAS Update), APK tylko arm64
