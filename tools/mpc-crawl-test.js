/* Prova del crawler dell'indice MPC con un MPC Fill finto. Uso: node tools/mpc-crawl-test.js */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), http = require('http');
const C = require('./mpc-crawl.js'), M = require('../web/mpc.js');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); }; const eq = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };

const cards = [
  { q: 'sol ring', c: { identifier: 'U1', name: 'Sol Ring', dpi: 1200, size: 9e6, sourceName: 'Fan', sourceType: 'Google Drive', tags: ['Custom Art'], language: 'EN' } },
  { q: 'sol ring', c: { identifier: 'O1', name: 'Sol Ring (CMD 263)', dpi: 600, size: 3e6, sourceName: 'Chilli', sourceType: 'Google Drive', tags: [], language: 'EN' } },
  { q: 'sol ring', c: { identifier: 'O2', name: 'Sol Ring', dpi: 900, size: 4e6, sourceName: 'Chilli', sourceType: 'Google Drive', tags: ['Borderless'], language: 'EN' } },
  { q: 'sol ring', c: { identifier: 'J1', name: 'Sol Ring', dpi: 1200, size: 4e6, sourceName: 'Chilli', sourceType: 'Google Drive', tags: [], language: 'JA' } },
  { q: 'sol ring', c: { identifier: 'L1', name: 'Sol Ring', dpi: 1200, size: 4e6, sourceName: 'Locale', sourceType: 'Local File', tags: [], language: 'EN' } },
  { q: 'fire', c: { identifier: 'F1', name: 'Fire', dpi: 300, size: 1e6, sourceName: 'Chilli', sourceType: 'Google Drive', tags: [], language: 'EN' } }
];
/* scelta delle migliori */
const parsed = cards.filter(x => x.q === 'sol ring').map(x => M.parseCard(x.c));
eq(C.pick(parsed, 5).map(c => c.id), ['O2', 'O1', 'U1'], 'pick: inglesi, solo Google Drive, ufficiali prima poi dpi');
eq(C.pick(parsed, 1).map(c => c.id), ['O2'], 'pick: top 1');
const idx = C.build({ 'sol ring': parsed, 'vuota': [] }, 2);
ok(idx.v === 1 && Object.keys(idx.c).length === 1 && idx.c['sol ring'].length === 2 && idx.src.indexOf('Chilli') >= 0, 'build: nomi senza stampe scartati, archivi in tabella');
const back = M.createIndex({ load: () => Promise.resolve(idx) });

(async () => {
  const r = await back.search('Sol Ring'); await back.more(r, 75);
  eq(r.cards.map(c => c.id), ['O2', 'O1'], 'build → createIndex: stesse stampe, stesso ordine');
  ok(r.cards[0].src === 'Chilli' && r.cards[0].variant[0] === 'Borderless', 'build → createIndex: archivio e tag');

  /* programma intero contro un server finto (porta locale) */
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      const send = o => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (req.url === '/2/sources/') return send({ results: { '1': { pk: 1 } } });
      if (req.url === '/2/editorSearch/') { const by = {}; JSON.parse(b).queries.forEach(q => { by[q.query] = { CARD: cards.filter(x => x.q === q.query).map(x => x.c.identifier) }; }); return send({ results: by }); }
      if (req.url === '/2/cards/') { const o = {}; JSON.parse(b).cardIdentifiers.forEach(id => { o[id] = cards.find(x => x.c.identifier === id).c; }); return send({ results: o }); }
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise(r => srv.listen(0, r));
  const port = srv.address().port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcx-')), names = path.join(dir, 'nomi.txt'), out = path.join(dir, 'nuova', 'idx.json');
  fs.writeFileSync(names, 'Sol Ring\nFire // Ice\nfire\nCarta Sconosciuta\n');
  /* il programma parla con mpcfill.com: lo si dirotta sul server finto con un file --require che riscrive l'indirizzo */
  const hook = path.join(dir, 'hook.js');
  fs.writeFileSync(hook, "const f=global.fetch;global.fetch=(u,o)=>f(String(u).replace('https://mpcfill.com','http://127.0.0.1:" + port + "'),o);");
  const p = await new Promise(res => {
    const c = cp.spawn(process.execPath, ['--require', hook, path.join(__dirname, 'mpc-crawl.js'), '--names', names, '--out', out, '--top', '2', '--gap', '0', '--limit', '10'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let so = '', se = ''; c.stdout.on('data', d => so += d); c.stderr.on('data', d => se += d);
    c.on('close', code => res({ status: code, stdout: so, stderr: se }));
  });
  srv.close();
  ok(p.status === 0, 'crawler: esce senza errori\n' + p.stdout + p.stderr);
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(Object.keys(j.c).sort(), ['fire', 'sol ring'], 'crawler: nomi doppi uniti, sconosciuta assente');
  eq(j.c['sol ring'].map(r => r[0]), ['O2', 'O1'], 'crawler: due migliori, ufficiali prima');
  ok(!fs.existsSync(out + '.partial'), 'crawler: file di lavoro tolto a fine corsa');
  console.log('mpc-crawl-test: ' + n + ' controlli ok');
})().catch(e => { console.error(e); process.exit(1); });
