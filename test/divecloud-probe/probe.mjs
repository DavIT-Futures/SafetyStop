// Real DiveCloud check (GitHub Actions only, account from secrets DIVECLOUD_EMAIL / DIVECLOUD_PASSWORD).
// Runs the app's own HOOK_JS in Chromium on the logged-in file list and reports how downloads work.
// The repo is public: the report has page structure, URLs and counts, never dive contents or the password.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = readFileSync('src/import/divecloudSync.ts', 'utf8');
const HOOK = src.slice(src.indexOf('export const HOOK_JS = String.raw`') + 'export const HOOK_JS = String.raw`'.length, src.indexOf('})(); true;`;') + '})(); true;'.length);
const SCANSRC = src.slice(src.indexOf('export const SCAN_JS = `') + 'export const SCAN_JS = `'.length);
const SCAN = SCANSRC.slice(0, SCANSRC.indexOf('`;'));

const out = [];
const log = (s) => { console.log(s); out.push(s); };
const cut = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n);
const email = process.env.DIVECLOUD_EMAIL, password = process.env.DIVECLOUD_PASSWORD;
const scrub = (s) => String(s).split(password || '\u0000').join('***').split(email || '\u0000').join('***').replace(/\/users\/[^/]+\/[^/]+\//g, '/users/<user>/').replace(/[a-z0-9]*gmailcom[a-z0-9]*/gi, '<user>');

const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
await ctx.addInitScript(`window.__posts = []; window.ReactNativeWebView = { postMessage: function(s){ window.__posts.push(s); } };`);
await ctx.addInitScript(HOOK);
const page = await ctx.newPage();
let record = false;
const reqs = [];
page.on('request', (r) => {
  if (!record || !/divecloud/i.test(r.url()) || /\.(png|jpe?g|gif|css|js|woff2?|svg|ico)(\?|$)/i.test(r.url())) return;
  reqs.push(`${r.method()} ${scrub(r.url())} ${scrub(cut(r.postData(), 400))}`);
});

try {
  await page.goto('https://divecloud.net/login', { waitUntil: 'domcontentloaded' });
  const pw = page.locator('input[type=password]').first();
  await pw.waitFor({ timeout: 30000 });
  log('Login inputs: ' + (await page.$$eval('input', (es) => es.map((e) => `${e.type}#${e.id}[${e.name}]${e.offsetParent ? '' : '(hidden)'}`).join(', '))));
  if (!email || !password) throw new Error('Secrets DIVECLOUD_EMAIL / DIVECLOUD_PASSWORD are not set');
  const form = pw.locator('xpath=ancestor::form[1]');
  const user = ((await form.count()) ? form : page).locator('input:visible:not([type=password]):not([type=hidden]):not([type=submit]):not([type=checkbox]):not([type=button])').first();
  log('Login form: ' + scrub(cut(await page.evaluate(() => { const p = document.getElementById('PASS'); const f = (p && (p.form || p.closest('div,table'))); return f ? f.outerHTML.replace(/value="[^"]*"/g, 'value=""') : ''; }), 3000)));
  log('Login scripts: ' + scrub(cut(await page.evaluate(() => { const t = [...document.querySelectorAll('script:not([src])')].map((x) => x.textContent).join('\n'); const out = []; for (const m of t.matchAll(/PASS|keypress|keyup|keydown|login\s*\(|doLogin|function\s+\w*[Ll]ogin/g)) { out.push(t.slice(Math.max(0, m.index - 200), m.index + 600)); if (out.length > 6) break; } return out.join(' ;; '); }), 4000)));
  // Typing reports the login to the app (cred), then the app's own auto login submits it.
  await user.fill(email);
  await pw.fill(password);
  const cred = (await page.evaluate(() => window.__posts.map((x) => JSON.parse(x)).filter((x) => x.type === 'cred'))).pop();
  log(`Login reported to the app: ${cred && cred.email === email && cred.password === password ? 'yes' : 'NO'}`);
  const submitted = await page.evaluate(([e, p]) => window.__ssLogin(e, p), [email, password]);
  log(`App auto login (__ssLogin) submitted: ${submitted}`);
  await page.waitForURL((u) => !/login/i.test(String(u)), { timeout: 30000 }).catch(() => log('Still on the login page after __ssLogin'));
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(5000);
  log(`After login: ${page.url()} title=${await page.title()}`);
  record = true;
  // The file list.
  if (!(await page.locator('li[name$=".zxu"]').count())) {
    const links = await page.$$eval('a[href]', (as) => as.map((a) => a.href + ' | ' + a.textContent.trim()).filter((x) => /file|dive|log/i.test(x)));
    log('No file rows yet. Links: ' + cut(links.join(' ;; '), 1500));
    for (const u of ['https://divecloud.net/files', 'https://divecloud.net/files/ALL']) {
      await page.goto(u, { waitUntil: 'networkidle' }).catch(() => {});
      await page.waitForTimeout(4000);
      if (await page.locator('li[name$=".zxu"]').count()) break;
    }
  }
  log(`List page: ${page.url()}`);
  const rows = await page.locator('li[name$=".zxu"]').count();
  log(`File rows (li[name$=".zxu"]): ${rows}`);
  log('First row HTML: ' + scrub(cut(await page.locator('li[name$=".zxu"]').first().evaluate((e) => e.outerHTML).catch(() => ''), 2500)));
  log('Elements mentioning download: ' + cut(await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.children.length < 3 && /download/i.test(e.outerHTML.slice(0, 400))).slice(0, 12).map((e) => e.outerHTML.slice(0, 300)).join(' ;; ')), 3000));

  const posts = async () => (await page.evaluate(() => window.__posts.splice(0))).map((s) => JSON.parse(s));
  const summarize = (ps, label) => {
    const z = ps.filter((p) => p.type === 'zxu');
    const ok = z.filter((p) => p.files);
    log(`${label}: zxu ok ${ok.length}, failed ${z.length - ok.length}; via ${[...new Set(ok.map((p) => cut(scrub(p.via), 120)))].join(', ')}`);
    for (const p of ps.filter((p) => p.type !== 'zxu' && p.type !== 'json' && p.type !== 'page' && p.type !== 'files')) log(`  ${p.type}: ${cut(scrub(JSON.stringify(p)), 600)}`);
    for (const p of z.filter((p) => !p.files).slice(0, 3)) log(`  error ${p.name}: ${cut(scrub(p.error), 400)}`);
    if (ok.length && process.env.PROBE_FILES) {
      mkdirSync(process.env.PROBE_FILES, { recursive: true });
      for (const p of ok) for (const [i, f] of p.files.entries()) writeFileSync(`${process.env.PROBE_FILES}/${p.name}.${i}.txt`, f.text);
    }
    if (ok[0]) log(`  first file: ${ok[0].files.length} part(s), header ${cut(ok[0].files[0].text.split(/\r?\n/)[0], 80)}`);
  };
  await posts();
  // 1) The app's one button, as on the phone.
  await page.waitForTimeout(3000);
  const listed = (await posts()).filter((p) => p.type === 'files');
  log(`Files reported by the page on its own: ${listed.length ? listed[listed.length - 1].items.length : 0}`);
  void SCAN;
  const t0 = Date.now();
  await page.evaluate(() => window.__ssStartAll([], 6));
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => window.__posts.some((x) => x.includes('"zxuEnd"')))) break;
  }
  log(`Download time: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.waitForTimeout(25000);
  summarize(await posts(), 'Import all (no manual download)');
  log('Learned template: ' + cut(scrub(JSON.stringify(await page.evaluate(() => window.__ssDl || null))), 500));

  // How the site downloads: the code around opt_download / #download in its scripts.
  const code = await page.evaluate(async () => {
    const parts = [...document.querySelectorAll('script')].map((s) => s.src ? fetch(s.src).then((r) => r.text()).then((t) => ['// ' + s.src, t]).catch(() => ['// ' + s.src, '']) : Promise.resolve(['// inline', s.textContent]));
    const out = [];
    for (const [name, t] of await Promise.all(parts)) {
      for (const m of t.matchAll(/opt_download|#download|download(File|Dive|Zip|Selected)?\s*[:=(]|\.zxu|dl7download|getfile/gi)) {
        out.push(name.slice(0, 120) + ' @' + m.index + ': ' + t.slice(Math.max(0, m.index - 500), m.index + 900));
        if (out.length > 14) break;
      }
    }
    return out;
  });
  void code;

  // The site's own download code and its globals.
  const dlCode = await page.evaluate(() => {
    const t = [...document.querySelectorAll('script:not([src])')].map((s) => s.textContent).join('\n');
    const out = [];
    for (const m of t.matchAll(/download\.py|sendDownloadCommand\s*=|function sendDownloadCommand/g)) out.push(t.slice(Math.max(0, m.index - 1500), m.index + 2500));
    return out;
  });
  for (const c of dlCode) log('DLCODE ' + scrub(c.replace(/\s+/g, ' ')));
  const g = await page.evaluate(() => ({ uri: window.strDiveCloudUri, path: window.arrPathMapping, user: typeof window.strUserId, sess: typeof window.strSessionId, dev: window.strDeviceId ? 'set' : 'none' }));
  log('Globals: ' + scrub(JSON.stringify(g)));

} catch (e) {
  log('FAILED: ' + scrub(e.stack || e));
} finally {
  log('All recorded requests: ' + cut(reqs.slice(0, 60).join('\n'), 6000));
  mkdirSync('probe-out', { recursive: true });
  writeFileSync('probe-out/report.md', out.join('\n\n'));
  await browser.close();
}
