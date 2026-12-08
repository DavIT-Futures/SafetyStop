import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge, Button, Card, SectionTitle } from '@/components/ui';
import { deletePosition, DiveTime, listDiveTimes, listPositions } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { formatDate, formatTime } from '@/dive/summary';
import { applyMatches, saveBoatPosition } from '@/import/apply';
import { matchFixes, parseImport, ParsedImport } from '@/import/gpsImport';
import { colors, space } from '@/theme';

type Loaded = ParsedImport & { fileName: string };

/** Import GPS and dive sites from Google Maps Timeline, UDDF or Subsurface; positions saved on the boat. */
export default function ImportScreen() {
  const dives = useQuery(listDiveTimes);
  const positions = useQuery(listPositions);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const all = useMemo(() => dives.data ?? [], [dives.data]);
  const noGps = all.filter((d) => d.lat === null).length;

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

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setBusy('Czytam plik…');
    setLoaded(null);
    try {
      const text = await new File(asset.uri).text();
      // Parsing a large Timeline export takes a moment; let the spinner render first.
      await new Promise((r) => setTimeout(r, 50));
      const parsed = parseImport(text, asset.name);
      diag('IMPORT', `${asset.name}: ${parsed.label}, ${parsed.fixes.length} records`);
      if (!parsed.fixes.length) throw new Error('W pliku nie ma pozycji z datą.');
      setLoaded({ ...parsed, fileName: asset.name });
    } catch (e) {
      diag('IMPORT', `Failed: ${(e as Error).message}`);
      Alert.alert('Nie udało się wczytać pliku', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!loaded || !preview) return;
    setBusy('Zapisuję…');
    try {
      const r = await applyMatches(preview.matches, loaded.kind, overwrite);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Gotowe', `GPS: ${r.gps} nurk.${r.sites ? `\nMiejsca: ${r.sites} nurk.` : ''}`);
      setLoaded(null);
    } finally {
      setBusy(null);
    }
  };

  const saveHere = async () => {
    setBusy('Ustalam pozycję…');
    try {
      const r = await saveBoatPosition();
      if (!r) {
        Alert.alert('Brak GPS', 'Włącz lokalizację i zezwól aplikacji na dostęp do niej.');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        'Pozycja zapisana',
        r.matched ? `Przypisana do ${r.matched} nurk.` : 'Nurkowania z ±3 godzin od teraz dostaną tę pozycję przy zgrywaniu z komputera.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <Text style={styles.big}>
          {noGps} z {all.length}
        </Text>
        <Text style={styles.muted}>nurkowań bez GPS. Komputer nurkowy nie ma GPS: pozycję trzeba wziąć z telefonu.</Text>
      </Card>

      <SectionTitle>Oś czasu Google Maps</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>
          Jeśli oś czasu była włączona, telefon pamięta, gdzie był w czasie każdego nurkowania. Aplikacja dopasuje pozycje po godzinie.
        </Text>
        <Step n={1} text="Ustawienia telefonu → Lokalizacja → Usługi lokalizacji → Oś czasu" />
        <Step n={2} text="Eksportuj dane osi czasu → zapisz plik Timeline.json" />
        <Step n={3} text="Wybierz ten plik poniżej" />
        <Text style={styles.hint}>iPhone: Mapy Google → Ty → Oś czasu → ⋯ → Ustawienia lokalizacji → Eksportuj dane osi czasu.</Text>
      </Card>

      <SectionTitle>Plik z innej aplikacji</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>UDDF (MacDive, Diving Log, Subsurface, konwertery) albo Subsurface XML: dopasowanie po godzinie startu, z nazwą miejsca.</Text>
        <Text style={styles.hint}>
          DiverLog+ w telefonie nie eksportuje plików. DiverLog na komputerze (synchronizacja z DiveCloud) zapisuje ZXU bez współrzędnych miejsc.
        </Text>
      </Card>

      <Button title={busy ?? 'Wybierz plik (Timeline.json, .uddf, .xml)'} icon="document-outline" onPress={pickFile} loading={!!busy} />

      {loaded && preview ? (
        <Card style={{ gap: space.s }}>
          <View style={styles.row}>
            <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>
              {loaded.fileName}
            </Text>
            <Badge text={loaded.label} tone="info" />
          </View>
          <Text style={styles.muted}>
            {loaded.fixes.length} {loaded.kind === 'timeline' ? 'pozycji' : 'nurkowań'} · {formatDate(preview.first)} – {formatDate(preview.last)}
          </Text>
          <Text style={styles.result}>
            GPS dla {preview.gps.length} nurk.{preview.sites.length ? ` · miejsca dla ${preview.sites.length}` : ''}
          </Text>
          {preview.matches.slice(0, 8).map((m) => (
            <Text key={m.diveId} style={styles.match} numberOfLines={1}>
              {formatDate(m.datetime)} {formatTime(m.datetime)} → {m.fix.siteName ?? `${m.fix.lat?.toFixed(4)}, ${m.fix.lon?.toFixed(4)}`}
              {m.minutesOff ? ` (±${m.minutesOff} min)` : ''}
            </Text>
          ))}
          {preview.matches.length > 8 ? <Text style={styles.muted}>…i {preview.matches.length - 8} więcej</Text> : null}
          {preview.matches.length === 0 ? (
            <Text style={styles.muted}>Żadne nurkowanie nie pasuje czasowo do pozycji z pliku. Sprawdź, czy plik obejmuje daty nurkowań.</Text>
          ) : null}
          <Pressable onPress={() => setOverwrite(!overwrite)} style={styles.row}>
            <Ionicons name={overwrite ? 'checkbox' : 'square-outline'} size={20} color={colors.muted} />
            <Text style={styles.muted}>Nadpisz też GPS, który już jest</Text>
          </Pressable>
          <Button title="Zastosuj" icon="checkmark" onPress={apply} disabled={!preview.gps.length && !preview.sites.length} />
        </Card>
      ) : null}

      <SectionTitle>Pozycje zapisane na łodzi</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>
          Na łodzi przy miejscu nurkowym stuknij „Zapisz pozycję”. Nurkowania z ±3 godzin dostaną tę pozycję, także te zgrane później.
        </Text>
        <Button title="Zapisz pozycję teraz" icon="navigate" variant="secondary" onPress={saveHere} disabled={!!busy} />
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
  big: { color: colors.warning, fontSize: 32, fontWeight: '800' },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  result: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  match: { color: colors.text, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
});
