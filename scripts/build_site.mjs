#!/usr/bin/env node
/**
 * Builds the project website (GitHub Pages) into site/:
 * features, how it works, and the version history from src/data/changelog.json
 * with every git commit grouped under the release that shipped it.
 *
 *   node scripts/build_site.mjs [outDir]
 */
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'site';
const REPO = 'https://github.com/DavIT-Futures/SafetyStop';

const changelog = JSON.parse(readFileSync('src/data/changelog.json', 'utf8'));
const sites = JSON.parse(readFileSync('src/data/diveSites.json', 'utf8'));
const computers = JSON.parse(readFileSync('src/data/computers.json', 'utf8'));
const APK = `${REPO}/releases/latest/download/SafetyStop.apk`;
const latestBuild = changelog.releases.find((r) => r.kind === 'build');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => n.toLocaleString('pl-PL');
const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const date = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

// ---- Commits, grouped by release -------------------------------------------
let commits = [];
try {
  commits = execSync("git log --reverse --format='%H%x09%h%x09%ad%x09%an%x09%s' --date=format:'%Y-%m-%d %H:%M'", { encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, short, when, author, subject] = line.split('\t');
      return { hash, short, when, author, subject };
    });
} catch {
  console.warn('git log unavailable: building without commits');
}

const releases = changelog.releases.map((r) => ({ ...r, gitCommits: [] }));
const byShort = new Map();
for (const r of releases) for (const c of r.commits) byShort.set(c, r);
const newest = releases.find((r) => r.version === changelog.current) ?? releases[0];
let lastAssigned = null;
for (const c of commits) {
  const r = byShort.get(c.short) ?? [...byShort.entries()].find(([k]) => c.hash.startsWith(k))?.[1];
  if (r) {
    r.gitCommits.push(c);
    lastAssigned = r;
  } else {
    // Not listed yet: belongs to the release in progress (newest).
    (lastAssigned && releases.indexOf(lastAssigned) < releases.indexOf(newest) ? lastAssigned : newest).gitCommits.push(c);
  }
}

const tagLabel = (subject) => {
  const tags = [];
  if (subject.includes('[build]')) tags.push('<span class="tag build">build APK</span>');
  if (subject.includes('[update]')) tags.push('<span class="tag update">aktualizacja</span>');
  if (subject.includes('[sites]')) tags.push('<span class="tag sites">baza miejsc</span>');
  return tags.join('');
};
const clean = (subject) => subject.replace(/\s*\[(build|update|sites)\]/g, '');

// ---- Sections ----------------------------------------------------------------
const FEATURES = [
  ['bt', 'Zgrywanie przez Bluetooth', `${computers.count} modeli: Aqualung, Shearwater, Suunto, Mares, Scubapro, Cressi i inne. Parowanie raz, potem tylko nowe nurkowania.`],
  ['profile', 'Profil i prędkość wynurzania', 'Wykres głębokości z odcinkami za szybkiego wynurzania (limit 9/18 m/min), alarmami komputera i strefą 3–6 m.'],
  ['globe', `${fmt(sites.sites.length)} miejsc nurkowych`, 'Wbudowana baza świata z OpenStreetMap i GeoNames: działa offline, z krajem i aliasami nazw.'],
  ['pin', 'GPS i podpowiedzi miejsc', 'Położenie telefonu przy zgrywaniu albo ze zdjęcia. Aplikacja sama podpowiada, gdzie było nurkowanie.'],
  ['map', 'Mapa i satelita', 'OpenStreetMap i zdjęcia satelitarne raf, klastry tysięcy miejsc, Twoje miejsca i wybór punktu jednym stuknięciem.'],
  ['plane', 'Nie leć przed…', 'Odliczanie do bezpiecznego lotu po nurkowaniach według minimalnych przerw DAN.'],
  ['stats', 'Ekran Start i statystyki', 'Kraje z flagami, bieżący wyjazd, rekordy, ulubione miejsca i postępy w spokojnym wynurzaniu.'],
  ['photo', 'Zdjęcia', 'Zdjęcia przy każdym nurkowaniu, z galerii lub aparatu.'],
  ['pulse', 'Diagnostyka', 'Komunikaty po polsku zamiast kodów, log odporny na crash, udostępnianie jednym przyciskiem.'],
  ['cloud', 'Aktualizacje w tle', 'Nowe funkcje przychodzą bez reinstalacji. Nowy APK tylko przy zmianach natywnych.'],
];

