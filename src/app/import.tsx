import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { HelpIcon } from '@/components/HelpIcon';
import { DiveCloudSteps } from '@/components/DiveCloudSteps';
import { Badge, Button, Card, SectionTitle } from '@/components/ui';
import { backupNow, deletePosition, DiveTime, gpsStatus, listClockDives, listDiveTimes, listPositions, listSites, saveSite } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { formatDate, formatTime } from '@/dive/summary';
import { applyDiveCloud, applyMatches, applyTripOffsets, saveBoatPosition, tripOffsets } from '@/import/apply';
import { DiveCloudDive, formatOffset, htmlFromMht, isDiveCloudPage, matchDiveCloud, parseDiveCloud } from '@/import/divecloud';
import { matchFixes, parseImport, ParsedImport } from '@/import/gpsImport';
import { proposeSitePositions, SiteProposal } from '@/import/siteLookup';
import { isZxu, parseZxu } from '@/import/zxu';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

type Loaded = ParsedImport & { fileName: string };

/** Dive import: DiverLog+/DiveCloud and UDDF first, then GPS for the dives (Google Maps Timeline, sites by name, positions saved on the boat). */
export default function ImportScreen() {
  const dives = useQuery(listDiveTimes);
  const positions = useQuery(listPositions);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const clock = useQuery(listClockDives);
  const [dcDives, setDcDives] = useState<DiveCloudDive[]>([]);
  const [link, setLink] = useState('');

  const all = useMemo(() => dives.data ?? [], [dives.data]);
  const status = useQuery(gpsStatus);
  const sites = useQuery(listSites);
  const namedNoGps = useMemo(() => (sites.data ?? []).filter((x) => x.lat === null && x.diveCount > 0 && x.name.trim()), [sites.data]);
  const [proposals, setProposals] = useState<SiteProposal[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const findByName = async () => {
    setBusy(tr('Szukam…'));
    try {
      const found = await proposeSitePositions(namedNoGps, await listDiveTimes());
      setProposals(found);
      setPicked(new Set(found.filter((p) => p.confident).map((p) => p.site.id)));
    } finally {
      setBusy(null);
    }
  };
  const applyProposals = async () => {
    if (!proposals) return;
    setBusy(tr('Zapisuję…'));
    try {
      await backupNow('before-site-gps');
      for (const p of proposals.filter((x) => picked.has(x.site.id))) {
        await saveSite({
          id: p.site.id,
          name: p.site.name,
          region: p.site.region,
          lat: p.lat,
          lon: p.lon,
          notes: p.site.notes,
          country: p.cc,
          catalogId: p.catalogId,
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setProposals(null);
    } finally {
      setBusy(null);
    }
  };
  const [showMissing, setShowMissing] = useState(false);

  const preview = useMemo(() => {
    if (!loaded) return null;
    const byId = new Map<number, DiveTime>(all.map((d) => [d.id, d]));
    const matches = matchFixes(all, loaded.fixes);
    const gps = matches.filter((m) => m.fix.lat !== null && (overwrite || byId.get(m.diveId)?.lat === null));
    const sites = matches.filter((m) => m.fix.siteName && byId.get(m.diveId)?.siteId === null);
    const first = loaded.fixes[0]?.at;
    const last = loaded.fixes[loaded.fixes.length - 1]?.at;
    return { matches, gps, sites, first, last };
  }, [loaded, all, overwrite]);

  const dcMatches = useMemo(() => {
    const dives = clock.data ?? [];
    return dcDives.map((d) => ({ d, m: matchDiveCloud(d, dives) }));
  }, [dcDives, clock.data]);

  const addDiveCloud = (found: DiveCloudDive[]) =>
    setDcDives((prev) => {
      const key = (d: DiveCloudDive) => `${d.at}|${d.durationSec}|${d.maxDepth}`;
      const seen = new Set(prev.map(key));
      return [...prev, ...found.filter((d) => !seen.has(key(d)))];
    });

  const fetchLinks = async () => {
    const urls = link.match(/https?:\/\/\S+/g) ?? [];
    if (!urls.length) return;
    setBusy(tr('Pobieram z DiveCloud…'));
    const found: DiveCloudDive[] = [];
    const failed: string[] = [];
    for (const url of urls) {
      try {
        const res = await fetch(url);
        const html = await res.text();
        if (!isDiveCloudPage(html)) throw new Error(tr('to nie jest nurkowanie z DiveCloud'));
        found.push(parseDiveCloud(html, 'link'));
      } catch (e) {
        failed.push(`${url}: ${(e as Error).message}`);
        diag('IMPORT', `DiveCloud ${url}: ${(e as Error).message}`);
      }
    }
    addDiveCloud(found);
    setLink('');
    setBusy(null);
    if (failed.length) Alert.alert(tr('Nie wszystko się udało'), failed.join('\n'));
  };

  const applyDc = async () => {
    const matched = dcMatches.filter((x) => x.m).map((x) => x.m!);
    if (!matched.length) return;
    setBusy(tr('Zapisuję…'));
    try {
      const r = await applyDiveCloud(matched, overwrite);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDcDives([]);
      const groups = await tripOffsets(matched);
      const rest = groups.reduce((n, g) => n + g.ids.length, 0);
      const summary = tr('Godzina z telefonu: {times} · GPS: {gps} · miejsca: {sites}', { times: r.times, gps: r.gps, sites: r.sites });
      if (rest) {
        Alert.alert(tr('Zapisano'), tr('{summary}\n\nZegarek różni się od telefonu ({join}). Poprawić tak samo {rest} pozostałych nurkowań z tych wyjazdów?', { summary, join: groups.map((g) => formatOffset(g.offsetMin)).join(', '), rest }), [
          { text: tr('Nie'), style: 'cancel' },
          { text: tr('Popraw'), onPress: () => applyTripOffsets(groups) },
        ]);
      } else Alert.alert(tr('Zapisano'), summary);
    } finally {
      setBusy(null);
    }
  };

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: true });
    if (res.canceled || !res.assets?.length) return;
    setBusy(tr('Czytam plik…'));
    const dc: DiveCloudDive[] = [];
    for (const a of res.assets.slice(1)) {
      try {
        const text = await new File(a.uri).text();
        if (isZxu(text)) dc.push(parseZxu(text, a.name));
        else {
          const html = htmlFromMht(text);
          if (isDiveCloudPage(html)) dc.push(parseDiveCloud(html, 'file'));
        }
      } catch (e) {
        diag('IMPORT', `${a.name}: ${(e as Error).message}`);
      }
    }
    const asset = res.assets[0];
    setLoaded(null);
    try {
      const raw = await new File(asset.uri).text();
      if (isZxu(raw)) {
        dc.unshift(parseZxu(raw, asset.name));
        addDiveCloud(dc);
        return;
      }
      const page = htmlFromMht(raw);
      if (isDiveCloudPage(page)) {
        dc.unshift(parseDiveCloud(page, 'file'));
        addDiveCloud(dc);
        return;
      }
      addDiveCloud(dc);
      const text = raw;
      // Parsing a large Timeline export takes a moment; let the spinner render first.
      await new Promise((r) => setTimeout(r, 50));
      const parsed = parseImport(text, asset.name);
      diag('IMPORT', `${asset.name}: ${parsed.label}, ${parsed.fixes.length} records`);
      if (!parsed.fixes.length) throw new Error(tr('W pliku nie ma pozycji z datą.'));
      setLoaded({ ...parsed, fileName: asset.name });
    } catch (e) {
      diag('IMPORT', `Failed: ${(e as Error).message}`);
      Alert.alert(tr('Nie udało się wczytać pliku'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!loaded || !preview) return;
    setBusy(tr('Zapisuję…'));
    try {
      const r = await applyMatches(preview.matches, loaded.kind, overwrite);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(tr('Gotowe'), tr('GPS: {gps} nurk.{v}', { gps: r.gps, v: r.sites ? tr('\nMiejsca: {sites} nurk.', { sites: r.sites }) : '' }));
      setLoaded(null);
    } finally {
      setBusy(null);
    }
  };

  const saveHere = async () => {
    setBusy(tr('Ustalam pozycję…'));
    try {
      const r = await saveBoatPosition();
      if (!r) {
        Alert.alert(tr('Brak GPS'), tr('Włącz lokalizację i zezwól aplikacji na dostęp do niej.'));
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        tr('Pozycja zapisana'),
        r.matched ? tr('Przypisana do {matched} nurk.', { matched: r.matched }) : tr('Nurkowania z ±3 godzin od teraz dostaną tę pozycję przy zgrywaniu z komputera.'),
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.text}>{tr('Dodaj do logbooka nurkowania z innych aplikacji, a potem uzupełnij je o godzinę z telefonu, GPS i miejsce.')}</Text>

      <SectionTitle right={<HelpIcon topic="import" />}>{tr('DiverLog+ (DiveCloud)')}</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('Cała historia z DiverLog+, z profilami, godziną z telefonu, GPS i miejscami. Jak to zrobić:')}</Text>
        <DiveCloudSteps />
        <Button title={tr('Zaloguj do DiveCloud i pobierz wszystko')} icon="cloud-download" onPress={() => router.push('/divecloud')} />
        <Text style={styles.hint}>{tr('Albo pojedynczo: wklej link z „Udostępnij” w DiverLog+ (można kilka) lub wybierz zapisaną stronę .mht.')}</Text>
        <TextInput
          value={link}
          onChangeText={setLink}
          placeholder="https://www.divecloud.net/index.php/shares/…"
          placeholderTextColor={colors.muted}
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
        />
        <Button title={tr('Pobierz z linku')} icon="cloud-download-outline" variant="secondary" onPress={fetchLinks} disabled={!link.trim() || !!busy} />
        {dcMatches.length ? (
          <View style={{ gap: 6 }}>
            {dcMatches.map(({ d, m }) => (
              <View key={`${d.at}${d.durationSec}`} style={styles.row}>
                <Ionicons name={m ? 'checkmark-circle' : 'help-circle-outline'} size={18} color={m ? colors.accent : colors.warning} />
                <Text style={[styles.match, { flex: 1 }]} numberOfLines={2}>
                  {d.siteName ?? tr('Bez nazwy')} · {formatDate(d.at)} {formatTime(d.at)}
                  {m
                    ? Math.abs(m.offsetMin) > 2
                      ? tr(' · zegarek {time} ({offset})', { time: formatTime(m.watch), offset: formatOffset(m.offsetMin) })
                      : tr(' · ten sam czas')
                    : tr(' · nie znaleziono w logbooku')}
                  {d.lat !== null ? tr(' · GPS') : ''}
                </Text>
              </View>
            ))}
            <Button
              title={tr('Zapisz z DiverLog+ ({length})', { length: dcMatches.filter((x) => x.m).length })}
              icon="checkmark"
              onPress={applyDc}
              disabled={!dcMatches.some((x) => x.m) || !!busy}
            />
          </View>
        ) : null}
      </Card>

      <SectionTitle right={<HelpIcon topic="import" />}>{tr('Plik z innej aplikacji')}</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('UDDF (MacDive, Diving Log, Subsurface, konwertery) albo Subsurface XML: dopasowanie po godzinie startu, z nazwą miejsca.')}</Text>
        <Text style={styles.hint}>{tr('DiverLog na komputerze zapisuje ZXU bez współrzędnych miejsc: dla DiverLog+ użyj linków DiveCloud powyżej.')}</Text>
      </Card>

      <SectionTitle right={<HelpIcon topic="gps" />}>{tr('Oś czasu Google Maps')}</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('Jeśli oś czasu była włączona, telefon pamięta, gdzie był w czasie każdego nurkowania. Aplikacja dopasuje pozycje po godzinie.')}</Text>
        <Step n={1} text={tr('Ustawienia telefonu → Lokalizacja → Usługi lokalizacji → Oś czasu')} />
        <Step n={2} text={tr('Eksportuj dane osi czasu → zapisz plik Timeline.json')} />
        <Step n={3} text={tr('Wybierz ten plik poniżej')} />
        <Text style={styles.hint}>{tr('iPhone: Mapy Google → Ty → Oś czasu → ⋯ → Ustawienia lokalizacji → Eksportuj dane osi czasu.')}</Text>
      </Card>

      <Button title={busy ?? tr('Wybierz pliki (.zxu z DiveCloud, .mht, Timeline.json, .uddf)')} icon="document-outline" onPress={pickFile} loading={!!busy} />

      {loaded && preview ? (
        <Card style={{ gap: space.s }}>
          <View style={styles.row}>
            <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>
              {loaded.fileName}
            </Text>
            <Badge text={loaded.label} tone="info" />
          </View>
          <Text style={styles.muted}>
            {loaded.fixes.length} {loaded.kind === 'timeline' ? tr('pozycji') : tr('nurkowań')} · {formatDate(preview.first)} – {formatDate(preview.last)}
          </Text>
          <Text style={styles.result}>
            {tr('GPS dla {n} nurk.', { n: preview.gps.length })}
            {preview.sites.length ? tr(' · miejsca dla {length}', { length: preview.sites.length }) : ''}
          </Text>
          {preview.matches.slice(0, 8).map((m) => (
            <Text key={m.diveId} style={styles.match} numberOfLines={1}>
              {formatDate(m.datetime)} {formatTime(m.datetime)} → {m.fix.siteName ?? `${m.fix.lat?.toFixed(4)}, ${m.fix.lon?.toFixed(4)}`}
              {m.minutesOff ? tr(' (±{minutesOff} min)', { minutesOff: m.minutesOff }) : ''}
            </Text>
          ))}
          {preview.matches.length > 8 ? <Text style={styles.muted}>{tr('…i {v} więcej', { v: preview.matches.length - 8 })}</Text> : null}
          {preview.matches.length === 0 ? (
            <Text style={styles.muted}>{tr('Żadne nurkowanie nie pasuje czasowo do pozycji z pliku. Sprawdź, czy plik obejmuje daty nurkowań.')}</Text>
          ) : null}
          <Pressable onPress={() => setOverwrite(!overwrite)} style={styles.row}>
            <Ionicons name={overwrite ? 'checkbox' : 'square-outline'} size={20} color={colors.muted} />
            <Text style={styles.muted}>{tr('Nadpisz też GPS, który już jest')}</Text>
          </Pressable>
          <Button title={tr('Zastosuj')} icon="checkmark" onPress={apply} disabled={!preview.gps.length && !preview.sites.length} />
        </Card>
      ) : null}

      <SectionTitle right={<HelpIcon topic="gps" />}>{tr('GPS nurkowań')}</SectionTitle>
      {status.data ? (
        <Card style={{ gap: space.s }}>
          <Text style={styles.label}>{tr('Stan logbooka (to nie jest postęp zapisu)')}</Text>
          <Text style={styles.big}>{tr('GPS ma {withGps} z {total}', { withGps: status.data.withGps, total: status.data.total })}</Text>
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${status.data.total ? Math.round((status.data.withGps / status.data.total) * 100) : 0}%` }]} />
          </View>
          {status.data.missing.length ? (
            <>
              <Pressable onPress={() => setShowMissing(!showMissing)} style={styles.row}>
                <Text style={[styles.text, { flex: 1 }]}>{tr('Bez GPS: {length} ({length2} z nazwą miejsca,  {length3} bez nazwy). Pozycja pochodzi z telefonu, DiverLog+ albo miejsca.', { length: status.data.missing.length, length2: status.data.missing.filter((d) => d.siteName).length, length3: status.data.missing.filter((d) => !d.siteName).length })}</Text>
                <Ionicons name={showMissing ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
              </Pressable>
              {showMissing
                ? status.data.missing.slice(0, 60).map((d) => (
                    <Pressable key={d.id} onPress={() => router.push(`/dive/${d.id}`)} style={styles.row}>
                      <Ionicons name="location-outline" size={16} color={colors.warning} />
                      <Text style={[styles.match, { flex: 1 }]} numberOfLines={1}>
                        {formatDate(d.datetime)} {formatTime(d.datetime)} · {d.maxDepth?.toFixed(1) ?? '–'} m{d.siteName ? tr(' · {siteName} (miejsce bez GPS)', { siteName: d.siteName }) : ''}
                      </Text>
                      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                    </Pressable>
                  ))
                : null}
            </>
          ) : (
            <Text style={styles.text}>{tr('Wszystkie nurkowania mają pozycję.')}</Text>
          )}
          {namedNoGps.length ? (
            <View style={styles.finder}>
              <Text style={styles.text}>
                {tr('{n} {places} nazwę bez GPS ({dives} nurk.): {names}', {
                  n: namedNoGps.length,
                  places: namedNoGps.length === 1 ? tr('miejsce ma') : tr('miejsc ma'),
                  dives: namedNoGps.reduce((n, x) => n + x.diveCount, 0),
                  names: namedNoGps.map((x) => x.name).join(', '),
                })}
              </Text>
              {proposals === null ? (
                <Button title={tr('Znajdź GPS po nazwie')} icon="search" variant="secondary" onPress={findByName} loading={busy === tr('Szukam…')} />
              ) : (
                <>
                  {proposals.map((p) => (
                    <Pressable key={p.site.id} onPress={() => toggle(p.site.id)} style={styles.row}>
                      <Ionicons name={picked.has(p.site.id) ? 'checkbox' : 'square-outline'} size={20} color={colors.accent} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.match}>
                          {p.site.name} → {p.label}
                        </Text>
                        <Text style={styles.hint}>
                          {p.source === 'catalog' ? tr('baza miejsc') : p.source === 'web' ? tr('internet (OpenStreetMap)') : tr('wyszukiwarka map')}
                          {p.kmFromTrip !== null ? tr(' · {round} km od innych nurkowań z wyjazdu', { round: Math.round(p.kmFromTrip) }) : ''}
                          {p.confident ? '' : tr(' · sprawdź')}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                  {namedNoGps
                    .filter((x) => !proposals.some((p) => p.site.id === x.id))
                    .map((x) => (
                      <Pressable
                        key={x.id}
                        onPress={() => router.push({ pathname: '/site-edit', params: { id: String(x.id) } })}
                        style={styles.row}
                      >
                        <Ionicons name="help-circle-outline" size={20} color={colors.warning} />
                        <Text style={[styles.match, { flex: 1 }]}>{tr('{name}: nie znalazłem, wskaż na mapie', { name: x.name })}</Text>
                        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                      </Pressable>
                    ))}
                  {proposals.length ? (
                    <Button title={tr('Zapisz GPS ({size})', { size: picked.size })} icon="checkmark" onPress={applyProposals} disabled={!picked.size || !!busy} />
                  ) : null}
                </>
              )}
            </View>
          ) : null}
        </Card>
      ) : null}

      <SectionTitle right={<HelpIcon topic="gps" />}>{tr('Pozycje zapisane na łodzi')}</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('Na łodzi przy miejscu nurkowym stuknij „Zapisz pozycję”. Nurkowania z ±3 godzin dostaną tę pozycję, także te zgrane później.')}</Text>
        <Button title={tr('Zapisz pozycję teraz')} icon="navigate" variant="secondary" onPress={saveHere} disabled={!!busy} />
        {(positions.data ?? []).slice(0, 20).map((p) => (
          <View key={p.id} style={styles.row}>
            <Ionicons name="location" size={16} color={colors.accent} />
            <Text style={[styles.match, { flex: 1 }]}>
              {formatDate(p.at)} {formatTime(p.at)} · {p.lat.toFixed(4)}, {p.lon.toFixed(4)}
            </Text>
            <Pressable onPress={() => deletePosition(p.id)} hitSlop={10}>
              <Ionicons name="trash-outline" size={16} color={colors.muted} />
            </Pressable>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.stepNum}>
        <Text style={styles.stepText}>{n}</Text>
      </View>
      <Text style={[styles.text, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.m },
  big: { color: colors.text, fontSize: 24, fontWeight: '800' },
  label: { color: colors.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  finder: { gap: space.s, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.s },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: colors.accent },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  input: {
    color: colors.text,
    fontSize: 14,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: space.m,
    minHeight: 44,
  },
  result: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  match: { color: colors.text, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
});
