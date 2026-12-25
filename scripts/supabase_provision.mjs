#!/usr/bin/env node
/**
 * Sets up the SafetyStop cloud on the user's Supabase account, using the
 * Management API with SUPABASE_ACCESS_TOKEN (a GitHub secret, never printed):
 *   - finds the organization and the project (creates "SafetyStop" if none),
 *   - waits until it runs, applies scripts/supabase/schema.sql,
 *   - sets up e-mail sign-in with a 6-digit code,
 *   - writes the public URL and publishable key to src/cloud/config.json.
 *
 *   node scripts/supabase_provision.mjs            full setup
 *   node scripts/supabase_provision.mjs --ping     keep-alive query only
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!TOKEN) {
  console.error('::error::Brak sekretu SUPABASE_ACCESS_TOKEN (Settings → Secrets and variables → Actions).');
  process.exit(1);
}
const API = 'https://api.supabase.com';
const CONFIG = 'src/cloud/config.json';

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (ref, query) => api('POST', `/v1/projects/${ref}/database/query`, { query });

async function findProject() {
  const orgs = await api('GET', '/v1/organizations');
  if (!orgs.length) throw new Error('Konto Supabase nie ma organizacji.');
  console.log(`Organizacje: ${orgs.map((o) => o.slug ?? o.id).join(', ')}`);
  const projects = await api('GET', '/v1/projects');
  const pick =
    projects.find((p) => /safetystop/i.test(p.name)) ?? projects.find((p) => /davit/i.test(p.name)) ?? projects[0];
  if (pick) {
    console.log(`Projekt: ${pick.name} (${pick.ref ?? pick.id}), region ${pick.region}, status ${pick.status}`);
    return pick.ref ?? pick.id;
  }
  const org = orgs[0];
  console.log(`Zakładam projekt SafetyStop w ${org.slug ?? org.id}…`);
  const created = await api('POST', '/v1/projects', {
    name: 'SafetyStop',
    organization_slug: org.slug ?? org.id,
    db_pass: randomBytes(24).toString('base64url'),
    region_selection: { type: 'smartGroup', code: 'emea' },
  });
  return created.ref ?? created.id;
}

async function waitHealthy(ref) {
  for (let i = 0; i < 60; i++) {
    const p = await api('GET', `/v1/projects/${ref}`);
    if (p.status === 'ACTIVE_HEALTHY') return;
    if (p.status === 'INACTIVE' || p.status === 'PAUSED') {
      console.log('Projekt wstrzymany: wznawiam…');
      await api('POST', `/v1/projects/${ref}/restore`).catch((e) => console.log(e.message));
    }
    console.log(`Status: ${p.status}, czekam…`);
    await sleep(10000);
  }
  throw new Error('Projekt nie wystartował w 10 minut.');
}

async function publishableKey(ref) {
  let keys = await api('GET', `/v1/projects/${ref}/api-keys`);
  let key = keys.find((k) => k.type === 'publishable') ?? null;
  if (!key) {
    try {
      key = await api('POST', `/v1/projects/${ref}/api-keys`, { type: 'publishable', name: 'default' });
    } catch (e) {
      console.log(`Nowy klucz publishable niedostępny (${e.message.slice(0, 80)}), używam anon.`);
    }
  }
  if (!key) {
    keys = await api('GET', `/v1/projects/${ref}/api-keys`);
    key = keys.find((k) => k.name === 'anon') ?? null;
  }
  if (!key?.api_key) throw new Error('Nie znalazłem klucza publicznego projektu.');
  return key.api_key;
}

async function setupAuth(ref) {
  // Free projects cannot change e-mail templates with the built-in mailer, so
  // sign-in uses the standard magic link, which opens the app (safetystop://auth).
  await api('PATCH', `/v1/projects/${ref}/config/auth`, {
    site_url: 'safetystop://auth',
    uri_allow_list: 'safetystop://**,exp://**',
    external_email_enabled: true,
    disable_signup: false,
    mailer_otp_exp: 3600,
  });
  console.log('Logowanie linkiem z e-maila do aplikacji: ustawione.');
  const app = JSON.parse(readFileSync(CONFIG, 'utf8'));
  const secret = process.env.GOOGLE_WEB_CLIENT_SECRET;
  if (app.googleWebClientId && secret) {
    // Sign-in on the phone gives a Google ID token; Supabase checks it against this client.
    await api('PATCH', `/v1/projects/${ref}/config/auth`, {
      external_google_enabled: true,
      external_google_client_id: app.googleWebClientId,
      external_google_secret: secret,
      external_google_skip_nonce_check: true,
    });
    console.log('::notice::Logowanie Google: włączone.');
  } else {
    console.log(`::warning::Logowanie Google: czeka (${app.googleWebClientId ? 'brak sekretu GOOGLE_WEB_CLIENT_SECRET' : 'brak googleWebClientId w src/cloud/config.json'}).`);
  }
}

/**
 * Keep-alive query sent the way the app does it (public key, REST). The Management
 * API's SQL endpoint sometimes refuses its own "postgres" login (HTTP 500, 28P01).
 */
