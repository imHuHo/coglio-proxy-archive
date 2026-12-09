/* Prova (MPC Fill per tutto l'elenco nel builder, «Arte preferita»). Base copiata da mpc-smoke.js.
 * Prova in Chromium vero delle stampe MPC Fill: ricerca, dpi, non ufficiali, scelta, anteprima e PDF alla qualità scelta. MPC Fill, Google e Scryfall sono simulati.
 * Uso: node tools/mpc-smoke.js   (SHOTS=cartella per salvare gli screenshot) */
const path = require('path'), fs = require('fs'), http = require('http'), assert = require('assert');
const { chromium } = require('playwright');
const WEB = path.join(__dirname, '..', 'web'), FX = path.join(__dirname, 'fixtures') + '/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json', '.woff2': 'font/woff2', '.json': 'application/json' };
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const SHOTS = process.env.SHOTS || '';

/* ----- Scryfall finto ----- */
const LANDS = new Set(['Akoum Refuge', 'Barren Moor', 'Bojuka Bog', 'Boros Garrison', 'Command Tower', 'Evolving Wilds', 'Forgotten Cave', 'Molten Slagheap', 'Orzhov Basilica', 'Rakdos Carnarium', 'Rupture Spire', 'Secluded Steppe', 'Vivid Meadow', 'Zoetic Cavern', 'Mountain', 'Plains', 'Swamp']);
const SPEC = {
  'Sol Ring': { t: 'Artifact', mc: '{1}', v: 1, c: [], r: 'uncommon', p: 1.5, o: '{T}: Add {C}{C}.' },
  'Akroma, Angel of Fury': { t: 'Legendary Creature — Angel', mc: '{5}{R}{R}{R}', v: 8, c: ['R'], r: 'rare', p: 12.5, o: 'Flying, trample, protection from white', kw: ['Flying', 'Trample'], pw: '6', tg: '6' },
  'Kaalia of the Vast': { t: 'Legendary Creature — Human Cleric', mc: '{1}{R}{W}{B}', v: 4, c: ['W', 'B', 'R'], r: 'rare', p: 3, o: 'Flying\nWhenever Kaalia of the Vast attacks, ...', kw: ['Flying'], pw: '2', tg: '2' },
  'Comet Storm': { t: 'Instant', mc: '{X}{R}{R}', v: 2, c: ['R'], r: 'mythic', p: 2, o: 'Choose any target. Comet Storm deals X damage to it.' },
  'Path to Exile': { t: 'Instant', mc: '{W}', v: 1, c: ['W'], r: 'uncommon', p: 4, o: 'Exile target creature.' },
  'Serra Angel': { t: 'Creature — Angel', mc: '{3}{W}{W}', v: 5, c: ['W'], r: 'uncommon', p: 0.8, o: 'Flying, vigilance', kw: ['Flying', 'Vigilance'], pw: '4', tg: '4' },
  'Time Warp': { t: 'Sorcery', mc: '{3}{U}{U}', v: 5, c: ['U'], r: 'mythic', p: 9, o: 'Target player takes an extra turn after this one.' },
  'Demonic Tutor': { t: 'Sorcery', mc: '{1}{B}', v: 2, c: ['B'], r: 'uncommon', p: 6, o: 'Search your library for a card, put that card into your hand, then shuffle.', gc: 1 }
};
const hash = s => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
const basePrice = name => SPEC[name] ? SPEC[name].p : LANDS.has(name) ? 0.1 : 0.2 + (hash(name) % 5) * 0.1;
function scry(name, set, cn, eurOverride) {
  const sp = SPEC[name] || {}, land = LANDS.has(name);
  const basic = /^(Mountain|Plains|Swamp)$/.test(name);
  return {
    id: name + '/' + (set || 'tst') + (cn || '1'), name, set: set || 'tst', collector_number: cn || '1', border_color: 'black', layout: 'normal',
    cmc: land ? 0 : sp.v != null ? sp.v : 3, type_line: land ? (basic ? 'Basic Land — ' + name : 'Land') : sp.t || 'Sorcery', mana_cost: land ? '' : sp.mc || '{2}{R}',
    colors: land ? [] : sp.c || ['R'], color_identity: land ? [] : sp.c || ['R'], rarity: sp.r || 'common', oracle_text: sp.o || (land ? '{T}: Add one mana.' : 'Does something.'),
    keywords: sp.kw || [], power: sp.pw, toughness: sp.tg, produced_mana: land ? ['R'] : undefined,
    game_changer: !!sp.gc, legalities: { commander: sp.ban ? 'banned' : 'legal' },
    prices: { eur: String((eurOverride != null ? eurOverride : basePrice(name)).toFixed(2)), eur_foil: null },
    image_uris: { small: 'https://cards.scryfall.io/small/a.jpg', normal: 'https://cards.scryfall.io/normal/a.jpg', large: 'https://cards.scryfall.io/large/a.jpg' }
  };
}


