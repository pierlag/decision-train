// Vérification de bout en bout du chemin Azure, sans Azure.
// Un faux Azure local (tests/fakeAzure.ts, réservé aux tests) joue le rôle de la ressource ; le vrai serveur de l'application
// relaie les décisions et la vraie page tourne dans Microsoft Edge sans interface. Aucune clé réelle, aucun appel sortant.
// Scénarios : Azure sain → panne 503 (coupe-circuit, secours) → reprise → réponse tardive → délai dépassé.
// Prérequis : « npm run build ». Usage : npm run e2e:azure   (compter 3 à 5 minutes, le test attend de vrais délais)
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { FakeAzure } from '../tests/fakeAzure.ts';
import { createApp } from '../src/server/app.ts';
import { loadConfig } from '../src/server/config.ts';

const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(existsSync);
const KEY = crypto.randomUUID();
const DEPLOYMENT = 'decision-e2e';
const AZURE = 'Azure Decision 1.1';
const FALLBACK = 'Contrôleur local de secours';
const BAR_AZURE = 'Azure Decision 1.1';
const BAR_LOCAL = 'Contrôleur local';
const BAR_TIMEOUT = 'Sans réponse à temps';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (t) => Number(String(t ?? '').replace(/[^\d]/g, ''));
const clockSeconds = (t) => {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec((t ?? '').trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number.NaN;
};
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const info = (text) => console.log(`INFO   ${text}`);
async function until(fn, timeoutMs, stepMs = 300) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(stepMs);
  }
}
const withDecisions = (c) => Object.keys(c.body?.questions ?? {}).some((k) => k !== 'pressure');
const slow = (ms) => (call, n, res) => {
  setTimeout(() => FakeAzure.ok()(call, n, res), ms);
};

setTimeout(() => {
  console.error('Délai global dépassé : arrêt.');
  process.exit(3);
}, 13 * 60 * 1000).unref();

const fake = await new FakeAzure().start();
const app = createApp(loadConfig({ AZURE_ENDPOINT: fake.url, DEPLOYMENT_NAME: DEPLOYMENT, AZURE_API_KEY: KEY }, { port: 0 }));
const { port } = await app.listen();
const BASE = `http://127.0.0.1:${port}`;
info(`serveur de l’application sur ${BASE}, faux Azure sur ${fake.url}`);

