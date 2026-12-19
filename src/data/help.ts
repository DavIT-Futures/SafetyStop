import type { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';
import type { ComponentProps } from 'react';

import { diveCloudSteps } from '@/components/DiveCloudSteps';
import { tr } from '@/i18n';

/**
 * In-app help: one chapter per feature. Every ⓘ icon in the app opens
 * /help?topic=<id> on its chapter, so ids are part of the deep links
 * (safetystop:///help?topic=sync) and must not be renamed.
 */
export const HELP_TOPICS = ['start', 'sync', 'import', 'logbook', 'time', 'duplicates', 'trash', 'profile', 'sites', 'gps', 'community', 'groups', 'backups', 'card', 'nofly', 'world', 'settings', 'updates', 'privacy', 'faq'] as const;
export type HelpTopic = (typeof HELP_TOPICS)[number];

export type HelpBlock =
  | { kind: 'p'; text: string }
  | { kind: 'h'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'qa'; q: string; a: string };

export type HelpChapter = {
  id: HelpTopic;
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  blocks: HelpBlock[];
  /** The screen the chapter is about. */
  open?: { label: string; href: Href };
};

export function isHelpTopic(v: unknown): v is HelpTopic {
  return typeof v === 'string' && (HELP_TOPICS as readonly string[]).includes(v);
}

const p = (text: string): HelpBlock => ({ kind: 'p', text });
const h = (text: string): HelpBlock => ({ kind: 'h', text });
const steps = (...items: string[]): HelpBlock => ({ kind: 'steps', items });
const list = (...items: string[]): HelpBlock => ({ kind: 'list', items });
const qa = (q: string, a: string): HelpBlock => ({ kind: 'qa', q, a });

export function helpChapters(): HelpChapter[] {
  return [
    {
      id: 'start',
      icon: 'rocket-outline',
      title: tr('Pierwsze kroki'),
      blocks: [
        p(tr('SafetyStop to logbook nurkowy: zgrywa nurkowania z komputera nurkowego, a Ty dodajesz do nich miejsce, GPS, notatki i zdjęcia. Wszystko zostaje na telefonie, a kopia może codziennie trafiać na Twój Dysk Google.')),
        steps(
          tr('Zgraj nurkowania z zegarka w zakładce Zgraj albo zaimportuj całą historię z DiverLog+ (Więcej → Import nurkowań).'),
          tr('Po zgraniu stuknij każde nowe nurkowanie i wybierz miejsce. Najłatwiej, póki pamiętasz, gdzie było.'),
          tr('Zaloguj się przez Google (Więcej → Konto i chmura), żeby kopia logbooka codziennie trafiała na Twój Dysk.'),
          tr('Na Starcie zobaczysz „Nie leć przed”, mapę krajów, statystyki i rzeczy do zrobienia. Stuknij kraj, kafelek, wyjazd albo miejsce, a Logbook pokaże pasujące nurkowania.'),
        ),
        p(tr('Ikonka ⓘ przy funkcji otwiera tę pomoc od razu na właściwym rozdziale.')),
      ],
    },
    {
      id: 'sync',
      icon: 'bluetooth',
      title: tr('Zgrywanie przez Bluetooth'),
      open: { label: tr('Zgraj'), href: '/sync' },
      blocks: [
        p(tr('Zakładka Zgraj łączy się z komputerem nurkowym przez Bluetooth i pobiera nurkowania razem z profilem, temperaturą, gazem i alarmami.')),
        steps(
          tr('Włącz Bluetooth w telefonie i tryb Bluetooth w komputerze nurkowym (jak to zrobić, opisuje instrukcja zegarka).'),
          tr('Stuknij „Szukaj komputera nurkowego” i wybierz swój zegarek z listy.'),
          tr('Przy pierwszym połączeniu zegarek może pokazać PIN: wpisz go w telefonie.'),
          tr('Trzymaj zegarek blisko telefonu i nie wyłączaj ekranu, aż zgrywanie się skończy.'),
          tr('Nowe nurkowania pojawią się na liście: stuknij każde i wybierz miejsce.'),
        ),
        list(
          tr('Domyślnie zgrywane są tylko nowe nurkowania. „Zgraj wszystkie nurkowania od nowa” pobiera całą pamięć zegarka i nie zmienia tego, co wpisałeś ręcznie.'),
          tr('Przy zgrywaniu nurkowania dostają pozycję telefonu albo pozycję zapisaną na łodzi (±3 godziny).'),
          tr('Listę modeli znajdziesz w Więcej → O aplikacji → Obsługiwane komputery.'),
          tr('Wynik ostatniego zgrywania, ostrzeżenia i błędy są w Diagnostyce.'),
        ),
      ],
    },
    {
      id: 'import',
      icon: 'download-outline',
      title: tr('Import nurkowań'),
      open: { label: tr('Import nurkowań'), href: '/import' },
      blocks: [
        p(tr('Więcej → Import nurkowań dodaje nurkowania z innych aplikacji, a potem uzupełnia je o godzinę z telefonu, GPS i miejsce.')),
        h(tr('DiverLog+ (DiveCloud) krok po kroku')),
        steps(...diveCloudSteps()),
        p(tr('Pojedyncze nurkowania dodasz też linkiem z „Udostępnij” w DiverLog+ albo zapisaną stroną .mht.')),
        h(tr('Plik z innej aplikacji')),
        p(tr('UDDF (MacDive, Diving Log, Subsurface i konwertery) albo Subsurface XML. Nurkowania są dopasowywane po godzinie startu, razem z nazwą miejsca.')),
        h(tr('Bezpieczeństwo danych')),
        list(
          tr('Przed każdym importem aplikacja robi kopię logbooka.'),
          tr('Ponowny import dodaje tylko nowe nurkowania. Ręcznie wpisane GPS, miejsca, notatki i godziny zostają.'),
          tr('Nurkowania z kosza nie wracają przy imporcie.'),
        ),
      ],
    },
    {
      id: 'logbook',
      icon: 'book-outline',
      title: tr('Logbook i filtry'),
      open: { label: tr('Logbook'), href: '/logbook' },
      blocks: [
        p(tr('Logbook to lista wszystkich nurkowań, od najnowszego. Stuknij nurkowanie, żeby zobaczyć profil, miejsce, notatki i zdjęcia.')),
        list(
          tr('Ikonka lejka nad listą otwiera okienko ze wszystkimi filtrami: Oznaczenia (Ulubione, Do poprawy, Bez GPS, Alarmy wynurzania), Kraj, Rok i Zegarek. Filtry ustawia też stuknięcie kraju, roku, wyjazdu albo miejsca na Starcie i w statystykach. Liczba na ikonce mówi, ile filtrów jest włączonych, a licznik „Pokazano X z Y”, ile nurkowań je spełnia. Krzyżyk obok licznika czyści filtry.'),
          tr('Filtr „Bez GPS” pokazuje nurkowania bez pozycji, a „Uzupełnij GPS” prowadzi do narzędzi, które ją znajdą.'),
          tr('„Inne zegarki” to nurkowania z komputerów innych niż Twój główny, np. partnera albo wypożyczonego. Przełącznikiem je pokazujesz albo ukrywasz.'),
          tr('Ikona dokumentu w nagłówku tworzy logbook w PDF.'),
        ),
        h(tr('Ekran nurkowania')),
        list(
          tr('„Gdzie to było?”: miejsce i GPS nurkowania.'),
          tr('Profil i wynurzanie, z analizą na pełnym ekranie.'),
          tr('Zdjęcia, notatki, partner (buddy) i ocena.'),
          tr('Karta nurkowania jako obrazek i przeniesienie do kosza.'),
        ),
        h(tr('Ulubione i „do poprawy”')),
        list(
          tr('Serduszko w prawym dolnym rogu nurkowania na liście Logbooka (albo na ekranie nurkowania) dodaje je do ulubionych jednym stuknięciem. Ulubione ma czerwone serduszko.'),
          tr('Flaga „Do poprawy” to przypomnienie, że w nurkowaniu jest coś do uzupełnienia albo poprawienia, np. miejsce, godzina czy notatki. Co dokładnie, możesz wpisać w notatkach.'),
          tr('Oba oznaczenia znajdziesz w filtrze Oznaczenia. Są w kopiach na telefonie i na Dysku Google, a przy scalaniu duplikatów przechodzą na zostawione nurkowanie.'),
        ),
      ],
    },
    {
      id: 'time',
      icon: 'time-outline',
      title: tr('Dwie godziny: zegarek i telefon'),
      blocks: [
        p(tr('Zegar komputera nurkowego bywa źle ustawiony (strefa czasowa, zmiana czasu). Gdy godzina z zegarka i z telefonu się różnią, nurkowanie pokazuje obie i prosi o wybór.')),
        list(
          tr('„To ta” wybiera prawdziwą godzinę dla jednego nurkowania albo dla całego wyjazdu naraz.'),
          tr('„Popraw godzinę” przesuwa czas, gdy zegar w komputerze był zły.'),
          tr('Do czasu wyboru aplikacja pokazuje godzinę z telefonu. Wybranej godziny nie zmienia ani zgrywanie, ani import.'),
          tr('Nurkowania z dwiema godzinami są na Starcie w „Do zrobienia”.'),
        ),
      ],
    },
    {
      id: 'duplicates',
      icon: 'copy-outline',
      title: tr('Duplikaty'),
      open: { label: tr('Potencjalne duplikaty'), href: '/duplicates' },
      blocks: [
        p(tr('To samo nurkowanie może trafić do logbooka dwa razy, np. z zegarka i z importu. Aplikacja porównuje profil, czas trwania, głębokość i temperaturę wody. Data tylko pomaga, bo zegar komputera mógł być źle ustawiony.')),
        list(
          tr('„Zostaw A” albo „Zostaw B” ukrywa drugie nurkowanie. GPS, miejsce, notatki i zdjęcia przechodzą na to, które zostaje.'),
          tr('„To dwa różne nurkowania” zamyka parę na stałe.'),
          tr('Ukryte nurkowania są na liście pod parami i można je przywrócić.'),
          tr('Przed połączeniem aplikacja robi kopię logbooka.'),
        ),
      ],
    },
    {
      id: 'trash',
      icon: 'trash-outline',
      title: tr('Kosz'),
      open: { label: tr('Kosz'), href: '/trash' },
      blocks: [
        p(tr('Nurkowanie usuniesz ikoną kosza na jego ekranie. Trafia wtedy do Więcej → Kosz.')),
        list(
          tr('Nurkowania w koszu nie liczą się do statystyk, map ani PDF, a zgrywanie i import ich nie przywracają.'),
          tr('Po 365 dniach znikają na zawsze. Wcześniej możesz je przywrócić albo usunąć od razu.'),
          tr('Przed usunięciem na zawsze aplikacja robi kopię logbooka. Przy pełnym ponownym zgraniu z zegarka takie nurkowanie może wrócić.'),
        ),
      ],
    },
    {
      id: 'profile',
      icon: 'pulse-outline',
      title: tr('Profil i wynurzanie'),
      blocks: [
        p(tr('Wykres profilu pokazuje głębokość i temperaturę w czasie. Fioletowe fragmenty to za szybkie wynurzanie i alarmy komputera: informacja o nurkowaniu, nie coś do naprawy.')),
        list(
          tr('Stuknij wykres albo „Analizuj”, żeby otworzyć analizę na pełnym ekranie.'),
          tr('Przesuń palcem po wykresie, żeby odczytać głębokość, temperaturę, prędkość i ciśnienie w butli z każdej chwili. Dwoma palcami przybliżasz i przesuwasz oś czasu.'),
          tr('Limit prędkości wynurzania jak w komputerach Aqualung: 9 m/min do 18 m, 18 m/min głębiej. Prędkość liczona z ok. 10 s profilu, więc krótki ruch ręką jej nie zawyża.'),
          tr('„Przystanek 3–6 m” to czas na przystanku bezpieczeństwa. Po nurkowaniu głębszym niż 10 m warto mieć co najmniej 3 minuty.'),
          tr('Podsumowanie wynurzania wszystkich nurkowań jest na Starcie i w Statystykach.'),
        ),
      ],
    },
    {
      id: 'sites',
      icon: 'location-outline',
      title: tr('Miejsca i mapa'),
      open: { label: tr('Miejsca'), href: '/sites' },
      blocks: [
        p(tr('Zakładka Miejsca ma dwa widoki. Moje to wszystkie miejsca w Twoim logbooku: z nurkowaniami, dodane ręcznie, z bazy świata i od znajomych. Wszystkie to baza miejsc świata (działa bez internetu), miejsca od użytkowników i wyszukiwanie w internecie.')),
        list(
          tr('Lista albo Mapa: OpenStreetMap albo zdjęcia satelitarne, z Twoją pozycją.'),
          tr('Filtry są pod ikonką lejka: Wyjazd (Obecny wyjazd: miejsca z ostatniego wyjazdu, czyli nurkowań z przerwami najwyżej 3 dni, kończąc na ostatnim), Kraj i Stan w Moich, Kraj i Rodzaj we Wszystkich. Liczba na ikonce mówi, ile filtrów jest włączonych.'),
          tr('Przycisk + dodaje własne miejsce: z GPS telefonu („Tu jestem”), wskazane na mapie albo znalezione po nazwie.'),
          tr('Nie ma miejsca w bazie? Wyszukaj je w internecie (OpenStreetMap). Takie wyniki nie są sprawdzone jako miejsca nurkowe.'),
          tr('Nurkowania z GPS bez przypisanego miejsca są na mapie małymi kropkami.'),
          tr('Usunięcie miejsca nie usuwa nurkowań, zostają tylko bez przypisanego miejsca.'),
        ),
      ],
    },
    {
      id: 'gps',
      icon: 'navigate-outline',
      title: tr('Miejsce i GPS nurkowania'),
      blocks: [
        p(tr('Pozycja nurkowania pochodzi z telefonu przy zgrywaniu, z DiverLog+, z osi czasu Google albo z wybranego miejsca. Ręcznie ustawionego GPS aplikacja nie zmienia bez pytania.')),
        h(tr('Wybór miejsca')),
        list(
          tr('Stuknij „Gdzie to było?” na nurkowaniu: otworzy się ekran Miejsc z filtrami, listą i mapą. Wybierz miejsce z Moich albo Wszystkich (baza świata), albo dodaj nowe przyciskiem +.'),
          tr('Na górze listy są „Podpowiedzi z nazwy”: tylko miejsca, których nazwa ma choć jeden wyraz wspólny z nazwą nurkowania, najlepiej pasujące pierwsze, najwyżej 10. Wyraz z nazwą kraju (po polsku lub angielsku, też odmieniony, np. „Malediwy”, „w Egipcie”) jest pomijany i zawęża podpowiedzi do tego kraju. Szukają w Moich (też z grup), w miejscach od użytkowników i w bazie świata; skąd jest miejsce, widać po ikonce. Pod nimi jest zwykła lista. To tylko podpowiedzi: nic nie zapisze się, póki nie stukniesz.'),
          tr('Jeśli GPS nurkowania jest ponad 10 km od miejsca, aplikacja zapyta, czy ustawić GPS miejsca.'),
          tr('Innym nurkowaniom z tego samego dnia bez miejsca ustawisz je jednym stuknięciem.'),
          tr('„GPS w innym kraju” znaczy, że pozycja nie pasuje do kraju miejsca. Wybierz miejsce z bazy, a nurkowanie dostanie jego GPS.'),
        ),
        h(tr('Inne sposoby')),
        list(
          tr('Na łodzi przy miejscu nurkowym stuknij „Zapisz pozycję nurkowania”. Nurkowania z ±3 godzin dostaną ją, także te zgrane później.'),
          tr('Oś czasu Google Maps: wyeksportuj Timeline.json w ustawieniach lokalizacji telefonu i wybierz go w Imporcie. Pozycje są dopasowane po godzinie.'),
          tr('„Znajdź GPS po nazwie”: dla miejsc z nazwą, ale bez pozycji, aplikacja szuka w bazie miejsc i w internecie. Sprawdź wyniki przed zapisem.'),
          tr('W grupie znajomych weźmiesz GPS miejsc, które znajomi mają z pozycją.'),
        ),
      ],
    },
    {
      id: 'community',
      icon: 'people-circle-outline',
      title: tr('Wspólne miejsca i moderacja'),
      open: { label: tr('Ustawienia'), href: '/settings' },
      blocks: [
        p(tr('Miejsca od użytkowników to wspólna baza dla wszystkich. Mają ikonę ludzi i pojawiają się w wyszukiwaniu i przy wyborze miejsca.')),
        list(
          tr('Żeby pokazać swoje miejsce wszystkim, włącz „Pokaż wszystkim użytkownikom” w jego edycji. Trafią tylko nazwa, region i GPS. Notatki i nurkowania zostają u Ciebie.'),
          tr('Ustawienia → Miejsca od użytkowników: ile Twoich miejsc widzą wszyscy, ile miejsc od innych jest na telefonie (stuknij, żeby odświeżyć) i pokazanie naraz wszystkich Twoich miejsc z GPS.'),
          tr('Do wysyłania miejsc potrzebne jest logowanie Google.'),
          tr('Złe miejsce przytrzymaj, żeby je zgłosić. Po 3 zgłoszeniach znika.'),
          tr('Moderacja miejsc (tylko administrator): zgłoszone i ukryte miejsca można zatwierdzić, ukryć albo usunąć.'),
        ),
      ],
    },
    {
      id: 'groups',
      icon: 'people-outline',
      title: tr('Grupy znajomych'),
      open: { label: tr('Grupy znajomych'), href: '/groups' },
      blocks: [
        p(tr('Grupa to wspólna baza miejsc z osobami, z którymi nurkujesz. Każdy sam wybiera, które miejsca pokazuje grupie, i sam decyduje, co bierze od innych. Nurkowania zostają prywatne.')),
        steps(
          tr('Zaloguj się przez Google (to samo konto co kopia na Dysku).'),
          tr('Więcej → Grupy znajomych → „Nowa grupa” albo „Dołącz kodem”.'),
          tr('Wyślij znajomym kod przyciskiem „Zaproś znajomych”.'),
          tr('W „Udostępniasz” wybierz miejsca dla grupy: nazwa, region, GPS i notatki miejsca.'),
          tr('W „Od znajomych” uzupełnij GPS swoich miejsc albo dodaj miejsca, których nie masz.'),
        ),
        list(
          tr('Pozycji, które już masz, nic nie zmieni. Przed każdą zmianą aplikacja robi kopię logbooka.'),
          tr('Po opuszczeniu grupy to, co wziąłeś od znajomych, zostaje w Twoich miejscach.'),
        ),
      ],
    },
    {
      id: 'backups',
      icon: 'shield-checkmark-outline',
      title: tr('Kopie zapasowe'),
      open: { label: tr('Kopie zapasowe'), href: '/backups' },
      blocks: [
        p(tr('Aplikacja sama robi kopię całego logbooka: codziennie i przed każdym importem, łączeniem, usuwaniem, przywracaniem i aktualizacją bazy. Kopia obejmuje wszystko, co wpisałeś ręcznie.')),
        h(tr('Na telefonie')),
        list(
          tr('Więcej → Kopie zapasowe: lista kopii, „Zrób kopię teraz”, przywracanie i eksport logbooka do JSON.'),
          tr('Kopie na telefonie znikną razem z telefonem, dlatego warto mieć też kopię na Dysku.'),
        ),
        h(tr('Na Dysku Google')),
        list(
          tr('Więcej → Konto i chmura → „Zaloguj przez Google”. Raz dziennie, gdy jest internet, logbook trafia do folderu „SafetyStop” na Twoim Dysku. Zostaje 30 ostatnich kopii.'),
          tr('Aplikacja widzi na Dysku tylko pliki, które sama utworzyła.'),
          tr('Przywrócenie najpierw zapisuje obecny stan jako kopię, więc da się je cofnąć.'),
        ),
      ],
    },
    {
      id: 'card',
      icon: 'image-outline',
      title: tr('Karta nurkowania i PDF'),
      open: { label: tr('Logbook w PDF'), href: '/logbook-pdf' },
      blocks: [
        h(tr('Karta nurkowania')),
        p(tr('Na ekranie nurkowania „Udostępnij kartę nurkowania” tworzy obrazek 1080×1350 z profilem i danymi, w sam raz na Instagram i WhatsApp. Wyłącz „Pokaż GPS na karcie”, jeśli to Twoje tajne miejsce.')),
        p(tr('Na górze karty jest zdjęcie satelitarne okolicy: punkt nurkowania na rafie i najbliższa wyspa (albo atol) z nazwą. Mapa pobiera się z internetu; bez sieci karta jest bez mapy. Można ją wyłączyć przełącznikiem „Mapa okolicy”.')),
        h(tr('Logbook w PDF')),
        p(tr('Więcej → Logbook w PDF (albo ikona w Logbooku) tworzy plik A4: okładka z podsumowaniem, a potem każde nurkowanie z profilem, miejscem, GPS i notatkami. Puste pole na podpis partnera albo pieczątkę centrum dodaje się tylko na życzenie, do wydruku.')),
        list(tr('Wybierz wszystkie nurkowania albo ostatni wyjazd, wpisz imię i nazwisko na okładkę i zdecyduj, czy pokazać GPS i pole na podpis.')),
        p(tr('Przy każdym nurkowaniu z GPS jest mała mapa okolicy: zbliżenie na rafę i najbliższą wyspę albo atol z nazwą (przełącznik „Mapa okolicy”). Mapy pobierają się przy tworzeniu PDF, więc potrzebny jest internet.')),
      ],
    },
    {
      id: 'nofly',
      icon: 'airplane-outline',
      title: tr('Nie leć przed'),
      blocks: [
        p(tr('Pasek na Starcie pokazuje, kiedy najwcześniej możesz lecieć samolotem po ostatnim nurkowaniu. Stuknij go, żeby zobaczyć powód.')),
        list(
          tr('12 h po jednym nurkowaniu bez dekompresji.'),
          tr('18 h po kilku nurkowaniach albo nurkowaniu kilka dni z rzędu.'),
          tr('24 h po nurkowaniu z obowiązkową dekompresją.'),
        ),
        p(tr('To minimalne przerwy wg zaleceń DAN. Ważniejszy jest czas no-fly pokazany przez komputer nurkowy. Pasek znika, gdy czas minie.')),
      ],
    },
    {
      id: 'world',
      icon: 'earth-outline',
      title: tr('Mój świat i statystyki'),
      open: { label: tr('Mój świat'), href: '/world' },
      blocks: [
        p(tr('Mój świat to mapa krajów, w których nurkowałeś, z punktami nurkowań, liczbą kontynentów i wykresami: nurkowania w czasie, głębokość, długość i temperatura wody.')),
        list(
          tr('Stuknij kraj na mapie albo na liście na Starcie, a Logbook pokaże jego nurkowania. Stuknij punkt, żeby zobaczyć szczegóły, a słupek wykresu, żeby zobaczyć liczbę i przejść do nurkowań z tego miesiąca lub roku.'),
          tr('Kraj liczy się z miejsca albo z GPS nurkowania. Nurkowania bez miejsca przypisz w Logbooku.'),
          tr('Mapa na Starcie otwiera pełną mapę nurkowań, z której przejdziesz do każdego nurkowania.'),
          tr('Statystyki: rekordy (najgłębsze, najdłuższe, najzimniejsze), wynurzanie, lata, kraje i najczęstsze miejsca.'),
        ),
      ],
    },
    {
      id: 'settings',
      icon: 'settings-outline',
      title: tr('Ustawienia i komputery'),
      open: { label: tr('Ustawienia'), href: '/settings' },
      blocks: [
        list(
          tr('Język: polski albo angielski, domyślnie język telefonu.'),
          tr('Wygląd: jasny, ciemny albo automatyczny. Nowe kolory widać po ponownym uruchomieniu aplikacji.'),
          tr('Komputery nurkowe: stuknij komputer, żeby zmienić jego nazwę, następnym razem zgrać wszystko od nowa albo zapomnieć parowanie (PIN).'),
          tr('Miejsca od użytkowników: co pokazujesz wszystkim i co jest od innych.'),
        ),
      ],
    },
    {
      id: 'updates',
      icon: 'sparkles-outline',
      title: tr('Aktualizacje'),
      open: { label: tr('Co nowego'), href: '/changelog' },
      blocks: [
        p(tr('Większość nowości przychodzi sama, w tle, a aplikacja pokazuje wtedy baner nowej wersji. Większe zmiany wymagają nowego APK.')),
        list(
          tr('Więcej → O aplikacji → „Sprawdź aktualizacje” sprawdza od razu.'),
          tr('„Pobierz najnowszy APK” otwiera plik do instalacji. Instalacja na obecną wersję zachowuje logbook.'),
          tr('„Co nowego” pokazuje historię zmian.'),
        ),
      ],
    },
    {
      id: 'privacy',
      icon: 'lock-closed-outline',
      title: tr('Prywatność'),
      blocks: [
        list(
          tr('Logbook jest na Twoim telefonie. Bez logowania nic z niego nie trafia do internetu.'),
          tr('Kopia na Dysku Google leży na Twoim Dysku, w folderze „SafetyStop”. Aplikacja nie widzi innych Twoich plików.'),
          tr('Do wspólnej bazy trafia tylko to, co sam pokażesz: nazwa, region i GPS miejsca. Nurkowania, notatki i zdjęcia nigdy.'),
          tr('W grupie znajomi widzą tylko miejsca, które im udostępnisz, i Twoją nazwę.'),
          tr('Logowanie do DiveCloud jest zapisane w bezpiecznym schowku telefonu i służy tylko do pobrania Twoich nurkowań.'),
        ),
      ],
    },
    {
      id: 'faq',
      icon: 'help-buoy-outline',
      title: tr('Problemy i pytania'),
      open: { label: tr('Diagnostyka'), href: '/diagnostics' },
      blocks: [
        qa(tr('Telefon nie znajduje komputera nurkowego'), tr('Sprawdź, czy Bluetooth jest włączony w telefonie i w zegarku (zegarek często wyłącza go po chwili), a aplikacja ma zgodę na Bluetooth i urządzenia w pobliżu. Trzymaj zegarek blisko telefonu i spróbuj ponownie.')),
        qa(tr('Zgrywanie się przerywa albo PIN nie działa'), tr('W Ustawieniach stuknij komputer → „Zapomnij parowanie (PIN)” i połącz się ponownie. Jeśli to nie pomoże, usuń zegarek z urządzeń Bluetooth w ustawieniach telefonu.')),
        qa(tr('Nie ma mojego komputera na liście'), tr('O aplikacji → Obsługiwane komputery pokazuje wszystkie modele. Komputery Cressi nie są jeszcze obsługiwane. Nurkowania z innych komputerów zaimportujesz z pliku UDDF.')),
        qa(tr('Nurkowanie ma złą godzinę'), tr('Zegar w komputerze był źle ustawiony. Na ekranie nurkowania wybierz godzinę z telefonu albo „Popraw godzinę”, dla jednego nurkowania lub całego wyjazdu.')),
        qa(tr('GPS jest w złym miejscu'), tr('Stuknij „Gdzie to było?” i wybierz miejsce z bazy: nurkowanie dostanie GPS miejsca. Możesz też wskazać pozycję na mapie.')),
        qa(tr('Zmieniam telefon'), tr('Na starym telefonie: Konto i chmura → „Wyślij kopię teraz”. Na nowym: zaloguj się tym samym kontem Google i przywróć kopię z Dysku.')),
        qa(tr('Czy import albo ponowne zgranie nadpisze moje dane?'), tr('Nie. Ręcznie wpisane GPS, miejsca, notatki i wybrane godziny zostają, a przed każdą większą zmianą aplikacja robi kopię.')),
        qa(tr('Skąd wziął się SafetyStop?'), tr('Powstał na Malediwach, podczas nurkowego safari: pisany promptami na telefonie, na łodzi, w przerwach między nurkowaniami z mantami, rekinami i płaszczkami. Całą historię i ilustrację znajdziesz w „O aplikacji”.')),
        qa(tr('Coś nie działa i chcę to zgłosić'), tr('O aplikacji → Diagnostyka: komunikaty z ostatniego zgrywania i log, który możesz udostępnić. Po awarii na Starcie pojawi się karta z logiem błędu.')),
      ],
    },
  ];
}