/* per ogni nome: una ufficiale da 800 dpi, una non ufficiale da 1200, una ufficiale da 600; le terre base solo non ufficiali */
const FAKE = q => /^(mountain|plains|swamp)$/.test(q) ? [{ identifier: q + '#u', name: q + ' (fan)', dpi: 1200, size: 5, sourceName: 'Fan', tags: ['Custom Art'], language: 'EN' }] : [
  { identifier: q + '#a', name: q, dpi: 800, size: 3, sourceName: 'Chilli', tags: [], language: 'EN' },
  { identifier: q + '#b', name: q + ' (AI)', dpi: 1200, size: 9, sourceName: 'Neon', tags: ['AI Art'], language: 'EN' },
  { identifier: q + '#c', name: q, dpi: 600, size: 2, sourceName: 'Old', tags: ['Borderless'], language: 'EN' }];
const CARDS = [
  { identifier: 'ID_A1200', name: 'Sol Ring (2XM0354)', dpi: 1200, extension: 'png', size: 8400000, sourceName: 'Chilli_Axe', tags: [], language: 'EN', dateCreated: '2024-03-01' },
  { identifier: 'ID_B600', name: 'Sol Ring', dpi: 600, extension: 'png', size: 3100000, sourceName: 'Hathwellcrisping', tags: ['Borderless'], language: 'EN', dateCreated: '2023-01-05' },
  { identifier: 'ID_C1210', name: 'Sol Ring (Neon Remaster)', dpi: 1210, extension: 'png', size: 9900000, sourceName: 'NeonArtist', tags: ['Custom Art', 'AI Remaster'], language: 'EN', dateCreated: '2025-02-02' },
  { identifier: 'ID_D300', name: 'Sol Ring', dpi: 300, extension: 'jpg', size: 900000, sourceName: 'OldScans', tags: ['Upscaled Scan'], language: 'EN', dateCreated: '2020-02-02' },
  { identifier: 'ID_E800', name: 'Sol Ring', dpi: 800, extension: 'png', size: 2000000, sourceName: 'Untagged', tags: [], language: 'EN', dateCreated: '2022-02-02' }
];
(async () => {
  const srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(WEB, p);
    if (!f.startsWith(WEB) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
  }).listen(0);
  const base = 'http://localhost:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|CORS/.test(m.text())) errors.push(m.text()); });
  const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
  const log = { mpc: [], img: [] };
  /* ponte dell'app finta: solo le chiamate di MPC Fill e delle immagini */
  await page.exposeFunction('__mpc', async req => {
    log.mpc.push({ url: req.url, method: req.method, body: req.body ? JSON.parse(req.body) : null });
    const u = new URL(req.url);
    if (u.pathname === '/2/sources/') return { status: 200, text: JSON.stringify({ results: { '11': { pk: 11, name: 'A' }, '22': { pk: 22, name: 'B' } } }) };
    if (u.pathname === '/2/editorSearch/') {
      const b = JSON.parse(req.body), min = b.searchSettings.filterSettings.minimumDPI, r = {};
      b.queries.forEach(q => { r[q.query] = { CARD: q.query === 'sol ring' ? [] : FAKE(q.query).filter(c => c.dpi >= min).map(c => c.identifier) }; });
      return { status: 200, text: JSON.stringify({ results: r }) };
    }
    if (u.pathname === '/2/cards/') {
      const ids = JSON.parse(req.body).cardIdentifiers, res = {};
      ids.forEach(id => { const q = id.split('#')[0], c = FAKE(q).find(x => x.identifier === id); if (c) res[id] = Object.assign({ source: 'x', cardType: 'CARD' }, c); });
      return { status: 200, text: JSON.stringify({ results: res }) };
    }
    return { status: 404, text: '{}' };
  });
  await page.exposeFunction('__img', async url => { log.img.push(url); return { ok: true, type: 'image/jpeg', data: [...JPG] }; });
  await page.addInitScript(() => {
    window.CPA_IMG_DELAY = 30;
    window.cpaNet = { mpc: req => window.__mpc(req), image: url => window.__img(url).then(r => Object.assign(r, { data: new Uint8Array(r.data) })) };
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('https://cards.scryfall.io/**', r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: JPG, headers: { 'access-control-allow-origin': '*' } }));
  await ctx.route('https://lh4.googleusercontent.com/**', r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: JPG, headers: { 'access-control-allow-origin': '*' } }));
  await ctx.route('https://api.scryfall.com/**', r => {
    const u = new URL(r.request().url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const json = (b, s) => r.fulfill({ status: s || 200, contentType: 'application/json', headers: h, body: JSON.stringify(b) });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    if (u.pathname === '/cards/collection') {
      const ids = JSON.parse(r.request().postData()).identifiers;
      return json({ data: ids.map(i => i.name ? scry(i.name, i.set) : scry('Sol Ring', i.set, i.collector_number)), not_found: [] });
    }
    return json({}, 404);
  });
  const nav = v => page.locator('[data-a="nav"][data-v="' + v + '"]:visible').first().click();
  const settle = () => page.waitForFunction(() => !document.querySelector('#dstat .spin'));
  const solRow = () => page.locator('.dg:not([data-g="side"]) .dr', { hasText: 'Sol Ring' }).first();

  await page.goto(base); await page.waitForSelector('.shell');
  await nav('import');
  await page.fill('[data-c="draft-text"]', fs.readFileSync(FX + 'kaalia_old.txt', 'utf8'));
  await page.fill('[data-c="draft-name"]', 'Kaalia Auto');
  await page.click('[data-a="draft-next"]'); await page.click('[data-a="draft-create"]');
  await page.waitForSelector('.dk-hero'); await settle();
  await page.locator('[data-a="make-pdf"]').first().click();
  await page.waitForSelector('.bd-auto');
  const rowsN = await page.locator('.bd-list .bd-row').count();
  ok(rowsN === 79, 'builder dal mazzo: 79 righe (comandante compreso) (' + rowsN + ')');
  ok((await page.textContent('.bd-auto')).includes('Arte preferita') && await page.$eval('[data-c="bd-amin"]', e => e.value) === '600' && await page.isChecked('[data-c="bd-aoff"]'), 'pannello «Arte preferita»: 600 dpi e solo ufficiali di partenza');
  ok(/Usa MPC Fill per 79 carte/.test(await page.textContent('[data-a="bd-auto"]')), 'pulsante con il numero di carte');
  ok(!(await page.locator('[data-a="bd-save"]').count()), 'niente «Salva nel mazzo» finché non cambia nulla');

  /* scelta automatica */
  const n0 = log.mpc.length;
  await page.click('[data-a="bd-auto"]');
  await page.waitForSelector('.bd-auto-r');
  const es = log.mpc.slice(n0).filter(m => m.url.endsWith('/editorSearch/'));
  ok(es.length === 4 && es[0].body.queries.length === 20, 'ricerche a gruppi di 20: ' + es.length + ' richieste per 79 nomi');
  ok(es.every(m => m.body.searchSettings.filterSettings.minimumDPI === 600), 'risoluzione minima passata a MPC Fill');
  const r1 = await page.textContent('.bd-auto-r');
  ok(/75 carte ora usano una stampa MPC Fill\./.test(r1) && /4 sono rimaste su Scryfall/.test(r1), 'esito: 75 su MPC, 4 su Scryfall (Sol Ring e terre base): ' + r1);
  ok(await page.locator('.bd-row .bd-st', { hasText: 'MPC Fill · 800 dpi' }).count() === 75, 'scelta la ufficiale da 800 dpi, non la non ufficiale da 1200');
  ok(await page.locator('.bd-row', { hasText: 'Mountain' }).locator('.bd-st', { hasText: 'MPC' }).count() === 0, 'terre base senza stampe ufficiali: restano su Scryfall');
  ok(await page.locator('#toast [data-a="undo"]').count() === 1, 'si può annullare');
  ok(await page.locator('[data-a="bd-save"]').count() === 1, 'compare «Salva queste stampe nel mazzo»');
  ok(/Tutte le carte hanno già una stampa scelta/.test(await page.textContent('[data-a="bd-auto"]')) || /Usa MPC Fill per 4 carte/.test(await page.textContent('[data-a="bd-auto"]')), 'pulsante aggiornato');

  /* annulla e rifai, poi con le non ufficiali ammesse */
  await page.click('#toast [data-a="undo"]');
  ok(await page.locator('.bd-row .bd-st', { hasText: 'MPC Fill' }).count() === 0, 'annulla: tutte tornano su Scryfall');
  await page.uncheck('[data-c="bd-aoff"]');
  await page.click('[data-a="bd-auto"]'); await page.waitForSelector('.bd-auto-r');
  ok(await page.locator('.bd-row .bd-st', { hasText: 'MPC Fill · 800 dpi' }).count() === 75 && await page.locator('.bd-row .bd-st', { hasText: '1200 dpi · non ufficiale' }).count() === 3, 'senza filtro: le ufficiali restano prima, le terre base prendono la non ufficiale');
  ok(/3 non ufficiali/.test(await page.textContent('.bd-auto-r')), 'esito con le non ufficiali contate');
  if (SHOTS) { await page.locator('.bd-auto').scrollIntoViewIfNeeded(); await page.locator('.bd-auto').locator('xpath=..').screenshot({ path: SHOTS + '/auto-panel.png' }); }

  /* una carta cambiata a mano dalla scheda MPC Fill */
  const anger = page.locator('.bd-row', { hasText: 'Anger' }).first();
  await anger.locator('[data-a="bd-prints"]').click();
  await page.waitForSelector('.bd-mtabs');
  ok(await page.getAttribute('.bd-mtabs [data-v="mpc"]', 'aria-selected') === 'true', 'carta MPC: la finestra si apre sulla scheda MPC Fill');
  await page.waitForSelector('.bd-mp.mpcp');
  ok(await page.locator('.bd-mp.mpcp').count() === 3 && await page.locator('.bd-mp.mpcp.on').count() === 1, 'tre stampe, quella in uso evidenziata');
  ok((await page.$$eval('.bd-mp.mpcp .dpi', e => e.map(x => x.textContent))).join() === '800 dpi,600 dpi,1200 dpi', 'ufficiali prima, poi per dpi');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/auto-modal.png' });
  await page.click('.bd-mp.mpcp.uo');
  ok(await anger.locator('.bd-st', { hasText: '1200 dpi · non ufficiale' }).count() === 1, 'scelta a mano: 1200 dpi non ufficiale');
  await page.locator('.bd-row', { hasText: 'Comet Storm' }).first().locator('[data-a="bd-prints"]').click();
  await page.waitForSelector('[data-a="bd-mpcoff"]');
  await page.click('[data-a="bd-mpcoff"]');
  ok(await page.locator('.bd-row', { hasText: 'Comet Storm' }).first().locator('.bd-st', { hasText: 'MPC' }).count() === 0, '«Usa l’immagine di Scryfall» per una carta');

  /* PDF a 900 dpi: mai più dell'originale */
  await page.selectOption('[data-c="bd-mpcq"]', '900');
  ok((await page.textContent('.bd-mpc')).includes('900 dpi'), 'qualità 900 dpi');
  await page.selectOption('[data-c="bd-amin"]', '0');
  const imgs0 = log.img.length;
  await page.click('[data-a="bd-go"]');
  await page.waitForFunction(() => /PDF creato|Non sono riuscito/.test(document.body.innerText) && !/Scarico|Impagino/.test((document.getElementById('bd-prog') || {}).textContent || ''), null, { timeout: 120000 });
  const got = log.img.slice(imgs0);
  ok(got.some(u => /anger%23b=h3330$/.test(u)) && got.some(u => /%23a=h2960$/.test(u)), '900 dpi: h3330 per l’originale da 1200, h2960 (800 dpi) per quelli da 800');

  /* salva nel mazzo */
  await page.click('[data-a="bd-save"]');
  ok(await page.locator('[data-a="bd-save"]').count() === 0 && /Stampe salvate nel mazzo/.test(await page.textContent('#toast')), 'salvate nel mazzo');
  await page.click('.vh [data-a="open-deck"]');
  await page.waitForSelector('.dk-hero'); await settle();
  await page.waitForFunction(() => document.querySelectorAll('.dr[data-mp]').length > 0);
  const mpRows = await page.locator('.dr[data-mp]').count();
  ok(mpRows === 77, 'nel mazzo 77 righe con stampa MPC (75 + 3 terre − Comet Storm): ' + mpRows);
  ok((await page.textContent('.dg')).length > 0 && await page.locator('.dr', { hasText: 'Comet Storm' }).first().getAttribute('data-mp') === null, 'Comet Storm resta su Scryfall');

  /* riapri: torna a Scryfall per tutte */
  await page.locator('[data-a="make-pdf"]').first().click();
  await page.waitForSelector('.bd-auto');
  ok(await page.locator('.bd-row .bd-st', { hasText: 'MPC Fill' }).count() === 77, 'il builder riparte dalle stampe salvate');
  await page.click('[data-a="bd-noauto"]');
  ok(await page.locator('.bd-row .bd-st', { hasText: 'MPC Fill' }).count() === 0 && await page.locator('[data-a="bd-save"]').count() === 1, '«Torna a Scryfall per tutte»');

  /* abbondanza e guida alla stampa */
  ok(/1 mm basta per tagliare a mano/.test(await page.textContent('.bd-form')), 'suggerimento sull’abbondanza');
  await page.click('.bd-guide summary');
  ok(/Adobe Acrobat Reader/.test(await page.textContent('.bd-guide')) && await page.locator('.bd-guide li').count() === 6, 'guida alla stampa in 6 passi');
  await page.selectOption('[data-c="bd-opt"][data-k="guides"]', 'lines');
  ok(await page.$eval('.bd-guide', e => e.open), 'la guida resta aperta quando la pagina si ridisegna');
  if (SHOTS) { await page.click('#toast [data-a="toast-close"]').catch(() => {}); await page.locator('.bd-guide').scrollIntoViewIfNeeded(); await page.locator('.bd-guide').locator('xpath=..').screenshot({ path: SHOTS + '/auto-guide.png' }); }

  /* versione web (niente app): le stampe arrivano dall'indice statico del sito */
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p2 = await ctx2.newPage();
  await ctx2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx2.route('https://api.scryfall.com/**', r => {
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    const ids = JSON.parse(r.request().postData() || '{"identifiers":[]}').identifiers;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify({ data: ids.map(i => scry(i.name || 'Sol Ring', i.set, i.collector_number)), not_found: [] }) });
  });
  await ctx2.route('https://cards.scryfall.io/**', r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: JPG, headers: { 'access-control-allow-origin': '*' } }));
  await ctx2.route('https://lh4.googleusercontent.com/**', r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: JPG, headers: { 'access-control-allow-origin': '*' } }));
  const IDX = { v: 1, t: '2026-12-09', src: ['Chilli', 'Fan'], c: {
    'sol ring': [['IDX_SOL1', 1200, 8000, 0, 0, '2XM 354', ''], ['IDX_SOL2', 600, 2000, 0, 0, '', 'Borderless']],
    'anger': [['IDX_ANG1', 800, 3000, 0, 0, '', ''], ['IDX_ANG2', 1200, 9000, 1, 1, '', '']] } };
  let idxMode = 404, idxHits = 0;
  await ctx2.route('**/data/mpc-index.json', r => { idxHits++; return idxMode === 404 ? r.fulfill({ status: 404, body: 'no' }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(IDX) }); });
  await p2.goto(base); await p2.waitForSelector('.shell');
  await p2.locator('[data-a="nav"][data-v="builder"]:visible').first().click();
  await p2.fill('[data-c="bd-text"]', '1 Sol Ring\n1 Anger'); await p2.click('[data-a="bd-read"]');
  await p2.waitForSelector('.bd-auto');
  if (SHOTS) await p2.click('#toast [data-a="toast-close"]').catch(() => {});
  ok(await p2.locator('[data-a="bd-auto"]').count() === 1 && !/solo nell’app per Windows o Android/.test(await p2.textContent('.bd-auto')), 'web: il pulsante MPC Fill c’è anche senza app');
  await p2.click('[data-a="bd-auto"]'); await p2.waitForSelector('.bd-auto-r');
  ok(/indice/i.test(await p2.textContent('.bd-auto-r')) && await p2.locator('.bd-row .bd-st', { hasText: 'MPC' }).count() === 0, 'indice non ancora pubblicato: messaggio chiaro, nessuna carta toccata');
  idxMode = 200;
  await p2.click('[data-a="bd-auto"]'); await p2.waitForFunction(() => /ora usano una stampa MPC Fill/.test((document.querySelector('.bd-auto-r') || {}).textContent || ''));
  ok(/2 carte ora usano una stampa MPC Fill/.test(await p2.textContent('.bd-auto-r')), 'web con indice: 2 carte su MPC Fill: ' + await p2.textContent('.bd-auto-r'));
  ok(await p2.locator('.bd-row', { hasText: 'Sol Ring' }).locator('.bd-st', { hasText: 'MPC Fill · 1200 dpi' }).count() === 1 && await p2.locator('.bd-row', { hasText: 'Anger' }).locator('.bd-st', { hasText: 'MPC Fill · 800 dpi' }).count() === 1, 'scelte le ufficiali con più dpi dall’indice (la non ufficiale da 1200 resta fuori)');
  await p2.locator('.bd-row', { hasText: 'Anger' }).locator('[data-a="bd-prints"]').click();
  await p2.waitForSelector('.bd-mp.mpcp');
  ok(await p2.locator('.bd-mp.mpcp').count() === 2 && /Versione web/.test(await p2.textContent('.bd-modal, .modal, body')) && (await p2.$$eval('.bd-mp.mpcp img', i => i.map(x => x.src))).every(u => /lh4\.googleusercontent\.com\/d\/IDX_ANG/.test(u)), 'scheda MPC Fill dal vivo: stampe dell’indice, miniature da Google, avviso «versione web»');
  if (SHOTS) await p2.screenshot({ path: SHOTS + '/auto-web-mob.png' });
  ok(idxHits === 2, 'l’indice si scarica una volta dopo il successo (' + idxHits + ' richieste in tutto)');
  await ctx2.close();

  ok(errors.length === 0, 'nessun errore in pagina: ' + errors.join(' | '));
  await browser.close(); srv.close();
  console.log('automp-smoke: ' + n + ' controlli ok');
})().catch(e => { console.error(e); process.exit(1); });
