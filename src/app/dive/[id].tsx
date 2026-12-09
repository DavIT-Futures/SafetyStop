import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { DivePhotos } from '@/components/DivePhotos';
import { DiveTimeCard } from '@/components/DiveTimeCard';
import { ProfileChart, ProfileLegend } from '@/components/ProfileChart';
import { Button, Card, Row, SectionTitle, Stat } from '@/components/ui';
import { adoptCatalogSite, deleteDive, DiveDetail, getDive, getPreviousDive, listSites, updateDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { nearestCatalog } from '@/data/catalog';
import { analyzeDive, distanceKm, surfaceIntervalMin } from '@/dive/analysis';
import { formatDistance } from '@/location';
import { formatDepth, formatInterval, formatMinutes } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

export default function DiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const diveId = Number(id);
  const { data: dive, loading } = useQuery(() => getDive(diveId), [diveId]);
  const previous = useQuery(() => getPreviousDive(dive?.datetime ?? null), [dive?.datetime]);
  const analysis = useMemo(() => (dive ? analyzeDive(dive.raw) : null), [dive]);

  if (!dive || !analysis) {
    return <View style={styles.screen}>{loading ? null : <Text style={styles.muted}>{tr('Nie znaleziono nurkowania.')}</Text>}</View>;
  }

  const raw = dive.raw;
  const interval = surfaceIntervalMin(previous.data ?? null, dive.datetime);
  const gas = raw.gasmixes[0];
  const tank = raw.tanks[0];
  const tooFast = analysis.fastAscents.length > 0;
  const position =
    dive.lat !== null && dive.lon !== null
      ? { lat: dive.lat, lon: dive.lon, source: dive.gpsSource === 'phone' ? tr('z telefonu') : dive.gpsSource === 'manual' ? tr('ręcznie') : null }
      : dive.siteLat !== null && dive.siteLon !== null
        ? { lat: dive.siteLat, lon: dive.siteLon, source: tr('z miejsca') }
        : null;
  const hasPosition = position !== null;

  const openProfile = () => router.push({ pathname: '/profile', params: { id: String(dive.id) } });

  const confirmDelete = () =>
    Alert.alert(tr('Usunąć nurkowanie?'), tr('Zostanie usunięte z logbooka w telefonie. Przy pełnym ponownym zgraniu wróci z komputera.'), [
      { text: tr('Anuluj'), style: 'cancel' },
      {
        text: tr('Usuń'),
        style: 'destructive',
        onPress: async () => {
          await deleteDive(dive.id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title: tr('Nurkowanie #{number}', { number: dive.number }),
          headerRight: () => (
            <View style={styles.headerIcons}>
              <Pressable onPress={() => router.push({ pathname: '/dive-card', params: { id: String(dive.id) } })} hitSlop={12} accessibilityLabel={tr('Karta nurkowania')}>
                <Ionicons name="share-social-outline" size={22} color={colors.accent} />
              </Pressable>
              <Pressable onPress={confirmDelete} hitSlop={12}>
                <Ionicons name="trash-outline" size={22} color={colors.muted} />
              </Pressable>
            </View>
          ),
        }}
      />

      <Pressable onPress={() => router.push({ pathname: '/site-picker', params: { diveId: String(dive.id) } })}>
        <Card style={hasPosition ? styles.siteCard : { ...styles.siteCard, ...styles.siteCardTodo }}>
          <Ionicons name={hasPosition ? 'location' : 'location-outline'} size={24} color={hasPosition ? colors.accent : colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.siteName, !dive.siteName && styles.muted]} numberOfLines={1}>
              {dive.siteName ?? tr('Gdzie to było?')}
            </Text>
            <Text style={[styles.siteMeta, !hasPosition && { color: colors.warning }]} numberOfLines={1}>
              {position
                ? `${position.lat.toFixed(4)}, ${position.lon.toFixed(4)}${position.source ? ` · ${position.source}` : ''}`
                : dive.siteName
                  ? tr('Miejsce bez GPS: stuknij, żeby wybrać lub wskazać na mapie')
                  : tr('Stuknij, żeby wybrać miejsce i GPS')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Card>
      </Pressable>

      <SiteSuggestions dive={dive} />

      <DiveTimeCard dive={dive} />


      <Card>
        <View style={styles.stats}>
          <Stat label={tr('maks. głębokość')} value={formatDepth(dive.maxDepth)} unit="m" />
          <Stat label={tr('czas')} value={formatMinutes(dive.durationSec)} unit="min" />
          <Stat label={tr('średnia głęb.')} value={formatDepth(dive.avgDepth)} unit="m" />
          <Stat label={tr('min. temp.')} value={dive.tempMin !== null ? dive.tempMin.toFixed(0) : '–'} unit="°C" />
          <Stat label={tr('gaz')} value={gas ? (gas.o2 > 21.5 ? `EAN${Math.round(gas.o2)}` : tr('powietrze')) : '–'} />
          <Stat label={tr('przerwa')} value={interval !== null ? formatInterval(interval) : '–'} />
        </View>
      </Card>

      <SectionTitle
        right={
          <Pressable onPress={openProfile} hitSlop={8} style={styles.expand}>
            <Text style={styles.expandText}>{tr('Analizuj')}</Text>
            <Ionicons name="expand-outline" size={16} color={colors.accent} />
          </Pressable>
        }
      >
        {tr('Profil')}
      </SectionTitle>
      <Card onPress={openProfile}>
        <View pointerEvents="none">
          <ProfileChart analysis={analysis} />
        </View>
        <ProfileLegend hasFast={analysis.fastAscents.length > 0} hasAlarms={analysis.ascentEvents.length > 0} />
      </Card>
      <Button title={tr('Udostępnij kartę nurkowania')} icon="image-outline" variant="secondary" onPress={() => router.push({ pathname: '/dive-card', params: { id: String(dive.id) } })} />

      <SectionTitle>{tr('Wynurzanie')}</SectionTitle>
      <Card>
        <View style={styles.stats}>
          <Stat
            label={tr('najszybsze (na {fixed} m)', { fixed: analysis.maxAscentRateDepth.toFixed(0) })}
            value={analysis.maxAscentRate.toFixed(1)}
            unit="m/min"
            tone={tooFast ? 'dive' : undefined}
          />
          <Stat label={tr('alarmy komputera')} value={String(analysis.ascentEvents.length)} tone={analysis.ascentEvents.length ? 'dive' : undefined} />
          <Stat
            label={tr('przystanek 3–6 m')}
            value={formatMinutes(analysis.safetyStopSec)}
            unit="min"
            tone={analysis.safetyStopSec < 180 && (dive.maxDepth ?? 0) > 10 ? 'warning' : undefined}
          />
        </View>
        <Text style={styles.hint}>{tr('Limit komputerów Aqualung: 9 m/min do 18 m, 18 m/min głębiej. Prędkość liczona z ok. 10 s profilu, więc krótki ruch ręką jej nie zawyża.')}</Text>
        {analysis.fastAscents.map((s, i) => (
          <Text key={i} style={styles.fastItem}>{tr('• {minutes}–{minutes2} min: {fixed} m/min na {fixed2} m', { minutes: formatMinutes(s.from), minutes2: formatMinutes(s.to), fixed: s.maxRate.toFixed(1), fixed2: s.depth.toFixed(1) })}</Text>
        ))}
      </Card>

      <SectionTitle>{tr('Zdjęcia')}</SectionTitle>
      <DivePhotos diveId={dive.id} hasGps={dive.lat !== null} />

      <SectionTitle>{tr('Notatki')}</SectionTitle>
      <DiveNotes key={dive.id} id={dive.id} buddy={dive.buddy} notes={dive.notes} rating={dive.rating} />

      <SectionTitle>{tr('Szczegóły')}</SectionTitle>
      <View style={styles.details}>
        <Row label={tr('Komputer')} value={dive.deviceModel} />
        <Row
          label={tr('Położenie')}
          value={
            dive.lat !== null && dive.lon !== null
              ? `${dive.lat.toFixed(4)}, ${dive.lon.toFixed(4)}${dive.gpsSource === 'phone' ? tr(' (telefon)') : ''}`
              : dive.siteLat !== null && dive.siteLon !== null
                ? tr('{fixed}, {fixed2} (miejsce)', { fixed: dive.siteLat.toFixed(4), fixed2: dive.siteLon.toFixed(4) })
                : null
          }
        />
        <Row label={tr('Woda')} value={raw.water === 'fresh' ? tr('słodka') : raw.water === 'salt' ? tr('słona') : null} />
        {tank ? <Row label={tr('Ciśnienie w butli')} value={tank.beginPressure ? tr('{round} → {round2} bar', { round: Math.round(tank.beginPressure), round2: Math.round(tank.endPressure) }) : null} /> : null}
        <Row label={tr('Temperatura na powierzchni')} value={raw.tempSurface !== undefined ? `${raw.tempSurface.toFixed(0)}°C` : null} />
        <Row label={tr('Liczba próbek')} value={String(raw.samples.length)} />
      </View>
    </ScrollView>
  );
}

type Suggestion = { key: string; name: string; meta: string; km: number; pick: () => Promise<number> };

/**
 * For a dive with a GPS position but no site: nearest of my sites and of the
 * world catalog, one tap to assign.
 */
function SiteSuggestions({ dive }: { dive: DiveDetail }) {
  const sites = useQuery(listSites);
  const pos = dive.lat !== null && dive.lon !== null ? { lat: dive.lat, lon: dive.lon } : null;

  const suggestions = useMemo(() => {
    if (!pos || dive.siteId) return [];
    const mine: Suggestion[] = (sites.data ?? [])
      .filter((s) => s.lat !== null && s.lon !== null)
      .map((s) => ({ s, km: distanceKm(pos, { lat: s.lat!, lon: s.lon! }) }))
      .filter((x) => x.km <= 5)
      .sort((a, b) => a.km - b.km)
      .slice(0, 3)
      .map(({ s, km }) => ({
        key: `m${s.id}`,
        name: s.name,
        meta: tr('moje miejsce · {distance}', { distance: formatDistance(km) }),
        km,
        pick: async () => s.id,
      }));
    const taken = new Set((sites.data ?? []).map((s) => s.catalogId).filter(Boolean));
    const fromCatalog: Suggestion[] = nearestCatalog(pos, 5, 10)
      .filter((n) => !taken.has(n.item.id))
      .map((n) => ({
        key: n.item.id,
        name: n.item.name,
        meta: `${n.item.country ?? tr('baza OSM')} · ${formatDistance(n.km)}`,
        km: n.km,
        pick: () => adoptCatalogSite(n.item),
      }));
    return [...mine, ...fromCatalog].sort((a, b) => a.km - b.km).slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sites.data, dive.siteId, dive.lat, dive.lon]);

  if (!suggestions.length) return null;

  return (
    <Card>
      <Text style={styles.suggestTitle}>{tr('Gdzie to było?')}</Text>
      <Text style={styles.hint}>{tr('Na podstawie położenia telefonu przy zgrywaniu.')}</Text>
      {suggestions.map((s) => (
        <Pressable
          key={s.key}
          style={({ pressed }) => [styles.suggestRow, pressed && { opacity: 0.7 }]}
          onPress={async () => updateDive(dive.id, { siteId: await s.pick() })}
        >
          <Ionicons name="location-outline" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.suggestName}>{s.name}</Text>
            <Text style={styles.hint}>{s.meta}</Text>
          </View>
          <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
        </Pressable>
      ))}
    </Card>
  );
}

function DiveNotes(props: { id: number; buddy: string | null; notes: string | null; rating: number | null }) {
  const [buddy, setBuddy] = useState(props.buddy ?? '');
  const [notes, setNotes] = useState(props.notes ?? '');
  return (
    <View style={styles.inputs}>
      <TextInput
        style={styles.input}
        placeholder={tr('Partner (buddy)')}
        placeholderTextColor={colors.muted}
        value={buddy}
        onChangeText={setBuddy}
        onEndEditing={() => updateDive(props.id, { buddy: buddy.trim() || null })}
      />
      <TextInput
        style={[styles.input, styles.notes]}
        placeholder={tr('Co widziałeś, warunki, prąd…')}
        placeholderTextColor={colors.muted}
        value={notes}
        onChangeText={setNotes}
        onEndEditing={() => updateDive(props.id, { notes: notes.trim() || null })}
        multiline
      />
      <View style={styles.rating}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} hitSlop={6} onPress={() => updateDive(props.id, { rating: props.rating === n ? null : n })}>
            <Ionicons name={(props.rating ?? 0) >= n ? 'star' : 'star-outline'} size={28} color={colors.warning} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  expand: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  expandText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.m, paddingBottom: 48 },
  muted: { color: colors.muted },
  date: { color: colors.muted, fontSize: 15 },
  siteCard: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m },
  headerIcons: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  siteCardTodo: { borderColor: colors.warning, borderWidth: 1.5 },
  siteName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  siteMeta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  hint: { color: colors.muted, fontSize: 12, marginTop: space.s },
  suggestTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  suggestName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  fastItem: { color: colors.dive, fontSize: 13, marginTop: 4 },
  inputs: { gap: space.s },
  input: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 16,
    padding: space.m,
  },
  notes: { minHeight: 90, textAlignVertical: 'top' },
  rating: { flexDirection: 'row', gap: space.s, paddingVertical: space.s },
  details: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
});
