import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { DivePhotos } from '@/components/DivePhotos';
import { DiveTimeCard } from '@/components/DiveTimeCard';
import { ProfileChart, ProfileLegend } from '@/components/ProfileChart';
import { Button, Card, Row, SectionTitle, Stat } from '@/components/ui';
import { adoptCatalogSite, DiveDetail, getDive, getPreviousDive, listSites, TRASH_KEEP_DAYS, updateDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { adoptCommunitySite, listCommunitySites, syncCommunity } from '@/cloud/community';
import { CHOICE_ICON, SiteChoiceRow } from '@/components/SiteChoiceRow';
import { Choice, nearbyChoices } from '@/data/nearby';
import { countryName } from '@/data/catalog';
import { analyzeDive, surfaceIntervalMin } from '@/dive/analysis';
import { placeConflict } from '@/dive/place';
import { flag } from '@/dive/stats';
import { confirmRestore, confirmTrash } from '@/dive/restore';
import { formatDate, formatDepth, formatInterval, formatMinutes } from '@/dive/summary';
import { colors, space } from '@/theme';

import { HelpIcon } from '@/components/HelpIcon';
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
      ? { lat: dive.lat, lon: dive.lon, source: dive.gpsSource === 'phone' ? tr('z telefonu') : dive.gpsSource === 'manual' ? tr('ręcznie') : dive.gpsSource === 'site' ? tr('z miejsca') : null }
      : dive.siteLat !== null && dive.siteLon !== null
        ? { lat: dive.siteLat, lon: dive.siteLon, source: tr('z miejsca') }
        : null;
  const hasPosition = position !== null;
  // GPS in another country than the site says (a wrong position from an import).
  const conflict = position ? placeConflict({ lat: position.lat, lon: position.lon, region: dive.siteRegion, country: dive.siteCountry }) : null;

  const openProfile = () => router.push({ pathname: '/profile', params: { id: String(dive.id) } });

  const confirmDelete = () => confirmTrash(dive.id, () => router.back());

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title: dive.deletedAt ? tr('Nurkowanie w koszu') : tr('Nurkowanie #{number}', { number: dive.number }),
          headerRight: () => (
            <View style={styles.headerIcons}>
              <Pressable onPress={() => router.push({ pathname: '/dive-card', params: { id: String(dive.id) } })} hitSlop={12} accessibilityLabel={tr('Karta nurkowania')}>
                <Ionicons name="share-social-outline" size={22} color={colors.accent} />
              </Pressable>
              {dive.deletedAt ? null : (
                <Pressable onPress={confirmDelete} hitSlop={12} accessibilityLabel={tr('Przenieś do kosza')}>
                  <Ionicons name="trash-outline" size={22} color={colors.muted} />
                </Pressable>
              )}
              <HelpIcon topic="logbook" size={22} />
            </View>
          ),
        }}
      />

      {dive.deletedAt ? (
        <Card style={styles.trashCard}>
          <Ionicons name="trash" size={22} color={colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.siteName}>{tr('To nurkowanie jest w koszu')}</Text>
            <Text style={styles.siteMeta}>
              {tr('Nie liczy się do logbooka. Usunę je na zawsze: {date}', { date: formatDate(new Date(Date.parse(dive.deletedAt.replace(' ', 'T') + 'Z') + TRASH_KEEP_DAYS * 86400000).toISOString()) })}
            </Text>
          </View>
          <Pressable onPress={() => void confirmRestore(dive.id)} hitSlop={8}>
            <Text style={styles.expandText}>{tr('Przywróć')}</Text>
          </Pressable>
        </Card>
      ) : null}

      <View style={styles.marks}>
        <Pressable
          onPress={() => updateDive(dive.id, { favorite: dive.favorite ? 0 : 1 })}
          style={({ pressed }) => [styles.mark, dive.favorite && { borderColor: colors.error }, pressed && { opacity: 0.7 }]}
          hitSlop={4}
        >
          <Ionicons name={dive.favorite ? 'heart' : 'heart-outline'} size={18} color={colors.error} />
          <Text style={styles.markText}>{dive.favorite ? tr('Ulubione') : tr('Dodaj do ulubionych')}</Text>
        </Pressable>
        <Pressable
          onPress={() => updateDive(dive.id, { needsFix: dive.needsFix ? 0 : 1 })}
          style={({ pressed }) => [styles.mark, dive.needsFix && { borderColor: colors.warning }, pressed && { opacity: 0.7 }]}
          hitSlop={4}
        >
          <Ionicons name={dive.needsFix ? 'flag' : 'flag-outline'} size={18} color={colors.warning} />
          <Text style={styles.markText}>{tr('Do poprawy')}</Text>
        </Pressable>
      </View>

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

      {conflict ? (
        <Card style={styles.conflictCard} onPress={() => router.push({ pathname: '/site-picker', params: { diveId: String(dive.id), q: dive.siteName ?? '' } })}>
          <Ionicons name="warning-outline" size={22} color={colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.siteName}>{tr('GPS w innym kraju')}</Text>
            <Text style={styles.siteMeta}>
              {tr('GPS: {gps}, kraj miejsca: {expected}. Stuknij i wybierz miejsce z bazy, a nurkowanie dostanie jego GPS.', {
                gps: `${flag(conflict.gps)} ${countryName(conflict.gps) ?? conflict.gps}`,
                expected: `${flag(conflict.expected)} ${countryName(conflict.expected) ?? conflict.expected}`,
              })}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Card>
      ) : null}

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

      <SectionTitle right={<HelpIcon topic="profile" />}>{tr('Wynurzanie')}</SectionTitle>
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

