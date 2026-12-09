import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { googleErrorMessage, googleSignIn } from '@/cloud/google';
import { joinGroup } from '@/cloud/groups';
import { Button } from '@/components/ui';
import { tr } from '@/i18n';
import { colors, space } from '@/theme';

/** Opened by an invite (safetystop://join?code=…): joins the group and opens it. */
export default function JoinScreen() {
  const params = useLocalSearchParams<{ code?: string; c?: string }>();
  const code = (params.code ?? params.c ?? '').trim().toUpperCase();
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const join = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const id = await joinGroup(code);
      if (!id) {
        setError(tr('Nie ma grupy z takim kodem. Sprawdź kod u osoby, która zaprasza.'));
        return;
      }
      router.replace({ pathname: '/group/[id]', params: { id } });
    } catch (e) {
      const message = (e as Error).message;
      setNeedsSignIn(message === tr('Zaloguj się przez Google, żeby korzystać z grup.'));
      setError(message);
    } finally {
      setBusy(false);
    }
  }, [code]);

  useEffect(() => {
    if (started.current || !code) return;
    started.current = true;
    join();
  }, [code, join]);

  const signIn = async () => {
    try {
      await googleSignIn();
      await join();
    } catch (e) {
      setError(googleErrorMessage(e));
    }
  };

  return (
    <View style={styles.screen}>
      <Ionicons name="people" size={48} color={colors.accent} />
      <Text style={styles.title}>{tr('Zaproszenie do grupy')}</Text>
      {code ? <Text style={styles.code}>{code}</Text> : <Text style={styles.text}>{tr('W linku nie ma kodu grupy.')}</Text>}
      {busy ? <ActivityIndicator color={colors.accent} /> : null}
      {error ? <Text style={styles.text}>{error}</Text> : null}
      {needsSignIn ? <Button title={tr('Zaloguj przez Google')} icon="logo-google" onPress={signIn} /> : null}
      {error && !needsSignIn && code ? <Button title={tr('Spróbuj ponownie')} icon="refresh" variant="secondary" onPress={join} /> : null}
      <Button title={tr('Grupy znajomych')} variant="secondary" onPress={() => router.replace('/groups')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'stretch', justifyContent: 'center', padding: space.xl, gap: space.m },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  code: { color: colors.accent, fontSize: 28, fontWeight: '800', letterSpacing: 4, textAlign: 'center' },
  text: { color: colors.muted, fontSize: 15, textAlign: 'center' },
});