async function pingDatabase() {
  const { url, publishableKey: apikey } = JSON.parse(readFileSync(CONFIG, 'utf8'));
  const tries = 5;
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`${url}/rest/v1/rpc/community_sites_since`, {
        method: 'POST',
        headers: { apikey, 'Content-Type': 'application/json' },
        // A future date: the query runs in the database, but returns no rows.
        body: JSON.stringify({ since: '2100-01-01T00:00:00Z' }),
        signal: AbortSignal.timeout(30000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 300)}`);
      return;
    } catch (e) {
      console.log(`Ping, próba ${i} z ${tries}: ${e.message}`);
      if (i === tries) throw e;
      await sleep(i * 15000);
    }
  }
}

const ping = process.argv.includes('--ping');
const ref = ping ? JSON.parse(readFileSync(CONFIG, 'utf8')).ref : await findProject();
if (ping) {
  // The status check only resumes a paused project; the ping itself does not depend on it.
  await waitHealthy(ref).catch((e) => console.log(`::warning::Status projektu: ${e.message}`));
  await pingDatabase();
  console.log(`Ping OK (${ref})`);
  process.exit(0);
}
await waitHealthy(ref);
await sql(ref, readFileSync('scripts/supabase/schema.sql', 'utf8'));
console.log('Schemat bazy: zastosowany.');
// Moderator of community sites: the project's first account (the author), set once.
await sql(ref, 'insert into public.admins (user_id) select id from auth.users where not exists (select 1 from public.admins) order by created_at limit 1 on conflict do nothing');
const admins = await sql(ref, 'select count(*)::int as n from public.admins');
console.log(`Moderatorzy miejsc społeczności: ${admins?.[0]?.n ?? '?'}`);
await setupAuth(ref).catch((e) => console.log(`::warning::Ustawienia logowania: ${e.message}`));
const previous = JSON.parse(readFileSync(CONFIG, 'utf8'));
const config = { ...previous, url: `https://${ref}.supabase.co`, ref, publishableKey: await publishableKey(ref) };
writeFileSync(CONFIG, JSON.stringify(config, null, 2) + '\n');
console.log(`Zapisano ${CONFIG}: ${config.url}`);

// Smoke test with the app's public key: tables reachable, private data hidden, e-mail sign-in on.
const pub = { apikey: config.publishableKey };
const rest = await fetch(`${config.url}/rest/v1/backups?select=id`, { headers: pub });
console.log(`Test REST /backups bez logowania (ma być zablokowany): HTTP ${rest.status}`);
const priv = await sql(
  ref,
  "select has_table_privilege('authenticated','public.backups','INSERT') as backups, has_table_privilege('authenticated','public.shared_sites','SELECT') as sites, has_table_privilege('anon','public.backups','SELECT') as anon_backups",
);
console.log(`Uprawnienia: ${JSON.stringify(priv)}`);
const community = await sql(
  ref,
  "select has_table_privilege('anon','public.community_sites','SELECT') as read, has_table_privilege('authenticated','public.community_sites','INSERT') as insert, has_table_privilege('authenticated','public.community_reports','SELECT') as reports",
);
console.log(`Miejsca społeczności: ${JSON.stringify(community)}`);
const okCommunity = community?.[0]?.read === true && community?.[0]?.insert === false && community?.[0]?.reports === false;
const communityRest = await fetch(`${config.url}/rest/v1/rpc/community_sites_since`, { method: 'POST', headers: { ...pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ since: null }) });
console.log(`Test RPC community_sites_since bez logowania (ma działać): HTTP ${communityRest.status}`);
const okPriv = priv?.[0]?.backups === true && priv?.[0]?.sites === true && priv?.[0]?.anon_backups === false && okCommunity && communityRest.ok;
const settings = await fetch(`${config.url}/auth/v1/settings`, { headers: pub }).then((r) => r.json());
console.log(`Test logowania: e-mail ${settings.external?.email ? 'włączony' : 'WYŁĄCZONY'}, rejestracja ${settings.disable_signup ? 'WYŁĄCZONA' : 'włączona'}`);
if (!okPriv || rest.status === 200) process.exit(1);
