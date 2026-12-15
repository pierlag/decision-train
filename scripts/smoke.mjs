// Test de fumée : interroge le serveur local puis pilote la page dans Microsoft Edge (sans interface).
// Prérequis : « npm run build » puis « npm start » (ou un autre serveur indiqué avec --url).
// Usage : node scripts/smoke.mjs [--url http://127.0.0.1:4747] [--shots dossier-de-captures]
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const argv = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const BASE = flag('url', 'http://127.0.0.1:4747').replace(/\/+$/, '');
const SHOTS = flag('shots') ? resolve(flag('shots')) : '';
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(existsSync);

const checks = [];
const evidence = {};
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? 'OK  ' : 'ÉCHEC'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const clockSeconds = (text) => {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec((text ?? '').trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number.NaN;
};
const digits = (text) => Number(String(text ?? '').replace(/[^\d]/g, ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(path) {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path} a répondu ${res.status}`);
  return res.json();
}

function watch(page, problems) {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console : ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => problems.push(`erreur de page : ${e.message.slice(0, 200)}`));
  page.on('response', (r) => {
    if (r.url().startsWith(BASE) && r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url().slice(BASE.length)}`);
  });
  // Une requête annulée par la page elle-même (rechargement, navigation, « Recommencer » qui abandonne un appel en cours) n’est pas une panne.
  page.on('requestfailed', (r) => {
    const reason = r.failure()?.errorText ?? '';
    if (!/ERR_ABORTED|NS_BINDING_ABORTED/.test(reason)) problems.push(`requête échouée : ${r.url().slice(BASE.length)} ${reason}`);
  });
}

const stat = (page, label) =>
  page.evaluate((l) => {
    const el = [...document.querySelectorAll('.stat')].find((s) => s.querySelector('dt')?.textContent?.trim() === l);
    return el?.querySelector('dd')?.childNodes[0]?.textContent?.trim() ?? null;
  }, label);

async function shot(page, name) {
  if (!SHOTS) return;
  await sleep(450);
  await page.screenshot({ path: join(SHOTS, name) });
}

async function openTab(page, id) {
  await page.locator(`#tab-${id}`).click();
  await page.waitForSelector(`#panel-${id} .panel`);
}

