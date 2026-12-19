import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useGoogleUser } from '@/cloud/google';
import { Logo } from '@/components/brand/Logo';
import { Button, Card, Segmented } from '@/components/ui';
import { DiveDetail, getDive, listDives, listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { plural, tr } from '@/i18n';
import { logbookHtml, PDF_MAP, type PdfMaps } from '@/share/logbookPdf';
import { placeMap, placeMapSvg } from '@/share/placeMap';
import { colors, radius, space } from '@/theme';

type Range = 'all' | 'trip' | 'year';

const DAY = 86400000;
const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** Dive days with gaps of at most 3 days, ending with the newest dive (as on the Start screen). */
function lastTrip(dives: { datetime: string | null }[]): { from: string; to: string } | null {
  const dated = dives.map((d) => d.datetime).filter((x): x is string => !!x).sort();
  if (!dated.length) return null;
  let i = dated.length - 1;
  while (i > 0 && day(dated[i]) - day(dated[i - 1]) <= 3 * DAY) i--;
  return { from: dated[i], to: dated[dated.length - 1] };
}

/** Dates of the dives in the PDF for its file name: one day, or first_last (not the export day). */
function fileRange(dives: { datetime: string | null }[]): string {
  const dated = dives.map((d) => d.datetime?.slice(0, 10)).filter((x): x is string => !!x).sort();
  if (!dated.length) return new Date().toISOString().slice(0, 10);
  const from = dated[0];
  const to = dated[dated.length - 1];
  return from === to ? from : `${from}_${to}`;
}

/** Maps of the dive spots (one per place), skipped quietly when offline. */
async function diveMaps(dives: DiveDetail[], progress: (done: number, all: number) => void): Promise<PdfMaps> {
  const byDive = new Map<number, string>();
  const places = new Map<string, { lat: number; lon: number; name: string | null }>();
  for (const d of dives) {
    const lat = d.lat ?? d.siteLat;
    const lon = d.lon ?? d.siteLon;
    if (lat === null || lon === null) continue;
    const key = `${lat.toFixed(4)},${lon.toFixed(4)}|${d.siteName ?? ''}`;
    byDive.set(d.id, key);
    places.set(key, { lat, lon, name: d.siteName });
  }
  const defs = new Map<string, string>();
  let done = 0;
  let failed = 0;
  for (const [key, p] of places) {
    progress(done, places.size);
    const m = await placeMap(p, PDF_MAP);
    done++;
    if (m) defs.set(key, placeMapSvg(m, p.name));
    else if (++failed >= 3 && !defs.size) break; // no network: don't wait for every place
  }
  return { defs, byDive, w: PDF_MAP.w, h: PDF_MAP.h };
}

/** Logbook as a PDF to print, stamp at the dive centre or send. */
export default function LogbookPdfScreen() {
  const dives = useQuery(listDives);
  const user = useGoogleUser();
  const [range, setRange] = useState<Range>('all');
  const [diver, setDiver] = useState<string | null>(null);
  const [showGps, setShowGps] = useState(true);
  const [stamps, setStamps] = useState(true);
  const [showMap, setShowMap] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const all = dives.data ?? [];
  const trip = lastTrip(all);
  const year = new Date().getFullYear().toString();
  const chosen = all.filter((d) =>
    range === 'all' ? true : range === 'year' ? d.datetime?.startsWith(year) : trip && d.datetime && d.datetime >= trip.from && d.datetime <= trip.to,
  );
  const name = diver ?? user?.user.name ?? '';

  const make = async () => {
    if (!chosen.length) return;
    try {
      setBusy(tr('Zbieram nurkowania…'));
      const details: DiveDetail[] = [];
      for (const d of chosen) {
        const full = await getDive(d.id);
        if (full) details.push(full);
      }
      const sites = await listSites();
      const maps = showMap ? await diveMaps(details, (done, all) => setBusy(tr('Pobieram mapy… {done}/{all}', { done, all }))) : undefined;
      setBusy(tr('Tworzę PDF…'));
      const html = logbookHtml(details, sites, { diver: name.trim(), showGps, stamps, title: tr('Logbook nurkowy') }, maps);
      const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
      const out = new File(Paths.cache, `SafetyStop-logbook-${fileRange(chosen)}.pdf`);
      if (out.exists) out.delete();
      new File(uri).move(out);
      setBusy(null);
      await Sharing.shareAsync(out.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: tr('Logbook w PDF') });
    } catch (e) {
      Alert.alert(tr('Nie udało się'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <Logo size={56} />
        <Text style={styles.heroText}>
          {tr('Okładka z podsumowaniem, a potem każde nurkowanie z profilem, mapą okolicy, miejscem, GPS, notatkami i polem na podpis partnera albo pieczątkę centrum. Format A4.')}
        </Text>
      </View>

      <Text style={styles.label}>{tr('Które nurkowania')}</Text>
      <Segmented<Range>
        value={range}
        onChange={setRange}
        options={[
          { value: 'all', label: tr('Wszystkie') },
          { value: 'trip', label: tr('Ostatni wyjazd') },
          { value: 'year', label: year },
        ]}
      />
      <Text style={styles.count}>{`${chosen.length} ${plural(chosen.length, 'nurkowanie', 'nurkowania', 'nurkowań')}`}</Text>

      <Text style={styles.label}>{tr('Nurek na okładce')}</Text>
      <TextInput
        value={name}
        onChangeText={setDiver}
        placeholder={tr('Imię i nazwisko')}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />

      <Card>
        <View style={styles.row}>
          <Text style={styles.rowText}>{tr('Współrzędne GPS')}</Text>
          <Switch value={showGps} onValueChange={setShowGps} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#FFFFFF" />
        </View>
        <View style={styles.row}>
          <Text style={styles.rowText}>{tr('Mapa okolicy (rafa i najbliższa wyspa)')}</Text>
          <Switch value={showMap} onValueChange={setShowMap} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#FFFFFF" />
        </View>
        <View style={styles.row}>
          <Text style={styles.rowText}>{tr('Pole na podpis / pieczątkę')}</Text>
          <Switch value={stamps} onValueChange={setStamps} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#FFFFFF" />
        </View>
      </Card>

      <Button title={busy ?? tr('Utwórz PDF')} icon="document-text-outline" onPress={make} loading={!!busy} disabled={!chosen.length} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.s, paddingBottom: 48 },
  hero: { flexDirection: 'row', gap: space.m, alignItems: 'center', marginBottom: space.s },
  heroText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 19 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: space.m },
  count: { color: colors.text, fontSize: 14, fontWeight: '600', marginTop: 2 },
  input: {
    color: colors.text,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: 10,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  rowText: { color: colors.text, fontSize: 15, flex: 1, marginRight: space.s },
});