let browser;
try {
  browser = await chromium.launch(EDGE ? { executablePath: EDGE, headless: true } : { channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'fr-FR' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const pageErrors = [];
  const consoleErrors = [];
  let leaks = 0;
  page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 200)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 160));
  });
  page.on('request', (r) => {
    if (JSON.stringify(r.headers()).includes(KEY) || (r.postData() ?? '').includes(KEY) || r.url().includes(KEY)) leaks += 1;
  });
  page.on('response', async (r) => {
    if (!r.url().includes('/api/')) return;
    const body = await r.text().catch(() => '');
    if (body.includes(KEY) || JSON.stringify(r.headers()).includes(KEY)) leaks += 1;
  });

  const stat = (label) =>
    page.evaluate((l) => {
      const el = [...document.querySelectorAll('.stat')].find((s) => s.querySelector('dt')?.textContent?.trim() === l);
      return el?.querySelector('dd')?.childNodes[0]?.textContent?.trim() ?? null;
    }, label);
  const openTab = async (id) => {
    await page.locator(`#tab-${id}`).click();
    await page.waitForSelector(`#panel-${id} .panel`);
  };
  const counters = async () => {
    await openTab('technical');
    return { sent: num(await stat('Requêtes envoyées')), ok: num(await stat('Réponses valides')), failed: num(await stat('Échecs')), stale: num(await stat('Périmées')), late: num(await stat('Tardives')), rejected: num(await stat('Choix refusés')) };
  };
  const bySource = async () => {
    await openTab('decisions');
    return page.evaluate(() => {
      const out = {};
      for (const row of document.querySelectorAll('#panel-decisions .bar-row')) {
        const label = row.querySelector('.bar-label')?.textContent?.trim();
        if (label) out[label] = Number((row.querySelector('.bar-value')?.childNodes[0]?.textContent ?? '').replace(/\D/g, ''));
      }
      return out;
    });
  };
  const badge = () => page.evaluate(() => ({ label: document.querySelector('.badge-label')?.textContent?.trim() ?? '', detail: document.querySelector('.badge-detail')?.textContent?.trim() ?? '' }));
  const waitBadge = (re, timeout) => until(async () => re.test(`${(await badge()).label} | ${(await badge()).detail}`), timeout, 400);
  const setSource = async (label) => {
    await page.locator('button.badge').click();
    await page.getByRole('radio', { name: label }).click();
    await page.keyboard.press('Escape');
  };
  const clockRate = async (windowMs) => {
    const t0 = clockSeconds(await page.locator('.clock').innerText());
    await sleep(windowMs);
    return (clockSeconds(await page.locator('.clock').innerText()) - t0) / (windowMs / 1000);
  };

  // ---------- A. Azure sain ----------
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Ouvrir le cadeau' }).click();
  await page.waitForSelector('.diorama svg.map-svg');
  check('A. badge : « Azure Decision 1.1 » dès que le serveur annonce un déploiement configuré', !!(await waitBadge(/Azure Decision 1\.1/, 15000)), JSON.stringify(await badge()));
  const run = page.locator('.controls .btn-primary');
  if ((await run.innerText()).includes('Reprendre')) await run.click();
  await page.getByRole('button', { name: 'Vitesse ×8' }).click();

  const first = await until(() => fake.calls.find(withDecisions), 150000);
  check('A. le faux Azure reçoit une requête qui porte de vraies décisions', !!first, first ? `${Object.keys(first.body.questions).join(', ')}` : 'aucune en 150 s');
  if (first) {
    check('A. requête : POST /providers/microsoft/v1/systemone', first.method === 'POST' && first.url === '/providers/microsoft/v1/systemone', `${first.method} ${first.url}`);
    check('A. requête : clé posée par le serveur local (en-tête api-key), pas d’Authorization', first.headers['api-key'] === KEY && !first.headers.authorization);
    check('A. requête : déploiement, état compact et questions typées', first.body.model === DEPLOYMENT && Buffer.byteLength(JSON.stringify(first.body.state)) <= 12288 && Object.values(first.body.questions).every((q) => ['choice', 'score', 'noul'].includes(q.type) && typeof q.instructions === 'string' && q.instructions.length > 20), `${Buffer.byteLength(JSON.stringify(first.body.state))} octets d’état`);
  }
  await until(() => fake.calls.length >= 5, 120000);
  await sleep(1500);
  const a1 = await counters();
  check('A. Technique : réponses valides reçues, aucun échec', a1.ok >= 3 && a1.failed === 0, JSON.stringify(a1));
  const sources = await until(async () => ((await bySource())[BAR_AZURE] ?? 0) >= 1 && (await bySource()), 120000, 1500);
  check('A. Décisions : des décisions sont tranchées par Azure', !!sources, JSON.stringify(sources || {}));
  check('A. Décisions : « Qui tranche ? » nomme Azure', /Azure Decision 1\.1/.test(await page.locator('#panel-decisions .who').innerText()));

  await openTab('technical');
  const ids = (await page.locator('#panel-technical .exch .exch-id').allInnerTexts()).map(num);
  const shown = num(await page.locator('#panel-technical .detail-name').innerText());
  check('A. Technique : la liste des échanges commence par le plus récent', ids.length >= 2 && ids[0] > ids[ids.length - 1], `ordre ${ids.slice(0, 4).join(', ')}…`);
  check('A. Technique : le détail ouvert par défaut est le dernier échange', ids.length > 0 && shown === Math.max(...ids), `affiché n° ${shown}, dernier n° ${Math.max(...ids)}`);
  await page.locator('#panel-technical .exch', { hasText: 'Réponse reçue' }).filter({ hasText: /question/ }).first().click();
  await page.locator('#panel-technical').getByRole('button', { name: 'Réponse du modèle' }).click();
  const raw = await page.locator('#panel-technical pre.code').innerText();
  check('A. Technique : la réponse brute d’Azure est montrée telle quelle', raw.includes('"answers"') && raw.includes('"probabilities"'));
  await page.locator('#panel-technical').getByRole('button', { name: 'Lecture par l’application' }).click();
  check('A. Technique : lecture par l’application (probabilités et effet sur le réseau)', (await page.locator('#panel-technical .reads .read').count()) >= 1);

  await page.locator('button.badge').click();
  await page.locator('#provider-pop').getByRole('button', { name: 'Tester la connexion Azure' }).click();
  const probe = await until(() => page.locator('#provider-pop .note-good').count(), 20000);
  check('A. « Tester la connexion Azure » : une vraie sonde part et réussit', !!probe && fake.calls.some((c) => Object.keys(c.body?.questions ?? {}).join() === 'probe'), (await page.locator('#provider-pop [role=status]').innerText().catch(() => '')).slice(0, 80));
  await page.keyboard.press('Escape');

  const status = await (await fetch(`${BASE}/api/status`)).json();
  check('A. /api/status : fournisseur prêt, déploiement annoncé, aucune clé', status.provider.state === 'ready' && status.provider.deployment === DEPLOYMENT && !JSON.stringify(status).includes(KEY), `état ${status.provider.state}`);
  check('A. aucune erreur console ni exception de page', consoleErrors.length === 0 && pageErrors.length === 0, [...consoleErrors, ...pageErrors].slice(0, 3).join(' | '));
  const rate = await clockRate(4000);
  info(`horloge simulée : ${rate.toFixed(1)} s simulées par seconde réelle (×8, rendu logiciel sans interface)`);

  // ---------- B. Panne d’Azure : coupe-circuit et secours ----------
  const sBefore = await bySource();
  const cBefore = await counters();
  fake.behavior = (_c, _n, res) => FakeAzure.json(res, 503, { error: { code: 'unavailable', message: 'panne simulée' } });
  const paused = await waitBadge(/Contrôleur local de secours.*pause/, 90000);
  check('B. 503 répétés : le badge passe au contrôleur local et annonce la pause', !!paused, JSON.stringify(await badge()));
  const callsAtPause = fake.calls.length;
  await sleep(6000);
  check('B. pendant la pause, plus aucune requête ne part vers Azure', fake.calls.length === callsAtPause, `${fake.calls.length - callsAtPause} requête(s) en 6 s`);
  const cPause = await counters();
  check('B. les échecs sont comptés côté navigateur', cPause.failed >= cBefore.failed + 3, `échecs ${cBefore.failed} → ${cPause.failed}`);
  const warning = page.locator('#cpt').getByText(/^Dernière erreur Azure/);
  const clearErrors = page.locator('#cpt').getByRole('button', { name: 'Effacer les messages d’erreur' });
  await warning.waitFor();
  await clearErrors.click();
  await warning.waitFor({ state: 'detached' });
  check('B. effacer le message conserve les compteurs et les échanges en échec',
    await clearErrors.isDisabled() && num(await stat('Échecs')) === cPause.failed && await page.locator('#exch .exch').filter({ hasText: 'Échec' }).count() > 0);
  await page.locator('#conn').getByRole('button', { name: 'Tester la connexion Azure' }).click();
  await warning.waitFor();
  check('B. une nouvelle panne identique est signalée après acquittement', await clearErrors.isEnabled());
  const outage = await until(async () => ((await bySource())[BAR_LOCAL] ?? 0) > (sBefore[BAR_LOCAL] ?? 0), 90000, 1500);
  check('B. le contrôleur local continue de trancher (jamais présenté comme Azure)', !!outage, `Contrôleur local ${sBefore[BAR_LOCAL] ?? 0} → ${(await bySource())[BAR_LOCAL]} ; Azure ${sBefore[BAR_AZURE]} → ${(await bySource())[BAR_AZURE]}`);
  check('B. « Qui tranche ? » nomme le secours', /secours/i.test(await page.locator('#panel-decisions .who').innerText()));
  check('B. la simulation ne se fige pas pendant la panne', (await clockRate(4000)) > 1);

  // ---------- C. Reprise ----------
  const cOk = (await counters()).ok;
  const azureBefore = (await bySource())[BAR_AZURE];
  fake.behavior = FakeAzure.ok();
  check('C. Azure revient : le badge reprend « Azure Decision 1.1 » après la pause', !!(await waitBadge(/Azure Decision 1\.1/, 60000)), JSON.stringify(await badge()));
  const back = await until(async () => (await counters()).ok > cOk && ((await bySource())[BAR_AZURE] ?? 0) > azureBefore, 120000, 1500);
  check('C. de nouvelles décisions sont de nouveau tranchées par Azure', !!back, `Azure ${azureBefore} → ${(await bySource())[BAR_AZURE]}`);

  // ---------- D. Réponse tardive (la décision a déjà été tranchée par le secours) ----------
  const lateBefore = (await counters()).late;
  fake.behavior = slow(4000);
  const from = fake.calls.length;
  const pending = await until(() => fake.calls.slice(from).find(withDecisions), 90000, 200);
  check('D. une requête de décisions est en attente chez Azure', !!pending);
  await setSource(FALLBACK);
  check('D. bascule manuelle : le badge affiche le secours, « choisi manuellement »', /Contrôleur local de secours/.test((await badge()).label) && /manuellement/.test((await badge()).detail), JSON.stringify(await badge()));
  const late = await until(async () => (await counters()).late > lateBefore, 20000, 1000);
  check('D. la réponse d’Azure arrive après la décision locale : comptée « Tardive » et ignorée', !!late, `Tardives ${lateBefore} → ${(await counters()).late}`);
  await setSource(AZURE);
  check('D. retour sur Azure depuis le badge', !!(await waitBadge(/Azure Decision 1\.1/, 10000)), JSON.stringify(await badge()));

  // ---------- E. Délai dépassé côté navigateur (8 s) ----------
  const eFailed = (await counters()).failed;
  const eTimeout = (await bySource())[BAR_TIMEOUT] ?? 0;
  fake.behavior = slow(9500);
  const failed = await until(async () => (await counters()).failed > eFailed, 60000, 1500);
  check('E. une requête trop lente est abandonnée côté navigateur et comptée en échec', !!failed, `échecs ${eFailed} → ${(await counters()).failed}`);
  const timeouts = await until(async () => ((await bySource())[BAR_TIMEOUT] ?? 0) > eTimeout, 150000, 2000);
  check('E. les décisions concernées sont tranchées par le secours et classées « Sans réponse à temps »', !!timeouts, `${eTimeout} → ${(await bySource())[BAR_TIMEOUT]}`);
  fake.behavior = FakeAzure.ok();
  check('E. la simulation ne se fige pas non plus', (await clockRate(4000)) > 1);

  // ---------- Bilan ----------
  await openTab('network');
  const v = { violations: num(await stat('Violations de sécurité')), blocages: num(await stat('Blocages mutuels')), quasi: num(await stat('Collisions évitées de justesse')) };
  check('sécurité : zéro violation, zéro blocage mutuel, zéro quasi-collision malgré pannes et lenteurs', v.violations === 0 && v.blocages === 0 && v.quasi === 0, JSON.stringify(v));
  const store = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, html: document.documentElement.innerHTML.length }));
  check('secret : la clé n’apparaît ni dans les requêtes, ni dans les réponses, ni dans la page, ni dans le stockage du navigateur', leaks === 0 && !store.includes(KEY) && !(await page.content()).includes(KEY), `${leaks} fuite(s)`);
  const other = consoleErrors.filter((e) => !/Failed to load resource/.test(e));
  check('page : aucune exception, aucune erreur console hors codes HTTP attendus pendant les pannes', pageErrors.length === 0 && other.length === 0, [...pageErrors, ...other].slice(0, 3).join(' | '));
  const finalStatus = await (await fetch(`${BASE}/api/status`)).json();
  info(`côté serveur : ${finalStatus.stats.requests} requêtes reçues, ${finalStatus.stats.ok} réussies, ${finalStatus.stats.failed} en échec ; faux Azure : ${fake.calls.length} appels`);
  info(`côté navigateur : ${JSON.stringify(await counters())}`);
} catch (e) {
  check('exécution : aucune exception du script', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
} finally {
  await browser?.close().catch(() => {});
  await Promise.race([app.close(), sleep(4000)]);
  await Promise.race([fake.stop(), sleep(2000)]);
}

const bad = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - bad.length}/${checks.length} vérifications réussies`);
process.exit(bad.length === 0 ? 0 : 1);
