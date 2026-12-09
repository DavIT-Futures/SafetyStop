/**
 * Google account: sign-in on the phone, backups in the user's own Google
 * Drive (a visible "SafetyStop" folder; scope drive.file, so the app sees only
 * the files it created), and the same identity for Supabase (groups, sharing).
 * Tokens stay on the phone; Supabase only receives the Google ID token.
 */
import { GoogleSignin, isErrorWithCode, statusCodes, type User } from '@react-native-google-signin/google-signin';
import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';

import { getMeta, setMeta, snapshotForUpload } from '@/db/database';
import { diag } from '@/diagnostics';
import { APP_VERSION } from '@/version';

import { cloud } from './cloud';
import config from './config.json';

import { tr } from '@/i18n';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'SafetyStop';
const KEEP = 30;

const webClientId = (config as { googleWebClientId?: string | null }).googleWebClientId ?? null;
let configured = false;

export const googleAvailable = () => !!webClientId;

function setup() {
  if (configured || !webClientId) return;
  GoogleSignin.configure({ webClientId, scopes: [DRIVE_SCOPE], offlineAccess: false });
  configured = true;
}

/* ---------------------------------------------------------------- account */

type Listener = (u: User | null) => void;
const listeners = new Set<Listener>();
let current: User | null = null;
const emit = (u: User | null) => {
  current = u;
  listeners.forEach((l) => l(u));
};

/** Also signs in to Supabase with the same Google account (for groups and sharing). */
async function linkSupabase(u: User): Promise<string | null> {
  const c = cloud();
  if (!c || !u.idToken) return null;
  const { error } = await c.auth.signInWithIdToken({ provider: 'google', token: u.idToken });
  if (error) diag('CLOUD', `Supabase sign-in with Google failed: ${error.message}`);
  return error?.message ?? null;
}

/** Signs in to Supabase again with a fresh Google token (it is valid for an hour). */
export async function refreshSupabaseLink(): Promise<void> {
  setup();
  const res = await GoogleSignin.signInSilently();
  if (res.type !== 'success') throw new Error(tr('Zaloguj się przez Google, żeby korzystać z grup.'));
  emit(res.data);
  const error = await linkSupabase(res.data);
  if (error) throw new Error(tr('Logowanie do grup nie powiodło się: {error}', { error }));
}

export async function googleSignIn(): Promise<User | null> {
  setup();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (res.type !== 'success') return null;
  if (!res.data.scopes.includes(DRIVE_SCOPE)) {
    const more = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
    if (!more || more.type !== 'success') throw new Error(tr('Bez dostępu do Dysku Google kopia nie może się zapisać.'));
  }
  emit(res.data);
  diag('GOOGLE', 'Signed in');
  await linkSupabase(res.data);
  return res.data;
}

/** Restores the session at start-up without any dialog. */
export async function googleRestore(): Promise<User | null> {
  if (!webClientId) return null;
  setup();
  try {
    if (!GoogleSignin.hasPreviousSignIn()) return null;
    const res = await GoogleSignin.signInSilently();
    if (res.type !== 'success') return null;
    emit(res.data);
    const c = cloud();
    if (c && !(await c.auth.getSession()).data.session) await linkSupabase(res.data);
    return res.data;
  } catch (e) {
    diag('GOOGLE', `Silent sign-in failed: ${(e as Error).message}`);
    return null;
  }
}

export async function googleSignOut(): Promise<void> {
  setup();
  await GoogleSignin.signOut().catch(() => null);
  await cloud()?.auth.signOut();
  emit(null);
}

export function useGoogleUser(): User | null {
  const [u, setU] = useState<User | null>(current);
  useEffect(() => {
    listeners.add(setU);
    return () => {
      listeners.delete(setU);
    };
  }, []);
  return u;
}

export function googleErrorMessage(e: unknown): string {
  if (isErrorWithCode(e)) {
    if (e.code === statusCodes.SIGN_IN_CANCELLED) return tr('Logowanie anulowane.');
    if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return tr('Brak usług Google Play w telefonie.');
    if (e.code === statusCodes.IN_PROGRESS) return tr('Logowanie już trwa.');
    if (String(e.code) === '10' || /DEVELOPER_ERROR/.test(String(e.message)))
      return tr('Konfiguracja Google nie pasuje do aplikacji (SHA-1 albo identyfikator klienta).');
  }
  return (e as Error)?.message ?? String(e);
}

