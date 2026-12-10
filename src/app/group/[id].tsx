import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  applyMerge,
  deleteGroup,
  getGroup,
  Group,
  inviteLink,
  leaveGroup,
  listMembers,
  listSharedSites,
  Member,
  MergeItem,
  planMerge,
  renameGroup,
  SharedSite,
} from '@/cloud/groups';
import { HelpIcon } from '@/components/HelpIcon';
import { Badge, Button, Card, SectionTitle, Segmented } from '@/components/ui';
import { listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { plural, tr } from '@/i18n';
import { colors, radius, space } from '@/theme';

type Filter = 'useful' | 'all';

/** One group: invite, what friends share, what I share, members. */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mySites = useQuery(listSites);
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [shared, setShared] = useState<SharedSite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('useful');
  const [renaming, setRenaming] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const g = await getGroup(id);
      if (!g) {
        setError(tr('Nie należysz już do tej grupy.'));
        return;
      }
      const [m, s] = await Promise.all([listMembers(g), listSharedSites(g.id)]);
      setGroup(g);
      setMembers(m);
      setShared(s);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const plan = useMemo(() => (shared && mySites.data ? planMerge(shared, mySites.data) : []), [shared, mySites.data]);
  const fill = plan.filter((p) => p.kind === 'fillGps');
  const fresh = plan.filter((p) => p.kind === 'new');
  const freshWithGps = fresh.filter((p) => p.shared.lat !== null);
  const mineShared = (shared ?? []).filter((s) => s.isMine);
  const statusOf = useMemo(() => new Map(plan.map((p) => [p.shared.id, p])), [plan]);

  const invite = async () => {
    if (!group) return;
    const link = inviteLink(group.inviteCode);
    await Share.share({
      message: tr('Dołącz do mojej grupy „{name}” w SafetyStop, żebyśmy mieli wspólną bazę miejsc nurkowych.\n\nKod: {code}\n{link}', {
        name: group.name,
        code: group.inviteCode,
        link,
      }),
    }).catch(() => {});
  };

  const copyCode = async () => {
    if (!group) return;
    await Clipboard.setStringAsync(group.inviteCode);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const take = (items: MergeItem[], label: string) => {
    const filled = items.filter((i) => i.kind === 'fillGps').length;
    const added = items.filter((i) => i.kind === 'new').length;
    const parts = [
      filled ? tr('GPS dostanie {n} z Twoich miejsc. Pozycji, które już masz, nic nie zmieni.', { n: filled }) : null,
      added ? tr('Nowe miejsca do dodania: {n}.', { n: added }) : null,
      tr('Przed zmianą zrobię kopię logbooka.'),
    ].filter(Boolean);
    Alert.alert(label, parts.join('\n\n'), [
      { text: tr('Anuluj'), style: 'cancel' },
      {
        text: tr('Weź'),
        onPress: async () => {
          setBusy('take');
          try {
            const r = await applyMerge(items);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            Alert.alert(tr('Gotowe'), tr('GPS uzupełniony: {filled} · nowe miejsca: {added}', { filled: r.filled, added: r.added }));
          } catch (e) {
            Alert.alert(tr('Nie udało się'), (e as Error).message);
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const takeOne = (item: MergeItem) => take([item], item.shared.name);

  const leave = () => {
    if (!group) return;
    const owner = members.find((m) => m.isMe)?.isOwner;
    Alert.alert(
      owner ? tr('Usunąć grupę?') : tr('Opuścić grupę?'),
      owner
        ? tr('Grupa i wszystkie udostępnione w niej miejsca znikną dla wszystkich. Twoje miejsca w telefonie zostają.')
        : tr('Twoje udostępnione miejsca znikną z grupy. To, co wziąłeś od znajomych, zostaje w Twoich miejscach.'),
      [
        { text: tr('Anuluj'), style: 'cancel' },
        {
          text: owner ? tr('Usuń grupę') : tr('Opuść'),
          style: 'destructive',
          onPress: async () => {
            try {
              if (owner) await deleteGroup(group.id);
              else await leaveGroup(group.id);
              router.back();
            } catch (e) {
              Alert.alert(tr('Nie udało się'), (e as Error).message);
            }
          },
        },
      ],
    );
  };

  const saveName = async () => {
    if (!group || renaming === null || !renaming.trim()) return;
    try {
      await renameGroup(group.id, renaming);
      setRenaming(null);
      load();
    } catch (e) {
      Alert.alert(tr('Nie udało się'), (e as Error).message);
    }
  };

  if (error && !group) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.muted}>{error}</Text>
        <View style={{ height: space.m }} />
        <Button title={tr('Spróbuj ponownie')} icon="refresh" variant="secondary" onPress={load} loading={loading} />
      </View>
    );
  }
  if (!group || shared === null) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const me = members.find((m) => m.isMe);
  const friends = shared.filter((s) => !s.isMine);
  const visible = filter === 'useful' ? friends.filter((s) => statusOf.get(s.id)?.kind !== 'have') : shared;

  return (
    <>
      <Stack.Screen options={{ title: group.name }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
      >
        {/* Invite */}
        <Card style={styles.invite}>
          <Text style={styles.inviteLabel}>{tr('Kod zaproszenia')}</Text>
          <Pressable onPress={copyCode} style={styles.codeRow}>
            <Text style={styles.code} selectable>
              {group.inviteCode}
            </Text>
            <Ionicons name="copy-outline" size={20} color={colors.muted} />
          </Pressable>
          <Text style={styles.muted}>
            {tr('{n} w grupie: {names}', { n: `${members.length} ${plural(members.length, 'osoba', 'osoby', 'osób')}`, names: members.map((m) => (m.isMe ? tr('Ty') : m.name)).join(', ') })}
          </Text>
          <View style={{ height: space.m }} />
          <Button title={tr('Zaproś znajomych')} icon="share-social-outline" onPress={invite} />
        </Card>

        {/* Take from the group */}
        <SectionTitle right={<HelpIcon topic="groups" />}>{tr('Od znajomych')}</SectionTitle>
        {friends.length === 0 ? (
          <Card>
            <Text style={styles.muted}>{tr('Nikt jeszcze nic nie udostępnił. Zaproś znajomych i poproś, żeby udostępnili swoje miejsca.')}</Text>
          </Card>
        ) : fill.length || freshWithGps.length ? (
          <Card style={styles.takeCard}>
            {fill.length ? (
              <View style={styles.takeRow}>
                <Ionicons name="locate" size={22} color={colors.accent} />
                <Text style={styles.takeText}>
                  {tr('Twoje miejsca bez GPS, które znajomi mają z pozycją: {n}', { n: fill.length })}
                </Text>
              </View>
            ) : null}
            {freshWithGps.length ? (
              <View style={styles.takeRow}>
                <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
                <Text style={styles.takeText}>{tr('Miejsca, których nie masz: {n}', { n: freshWithGps.length })}</Text>
              </View>
            ) : null}
            <View style={{ height: space.s }} />
            {fill.length ? (
              <Button title={tr('Uzupełnij GPS ({n})', { n: fill.length })} icon="locate" onPress={() => take(fill, tr('Uzupełnij GPS'))} loading={busy === 'take'} />
            ) : null}
            {freshWithGps.length ? (
              <Button
                title={tr('Dodaj nowe miejsca ({n})', { n: freshWithGps.length })}
                icon="add"
                variant={fill.length ? 'secondary' : 'primary'}
                onPress={() => take(freshWithGps, tr('Dodaj nowe miejsca'))}
                loading={busy === 'take'}
              />
            ) : null}
          </Card>
        ) : (
          <Card>
            <View style={styles.takeRow}>
              <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
              <Text style={styles.takeText}>{tr('Masz już wszystko, co udostępnili znajomi.')}</Text>
            </View>
          </Card>
        )}

        {/* My sharing */}
        <SectionTitle right={<HelpIcon topic="groups" />}>{tr('Udostępniasz')}</SectionTitle>
        <Card onPress={() => router.push({ pathname: '/group-share', params: { id: group.id } })}>
          <View style={styles.takeRow}>
            <Ionicons name="share-outline" size={22} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.takeText}>
                {mineShared.length
                  ? tr('{n} z {total} Twoich miejsc', { n: mineShared.length, total: mySites.data?.length ?? 0 })
                  : tr('Jeszcze nic. Wybierz, które miejsca zobaczy grupa.')}
              </Text>
              <Text style={styles.muted}>{tr('Nazwa, region, GPS i notatki miejsca. Nurkowania zostają prywatne.')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </View>
        </Card>

        {/* Shared sites */}
        <SectionTitle>{tr('Miejsca w grupie ({n})', { n: shared.length })}</SectionTitle>
        {shared.length ? (
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'useful', label: tr('Do wzięcia ({n})', { n: fill.length + fresh.length }) },
              { value: 'all', label: tr('Wszystkie ({n})', { n: shared.length }) },
            ]}
            style={{ marginBottom: space.s }}
          />
        ) : null}
        {visible.map((s) => {
          const st = statusOf.get(s.id);
          return (
            <View key={s.id} style={styles.site}>
              <Ionicons name={s.lat !== null ? 'location' : 'location-outline'} size={22} color={s.lat !== null ? colors.accent : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.siteName}>{s.name}</Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {[s.region, s.lat === null ? tr('bez GPS') : null, s.isMine ? tr('Ty') : s.ownerName].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {s.isMine ? (
                <Badge text={tr('Twoje')} tone="info" />
              ) : st?.kind === 'fillGps' ? (
                <Pressable onPress={() => takeOne(st)} hitSlop={8} style={styles.takeBtn}>
                  <Ionicons name="locate" size={14} color={colors.onAccent} />
                  <Text style={styles.takeBtnText}>{tr('GPS')}</Text>
                </Pressable>
              ) : st?.kind === 'new' ? (
                <Pressable onPress={() => takeOne(st)} hitSlop={8} style={styles.takeBtn}>
                  <Ionicons name="add" size={16} color={colors.onAccent} />
                  <Text style={styles.takeBtnText}>{tr('Dodaj')}</Text>
                </Pressable>
              ) : (
                <Badge text={tr('masz')} tone="accent" />
              )}
            </View>
          );
        })}
        {shared.length && !visible.length ? <Text style={styles.muted}>{tr('Nic do wzięcia: masz już te miejsca.')}</Text> : null}

        {/* Members */}
        <SectionTitle>{tr('Osoby')}</SectionTitle>
        <View style={styles.list}>
          {members.map((m) => (
            <View key={m.userId} style={styles.member}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{m.name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <Text style={styles.siteName}>{m.isMe ? tr('{name} (Ty)', { name: m.name }) : m.name}</Text>
              <View style={{ flex: 1 }} />
              {m.isOwner ? <Badge text={tr('założyciel')} tone="accent" /> : null}
              <Text style={styles.muted}>{shared.filter((s) => s.owner === m.userId).length}</Text>
              <Ionicons name="location-outline" size={14} color={colors.muted} />
            </View>
          ))}
        </View>

        {/* Group settings */}
        <SectionTitle>{tr('Grupa')}</SectionTitle>
        {me?.isOwner ? (
          renaming === null ? (
            <Button title={tr('Zmień nazwę grupy')} icon="create-outline" variant="secondary" onPress={() => setRenaming(group.name)} />
          ) : (
            <Card>
              <TextInput value={renaming} onChangeText={setRenaming} autoFocus style={styles.input} onSubmitEditing={saveName} />
              <Button title={tr('Zapisz')} onPress={saveName} disabled={!renaming.trim()} />
            </Card>
          )
        ) : null}
        <Button title={me?.isOwner ? tr('Usuń grupę') : tr('Opuść grupę')} icon="exit-outline" variant="danger" onPress={leave} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  content: { padding: space.l, paddingBottom: 48, gap: space.s },
  muted: { color: colors.muted, fontSize: 13 },
  invite: { alignItems: 'stretch' },
  inviteLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginVertical: space.xs },
  code: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: 4, fontVariant: ['tabular-nums'] },
  takeCard: { gap: space.s },
  takeRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  takeText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  site: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
  },
  siteName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  takeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  takeBtnText: { color: colors.onAccent, fontSize: 13, fontWeight: '700' },
  list: { borderRadius: radius.m, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    padding: space.m,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accent, fontWeight: '800' },
  input: {
    color: colors.text,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: 10,
    marginBottom: space.m,
    backgroundColor: colors.background,
  },
});
