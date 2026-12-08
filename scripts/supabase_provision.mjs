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
  const code = `<h2>SafetyStop</h2><p>Twój kod logowania:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p><p>Wpisz go w aplikacji. Kod jest ważny godzinę.</p>`;
  await api('PATCH', `/v1/projects/${ref}/config/auth`, {
    external_email_enabled: true,
    disable_signup: false,
    mailer_otp_exp: 3600,
    mailer_subjects_magic_link: 'Kod logowania SafetyStop',
    mailer_templates_magic_link_content: code,
    mailer_subjects_confirmation: 'Kod logowania SafetyStop',
    mailer_templates_confirmation_content: code,
  });
  console.log('Logowanie e-mailem z kodem: ustawione.');
}

const ping = process.argv.includes('--ping');
const ref = ping ? JSON.parse(readFileSync(CONFIG, 'utf8')).ref : await findProject();
if (ping) {
  await waitHealthy(ref);
  await sql(ref, 'select count(*) from public.backups');
  console.log(`Ping OK (${ref})`);
  process.exit(0);
}
await waitHealthy(ref);
await sql(ref, readFileSync('scripts/supabase/schema.sql', 'utf8'));
console.log('Schemat bazy: zastosowany.');
await setupAuth(ref).catch((e) => console.log(`::warning::Ustawienia logowania: ${e.message}`));
const config = { url: `https://${ref}.supabase.co`, ref, publishableKey: await publishableKey(ref) };
writeFileSync(CONFIG, JSON.stringify(config, null, 2) + '\n');
console.log(`Zapisano ${CONFIG}: ${config.url}`);