/* ------------------------------------------------------------------ drive */

const API = 'https://www.googleapis.com/drive/v3';

async function token(): Promise<string> {
  setup();
  const t = await GoogleSignin.getTokens();
  return t.accessToken;
}

async function drive(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const t = await token();
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, ...(init.headers ?? {}) },
  });
  if (res.status === 401 && retry) {
    await GoogleSignin.clearCachedAccessToken(t);
    return drive(path, init, false);
  }
  if (!res.ok) throw new Error(tr('Dysk Google: HTTP {status} {slice}', { status: res.status, slice: (await res.text()).slice(0, 160) }));
  return res;
}

async function folderId(): Promise<string> {
  const cached = await getMeta('driveFolderId');
  if (cached) {
    const r = await drive(`/files/${cached}?fields=id,trashed`).then((x) => x.json()).catch(() => null);
    if (r && !r.trashed) return cached;
  }
  const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = await drive(`/files?q=${q}&fields=files(id)&spaces=drive`).then((r) => r.json());
  let id: string | undefined = found.files?.[0]?.id;
  if (!id) {
    const created = await drive('/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }),
    }).then((r) => r.json());
    id = created.id as string;
  }
  await setMeta('driveFolderId', id);
  return id;
}

export type DriveBackup = { id: string; name: string; size: number; createdTime: string; dives: number | null; appVersion: string | null };

export async function listDriveBackups(): Promise<DriveBackup[]> {
  const parent = await folderId();
  const q = encodeURIComponent(`'${parent}' in parents and trashed=false and name contains '.db'`);
  const r = await drive(`/files?q=${q}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,size,createdTime,appProperties)`).then((x) => x.json());
  return (r.files ?? []).map(
    (f: { id: string; name: string; size?: string; createdTime: string; appProperties?: Record<string, string> }): DriveBackup => ({
      id: f.id,
      name: f.name,
      size: Number(f.size ?? 0),
      createdTime: f.createdTime,
      dives: f.appProperties?.dives ? Number(f.appProperties.dives) : null,
      appVersion: f.appProperties?.appVersion ?? null,
    }),
  );
}

/** Uploads a snapshot of the logbook to Drive/SafetyStop; keeps the newest 30. */
export async function uploadToDrive(): Promise<void> {
  const parent = await folderId();
  const { file, dives } = await snapshotForUpload();
  const bytes = await file.bytes();
  const meta = {
    name: file.name.replace('-cloud.db', '.db'),
    parents: [parent],
    mimeType: 'application/x-sqlite3',
    appProperties: { dives: String(dives), appVersion: APP_VERSION, apk: Application.nativeApplicationVersion ?? '' },
  };
  // Resumable upload: metadata first, then the bytes.
  const start = await drive('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/x-sqlite3' },
    body: JSON.stringify(meta),
  });
  const session = start.headers.get('location');
  if (!session) throw new Error(tr('Dysk Google nie przyjął pliku.'));
  const put = await fetch(session, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/x-sqlite3' },
    body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  });
  if (!put.ok) throw new Error(tr('Dysk Google: wysyłanie HTTP {status}', { status: put.status }));
  await setMeta('lastDriveBackup', new Date().toISOString());
  diag('GOOGLE', `Backup on Drive: ${dives} dives, ${Math.round(bytes.byteLength / 1024)} KB`);
  const all = await listDriveBackups();
  for (const old of all.slice(KEEP)) await drive(`/files/${old.id}`, { method: 'DELETE' }).catch(() => null);
}

export async function downloadFromDrive(b: DriveBackup): Promise<File> {
  const res = await drive(`/files/${b.id}?alt=media`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const target = new File(Paths.cache, 'drive-restore.db');
  if (target.exists) target.delete();
  target.create();
  await target.write(bytes);
  return target;
}

/** Once a day when signed in with Google: a copy goes to Drive. Never throws. */
export async function dailyDriveBackup(): Promise<void> {
  try {
    const u = await googleRestore();
    if (!u) return;
    const last = await getMeta('lastDriveBackup');
    if (last && Date.now() - Date.parse(last) < 20 * 3600 * 1000) return;
    await uploadToDrive();
  } catch (e) {
    diag('GOOGLE', `Daily Drive backup failed: ${(e as Error).message}`);
  }
}
