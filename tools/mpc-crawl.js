/* Crea l'indice offline delle stampe MPC Fill (web/data/mpc-index.json), usato dalla versione web.
 * Uso:  node tools/mpc-crawl.js [--out web/data/mpc-index.json] [--names nomi.txt] [--top 6] [--limit N] [--gap 250]
 * Senza --names legge l'elenco dei nomi da Scryfall (catalog/card-names). Va lanciato da un computer che raggiunge mpcfill.com
 * (oppure dalla scheda Actions di GitHub: «Indice MPC»). Si puo' interrompere: riparte da dove era (file .partial).
 * Per ogni nome tiene le `top` stampe migliori: inglesi, da Google Drive, ufficiali prima, poi piu' dpi, poi file piu' grande. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const M = require(path.join(__dirname, '..', 'web', 'mpc.js'));

function args(argv) {
  const o = { out: path.join(__dirname, '..', 'web', 'data', 'mpc-index.json'), names: '', top: 6, limit: 0, gap: 600, chunk: 100 };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, ''), v = argv[i + 1];
    if (k in o && v !== undefined) { o[k] = typeof o[k] === 'number' ? Number(v) : v; i++; }
  }
  return o;
}

/* Le stampe migliori di un nome, nel formato dell'indice. */
function pick(cards, top) {
  const ok = (cards || []).filter(c => c && c.id && (!c.lang || c.lang === 'en') && (!c.srcType || /google/i.test(c.srcType)));
  ok.sort((a, b) => (a.unofficial ? 1 : 0) - (b.unofficial ? 1 : 0) || (b.dpi || 0) - (a.dpi || 0) || (b.size || 0) - (a.size || 0));
  return ok.slice(0, top);
}

function build(found, top) {
  const src = [], si = {}, c = {};
  Object.keys(found).sort().forEach(q => {
    const rows = pick(found[q], top).map(card => {
      const r = M.packCard(card), n = card.src || '';
      if (!(n in si)) { si[n] = src.length; src.push(n); }
      r[4] = si[n]; return r;
    });
    if (rows.length) c[q] = rows;
  });
  return { v: 1, t: new Date().toISOString().slice(0, 10), src, c };
}

async function main() {
  const o = args(process.argv);
  const http = req => fetch(req.url, {
    method: req.method, body: req.body, headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' }, req.headers)
  }).then(async r => ({ status: r.status, text: await r.text() }));
  let names;
  if (o.names) names = fs.readFileSync(o.names, 'utf8').split(/\r?\n/);
  else {
    const r = await http({ url: 'https://api.scryfall.com/catalog/card-names', method: 'GET', headers: { Accept: 'application/json' } });
    if (r.status !== 200) throw new Error('Scryfall: ' + r.status);
    names = JSON.parse(r.text).data;
  }
  const qs = [...new Set(names.map(M.queryName).filter(Boolean))];
  const list = o.limit ? qs.slice(0, o.limit) : qs;
  const part = o.out + '.partial';
  fs.mkdirSync(path.dirname(o.out), { recursive: true });
  let found = {};
  if (fs.existsSync(part)) { try { found = JSON.parse(fs.readFileSync(part, 'utf8')); } catch (e) { found = {}; } }
  const todo = list.filter(q => !(q in found));
  console.log(list.length + ' nomi, ' + todo.length + ' da cercare (' + (list.length - todo.length) + ' già fatti).');
  const mpc = M.create({ http, gap: o.gap });
  let bad = 0;
  for (let i = 0; i < todo.length; i += o.chunk) {
    const chunk = todo.slice(i, i + o.chunk);
    try {
      const res = await mpc.searchMany(chunk, { minDpi: 0, top: Math.max(o.top * 3, 15) });
      chunk.forEach(q => { found[q] = (res[q] || []).map(c => ({ id: c.id, dpi: c.dpi, size: c.size, unofficial: c.unofficial, variant: c.variant, hint: c.hint, src: c.src, srcType: c.srcType, lang: c.lang })); });
      fs.writeFileSync(part, JSON.stringify(found));
      bad = 0;
      console.log(Math.min(i + o.chunk, todo.length) + '/' + todo.length);
    } catch (e) {
      bad++;
      console.error('Errore (' + (e.code || '?') + '): ' + e.message);
      /* «rallenta»: si aspetta di piu' a ogni tentativo (fino a 20 volte); altri errori: 4 tentativi e basta */
      const limit = e.code === 'rate' ? 20 : 4;
      if (bad >= limit) { console.error('Troppi errori di fila: mi fermo. Il lavoro fatto è in ' + part + ': rilancia per riprendere.'); process.exit(2); }
      await new Promise(r => setTimeout(r, e.code === 'rate' ? Math.min(60000 * bad, 300000) : 15000 * bad));
      i -= o.chunk;
    }
  }
  const idx = build(found, o.top);
  fs.mkdirSync(path.dirname(o.out), { recursive: true });
  fs.writeFileSync(o.out, JSON.stringify(idx));
  try { fs.unlinkSync(part); } catch (e) { /* ignorato */ }
  const n = Object.keys(idx.c).length, kb = Math.round(fs.statSync(o.out).size / 1024), gz = Math.round(zlib.gzipSync(fs.readFileSync(o.out)).length / 1024);
  console.log('Indice scritto: ' + o.out + ' · ' + n + ' carte · ' + kb + ' KB (' + gz + ' KB compresso)');
  if (n < 100 && !o.limit) { console.error('Troppo poche carte: qualcosa non va.'); process.exit(3); }
}

if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
module.exports = { pick, build, args };
