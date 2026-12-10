import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { HelpIcon } from '@/components/HelpIcon';
import { Button, Card, SectionTitle } from '@/components/ui';
import { CloudBackup, cloud, downloadBackup, listCloudBackups, sendLoginLink, signOut, uploadBackup, useSession } from '@/cloud/cloud';
import {
  downloadFromDrive,
  DriveBackup,
  googleAvailable,
  googleErrorMessage,
  googleRestore,
  googleSignIn,
  googleSignOut,
  listDriveBackups,
  uploadToDrive,
  useGoogleUser,
} from '@/cloud/google';
import { restoreFromBackup } from '@/db/database';
import { formatDate, formatTime } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const localWall = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`;
};

/** Account and backups: Google (backups in the user's Drive) when configured, else the e-mail account. */
export default function CloudScreen() {
  return googleAvailable() ? <GoogleCloudScreen /> : <EmailCloudScreen />;
}

function GoogleCloudScreen() {
  const user = useGoogleUser();
  const [busy, setBusy] = useState<string | null>(null);
  const [backups, setBackups] = useState<DriveBackup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    listDriveBackups()
      .then((b) => {
        setBackups(b);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    googleRestore();
  }, []);
  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);

  const signIn = async () => {
    setBusy('signin');
    try {
      await googleSignIn();
    } catch (e) {
      Alert.alert(tr('Logowanie Google'), googleErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const upload = async () => {
    setBusy('upload');
    try {
      await uploadToDrive();
      refresh();
    } catch (e) {
      Alert.alert(tr('Kopia nie została wysłana'), googleErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const restore = (b: DriveBackup) =>
    Alert.alert(
      tr('Przywrócić kopię z Dysku?'),
      tr('Logbook wróci do stanu z {date} {time}{v}. Obecny stan zostanie najpierw zapisany w kopiach na telefonie.', { date: formatDate(localWall(b.createdTime)), time: formatTime(localWall(b.createdTime)), v: b.dives !== null ? tr(' ({dives} nurk.)', { dives: b.dives }) : '' }),
      [
        { text: tr('Anuluj'), style: 'cancel' },
        {
          text: tr('Przywróć'),
          style: 'destructive',
          onPress: async () => {
            setBusy('restore');
            try {
              await restoreFromBackup(await downloadFromDrive(b));
              Alert.alert(tr('Przywrócono'), tr('Aplikacja uruchomi się ponownie.'), [{ text: 'OK', onPress: () => Updates.reloadAsync().catch(() => {}) }]);
            } catch (e) {
              Alert.alert(tr('Nie udało się'), googleErrorMessage(e));
              setBusy(null);
            }
          },
        },
      ],
    );

  if (!user) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Card style={{ gap: space.m }}>
          <Text style={styles.title}>{tr('Konto Google')}</Text>
          <Text style={styles.text}>{tr('Kopia logbooka trafia na Twój Dysk Google, do folderu „SafetyStop”. Na nowym telefonie logujesz się tym samym kontem i przywracasz wszystko. To samo konto posłuży do grup i udostępniania miejsc znajomym.')}</Text>
          <Text style={styles.hint}>{tr('Aplikacja widzi na Dysku tylko pliki, które sama utworzyła. Bez logowania wszystko działa jak dotąd, tylko na tym telefonie.')}</Text>
          <Button title={tr('Zaloguj przez Google')} icon="logo-google" onPress={signIn} loading={busy === 'signin'} />
        </Card>
      </ScrollView>
    );
  }

  const last = backups?.[0];
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card style={styles.row}>
        <Ionicons name="logo-google" size={28} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{user.user.name ?? user.user.email}</Text>
          <Text style={styles.hint}>{user.user.email}</Text>
        </View>
        <Pressable onPress={() => googleSignOut()} hitSlop={8}>
          <Text style={styles.link}>{tr('Wyloguj')}</Text>
        </Pressable>
      </Card>

      <SectionTitle right={<HelpIcon topic="backups" />}>{tr('Kopia na Dysku Google')}</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('Raz dziennie, gdy jest internet, cały logbook (nurkowania, GPS, miejsca, notatki, nazwy zegarków) trafia do folderu „SafetyStop” na Twoim Dysku. Zostaje 30 ostatnich kopii.')}</Text>
        <Text style={styles.status}>
          {error
            ? tr('Dysk: {error}', { error })
            : last
              ? tr('Ostatnia: {date} {time}{v}', { date: formatDate(localWall(last.createdTime)), time: formatTime(localWall(last.createdTime)), v: last.dives !== null ? tr(' · {dives} nurk.', { dives: last.dives }) : '' })
              : backups
                ? tr('Jeszcze nie ma kopii na Dysku.')
                : tr('Sprawdzam Dysk…')}
        </Text>
        <Button title={tr('Wyślij kopię teraz')} icon="cloud-upload-outline" onPress={upload} loading={busy === 'upload'} disabled={!!busy} />
      </Card>

      {backups?.length ? (
        <>
          <SectionTitle>{tr('Kopie na Dysku ({length})', { length: backups.length })}</SectionTitle>
          {backups.map((b) => (
            <Card key={b.id} style={styles.row}>
              <Ionicons name="cloud-done-outline" size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.item}>
                  {formatDate(localWall(b.createdTime))} {formatTime(localWall(b.createdTime))}
                </Text>
                <Text style={styles.hint}>
                  {b.dives ?? '?'}{' '}{tr('nurk. ·')}{' '}{Math.max(1, Math.round(b.size / 1024))} KB{b.appVersion ? ` · ${b.appVersion}` : ''}
                </Text>
              </View>
              <Pressable onPress={() => restore(b)} hitSlop={8} disabled={!!busy}>
                <Text style={styles.link}>{tr('Przywróć')}</Text>
              </Pressable>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

function EmailCloudScreen() {
  const { session, ready } = useSession();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [backups, setBackups] = useState<CloudBackup[] | null>(null);

  const refresh = useCallback(() => {
    listCloudBackups()
      .then(setBackups)
      .catch(() => setBackups([]));
  }, []);
  useEffect(() => {
    if (session) refresh();
  }, [session, refresh]);

  if (!cloud()) {
    return (
      <View style={styles.screen}>
        <Text style={styles.text}>{tr('Chmura nie jest jeszcze skonfigurowana w tej wersji aplikacji.')}</Text>
      </View>
    );
  }

  const send = async () => {
    setBusy('send');
    try {
      await sendLoginLink(email);
      setSent(true);
    } catch (e) {
      Alert.alert(tr('Nie udało się wysłać'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const backupNow = async () => {
    setBusy('upload');
    try {
      await uploadBackup();
      refresh();
    } catch (e) {
      Alert.alert(tr('Kopia nie została wysłana'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const restore = (b: CloudBackup) =>
    Alert.alert(
      tr('Przywrócić kopię z chmury?'),
      tr('Logbook wróci do stanu z {date} {time} ({v} nurk.). Obecny stan zostanie najpierw zapisany w kopiach na telefonie.', { date: formatDate(localWall(b.created_at)), time: formatTime(localWall(b.created_at)), v: b.dives ?? '?' }),
      [
        { text: tr('Anuluj'), style: 'cancel' },
        {
          text: tr('Przywróć'),
          style: 'destructive',
          onPress: async () => {
            setBusy('restore');
            try {
              const file = await downloadBackup(b);
              await restoreFromBackup(file);
              Alert.alert(tr('Przywrócono'), tr('Aplikacja uruchomi się ponownie.'), [{ text: 'OK', onPress: () => Updates.reloadAsync().catch(() => {}) }]);
            } catch (e) {
              Alert.alert(tr('Nie udało się'), (e as Error).message);
              setBusy(null);
            }
          },
        },
      ],
    );

  if (!ready) return <View style={styles.screen} />;

  if (!session) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: space.s }}>
          <Text style={styles.title}>{tr('Konto SafetyStop')}</Text>
          <Text style={styles.text}>{tr('Kopia logbooka w chmurze, odtworzenie na nowym telefonie, a wkrótce grupy i udostępnianie miejsc znajomym. Bez konta wszystko działa jak dotąd, tylko na tym telefonie.')}</Text>
          <TextInput
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              setSent(false);
            }}
            placeholder={tr('twój@email.pl')}
            placeholderTextColor={colors.muted}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <Button title={tr('Wyślij link logowania')} icon="mail-outline" onPress={send} loading={busy === 'send'} disabled={!/^\S+@\S+\.\S+$/.test(email)} />
          {sent ? (
            <View style={styles.sent}>
              <Ionicons name="mail-open-outline" size={22} color={colors.accent} />
              <Text style={[styles.text, { flex: 1 }]}>{tr('Wysłane. Otwórz maila od Supabase („Magic Link” albo przy pierwszym razie „Confirm Your Signup”) na tym telefonie i stuknij link: otworzy się SafetyStop i będziesz zalogowany. Sprawdź też spam.')}</Text>
            </View>
          ) : null}
          <Text style={styles.hint}>{tr('Bez hasła: każde logowanie to nowy link z maila. Ten sam e-mail na nowym telefonie = te same kopie.')}</Text>
        </Card>
      </ScrollView>
    );
  }

  const last = backups?.[0];
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card style={{ gap: space.s }}>
        <View style={styles.row}>
          <Ionicons name="person-circle-outline" size={32} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{session.user.email}</Text>
            <Text style={styles.hint}>{tr('Zalogowany')}</Text>
          </View>
          <Pressable onPress={() => signOut()} hitSlop={8}>
            <Text style={styles.link}>{tr('Wyloguj')}</Text>
          </Pressable>
        </View>
      </Card>

      <SectionTitle right={<HelpIcon topic="backups" />}>{tr('Kopia w chmurze')}</SectionTitle>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('Raz dziennie, gdy jest internet, cały logbook (nurkowania, GPS, miejsca, notatki, nazwy zegarków) trafia do Twojej prywatnej kopii. Widzisz ją tylko Ty.')}</Text>
        <Text style={styles.status}>
          {last ? tr('Ostatnia: {date} {time} · {v} nurk.', { date: formatDate(localWall(last.created_at)), time: formatTime(localWall(last.created_at)), v: last.dives ?? '?' }) : tr('Jeszcze nie ma kopii w chmurze.')}
        </Text>
        <Button title={tr('Wyślij kopię teraz')} icon="cloud-upload-outline" onPress={backupNow} loading={busy === 'upload'} disabled={!!busy} />
      </Card>

      {backups?.length ? (
        <>
          <SectionTitle>{tr('Kopie w chmurze ({length})', { length: backups.length })}</SectionTitle>
          {backups.map((b) => (
            <Card key={b.id} style={styles.row}>
              <Ionicons name="cloud-done-outline" size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.item}>
                  {formatDate(localWall(b.created_at))} {formatTime(localWall(b.created_at))}
                </Text>
                <Text style={styles.hint}>
                  {b.dives ?? '?'}{' '}{tr('nurk. ·')}{' '}{Math.max(1, Math.round((b.size_bytes ?? 0) / 1024))}{' '}{tr('KB ·')}{' '}{b.app_version ?? ''}
                </Text>
              </View>
              <Pressable onPress={() => restore(b)} hitSlop={8} disabled={!!busy}>
                <Text style={styles.link}>{tr('Przywróć')}</Text>
              </Pressable>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.m },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  status: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  item: { color: colors.text, fontSize: 15, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  sent: { flexDirection: 'row', gap: space.s, alignItems: 'flex-start' },
  input: {
    color: colors.text,
    fontSize: 16,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.m,
    paddingVertical: 12,
  },
});