/**
 * For a dive with a GPS position but no site: the nearest of my sites, the
 * world catalog and sites from other users, one tap to assign. Five at first,
 * then 30 more per tap, and back to five.
 */
const FIRST = 5;
const STEP = 30;

function SiteSuggestions({ dive }: { dive: DiveDetail }) {
  const sites = useQuery(listSites);
  const community = useQuery(listCommunitySites);
  const [extra, setExtra] = useState(0);
  const pos = dive.lat !== null && dive.lon !== null ? { lat: dive.lat, lon: dive.lon } : null;

  useEffect(() => {
    if (pos && !dive.siteId) syncCommunity();
  }, [pos !== null, dive.siteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => {
    if (!pos || dive.siteId) return [];
    return nearbyChoices(pos, sites.data ?? [], community.data ?? [], { limit: FIRST + extra + 1, maxKm: extra ? 300 : 150 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sites.data, community.data, dive.siteId, dive.lat, dive.lon, extra]);

  const first = all.slice(0, FIRST).filter((c) => (c.km ?? Infinity) <= (c.kind === 'mine' ? 5 : 10));
  const shown = extra ? all.slice(0, FIRST + extra) : first;
  const hasMore = all.length > shown.length;
  if (!all.length) return null;

  const pick = async (c: Choice) => {
    const siteId = c.kind === 'mine' ? c.site.id : c.kind === 'catalog' ? await adoptCatalogSite(c.entry) : await adoptCommunitySite(c.entry);
    await updateDive(dive.id, { siteId });
  };

  return (
    <Card>
      <Pressable onPress={() => router.push({ pathname: '/site-picker', params: { diveId: String(dive.id) } })} style={({ pressed }) => [styles.suggestHead, pressed && { opacity: 0.7 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.suggestTitle}>{tr('Gdzie to było?')}</Text>
          <Text style={styles.hint}>{tr('Na podstawie położenia telefonu przy zgrywaniu. Stuknij, żeby wybrać z wszystkich miejsc.')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
      {shown.map((c) => (
        <SiteChoiceRow key={c.key} choice={c} onPress={() => pick(c)} />
      ))}
      <View style={styles.moreRow}>
        {hasMore ? (
          <Pressable style={({ pressed }) => [styles.expand, styles.more, pressed && { opacity: 0.7 }]} onPress={() => setExtra((n) => (n ? n + STEP : first.length + STEP - FIRST))}>
            <Ionicons name="chevron-down" size={16} color={colors.accent} />
            <Text style={styles.expandText}>{tr('Pokaż kolejne {n}', { n: STEP })}</Text>
          </Pressable>
        ) : null}
        {extra ? (
          <Pressable style={({ pressed }) => [styles.expand, styles.more, pressed && { opacity: 0.7 }]} onPress={() => setExtra(0)}>
            <Ionicons name="chevron-up" size={16} color={colors.accent} />
            <Text style={styles.expandText}>{tr('Zwiń')}</Text>
          </Pressable>
        ) : null}
      </View>
      {extra ? <ChoiceLegend /> : null}
    </Card>
  );
}

/** What the icons mean. */
function ChoiceLegend() {
  return (
    <View style={styles.legend}>
      {(['mine', 'catalog', 'community'] as const).map((k) => (
        <View key={k} style={styles.legendItem}>
          <Ionicons name={CHOICE_ICON[k].name} size={14} color={CHOICE_ICON[k].color} />
          <Text style={styles.legendText}>{k === 'mine' ? tr('moje') : k === 'catalog' ? tr('baza miejsc') : tr('od użytkowników')}</Text>
        </View>
      ))}
    </View>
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
  marks: { flexDirection: 'row', gap: space.s },
  mark: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingVertical: 8,
  },
  markText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  siteCardTodo: { borderColor: colors.warning, borderWidth: 1.5 },
  conflictCard: { flexDirection: 'row', alignItems: 'center', gap: space.m, borderColor: colors.warning, borderWidth: 1.5 },
  trashCard: { flexDirection: 'row', alignItems: 'center', gap: space.m, borderColor: colors.warning, borderWidth: 1.5 },
  siteName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  siteMeta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  hint: { color: colors.muted, fontSize: 12, marginTop: space.s },
  suggestTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  suggestHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  more: { marginTop: space.s, paddingVertical: space.xs },
  moreRow: { flexDirection: 'row', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.m, marginTop: space.s },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendText: { color: colors.muted, fontSize: 12 },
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
