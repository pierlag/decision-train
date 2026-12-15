// Le bureau utilise le secours, sauf avec --azure (vrais appels au déploiement configuré).
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({channel:'msedge',headless:true});
const shots = process.env.RAIL_SHOTS;
try {
  for (const mobile of [false,true]) {
    const azure = !mobile && process.argv.includes('--azure');
    const page = await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:960},hasTouch:mobile,locale:'fr-FR'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const button=(name)=>page.getByRole('button',{name,exact:true});
    await page.addInitScript(pref=>localStorage.setItem('reseau-de-noel.provider',pref),azure?'azure':'fallback');
    await page.goto('http://127.0.0.1:4747');
    await button('Ouvrir le cadeau').click();
    await page.locator('#tab-incidents').click();
    await button('Ouvrir le scénario majeur').click();
    await button('Simuler la panne générale').click();
    await page.getByText('Tout le réseau est à l’arrêt',{exact:true}).waitFor();
    await button('Zone vérifiée · réarmer le poste').click();
    const verdict=page.locator('.desk-verdict');
    const order=page.getByLabel('Ton ordre de priorité');
    await order.waitFor();
    const clock=await page.locator('.clock').innerText();
    async function analyse(preset) {
      await button(preset).click();
      await button('Analyser et simuler').click();
      await verdict.waitFor();
      if (azure) assert.match(await verdict.innerText(),/Microsoft Decision 1\.1/);
    }
    await analyse('Entrée simultanée');
    assert.ok(await button('Confirmer sur le réseau').isDisabled());
    await button('Jouer la simulation').click();
    await page.locator('.desk-impact').waitFor();
    const trains=page.locator('.desk-play svg [role=button]');
    if(mobile) await trains.nth(1).tap(); else await trains.nth(1).focus();
    assert.match(await page.locator('.desk-tooltip').innerText(),/F-Hotte-2.*[\s\S]*Contact avec F1/);
    assert.equal(await page.locator('.clock').innerText(),clock);
    const dims=await page.locator('dialog').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,page:document.documentElement.scrollWidth,win:innerWidth}));
    assert.ok(dims.scroll<=dims.width+1 && dims.page<=dims.win+1,JSON.stringify(dims));
    if (shots) await page.screenshot({path:join(shots,mobile?'poste-mobile.png':'poste-arbitrage.png')});
    await analyse('Priorité B');
    const slider=page.getByLabel('Instant du rejeu');
    await slider.focus();
    await slider.press('End');
    assert.match(await page.locator('.desk-play header').innerText(),/\+30 s/);
    assert.ok(await button('Confirmer sur le réseau').isEnabled());
    await order.fill('Consigne modifiée');
    assert.equal(await verdict.count(),0);
    await analyse('Ordre contradictoire');
    assert.ok(await button('Confirmer sur le réseau').isDisabled());
    await button('Aggraver l’incident : perdre le contact de voie').click();
    await analyse('Priorité A');
    assert.match(await verdict.innerText(),/aucune priorité admissible/i);
    assert.ok(await button('Confirmer sur le réseau').isDisabled());
    await button('Tout arrêter').click();
    await page.getByText('Tout le réseau est à l’arrêt',{exact:true}).waitFor();
    await button('Fermer le poste').click();
    await page.locator('#tab-trains').click();
    assert.equal(await page.locator('.trow').getByText('Arrêt général',{exact:true}).count(),9);
    await page.locator('.topbar').getByRole('button',{name:'Arrêt général'}).click();
    await button('Zone vérifiée · réarmer le poste').click();
    await analyse('Priorité A');
    await button('Confirmer sur le réseau').click();
    await page.locator('#tab-decisions').click();
    await page.locator('.past').filter({hasText:'Priorité à F-Hotte-1'}).filter({hasText:'Humain'}).first().waitFor();
    if (azure) {
      await page.locator('#tab-technical').click();
      await page.getByText('Ordre humain',{exact:true}).first().waitFor();
    }
    assert.deepEqual(errors,[]);
    console.log(`OK · ${mobile?'mobile':'bureau'} · ${azure?'Azure réel':'secours local'} · ${clock} · conflit, rejeu, réarmement et priorité confirmée`);
    await page.close();
  }
} finally { await browser.close(); }