const ICONS = {
  bt: '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>',
  profile: '<path d="M2 4h3l4 12h4l3-5h2l1-3h3"/><path d="M2 20h20" opacity=".4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
  pin: '<path d="M12 22s7-7.2 7-12a7 7 0 10-14 0c0 4.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  plane: '<path d="M10.5 21l2-6.5L20 12l-7.5-2.5-2-6.5h-1l.5 6.5L4 11l-1-2H2l1 3-1 3h1l1-2 6 1.5-.5 6.5z"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  photo: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',
  pulse: '<path d="M2 12h4l3-8 4 16 3-8h6"/>',
  cloud: '<path d="M7 18a5 5 0 01-.5-10A6 6 0 0118 9a4.5 4.5 0 01-1 9H7z"/><path d="M12 11v6M9.5 14.5L12 17l2.5-2.5"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

const featureCards = FEATURES.map(([k, t, d]) => `<div class="card feature"><div class="ficon">${icon(k)}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('\n');

const releaseHtml = releases
  .map((r) => {
    const kind = r.kind === 'build' ? `<span class="tag build">nowy APK${r.build ? ` · build ${r.build}` : ''}</span>` : '<span class="tag update">aktualizacja w tle</span>';
    const current = r.version === changelog.current ? '<span class="tag current">aktualna</span>' : '';
    const commitList = r.gitCommits.length
      ? `<details><summary>${r.gitCommits.length} ${r.gitCommits.length === 1 ? 'commit' : r.gitCommits.length < 5 ? 'commity' : 'commitów'}</summary><ul class="commits">${r.gitCommits
          .slice()
          .reverse()
          .map(
            (c) =>
              `<li><a href="${REPO}/commit/${c.hash}"><code>${c.short}</code></a> <span class="when">${esc(c.when)}</span> ${esc(clean(c.subject))} ${tagLabel(c.subject)}${c.author.includes('[bot]') ? '<span class="tag bot">bot</span>' : ''}</li>`,
          )
          .join('')}</ul></details>`
      : '';
    return `<article class="release" id="v${esc(r.version)}">
  <div class="dot"></div>
  <div class="card">
    <div class="rhead"><h3>${esc(r.version)}</h3>${kind}${current}<span class="rdate">${date(r.date)}</span></div>
    <p class="rtitle">${esc(r.title)}</p>
    <ul class="rfeat">${r.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    ${commitList}
  </div>
</article>`;
  })
  .join('\n');

const ST = { tested: ['działa', 'ok'], expected: ['powinien działać', 'exp'], experimental: ['eksperymentalnie', 'wip'], unsupported: ['jeszcze nie', 'no'] };
const statusCount = (st) => computers.vendors.reduce((n, v) => n + v.models.filter((m) => m.status === st).length, 0);
const computersHtml = computers.vendors
  .map((v) => `<div class="card vendor"><h4>${esc(v.vendor)} <span class="note">${v.models.length}</span></h4><div class="models">${v.models
    .map((m) => `<span class="model ${ST[m.status][1]}" title="${ST[m.status][0]}">${esc(m.name)}</span>`)
    .join('')}</div></div>`)
  .join('\n');

// Decorative dive profile for the hero.
const heroProfile = `<svg class="profile" viewBox="0 0 600 240" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2EC4B6" stop-opacity=".35"/><stop offset="1" stop-color="#2EC4B6" stop-opacity="0"/></linearGradient></defs>
  <rect x="0" y="52" width="600" height="34" fill="#FFB020" opacity=".08"/>
  <path d="M0 20 L60 20 L120 190 L250 205 L330 180 L400 120 L430 112" fill="none" stroke="#2EC4B6" stroke-width="3" stroke-linejoin="round"/>
  <path d="M430 112 L455 70" fill="none" stroke="#FF5A5F" stroke-width="5" stroke-linecap="round"/>
  <path d="M455 70 L520 70" fill="none" stroke="#FFB020" stroke-width="4" stroke-linecap="round"/>
  <path d="M520 70 L560 20 L600 20" fill="none" stroke="#2EC4B6" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="442" cy="92" r="6" fill="#FF5A5F" stroke="#06141F" stroke-width="2"/>
</svg>`;

const html = `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SafetyStop — logbook nurkowy dla komputerów Aqualung</title>
<meta name="description" content="Zgrywanie nurkowań przez Bluetooth, profil z prędkością wynurzania, ${fmt(sites.sites.length)} miejsc nurkowych świata, mapa, statystyki. Open source.">
<link rel="icon" href="icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root { --bg:#06141F; --surface:#0E2433; --alt:#12303F; --border:#1C3A4F; --text:#E8F4FA; --muted:#7FA3B8; --accent:#2EC4B6; --warn:#FFB020; --err:#FF5A5F; --info:#5AA9E6; }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 Inter, system-ui, -apple-system, sans-serif; }
  a { color: var(--accent); text-decoration: none; } a:hover { text-decoration: underline; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 0 24px; }
  nav { position: sticky; top: 0; z-index: 10; background: rgba(6,20,31,.85); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border); }
  nav .wrap { display: flex; align-items: center; gap: 24px; height: 60px; }
  nav .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; color: var(--text); font-size: 18px; }
  nav .brand img { width: 30px; height: 30px; border-radius: 8px; }
  nav .links { margin-left: auto; display: flex; gap: 20px; font-size: 14px; }
  nav .links a { color: var(--muted); } nav .links a:hover { color: var(--text); text-decoration: none; }
  header.hero { position: relative; overflow: hidden; padding: 88px 0 56px; background: radial-gradient(1200px 500px at 70% -10%, rgba(46,196,182,.18), transparent 60%), linear-gradient(180deg, #071a28, var(--bg)); }
  .hero h1 { font-size: clamp(40px, 7vw, 72px); line-height: 1.02; margin: 0 0 18px; letter-spacing: -0.03em; font-weight: 800; }
  .hero h1 span { color: var(--accent); }
  .hero p.lead { font-size: clamp(17px, 2.2vw, 21px); color: #BFD7E4; max-width: 640px; margin: 0 0 28px; }
  .pills { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 32px; }
  .pill { border: 1px solid var(--border); background: rgba(14,36,51,.7); border-radius: 999px; padding: 6px 14px; font-size: 14px; color: #BFD7E4; }
  .pill b { color: var(--text); }
  .cta { display: flex; gap: 12px; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 12px; font-weight: 700; font-size: 15px; }
  .btn.primary { background: var(--accent); color: #04211E; } .btn.secondary { border: 1px solid var(--border); color: var(--text); background: var(--surface); }
  .btn:hover { text-decoration: none; filter: brightness(1.08); }
  .profile { position: absolute; right: -20px; bottom: 10px; width: 44%; height: 220px; opacity: .5; pointer-events: none; }
  .hero .wrap { position: relative; z-index: 1; }
  section { padding: 72px 0; border-top: 1px solid rgba(28,58,79,.6); }
  h2 { font-size: clamp(28px, 4vw, 40px); letter-spacing: -0.02em; margin: 0 0 12px; }
  .sub { color: var(--muted); max-width: 680px; margin: 0 0 36px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px; }
  .feature h3 { margin: 12px 0 6px; font-size: 17px; } .feature p { margin: 0; color: var(--muted); font-size: 15px; }
  .ficon { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: rgba(46,196,182,.12); color: var(--accent); }
  .ficon svg { width: 24px; height: 24px; }
  .arch { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; align-items: stretch; }
  .arch .card h4 { margin: 0 0 6px; font-size: 15px; color: var(--accent); } .arch .card p { margin: 0; font-size: 14px; color: var(--muted); }
  .flow { text-align: center; color: var(--muted); font-size: 13px; margin: 14px 0 0; }
  table { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; font-size: 15px; }
  th, td { text-align: left; padding: 12px 16px; border-bottom: 1px solid var(--border); } th { color: var(--muted); font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: .05em; }
  tr:last-child td { border-bottom: 0; }
  .timeline { position: relative; padding-left: 28px; } .timeline::before { content: ''; position: absolute; left: 8px; top: 8px; bottom: 8px; width: 2px; background: var(--border); }
  .release { position: relative; margin-bottom: 18px; } .release .dot { position: absolute; left: -26px; top: 26px; width: 14px; height: 14px; border-radius: 50%; background: var(--accent); border: 3px solid var(--bg); }
  .rhead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .rhead h3 { margin: 0; font-size: 24px; color: var(--accent); }
  .rdate { margin-left: auto; color: var(--muted); font-size: 14px; } .rtitle { font-weight: 700; margin: 8px 0 6px; font-size: 17px; }
  .rfeat { margin: 0; padding-left: 20px; color: #CFE3EE; } .rfeat li { margin: 3px 0; }
  .tag { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid; margin-left: 4px; text-transform: uppercase; letter-spacing: .04em; vertical-align: middle; }
  .tag.build { color: var(--info); border-color: var(--info); } .tag.update { color: var(--accent); border-color: var(--accent); } .tag.sites { color: var(--warn); border-color: var(--warn); }
  .tag.current { color: #04211E; background: var(--warn); border-color: var(--warn); } .tag.bot { color: var(--muted); border-color: var(--border); }
  details { margin-top: 12px; } summary { cursor: pointer; color: var(--muted); font-size: 14px; }
  .commits { list-style: none; padding: 0; margin: 10px 0 0; font-size: 14px; } .commits li { padding: 6px 0; border-top: 1px solid var(--border); }
  .commits code { color: var(--accent); font-size: 13px; } .when { color: var(--muted); font-size: 12px; margin: 0 6px; }
  pre { background: #041019; border: 1px solid var(--border); border-radius: 12px; padding: 16px; overflow-x: auto; font-size: 14px; color: #CFE3EE; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
  .note { color: var(--muted); font-size: 14px; }
  .vendors { columns: 3 300px; column-gap: 12px; } .vendor { break-inside: avoid; margin-bottom: 12px; }
  .vendor h4 { margin: 0 0 10px; font-size: 16px; }
  .models { display: flex; flex-wrap: wrap; gap: 6px; }
  .legend { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
  .model { font-size: 13px; padding: 3px 9px; border-radius: 8px; border: 1px solid; color: #CFE3EE; }
  .model.ok { border-color: var(--accent); background: rgba(46,196,182,.15); } .model.exp { border-color: var(--info); }
  .model.wip { border-color: rgba(255,176,32,.6); } .model.no { border-color: rgba(255,90,95,.6); color: var(--muted); }
  .steps { padding-left: 18px; margin: 14px 0 0; } .steps li { margin: 4px 0; }
  #pobierz .btn { margin-top: 6px; }
  footer { padding: 40px 0 60px; color: var(--muted); font-size: 13px; border-top: 1px solid var(--border); }
  footer p { margin: 4px 0; }
  @media (max-width: 900px) { .profile { width: 100%; right: 0; opacity: .18; } }
  @media (max-width: 640px) { nav .links { display: none; } .rdate { margin-left: 0; width: 100%; } }
</style>
</head>
<body>
<nav><div class="wrap">
  <a class="brand" href="#"><img src="icon.png" alt="">SafetyStop</a>
  <div class="links"><a href="#funkcje">Funkcje</a><a href="#jak">Jak działa</a><a href="#komputery">Komputery</a><a href="#pobierz">Pobierz</a><a href="#wersje">Wersje</a><a href="${REPO}">GitHub</a></div>
</div></nav>

<header class="hero"><div class="wrap">
  <h1>Logbook nurkowy,<br>który <span>rozumie Twój Aqualung</span>.</h1>
  <p class="lead">Zgrywa nurkowania z zegarka przez Bluetooth, pokazuje, gdzie wynurzałeś się za szybko, i sam podpowiada miejsce nurkowe spośród ${fmt(sites.sites.length)} miejsc na świecie. Bez ręcznego wpisywania „Manta Point” po raz dziesiąty.</p>
  <div class="pills">
    <span class="pill">Wersja <b>${esc(changelog.current)}</b></span>
    <span class="pill"><b>${computers.count}</b> komputerów nurkowych</span>
    <span class="pill"><b>${fmt(sites.sites.length)}</b> miejsc offline</span>
    <span class="pill">Android · iOS w drodze</span>
    <span class="pill">Open source</span>
  </div>
  <div class="cta"><a class="btn primary" href="${APK}">⬇ Pobierz na Androida</a><a class="btn secondary" href="#wersje">Co nowego w ${esc(changelog.current)}</a><a class="btn secondary" href="${REPO}">Kod na GitHubie</a></div>
</div>${heroProfile}</header>

<section id="funkcje"><div class="wrap">
  <h2>Funkcje</h2>
  <p class="sub">Wszystko, czego brakowało w DiverLog+, w jednej aplikacji z ciemnym motywem, która działa też na łodzi bez internetu.</p>
  <div class="grid">${featureCards}</div>
</div></section>

<section id="jak"><div class="wrap">
  <h2>Jak to działa</h2>
  <p class="sub">Aplikacja prowadzi połączenie Bluetooth, a protokół komputera nurkowego obsługuje sprawdzona biblioteka libdivecomputer (ta sama, której używa Subsurface).</p>
  <div class="arch">
    <div class="card"><h4>Zegarek</h4><p>Aqualung i330R / i770R ogłasza się po Bluetooth LE jako GD… / FQ…</p></div>
    <div class="card"><h4>Bluetooth (TypeScript)</h4><p>react-native-ble-plx: skan, połączenie, MTU 517, zapis i powiadomienia GATT.</p></div>
    <div class="card"><h4>Rdzeń (C)</h4><p>libdivecomputer + warstwa SafetyStop: kolejka pakietów, PIN i kod dostępu, eksport nurkowań do JSON, log odporny na crash.</p></div>
    <div class="card"><h4>Moduł Expo</h4><p>Kotlin + JNI na Androidzie, Swift na iOS. Pobieranie na osobnym wątku.</p></div>
    <div class="card"><h4>Aplikacja</h4><p>Expo Router, SQLite, wykresy SVG, mapa Leaflet (OSM + satelita), aktualizacje EAS Update.</p></div>
  </div>
  <p class="flow">zegarek ⇄ Bluetooth ⇄ libdivecomputer ⇄ moduł natywny ⇄ logbook w telefonie</p>
  <div class="two" style="margin-top:28px">
    <div class="card"><h4 style="margin-top:0">Dane miejsc nurkowych</h4><p class="note">Miejsca oznaczone jako nurkowe w OpenStreetMap, nazwane rafy i wraki z OpenStreetMap i GeoNames jako kandydaci, ręcznie sprawdzone miejsca z aliasami nazw. Kraje z Natural Earth. Baza budowana automatycznie przez GitHub Actions (stan: ${esc(sites.generated)}).</p></div>
    <div class="card"><h4 style="margin-top:0">Aktualizacje</h4><p class="note">Wersja <b>1.1.x</b> = build APK 1.1.0 + aktualizacje w tle. Nowy APK jest potrzebny tylko przy zmianach w kodzie natywnym; wersja wykonawcza liczona z fingerprintu pilnuje zgodności.</p></div>
  </div>
</div></section>

<section id="komputery"><div class="wrap">
  <h2>Wspierane komputery</h2>
  <p class="sub">${computers.count} komputerów nurkowych z Bluetooth od ${computers.vendors.length} producentów. Protokoły pochodzą z libdivecomputer, tej samej biblioteki, której używa Subsurface. Aqualung i330R jest sprawdzony na prawdziwym sprzęcie (53 nurkowania za pierwszym razem); pozostałe czekają na pierwszy test.</p>
  <div class="legend"><span class="model ok">działa · ${statusCount('tested')}</span><span class="model exp">powinien działać (ten sam protokół) · ${statusCount('expected')}</span><span class="model wip">eksperymentalnie · ${statusCount('experimental')}</span><span class="model no">jeszcze nie (OSTC) · ${statusCount('unsupported')}</span></div>
  <div class="vendors">${computersHtml}</div>
  <p class="note" style="margin-top:16px">Masz komputer „eksperymentalny”? Spróbuj zgrać nurkowania, a jeśli się nie uda, włącz szczegółowy log w Diagnostyce i <a href="${REPO}/issues">wyślij go w zgłoszeniu</a>.</p>
</div></section>

<section id="pobierz"><div class="wrap">
  <h2>Pobierz</h2>
  <div class="two">
    <div class="card">
      <h4 style="margin-top:0">Android</h4>
      <p class="note">Najnowszy APK: wersja ${esc(latestBuild?.version ?? '')} (build ${latestBuild?.build ?? '?'}) + aktualizacje w tle do ${esc(changelog.current)}. Telefony arm64 (praktycznie wszystkie z ostatnich lat).</p>
      <a class="btn primary" href="${APK}">Pobierz SafetyStop.apk</a>
      <ol class="note steps"><li>Otwórz ten link na telefonie i pobierz plik.</li><li>Otwórz pobrany plik i zezwól przeglądarce na instalację aplikacji z nieznanych źródeł.</li><li>Po uruchomieniu aplikacja sama pobierze najnowszą aktualizację.</li></ol>
    </div>
    <div class="card">
      <h4 style="margin-top:0">iOS</h4>
      <p class="note">Kod działa też na iPhonie, ale instalacja wymaga konta Apple Developer (TestFlight). Na razie tylko Android.</p>
      <h4>Wszystkie wersje</h4>
      <p class="note">Poprzednie APK są w <a href="${REPO}/releases">wydaniach na GitHubie</a>.</p>
    </div>
  </div>
</div></section>

<section id="wersje"><div class="wrap">
  <h2>Historia wersji</h2>
  <p class="sub">Każda wersja z listą funkcji i commitami. „Nowy APK” wymaga instalacji, „aktualizacja w tle” przychodzi sama po uruchomieniu aplikacji. Pierwsze buildy miały domyślny numer 1.0.0 z szablonu, dlatego 0.2.0 jest późniejsza.</p>
  <div class="timeline">${releaseHtml}</div>
</div></section>

<section id="dev"><div class="wrap">
  <h2>Dla deweloperów</h2>
  <div class="two">
    <div><pre>git clone --recursive ${REPO}.git
cd SafetyStop && npm install
npm run test:native     # testy rdzenia C
npx expo run:android    # development build</pre></div>
    <div class="card"><p class="note" style="margin-top:0">Commit na <code>main</code> z tagiem w opisie uruchamia GitHub Actions:</p>
      <p class="note"><span class="tag build">[build]</span> nowy APK w Expo (EAS Build)<br><span class="tag update">[update]</span> aktualizacja w tle (EAS Update)<br><span class="tag sites">[sites]</span> przebudowa bazy miejsc nurkowych</p></div>
  </div>
</div></section>

<footer><div class="wrap">
  <p><b>SafetyStop</b> · logbook nurkowy · <a href="${REPO}">${REPO.replace('https://', '')}</a></p>
  <p>Komunikacja z komputerami: libdivecomputer (LGPL-2.1). Miejsca: © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Natural Earth. Mapa: Leaflet, kafelki © OpenStreetMap contributors, zdjęcia satelitarne © Esri.</p>
  <p>Czas „nie leć przed” to minimalne przerwy wg DAN; zawsze ważniejszy jest czas no-fly z komputera nurkowego. Strona wygenerowana ${new Date().toISOString().slice(0, 10)}.</p>
</div></footer>
</body>
</html>
`;

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.html'), html);
writeFileSync(join(OUT, '.nojekyll'), '');
copyFileSync('assets/icon.png', join(OUT, 'icon.png'));
console.log(`site: ${join(OUT, 'index.html')} (${Math.round(html.length / 1024)} KB, ${commits.length} commits, ${releases.length} releases)`);
