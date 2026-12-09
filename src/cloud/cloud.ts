/**
 * SafetyStop cloud (Supabase): account, backups of the whole logbook.
 * Sign-in is a magic link from e-mail that opens the app (safetystop://auth).
 * Nothing leaves the phone until the user signs in.
 */
import 'react-native-url-polyfill/auto';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { getMeta, setMeta, snapshotForUpload } from '@/db/database';
import { diag } from '@/diagnostics';
import { APP_VERSION } from '@/version';

import config from './config.json';

import { tr } from '@/i18n';

export const REDIRECT = 'safetystop://auth';
const KEEP = 20;

let client: SupabaseClient | null = null;

/** The Supabase client, or null when the cloud is not configured in this build. */
export function cloud(): SupabaseClient | null {
  if (client) return client;
  if (!config.url || !config.publishableKey) return null;
  client = createClient(config.url, config.publishableKey, {
    auth: {
      storage: {
        getItem: (k: string) => Storage.getItemAsync(k),
        setItem: (k: string, v: string) => Storage.setItemAsync(k, v),
        removeItem: (k: string) => Storage.removeItemAsync(k).then(() => undefined),
      },
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
  return client;
}

export function useSession(): { session: Session | null; ready: boolean } {
  const [state, setState] = useState<{ session: Session | null; ready: boolean }>({ session: null, ready: !cloud() });
  useEffect(() => {
    const c = cloud();
    if (!c) return;
    c.auth.getSession().then(({ data }) => setState({ session: data.session, ready: true }));
    const { data } = c.auth.onAuthStateChange((_e, session) => setState({ session, ready: true }));
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}

export async function sendLoginLink(email: string): Promise<void> {
  const c = cloud();
  if (!c) throw new Error(tr('Chmura nie jest skonfigurowana.'));
  const { error } = await c.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: REDIRECT, shouldCreateUser: true } });
  if (error) throw error;
  diag('CLOUD', 'Login link sent');
}

/** Finishes sign-in from the link in the e-mail (code, or tokens in the fragment). */
export async function completeLogin(url: string): Promise<void> {
  const c = cloud();
  if (!c) throw new Error(tr('Chmura nie jest skonfigurowana.'));
  const params = new Map<string, string>();
  for (const part of url.split(/[?#&]/).slice(1)) {
    const [k, v = ''] = part.split('=');
    if (k) params.set(decodeURIComponent(k), decodeURIComponent(v.replace(/\+/g, ' ')));
  }
  const err = params.get('error_description');
  if (err) throw new Error(err);
  const code = params.get('code');
  if (code) {
    const { error } = await c.auth.exchangeCodeForSession(code);
    if (error) throw error;
  } else {
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    if (!access_token || !refresh_token) throw new Error(tr('Link logowania jest niepełny. Wyślij nowy.'));
    const { error } = await c.auth.setSession({ access_token, refresh_token });
    if (error) throw error;
  }
  diag('CLOUD', 'Signed in');
}

export async function signOut(): Promise<void> {
  await cloud()?.auth.signOut();
}

export type CloudBackup = { id: number; created_at: string; path: string; size_bytes: number | null; dives: number | null; device: string | null; app_version: string | null };

export async function listCloudBackups(): Promise<CloudBackup[]> {
  const c = cloud();
  if (!c) return [];
  const { data, error } = await c.from('backups').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data as CloudBackup[];
}

/** Uploads a snapshot of the logbook to the user's private folder; keeps the newest 20. */
export async function uploadBackup(): Promise<CloudBackup> {
  const c = cloud();
  const user = (await c?.auth.getUser())?.data.user;
  if (!c || !user) throw new Error(tr('Zaloguj się, żeby wysłać kopię.'));
  const { file, dives } = await snapshotForUpload();
  const bytes = await file.bytes();
  const path = `${user.id}/${file.name}`;
  const up = await c.storage.from('backups').upload(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
    contentType: 'application/x-sqlite3',
    upsert: true,
  });
  if (up.error) throw up.error;
  const row = await c
    .from('backups')
    .insert({
      path,
      size_bytes: bytes.byteLength,
      dives,
      device: `${Platform.OS} ${Application.nativeApplicationVersion ?? ''}`.trim(),
      app_version: APP_VERSION,
    })
    .select()
    .single();
  if (row.error) throw row.error;
  await setMeta('lastCloudBackup', new Date().toISOString());
  diag('CLOUD', `Backup uploaded: ${dives} dives, ${Math.round(bytes.byteLength / 1024)} KB`);
  // Keep the newest few.
  const all = await listCloudBackups();
  for (const old of all.slice(KEEP)) {
    await c.storage.from('backups').remove([old.path]);
    await c.from('backups').delete().eq('id', old.id);
  }
  return row.data as CloudBackup;
}

/** Downloads a cloud backup to a local file (then restored like a local one). */
export async function downloadBackup(b: CloudBackup): Promise<File> {
  const c = cloud();
  if (!c) throw new Error(tr('Chmura nie jest skonfigurowana.'));
  const { data, error } = await c.storage.from('backups').download(b.path);
  if (error) throw error;
  const bytes = new Uint8Array(await data.arrayBuffer());
  const target = new File(Paths.cache, 'cloud-restore.db');
  if (target.exists) target.delete();
  target.create();
  await target.write(bytes);
  return target;
}

/** Once a day, when signed in: a copy of the logbook goes to the cloud. Never throws. */
export async function dailyCloudBackup(): Promise<void> {
  try {
    const c = cloud();
    if (!c) return;
    const { data } = await c.auth.getSession();
    if (!data.session) return;
    const last = await getMeta('lastCloudBackup');
    if (last && Date.now() - Date.parse(last) < 20 * 3600 * 1000) return;
    await uploadBackup();
  } catch (e) {
    diag('CLOUD', `Daily backup failed: ${(e as Error).message}`);
  }
}
