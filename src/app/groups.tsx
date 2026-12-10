import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { googleAvailable, googleErrorMessage, googleSignIn, useGoogleUser } from '@/cloud/google';
import { createGroup, ensureProfile, Group, groupSession, joinGroup, listGroups } from '@/cloud/groups';
import { HelpIcon } from '@/components/HelpIcon';
import { Button, Card, Empty, SectionTitle } from '@/components/ui';
import { plural, tr } from '@/i18n';
import { colors, radius, space } from '@/theme';

type Mode = null | 'create' | 'join';

/** Groups of diving friends: shared dive sites, on demand. */
export default function GroupsScreen() {
  const user = useGoogleUser();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [myName, setMyName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [editName, setEditName] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const session = await groupSession();
      const [list, name] = await Promise.all([listGroups(), ensureProfile(session)]);
      setGroups(list);
      setMyName(name);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const signIn = async () => {
    setBusy(true);
    try {
      await googleSignIn();
      await load();
    } catch (e) {
      Alert.alert(tr('Logowanie Google'), googleErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    try {
      if (mode === 'create') {
        const id = await createGroup(value);
        router.push({ pathname: '/group/[id]', params: { id } });
      } else {
        const id = await joinGroup(value);
        if (!id) {
          Alert.alert(tr('Dołącz do grupy'), tr('Nie ma grupy z takim kodem. Sprawdź kod u osoby, która zaprasza.'));
          return;
        }
        router.push({ pathname: '/group/[id]', params: { id } });
      }
      setMode(null);
      setText('');
    } catch (e) {
      Alert.alert(tr('Grupy'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveName = async () => {
    if (editName === null) return;
    try {
      const session = await groupSession();
      setMyName(await ensureProfile(session, editName));
      setEditName(null);
    } catch (e) {
      Alert.alert(tr('Grupy'), (e as Error).message);
    }
  };

  const signedOut = googleAvailable() && !user && !!error;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading && groups !== null} onRefresh={load} tintColor={colors.accent} />}
    >
      <View style={styles.intro}>
        <View style={styles.introIcon}>
          <Ionicons name="people" size={26} color={colors.accent} />
        </View>
        <Text style={styles.introText}>
          {tr('Wspólna baza miejsc z osobami, z którymi nurkujesz. Każdy sam wybiera, które miejsca pokazuje grupie, i sam decyduje, co bierze od innych.')}
        </Text>
      </View>

      {signedOut ? (
        <Card>
          <Text style={styles.cardTitle}>{tr('Zaloguj się, żeby korzystać z grup')}</Text>
          <Text style={styles.muted}>{tr('Grupy działają na tym samym koncie Google co kopia na Dysku.')}</Text>
          <View style={{ height: space.m }} />
          <Button title={tr('Zaloguj przez Google')} icon="logo-google" onPress={signIn} loading={busy} />
        </Card>
      ) : error && !groups ? (
        <Card>
          <Text style={styles.cardTitle}>{tr('Nie udało się wczytać grup')}</Text>
          <Text style={styles.muted}>{error}</Text>
          <View style={{ height: space.m }} />
          <Button title={tr('Spróbuj ponownie')} icon="refresh" variant="secondary" onPress={load} loading={loading} />
        </Card>
      ) : groups === null ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <>
          {groups.length === 0 && mode === null ? (
            <Empty icon="people-outline" title={tr('Nie masz jeszcze grup')} text={tr('Utwórz grupę i wyślij znajomym kod albo dołącz kodem od nich.')} />
          ) : null}

          {groups.map((g) => (
            <Pressable
              key={g.id}
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
              style={({ pressed }) => [styles.group, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.groupIcon}>
                <Text style={styles.groupInitial}>{g.name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupName}>{g.name}</Text>
                <Text style={styles.muted}>
                  {`${g.members} ${plural(g.members, 'osoba', 'osoby', 'osób')} · ${g.sites} ${plural(g.sites, 'miejsce', 'miejsca', 'miejsc')}`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))}

          {mode ? (
            <Card style={{ marginTop: space.s }}>
              <Text style={styles.cardTitle}>{mode === 'create' ? tr('Nowa grupa') : tr('Dołącz do grupy')}</Text>
              <TextInput
                value={text}
                onChangeText={setText}
                autoFocus
                placeholder={mode === 'create' ? tr('np. Malediwy 2026, Klub, Ekipa z łodzi') : tr('Kod zaproszenia, np. 4F2A9C1B')}
                placeholderTextColor={colors.muted}
                autoCapitalize={mode === 'join' ? 'characters' : 'sentences'}
                autoCorrect={false}
                style={styles.input}
                returnKeyType="done"
                onSubmitEditing={submit}
              />
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Button title={tr('Anuluj')} variant="secondary" onPress={() => setMode(null)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title={mode === 'create' ? tr('Utwórz') : tr('Dołącz')} onPress={submit} loading={busy} disabled={!text.trim()} />
                </View>
              </View>
            </Card>
          ) : (
            <View style={styles.actions}>
              <Button title={tr('Nowa grupa')} icon="add" onPress={() => { setText(''); setMode('create'); }} />
              <Button title={tr('Dołącz kodem')} icon="enter-outline" variant="secondary" onPress={() => { setText(''); setMode('join'); }} />
            </View>
          )}

          <SectionTitle right={<HelpIcon topic="groups" />}>{tr('Ty w grupach')}</SectionTitle>
          <Card>
            {editName === null ? (
              <Pressable style={styles.nameRow} onPress={() => setEditName(myName ?? '')}>
                <Ionicons name="person-circle-outline" size={28} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupName}>{myName ?? '…'}</Text>
                  <Text style={styles.muted}>{tr('Tak widzą Cię znajomi. Stuknij, żeby zmienić.')}</Text>
                </View>
                <Ionicons name="create-outline" size={20} color={colors.muted} />
              </Pressable>
            ) : (
              <>
                <TextInput value={editName} onChangeText={setEditName} autoFocus style={styles.input} placeholderTextColor={colors.muted} onSubmitEditing={saveName} />
                <Button title={tr('Zapisz')} onPress={saveName} disabled={!editName.trim()} />
              </>
            )}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.s },
  intro: { flexDirection: 'row', gap: space.m, alignItems: 'center', marginBottom: space.s },
  introIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  introText: { flex: 1, color: colors.muted, fontSize: 14, lineHeight: 20 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: space.xs },
  muted: { color: colors.muted, fontSize: 14 },
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
  },
  groupIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  groupInitial: { color: colors.onAccent, fontSize: 20, fontWeight: '800' },
  groupName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  input: {
    color: colors.text,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: 10,
    marginVertical: space.m,
    backgroundColor: colors.background,
  },
  row: { flexDirection: 'row', gap: space.s },
  actions: { gap: space.s, marginTop: space.s },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
