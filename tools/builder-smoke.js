/* Smoke test della schermata Proxy Builder con jsdom e Scryfall simulato: node builder-smoke.js <percorso-jsdom> */
const path = require('path'), fs = require('fs'), assert = require('assert');
const { JSDOM } = require(process.argv[2] || 'jsdom');
const W = path.join(__dirname, '..', 'web'), F = path.join(__dirname, 'fixtures');
const read = p => fs.readFileSync(p, 'utf8');
const TINY = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAgABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiqKKK8A/WwooooAKKKKACiiigD//Z', 'base64');

const dom = new JSDOM('<!doctype html><body><div id="app"></div><div id="toast" hidden></div></body>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window, d = w.document;
const errors = []; w.addEventListener('error', e => errors.push(e.message));
w.scrollTo = () => {}; w.CPA_API_GAP = 0; w.CPA_TOAST_SCALE = 1;
const blobs = [];
w.URL.createObjectURL = b => { blobs.push(b); return 'blob:test/' + blobs.length; }; w.URL.revokeObjectURL = () => {};
HTMLAnchorElement = w.HTMLAnchorElement; w.HTMLAnchorElement.prototype.click = function () {};

const mk = (name, set, cn, extra) => Object.assign({ id: set + cn + name, name, set, collector_number: cn, border_color: 'black', layout: 'normal',
  image_uris: { small: 'https://cards.scryfall.io/small/' + set + cn + '.jpg', normal: 'https://cards.scryfall.io/normal/' + set + cn + '.jpg', large: 'https://cards.scryfall.io/large/' + set + cn + '.jpg' } }, extra || {});
const DB = [mk('Sol Ring', 'c21', '263'), mk('Sol Ring', 'cmm', '400'), mk('Sol Ring', 'lea', '270'),
  mk('Delver of Secrets // Insectile Aberration', 'isd', '51', { image_uris: undefined, card_faces: [
    { name: 'Delver of Secrets', image_uris: { small: 'https://cards.scryfall.io/small/d1.jpg', normal: 'https://cards.scryfall.io/normal/d1.jpg', large: 'https://cards.scryfall.io/large/d1.jpg' } },
    { name: 'Insectile Aberration', image_uris: { small: 'https://cards.scryfall.io/small/d2.jpg', normal: 'https://cards.scryfall.io/normal/d2.jpg', large: 'https://cards.scryfall.io/large/d2.jpg' } }] })];
const tk = (id, name, set, extra) => mk(name, set, id, Object.assign({ id: id, type_line: 'Token Creature \u2014 ' + name, colors: ['W'], power: '1', toughness: '1', oracle_text: '' }, extra || {}));
DB.push(tk('tokcat1', 'Cat', 'tw1'), tk('tokcat2', 'Cat', 'tw2'), tk('toktre', 'Treasure', 'twt', { type_line: 'Token Artifact \u2014 Treasure', colors: [], power: undefined, toughness: undefined, oracle_text: 'T, Sacrifice: add one mana of any color.' }));
const part = (id, name) => ({ id, component: 'token', name, uri: 'https://api.scryfall.com/cards/' + id });
DB.push(mk('Cat Maker', 'tst', '1', { all_parts: [part('tokcat1', 'Cat'), part('toktre', 'Treasure')] }), mk('Treasure Cat Maker', 'tst', '2', { all_parts: [part('tokcat2', 'Cat'), part('toktre', 'Treasure')] }));
const K = s => s.toLowerCase();
const has = (c, nm) => K(c.name) === K(nm) || (c.card_faces || []).some(f => K(f.name) === K(nm));
const find = i => i.id ? DB.find(c => c.id === i.id) : i.collector_number ? DB.find(c => c.set === i.set && c.collector_number === i.collector_number) :
  (i.set ? DB.find(c => c.set === i.set && has(c, i.name)) : (DB.find(c => has(c, i.name)) || (/unknown/i.test(i.name) ? null : mk(i.name, 'gen', String(i.name.length)))));
const resp = (j, s) => ({ ok: !s || s < 300, status: s || 200, json: async () => j, arrayBuffer: async () => TINY.buffer.slice(TINY.byteOffset, TINY.byteOffset + TINY.length) });
w.fetch = async (u, init) => {
  if (u.startsWith('https://cards.scryfall.io/')) return resp({});
  const url = new URL(u);
  if (url.pathname === '/cards/collection') {
    const ids = JSON.parse(init.body).identifiers, data = ids.map(find).filter(Boolean); return resp({ data });
  }
  if (url.pathname === '/cards/search') {
    /* come Scryfall: i token sono «extra» e compaiono solo con include_extras=true */
    const q = url.searchParams.get('q') || '', m = q.match(/^!"([^"]+)"/), nm = m ? m[1] : 'Sol Ring', ext = url.searchParams.get('include_extras') === 'true';
    const d = DB.filter(c => has(c, nm) && (ext || !/^token/i.test(c.type_line || '')) && (!/layout:token/.test(q) || /^token/i.test(c.type_line || '')));
    searchQs.push(q + (ext ? ' +extras' : ''));
    return d.length ? resp({ data: d }) : resp({}, 404);
  }
  if (url.pathname === '/cards/named') { const c = find({ name: url.searchParams.get('exact') || url.searchParams.get('fuzzy') }); return c ? resp(c) : resp({}, 404); }
  return resp({}, 404);
};
const cvCalls = [], searchQs = [];
const ctxStub = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { cvCalls.push(k); }), set: (t, k, v) => { t[k] = v; return true; } });
w.HTMLCanvasElement.prototype.getContext = function () { return ctxStub; };
for (const f of ['core.js', 'pdf.js', 'proxy.js', 'app.js', 'builder.js']) w.eval(read(W + '/' + f));

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const click = el => { assert(el, 'elemento mancante'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const clickA = (a, extra) => click($$('[data-a="' + a + '"]' + (extra || ''))[0]);
const type = (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const change = (sel, v) => { const el = $(sel); if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const text = () => d.body.textContent.replace(/\s+/g, ' ');
const opt = (k, v) => change('[data-c="bd-opt"][data-k="' + k + '"]', v);
const waitFor = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(20); } return false; };
const blobBytes = b => new Promise(r => { const fr = new w.FileReader(); fr.onload = () => r(Buffer.from(fr.result)); fr.readAsArrayBuffer(b); });

(async () => {
  await sleep(50);
  // --- lista incollata ---
  clickA('nav', '[data-v="builder"]');
  ok(text().includes('Coglio Proxy Builder') && $('[data-c="bd-text"]'), 'pagina Stampa con campo lista');
  ok($$('[data-a="bd-go"]')[0].disabled, 'Genera disabilitato senza carte');
  type('[data-c="bd-text"]', '1 Sol Ring\n1 Command Tower (C21) 263\n4 Lightning Bolt\n2 Delver of Secrets\n1 Unknown Thing\n3 Forest');
  clickA('bd-read');
  ok($$('.bd-row').length === 6, 'sei righe: ' + $$('.bd-row').length);
  ok(await waitFor(() => !$('#bd-prog').textContent && $$('.bd-st.err').length === 1), 'ricerca finita, una carta non trovata');
  ok($$('.bd-row')[4].textContent.includes('non trovata'), 'Unknown Thing non trovata');
  ok(text().includes('doppia faccia'), 'doppia faccia riconosciuta');
  ok(text().includes('12 carte'), 'totale carte: ' + (text().match(/(\d+) cart[ae] ·/) || [])[0]);
  ok($$('.bd-row img').length >= 5, 'miniature');
  ok(text().includes('3 × 3') && text().includes('2 pagine'), 'griglia 3 x 3; i retro delle doppie sono carte a parte: 14 carte = 2 pagine');

  // --- opzioni ---
  change('[data-c="bd-top"][data-k="nobasic"]', true);
  ok(text().includes('9 carte') && $$('.bd-row.off').length === 1, 'terre base escluse');
  opt('paper', 'letter'); ok(text().includes('215.9 × 279.4 mm'), 'foglio Letter');
  opt('orientation', 'landscape'); ok(text().includes('4 × 2') || text().includes('4 × 2'.replace('×', '×')), 'orizzontale cambia la griglia: ' + (text().match(/Griglia: (\d+ × \d+)/) || [])[1]);
  opt('paper', 'custom'); ok($('[data-k="pageW"]') && $('[data-k="pageH"]'), 'campi foglio personalizzato');
  opt('paper', 'a4'); opt('orientation', 'portrait');
  opt('cols', '5'); ok($('.bd-warn'), 'avviso quando non entra'); opt('cols', '0');
  opt('duplex', 'long'); ok($('[data-k="backOffsetX"]') && text().includes('con 1 pagina di retro'), 'retro: campi e conteggio pagine');
  ok($$('.pv-nav button')[1] && !$$('.pv-nav button')[1].disabled, 'navigazione pagine in anteprima');
  clickA('bd-page', '[data-v="1"]'); ok(text().includes('Pagina 2 di 2') && text().includes('retro'), 'pagina retro');
  opt('duplex', 'none');
  ok($('#bd-canvas') && cvCalls.includes('fillRect'), 'anteprima disegnata su canvas');
  let r0 = cvCalls.length; opt('bleed', '1,5'); ok(cvCalls.length > r0, 'cambiando le impostazioni l’anteprima si ridisegna');
  const cvA = $('#bd-canvas'); ok(Math.abs(cvA.width / cvA.height - 210 / 297) < 0.01, 'proporzioni del foglio A4 nel canvas');
  r0 = cvCalls.length; type('[data-c="bd-opt"][data-k="gapX"]', '2'); await sleep(250); ok(cvCalls.length > r0 && $('[data-k="gapX"]').value === '2', 'anteprima in tempo reale mentre si scrive (senza perdere il campo)'); opt('gapX', '0');
  opt('corners', 'crop'); ok($('[data-k="corners"]').value === 'crop', 'angoli quadrati selezionabili'); opt('corners', 'keep');
  ok($('[data-k="header"]').checked === true, 'intestazione attiva di default'); opt('header', false); ok($('[data-k="header"]').checked === false, 'intestazione disattivabile'); opt('header', true);
  click($('#bd-canvas')); ok($('#bd-pvbox').classList.contains('zoom'), 'tocco sull’anteprima: ingrandisce'); click($('#bd-canvas')); ok(!$('#bd-pvbox').classList.contains('zoom'), 'secondo tocco: riduce');
  opt('bleed', '0'); opt('decklist', true); ok(text().includes('3 pagine'), 'lista carte aggiunge una pagina');
  opt('decklist', false);

  // --- stampa alternativa ---
  clickA('bd-prints');
  ok(await waitFor(() => $$('.bd-mp').length === 3), 'stampe alternative in una finestra, con le carte in grande');
  ok($('.bd-modal') && d.body.classList.contains('bd-lock') && $('.bd-mp.on'), 'finestra aperta, pagina bloccata, stampa attuale evidenziata');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ok(!$('.bd-modal') && !d.body.classList.contains('bd-lock'), 'Esc chiude la finestra');
  clickA('bd-prints'); ok(await waitFor(() => $$('.bd-mp').length === 3)); click($('.bd-mbox')); ok($('.bd-modal'), 'un clic dentro non chiude'); click($('.bd-modal')); ok(!$('.bd-modal'), 'un clic fuori chiude');
  clickA('bd-prints'); ok(await waitFor(() => $$('.bd-mp').length === 3));
  click($$('.bd-mp')[2]); ok(!$('.bd-modal') && $$('.bd-row')[0].textContent.includes('LEA 270'), 'stampa scelta, finestra chiusa');

  // --- unità di misura: mm o px (come Proxxied) ---
  ok($('[data-c="bd-unit"]').value === 'mm' && $('[data-k="gapX"]').closest('label').textContent.includes('(mm)'), 'unità: di partenza millimetri');
  opt('gapX', '2'); opt('bleed', '3');
  change('[data-c="bd-unit"]', 'px');
  ok($('[data-k="gapX"]').closest('label').textContent.includes('(px)') && $('[data-k="gapX"]').value === '23.6' && $('[data-k="bleed"]').value === '35.4', 'px: 2 mm = 23,6 px e 3 mm = 35,4 px (300 dpi)');
  ok(/2480 × 3508 px/.test(text()) || /2481 × 3508 px/.test(text()), 'px: il foglio A4 è indicato in pixel');
  type('[data-c="bd-opt"][data-k="gapX"]', '118'); change('[data-c="bd-opt"][data-k="gapX"]', '118');
  change('[data-c="bd-unit"]', 'mm');
  ok(Math.abs(parseFloat($('[data-k="gapX"]').value) - 9.99) < 0.02, 'px → mm: 118 px tornano a ~10 mm (' + $('[data-k="gapX"]').value + ')');
  ok(JSON.parse(w.localStorage.getItem('cpa:bd:v1') || '{}').unit === 'mm', 'unità salvata tra le preferenze');
  opt('gapX', '0'); opt('bleed', '0');

  // --- scheda Designer della finestra delle stampe ---
  {
    const DES = [{ id: 'dz1', name: 'Sol Ring', alterOf: '' }, { id: 'dz2', name: 'Anello alterato', alterOf: 'Sol Ring' }, { id: 'dz3', name: 'Lightning Bolt', alterOf: '' }];
    w.CPADesigner = { ready: () => Promise.resolve(), list: () => DES.slice(), get: id => DES.find(x => x.id === id) || null, hasBack: id => id === 'dz2',
      renderBlob: () => Promise.resolve(new w.Blob([TINY], { type: 'image/jpeg' })) };
    const XP = w.CPAProxy, fromFile0 = XP.fromFile; XP.fromFile = () => Promise.resolve({ width: 744, height: 1039, border: '#000000', custom: true, data: new Uint8Array(4) });
    clickA('bd-prints'); ok(await waitFor(() => $$('.bd-mp').length === 3));
    ok($$('.bd-mtabs button').length === 3 && /Designer/.test($$('.bd-mtabs button')[2].textContent), 'terza scheda «Designer» quando il Designer c’è');
    click($('.bd-mtabs [data-v="dz"]'));
    ok(await waitFor(() => $$('.bd-mp.dzp').length === 3), 'scheda Designer: i tre design');
    ok($$('.bd-dzh')[0].textContent.includes('Per Sol Ring') && $$('.bd-mgrid')[0].querySelectorAll('.dzp').length === 2 && $$('.bd-dzh')[1].textContent.includes('Altri'), 'prima i design di questa carta (nome o «alterazione di»), poi gli altri');
    ok(/fronte e retro/.test($$('.dzp')[1].textContent), 'indicato il design con il retro');
    await sleep(150); ok(!!$('img[data-dz="dz1"]').getAttribute('src'), 'miniature disegnate dal Designer');
    click($$('.dzp')[0]);
    ok(!$('.bd-modal'), 'scelto il design: finestra chiusa');
    ok(await waitFor(() => /design Coglio/.test($$('.bd-row')[0].textContent)), 'la carta ora usa il design del Designer');
    clickA('bd-prints'); ok(await waitFor(() => $('.bd-mtabs [aria-selected="true"][data-v="dz"]')), 'riaperta: si apre sulla scheda Designer, con il design in uso');
    ok(await waitFor(() => $('.bd-mp.dzp.on')), 'design in uso evidenziato');
    click($('[data-a="bd-dzoff"]'));
    ok(await waitFor(() => !/design Coglio/.test($$('.bd-row')[0].textContent)), '«Togli il design»: torna a Scryfall');
    clickA('bd-prints'); ok(await waitFor(() => $$('.bd-mp').length >= 1));
    click($('.bd-mtabs [data-v="dz"]')); await waitFor(() => $$('.bd-mp.dzp').length === 3); click($$('.dzp')[0]); await waitFor(() => /design Coglio/.test($$('.bd-row')[0].textContent));
    clickA('bd-prints'); ok(await waitFor(() => $('.bd-mtabs')));
    click($('.bd-mtabs [data-v="sf"]')); ok(await waitFor(() => $$('.bd-mp:not(.dzp)').length === 3));
    click($$('.bd-mp')[2]); ok(!/design Coglio/.test($$('.bd-row')[0].textContent) && $$('.bd-row')[0].textContent.includes('LEA 270'), 'scegliendo una stampa Scryfall il design viene tolto');
    delete w.CPADesigner; XP.fromFile = fromFile0;
  }

  // --- retro comune per tutte le carte ---
  {
    const XP = w.CPAProxy, fromFile0 = XP.fromFile, PP = w.CPAPdf || w.CPAPDF;
    const jp = PP && PP.parseJpeg ? PP.parseJpeg(new Uint8Array(TINY)) : { width: 1, height: 1, bytes: new Uint8Array(TINY), comps: 3 };
    XP.fromFile = () => Promise.resolve(Object.assign({}, jp, { border: '#202020', custom: true }));
    ok($('.bd-cb') && /Retro per tutte le carte/.test($('.bd-cb').textContent) && !$('.bd-cbrow'), 'pannello «Retro per tutte le carte»');
    const pagesBefore = (text().match(/(\d+) pagin[ae]/) || [])[1];
    const f = new w.File([TINY], 'retro.jpg', { type: 'image/jpeg' });
    const inp = $('[data-c="bd-cbfile"]'); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change', { bubbles: true }));
    ok(await waitFor(() => $('.bd-cbrow')), 'retro scelto: anteprima nel pannello');
    ok($('[data-k="duplex"]').value === 'long', 'il fronte-retro si attiva da solo');
    ok(await waitFor(() => /con \d+ pagin[ae] di retro/.test(text())), 'le pagine di retro compaiono nel riepilogo: ' + (text().match(/con \d+ pagin[ae] di retro/) || [''])[0]);
    const n1 = parseInt((text().match(/con (\d+) pagin[ae] di retro/) || [0, 0])[1], 10);
    ok(n1 >= 1, 'almeno una pagina di retro');
    opt('duplex', 'none'); ok(!!$('.bd-cb .bd-warn'), 'con «carta a parte» compare l’avviso'); opt('duplex', 'long');
    blobs.length = 0; clickA('bd-go');
    ok(await waitFor(() => blobs.length > 0 && !!$('.bd-report')), 'PDF con retro comune generato');
    ok(/PDF creato: 2 pagine/.test(text()) && n1 === 1, 'PDF: 1 pagina di fronti + 1 di retri: ' + ($('.bd-report b') || {}).textContent);
    clickA('bd-cboff'); ok(!$('.bd-cbrow'), 'retro tolto');
    XP.fromFile = fromFile0; opt('duplex', 'none');
  }

  // --- genera il PDF ---
  blobs.length = 0;
  clickA('bd-go');
  ok(await waitFor(() => blobs.length > 0 && !!$('.bd-report')), 'PDF generato');
  const pdf = await blobBytes(blobs[blobs.length - 1]);
  ok(pdf.slice(0, 5).toString() === '%PDF-' && pdf.toString('latin1').includes('%%EOF'), 'file PDF valido');
  ok(/PDF creato: 2 pagine/.test(text()), 'messaggio di esito: ' + ($('.bd-report b') || {}).textContent);
  ok(text().includes('1 carta senza immagine') && text().includes('Unknown Thing'), 'carta mancante segnalata nel report');
  fs.writeFileSync('/tmp/cpa-builder-smoke.pdf', pdf);
  // pagina di prova e zip
  blobs.length = 0; clickA('bd-test'); ok(blobs.length === 1, 'pagina di prova scaricata');
  blobs.length = 0; clickA('bd-zip'); ok(await waitFor(() => blobs.length === 1 && /Immagini salvate/.test(text())), 'zip delle immagini');
  const zb = await blobBytes(blobs[0]); ok(zb.slice(0, 2).toString() === 'PK', 'file zip');

  // --- impostazioni salvate ---
  opt('gapX', '2');
  type('[data-c="bd-pname"]', 'Con spazi'); clickA('bd-psave');
  ok($$('.bd-pn').length === 1, 'impostazione salvata');
  opt('gapX', '0'); clickA('bd-pload'); ok($('[data-k="gapX"]').value === '2', 'impostazione ripristinata');
  clickA('bd-pdel'); ok($$('.bd-pn').length === 0, 'impostazione eliminata');
  clickA('bd-reset'); ok($('[data-k="gapX"]').value === '0', 'ripristino iniziale');
  const saved = JSON.parse(w.localStorage.getItem('cpa:bd:v1')); ok(saved && saved.opts.gapX === 0, 'preferenze in localStorage');

  // --- dal mazzo ---
  clickA('nav', '[data-v="import"]');
  type('[data-c="draft-text"]', '1 Sol Ring\n1 Kaalia of the Vast\n3 Forest\n2 Delver of Secrets'); type('[data-c="draft-name"]', 'Mazzo prova');
  clickA('draft-next'); clickA('draft-create');
  ok(await waitFor(() => /Mazzo prova/.test(text())), 'mazzo creato');
  clickA('make-pdf');
  ok(text().includes('Crea PDF · Mazzo prova') && !$('[data-c="bd-text"]'), 'dal mazzo: niente campo di testo');
  ok($$('.bd-row').length === 4, 'carte del mazzo: ' + $$('.bd-row').length);
  ok($('[data-a="open-deck"]'), 'torna al mazzo');
  blobs.length = 0; ok(await waitFor(() => !$('#bd-prog').textContent), 'ricerca del mazzo finita'); clickA('bd-go');
  ok(await waitFor(() => blobs.length > 0), 'PDF dal mazzo');

  // --- token del mazzo ---
  clickA('nav', '[data-v="builder"]');
  type('[data-c="bd-text"]', '1 Cat Maker\n1 Treasure Cat Maker\n1 Sol Ring'); clickA('bd-read');
  ok(await waitFor(() => !$('#bd-prog').textContent && $$('.bd-st.err').length === 0), 'lista dei creatori di token letta');
  ok(!$('#bd-tok'), 'senza la spunta non c\u2019\u00e8 l\u2019elenco dei token');
  change('[data-c="bd-top"][data-k="tokens"]', true);
  ok(await waitFor(() => $$('#bd-tok .bd-row').length === 2), 'due token senza doppioni: ' + $$('#bd-tok .bd-row').length);
  ok(/token di Cat Maker, Treasure Cat Maker/.test($('#bd-tok').textContent), 'ogni token dice da quali carte arriva');
  ok(/Treasure/.test($('#bd-tok').textContent) && $$('#bd-tok .bd-row .bd-q').length === 2, 'quantit\u00e0 modificabile per ogni token');
  ok(text().includes('5 carte (di cui 2 token)'), 'le carte del mazzo e i token sono nell\u2019anteprima: ' + (text().match(/(\d+) cart[ae] ·/) || [])[0]);
  /* «Stampa…» su un token: Scryfall nasconde i token di default, quindi la ricerca deve chiederli apposta */
  const tokRow = $$('#bd-tok .bd-row').find(r => /Cat/.test(r.textContent));
  ok(tokRow && tokRow.querySelector('[data-a="bd-prints"]'), 'il token ha il pulsante «Stampa…»');
  tokRow.querySelector('[data-a="bd-prints"]').click();
  ok(await waitFor(() => $$('.bd-mp').length === 2), 'le stampe del token compaiono (prima: «nessuna stampa»): ' + $$('.bd-mp').length);
  ok(searchQs.some(q => /include:?|extras/.test(q) && /layout:token/.test(q)), 'cerca solo token, includendo gli extra: ' + searchQs[searchQs.length - 1]);
  ok(/TW1|TW2/.test($('.bd-mgrid').textContent) && $$('.bd-mp.on').length === 1, 'sono le due stampe del Cat bianco 1/1, una «in uso»');
  const other = $$('.bd-mp').find(b => !b.classList.contains('on')); other.click();
  ok(await waitFor(() => !$('.bd-modal')), 'scegliere una stampa del token chiude la finestra');
  ok($$('#bd-tok .bd-row').length === 2 && /Cat/.test($('#bd-tok').textContent), 'il token resta in elenco');
  const tq = $$('#bd-tok .bd-q')[1]; tq.value = '0'; tq.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(text().includes('4 carte (di cui 1 token)') && $$('#bd-tok .bd-row.off').length === 1, 'quantit\u00e0 0: il token non si stampa');
  blobs.length = 0; clickA('bd-go');
  ok(await waitFor(() => blobs.length > 0 && /token aggiunto/.test(text())), 'PDF con i token: ' + (text().match(/\d+ token aggiunt\w/) || [])[0]);
  change('[data-c="bd-top"][data-k="tokens"]', false);
  ok(!$('#bd-tok') && text().includes('3 carte'), 'tolta la spunta, i token spariscono');
  ok(errors.length === 0, 'nessun errore JS: ' + errors.join(' | '));
  console.log('BUILDER OK, ' + n + ' controlli passati');
})().catch(e => { console.error(e); process.exit(1); });
