import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { completeLogin } from '@/cloud/cloud';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

/** Opened by the sign-in link from the e-mail (safetystop://auth?code=…). */
export default function AuthScreen() {
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const url = Linking.useURL();
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    const link =
      url && /[?#&](code|access_token|error_description)=/.test(url)
        ? url
        : params.code
          ? `safetystop://auth?code=${params.code}`
          : params.error_description
            ? `safetystop://auth?error_description=${encodeURIComponent(params.error_description)}`
            : null;
    if (!link) return;
    done.current = true;
    completeLogin(link)
      .then(() => router.replace('/cloud'))
      .catch((e: Error) => setError(e.message));
  }, [url, params.code, params.error_description]);

  return (
    <View style={styles.screen}>
      {error ? (
        <>
          <Text style={styles.title}>{tr('Nie udało się zalogować')}</Text>
          <Text style={styles.text}>{error}</Text>
          <Text style={styles.text}>{tr('Link z maila działa raz i przez godzinę. Wyślij nowy w Więcej → Konto i chmura.')}</Text>
          <Button title={tr('Konto i chmura')} onPress={() => router.replace('/cloud')} />
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.accent} size="large" />
          <Text style={styles.text}>{tr('Loguję…')}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.m },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 14, textAlign: 'center' },
});