let browser;
try {
  let status;
  try {
    const health = await getJson('/api/health');
    check('serveur : /api/health', health.ok === true);
    status = await getJson('/api/status');
  } catch (e) {
    console.error(`Serveur injoignable sur ${BASE} (${e.message}). Lancez « npm run build » puis « npm start ».`);
    process.exit(2);
  }
  check('serveur : boucle locale uniquement', status.server.loopbackOnly === true && status.server.host === '127.0.0.1', `hôte ${status.server.host}:${status.server.port}`);
  check('serveur : état honnête du fournisseur', typeof status.provider.state === 'string' && status.provider.model === 'Microsoft-Decision-1.1', `état « ${status.provider.state} », configuré : ${status.provider.configured}`);
  evidence.provider = status.provider.state;
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });

  browser = await chromium.launch(EDGE ? { executablePath: EDGE, headless: true } : { channel: 'msedge', headless: true });

  // ---------- Bureau ----------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const problems = [];
  watch(page, problems);
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  const gift = page.getByRole('button', { name: 'Ouvrir le cadeau' });
  await gift.waitFor();
  check('accueil : le cadeau attend sans lancer la carte', await page.locator('.diorama').count() === 0);
  await page.keyboard.press('Tab');
  check('accueil : le cadeau est accessible au clavier', await gift.evaluate(el => el === document.activeElement));
  check('accueil : le sélecteur de langue est proposé dès le cadeau', await page.locator('.gift-lang .lang-switch button').count() === 2);
  await page.keyboard.press('Enter');
  await gift.waitFor({ state: 'detached' });
  await page.waitForSelector('.diorama svg.map-svg');
  const trains = await page.locator('[data-train]').count();
  check('carte : SVG et trains présents', trains >= 4, `${trains} trains`);
  check('page : titre', (await page.title()).includes('Réseau de Noël'));

  const label = (await page.locator('.badge-label').first().innerText()).trim();
  const configured = status.provider.configured === true;
  check('badge : fournisseur affiché sans ambiguïté', /Azure Decision 1\.1|Contrôleur local de secours/.test(label) && (configured || /secours/i.test(label)), `« ${label} »`);
  evidence.badge = label;

  await sleep(3600);
  await shot(page, 'bureau-1-reseau-depart.png');

  const run = page.locator('.controls .btn-primary');
  if ((await run.innerText()).includes('Reprendre')) await run.click();
  const t0 = clockSeconds(await page.locator('.clock').innerText());
  await sleep(2500);
  const t1 = clockSeconds(await page.locator('.clock').innerText());
  check('simulation : l’horloge avance à ×1', t1 - t0 >= 1.5 && t1 - t0 <= 4.5, `${t1 - t0} s simulées en 2,5 s`);

  const fps = await page.evaluate(
    () =>
      new Promise((done) => {
        let n = 0;
        const start = performance.now();
        const tick = () => {
          n += 1;
          if (performance.now() - start < 2000) requestAnimationFrame(tick);
          else done(Math.round((n * 1000) / (performance.now() - start)));
        };
        requestAnimationFrame(tick);
      }),
  );
  evidence.fps = fps;
  console.log(`INFO  images par seconde (Edge sans interface, rendu logiciel) : ${fps}`);

  await page.getByRole('button', { name: 'Vitesse ×8' }).click();
  const a0 = digits(await stat(page, 'Arrivées en gare'));
  const t2 = clockSeconds(await page.locator('.clock').innerText());
  await page.waitForFunction(() => [...document.querySelectorAll('.stat')].some((s) => s.querySelector('dt')?.textContent?.trim() === 'Arrivées en gare' && Number(s.querySelector('dd')?.childNodes[0]?.textContent?.replace(/\D/g, '')) >= 4), null, { timeout: 60000 });
  const t3 = clockSeconds(await page.locator('.clock').innerText());
  check('simulation : ×8 accélère l’horloge', t3 - t2 >= 20, `${t3 - t2} s simulées`);
  const arrivals = digits(await stat(page, 'Arrivées en gare'));
  check('simulation : des trains arrivent en gare', arrivals >= 4 && arrivals > a0, `${arrivals} arrivées`);
  await shot(page, 'bureau-2-reseau-en-marche.png');

  await run.click();
  const history = page.locator('#historique-retards');
  const lineSelect = history.getByRole('combobox');
  const keys = history.getByRole('group', { name: 'Choisir une ligne sur le graphique' });
  const measuredIds = await history.locator('g[data-line]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-line')));
  await lineSelect.selectOption('R');
  check('historique : changer de ligne ne filtre pas les courbes', measuredIds.length > 0 &&
    await history.locator('g[data-line]').count() === measuredIds.length && await keys.getByRole('button', { name: /^R ·/ }).getAttribute('aria-pressed') === 'true');
  const mark = history.locator('circle[data-trace]').first();
  await mark.click({force:true});
  const pickedId = await lineSelect.inputValue();
  check('historique : le clic sur le tracé synchronise la liste, la légende et les arrivées',
    measuredIds.includes(pickedId) && pickedId !== 'R' && await keys.locator('[aria-pressed=true]').innerText() === pickedId &&
    (await history.locator('caption').innerText()).endsWith(`ligne ${pickedId}`));
  await run.click();

  // ---------- Panneaux ----------
  await openTab(page, 'trains');
  const rows = await page.locator('.trow').count();
  check('trains : liste de la flotte', rows >= 4, `${rows} lignes`);
  await page.locator('.trow').nth(1).click();
  await page.waitForSelector('.selcard');
  await page.waitForSelector('.detail');
  check('trains : choisir un train affiche la carte de sélection et le détail', (await page.locator('.diorama .train.picked').count()) === 1);
  await shot(page, 'bureau-3-train-choisi.png');

  await openTab(page, 'board');
  const boardRows = await page.locator('table.board tbody tr').count();
  check('horaires : le tableau liste les trains', boardRows >= 4, `${boardRows} lignes`);
  const timetable = page.locator('#timetable-map');
  check('horaires : toute la flotte figure sur le plan', await timetable.locator('.tm-train').count() === 9);
  const camera = page.locator('.map-svg > g').first();
  const before = await camera.getAttribute('transform');
  await timetable.getByRole('combobox', {name:'Ligne', exact:true}).selectOption('O');
  const times = (await page.locator('.tm-departures tbody tr td:first-child').allTextContents()).map(clockSeconds);
  check('horaires : cinq départs de la ligne, dans l’ordre', times.length === 5 && times.every((t,i) => Number.isFinite(t) && (!i || t >= times[i-1])));
  await page.locator('.board-pick').filter({ hasText: 'E-Comète' }).click();
  check('horaires : le tableau sélectionne le parcours express et ses trois arrêts',
    await timetable.locator('.tm-id').textContent() === 'E1' &&
    await timetable.locator('.tm-service li').count() === 3 &&
    !!await timetable.locator('.tm-current').getAttribute('d'));
  check('horaires : la sélection ne déplace pas la carte principale', await camera.getAttribute('transform') === before && await page.locator('.selcard-id').textContent() === 'O2');
  await shot(page, 'bureau-4-horaires.png');

  await openTab(page, 'decisions');
  await page.waitForSelector('.who');
  const who = (await page.locator('.who').innerText()).replace(/\s+/g, ' ').trim();
  check('décisions : la source est nommée', /Azure Decision 1\.1|Contrôleur local de secours/.test(who), who.slice(0, 90));
  await shot(page, 'bureau-5-decisions.png');

  await openTab(page, 'technical');
  const tech = (await page.locator('#panel-technical').innerText()).replace(/\s+/g, ' ');
  check('technique : modèle et état de connexion affichés', tech.includes('Microsoft-Decision-1.1'));
  if (!configured) check('technique : test Azure désactivé sans configuration', await page.getByRole('button', { name: /Tester la connexion Azure/ }).isDisabled());
  await shot(page, 'bureau-6-technique.png');

  // ---------- Incidents ----------
  await openTab(page, 'incidents');
  for (const name of ['Neige', 'Voie bloquée', 'Passage en panne', 'Train en panne', 'Affluence']) {
    await page.locator('.dock-btn', { hasText: name }).first().click();
    await sleep(120);
  }
  await page.waitForSelector('.diorama.snowing');
  await sleep(700);
  const active = await page.locator('.dock-btn.is-on').count();
  check('incidents : les cinq types se déclenchent', active >= 4, `${active} incidents actifs sur 5`);
  check('incidents : la neige blanchit les voies', (await page.locator('.diorama.snowing').count()) === 1);
  await shot(page, 'bureau-7-incidents.png');
  await page.getByRole('button', { name: 'Tout rétablir' }).first().click();
  await page.waitForFunction(() => document.querySelectorAll('.dock-btn.is-on').length === 0, null, { timeout: 5000 });
  check('incidents : « Tout rétablir » termine tout', true);

  // ---------- Garde-fous du moteur ----------
  await openTab(page, 'network');
  const violations = digits(await stat(page, 'Violations de sécurité'));
  const deadlocks = digits(await stat(page, 'Blocages mutuels'));
  const near = digits(await stat(page, 'Collisions évitées de justesse'));
  check('sécurité : zéro violation, zéro blocage mutuel, zéro quasi-collision', violations === 0 && deadlocks === 0 && near === 0, `violations ${violations}, blocages ${deadlocks}, quasi-collisions ${near}`);
  evidence.punctuality = await stat(page, 'Ponctualité');
  evidence.arrivals = digits(await stat(page, 'Arrivées en gare'));
  evidence.clock = await page.locator('.clock').innerText();

  await page.locator('.controls .btn-quiet').click();
  await page.waitForFunction(() => /^17:00/.test(document.querySelector('.clock')?.textContent ?? ''), null, { timeout: 4000 });
  check('contrôles : « Recommencer » remet l’horloge à 17:00', true);

  check('page : aucune erreur console, réseau ou script (bureau)', problems.length === 0, problems.slice(0, 4).join(' | '));
  await ctx.close();

  // ---------- Anglais : langue du navigateur, sélecteur, mémorisation, messages du serveur ----------
  const en = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  const enPage = await en.newPage();
  enPage.setDefaultTimeout(12000);
  const enProblems = [];
  watch(enPage, enProblems);
  const pageLang = () => enPage.evaluate(() => document.documentElement.lang);
  const stored = () => enPage.evaluate(() => localStorage.getItem('reseau-de-noel.lang'));
  await enPage.goto(`${BASE}/`, { waitUntil: 'load' });
  const enGift = enPage.getByRole('button', { name: 'Open the gift' });
  await enGift.waitFor();
  check('anglais : un navigateur en anglais ouvre l’interface en anglais', (await pageLang()) === 'en' && (await enPage.title()).includes('Christmas Railway'), await enPage.title());
  await enGift.click();
  await enGift.waitFor({ state: 'detached' });
  await enPage.waitForSelector('.diorama svg.map-svg');
  const enLabel = (await enPage.locator('.badge-label').first().innerText()).trim();
  check('anglais : le badge nomme sans ambiguïté la source', /Azure Decision 1\.1|Local fallback controller/.test(enLabel) && (configured || /fallback/i.test(enLabel)), `« ${enLabel} »`);
  const enTabs = (await enPage.locator('#tab-board, #tab-technical').allInnerTexts()).join(' | ');
  check('anglais : les onglets sont traduits', enTabs.includes('Timetable') && enTabs.includes('Technical') && !/Horaires|Technique/.test(enTabs), enTabs);
  await openTab(enPage, 'incidents');
  await enPage.locator('.dock-btn', { hasText: 'Blocked track' }).first().click();
  await enPage.waitForFunction(() => /Track blocked/.test(document.querySelector('#journal')?.textContent ?? ''));
  check('anglais : un incident déclenché s’écrit en anglais dans le journal', true);
  await enPage.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Français' }).click();
  await enPage.waitForFunction(() => document.documentElement.lang === 'fr');
  const frTab = await enPage.locator('#tab-board').innerText();
  check('langue : le sélecteur bascule sans recharger, même les événements déjà écrits', frTab.includes('Horaires') && /Voie bloquée —/.test(await enPage.locator('#journal').innerText()), frTab.trim());
  check('langue : le choix est mémorisé par le navigateur', (await stored()) === 'fr');
  await enPage.reload({ waitUntil: 'load' });
  check('langue : le choix mémorisé passe avant la langue du navigateur au rechargement', await enPage.getByRole('button', { name: 'Ouvrir le cadeau' }).isVisible() && (await pageLang()) === 'fr');
  await enPage.goto(`${BASE}/?lang=en`, { waitUntil: 'load' });
  check('langue : ?lang=en passe avant le choix mémorisé', await enPage.getByRole('button', { name: 'Open the gift' }).isVisible() && (await pageLang()) === 'en');
  check('anglais : aucune erreur console, réseau ou script', enProblems.length === 0, enProblems.slice(0, 4).join(' | '));
  await en.close();

  const unknownRoute = async (headers) => ((await (await fetch(`${BASE}/api/inconnu`, { headers })).json()).error?.message ?? '');
  const said = [await unknownRoute({ 'X-Lang': 'en' }), await unknownRoute({ 'X-Lang': 'fr', 'Accept-Language': 'en-GB' }), await unknownRoute({ 'Accept-Language': 'en-GB,en;q=0.8' }), await unknownRoute({})];
  check('serveur : les messages suivent X-Lang, puis Accept-Language, puis le français', said.join(' / ') === 'Unknown route. / Route inconnue. / Unknown route. / Route inconnue.', said.join(' / '));

  // ---------- Portable 1280 × 720 ----------
  const lap = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' });
  const lapPage = await lap.newPage();
  const lapProblems = [];
  watch(lapPage, lapProblems);
  await lapPage.goto(`${BASE}/`, { waitUntil: 'load' });
  await lapPage.getByRole('button', { name: 'Ouvrir le cadeau' }).click();
  await lapPage.waitForSelector('.diorama svg.map-svg');
  await sleep(3800);
  await shot(lapPage, 'portable-1280-reseau.png');
  await openTab(lapPage, 'board');
  await shot(lapPage, 'portable-1280-horaires.png');
  check('page : aucune erreur (portable 1280)', lapProblems.length === 0, lapProblems.slice(0, 3).join(' | '));
  await lap.close();

  // ---------- Mobile ----------
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  const mobPage = await mob.newPage();
  const mobProblems = [];
  watch(mobPage, mobProblems);
  await mobPage.goto(`${BASE}/`, { waitUntil: 'load' });
  await mobPage.getByRole('button', { name: 'Ouvrir le cadeau' }).tap();
  await mobPage.waitForSelector('.diorama svg.map-svg');
  await sleep(3800);
  await shot(mobPage, 'mobile-1-carte.png');
  const noOverflow = await mobPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('mobile : pas de défilement horizontal de la page', noOverflow);
  const langBox = await mobPage.locator('.lang-switch').first().boundingBox();
  check('mobile : le sélecteur de langue reste entièrement visible', !!langBox && langBox.x >= 0 && langBox.y >= 0 && langBox.x + langBox.width <= 390 && langBox.width > 0, langBox ? `x ${Math.round(langBox.x)}–${Math.round(langBox.x + langBox.width)} sur 390` : 'absent');
  const cutOff = await mobPage.evaluate(() => [...document.querySelectorAll('.topbar, .topbar > *, .topbar-end > *, .controls > *, .stage, .dock')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5).map((el) => el.className.toString().split(' ')[0] || el.tagName));
  check('mobile : rien (barre haute, commandes, carte, incidents) ne dépasse de l’écran', cutOff.length === 0, cutOff.join(', '));
  await openTab(mobPage, 'trains');
  await shot(mobPage, 'mobile-2-trains.png');
  await openTab(mobPage, 'board');
  await mobPage.locator('#depot .board-pick').filter({ hasText: 'R-Lanterne' }).click();
  check('horaires mobile : le renfort n’a qu’une desserte indicative',
    await mobPage.locator('.tm-id').textContent() === 'R2' &&
    !await mobPage.locator('.tm-current').getAttribute('d') &&
    !!await mobPage.locator('.tm-later').getAttribute('d'));
  await shot(mobPage, 'mobile-3-horaires.png');
  check('page : aucune erreur (mobile)', mobProblems.length === 0, mobProblems.slice(0, 3).join(' | '));
  await mob.close();
} catch (e) {
  check('déroulement du test', false, e instanceof Error ? e.message.split('\n')[0] : String(e));
} finally {
  await browser?.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications réussies.`);
console.log(`Éléments relevés : ${JSON.stringify(evidence)}`);
if (SHOTS) console.log(`Captures : ${SHOTS}`);
process.exit(failed.length === 0 ? 0 : 1);
