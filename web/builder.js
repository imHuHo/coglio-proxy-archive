/* Coglio Proxy Builder - schermata per creare il PDF stampabile.
 * Usa il motore (pdf.js), la ricerca carte/immagini (proxy.js) e le funzioni che app.js mette in window.CPAHost. */
(function () {
  'use strict';
  var H = window.CPAHost, P = window.CPAPdf, X = window.CPAProxy, C = window.Core;
  if (!H || !P || !X) return;
  var LS = 'cpa:bd:v1';
  var esc = H.esc;
  var bd = null, resolver = null, seq = 0, runId = 0;
  var DPIS = [300, 600, 900, 1200], AUTO_MIN = [0, 300, 600, 800, 1200];

  /* ---------- stato e preferenze ---------- */
  function fresh() {
    var dopts = JSON.parse(JSON.stringify(P.DEFAULTS)); dopts.fill = 'mirror';
    return { source: 'paste', deckId: null, deckName: '', text: '', entries: [], opts: dopts, upBleed: '0', mpcDpi: 600,
      tokens: false, tokList: [], tokSig: null, tokBusy: false, tokDirty: false, nobasic: false, busy: '', progress: '', page: 1, report: null, picker: null, pickList: null, presets: {}, presetName: '', msg: '',
      autoMin: 600, autoOff: true, autoMsg: '', dirty: false, pickTab: 'sf', mpcS: null, mpcErr: '', mpcBusy: false, unit: 'mm', dzReady: false, dzTh: {}, commonBack: null };
  }
  function prefs() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
  function savePrefs() {
    try { localStorage.setItem(LS, JSON.stringify({ opts: bd.opts, upBleed: bd.upBleed, mpcDpi: bd.mpcDpi, tokens: bd.tokens, nobasic: bd.nobasic, presets: bd.presets, autoMin: bd.autoMin, autoOff: bd.autoOff, unit: bd.unit, fillV: 2 })); } catch (e) { /* ignorato */ }
  }
  function init() {
    if (bd) return;
    bd = fresh();
    var p = prefs();
    if (p.opts && typeof p.opts === 'object') for (var k in bd.opts) if (p.opts[k] !== undefined) bd.opts[k] = p.opts[k];
    if (p.upBleed != null) bd.upBleed = String(p.upBleed);
    if (DPIS.indexOf(p.mpcDpi) >= 0) bd.mpcDpi = p.mpcDpi;
    if (AUTO_MIN.indexOf(p.autoMin) >= 0) bd.autoMin = p.autoMin;
    if (p.autoOff === false) bd.autoOff = false;
    if (p.unit === 'px') bd.unit = 'px';
    if (p.fillV !== 2 && bd.opts.fill === 'auto') bd.opts.fill = 'mirror';   /* da 7.0 l'abbondanza di partenza estende l'immagine */
    bd.tokens = !!p.tokens; bd.nobasic = !!p.nobasic;
    if (p.presets && typeof p.presets === 'object') bd.presets = p.presets;
  }
  function getResolver() {
    if (!resolver) resolver = X.create({
      fetch: function (u, i) { return fetch(u, i); }, keyOf: C.keyOf,
      /* le immagini sono binarie: su Android si usa il fetch originale della pagina, non quello nativo che le passerebbe come testo */
      imageFetch: function (u) { return (window.CapacitorWebFetch || window.fetch).call(window, u); },
      gap: window.CPA_API_GAP != null ? window.CPA_API_GAP : 110
    });
    return resolver;
  }
  function available() { return H.available(); }

  /* ---------- carte ---------- */
  function mkEntry(c) { var e = { id: ++seq, name: c.name, qty: c.qty == null ? 1 : c.qty, set: c.set || '', cn: c.cn || '', card: null, nf: false }; if (c.design) e.design = c.design; if (c.mpc) setMpcOn(e, c); return e; }
  var MPCK = ['mpc', 'mdpi', 'muo', 'msrc', 'mnm', 'mauto'];
  function setMpcOn(e, c) { e.mpc = c.mpc; e.mdpi = c.mdpi || 0; e.muo = c.muo ? 1 : 0; e.msrc = c.msrc || ''; e.mnm = c.mnm || ''; if (c.mauto) e.mauto = 1; else delete e.mauto; }
  function clearMpcOn(e) { MPCK.forEach(function (k) { delete e[k]; }); if (e.fromMpc) { e.custom = null; e.fromMpc = false; e.mpcQ = 0; } }
  function mark(e) { e.chg = 1; if (e.src) bd.dirty = true; }
  function mpcSnap(e) { var o = {}; MPCK.forEach(function (k) { if (e[k] != null) o[k] = e[k]; }); return o; }
  /* Le carte con un design del Designer si stampano con l'immagine disegnata (angoli quadri, 300 dpi) al posto di quella di Scryfall. */
  function attachDesigns() {
    var D = window.CPADesigner, list = bd.entries.filter(function (e) { return e.design && !e.custom; });
    if (!list.length) return Promise.resolve();
    if (!D) { list.forEach(function (e) { delete e.design; }); return Promise.resolve(); }
    var lost = 0;
    return D.ready().then(function () {
      return Promise.all(list.map(function (e) {
        return D.renderBlob(e.design, { type: 'image/jpeg', square: true, quality: 0.95 }).then(function (blob) {
          return X.fromFile(blob, P.parseJpeg).then(function (img) {
            e.custom = img; e.fromDesign = true; try { e.thumb = URL.createObjectURL(blob); } catch (er) { e.thumb = null; }
          });
        }).then(function () {
          /* carta bifronte: il retro del design si stampa come retro della carta */
          if (!D.hasBack || !D.hasBack(e.design)) return;
          return D.renderBlob(e.design, { type: 'image/jpeg', square: true, quality: 0.95, face: 'back' }).then(function (bb) {
            return X.fromFile(bb, P.parseJpeg).then(function (img) { e.customBack = img; try { e.thumbBack = URL.createObjectURL(bb); } catch (er) { e.thumbBack = null; } });
          });
        }).catch(function () { delete e.design; lost++; });
      }));
    }).then(function () {
      if (lost) H.toast(lost === 1 ? 'Un design non è disponibile su questo dispositivo: stampo la carta con l\u2019immagine di Scryfall.' : lost + ' design non sono disponibili su questo dispositivo: stampo quelle carte con l\u2019immagine di Scryfall.', null, true);
    });
  }
  function inc(e) { return e.qty > 0 && !(bd.nobasic && C.isBasic(e.name)); }
  function entryById(id) { return bd.entries.concat(bd.tokList).filter(function (e) { return String(e.id) === String(id); })[0]; }
  function total() { return bd.entries.filter(inc).reduce(function (t, e) { return t + e.qty; }, 0); }

  var openRun = 0;
  function open(deckId) {
    init();
    var d = deckId && H.getDeck(deckId);
    if (d) {
      bd.source = 'deck'; bd.deckId = d.id; bd.deckName = d.name;
      /* il sideboard c'è nell'elenco con 0 copie: per stamparlo basta alzare la quantità */
      bd.entries = d.cards.map(function (c, i) { var e = mkEntry(c); e.src = { side: false, i: i }; return e; })
        .concat((d.side || []).map(function (c, i) { var e = mkEntry(c); e.qty = 0; e.side = true; e.src = { side: true, i: i }; return e; }));
      bd.page = 1; bd.report = null; bd.picker = null; bd.msg = ''; bd.autoMsg = ''; bd.dirty = false;
    } else {
      bd.source = 'paste'; bd.deckId = null; bd.deckName = ''; bd.dirty = false;
      if (bd.report) bd.report = null;
    }
    bd.picker = null; bd.pickList = null; bd.tokList = []; bd.tokSig = null;
    H.ui.view = 'builder'; window.scrollTo(0, 0); H.render();
    var my = ++openRun; if (bd.busy === 'design') { bd.busy = ''; bd.progress = ''; }
    if (!bd.entries.some(function (e) { return e.design; })) { if (available()) resolveAll(); return; }
    bd.busy = 'design'; bd.progress = 'Preparo i design…'; H.render();
    attachDesigns().then(function () { if (my !== openRun) return; bd.busy = ''; bd.progress = ''; softRender(); if (available()) { resolveAll(); syncTokens(); } });
  }

  function resolveAll() {
    var todo = bd.entries.filter(function (e) { return !e.card && !e.nf && !e.custom && !e.design && !e.mpc; });
    if (!todo.length || bd.busy) return;
    var my = ++runId;
    bd.busy = 'resolve'; bd.progress = 'Cerco le carte su Scryfall…';
    softRender();
    getResolver().resolve(todo, function (p) {
      if (my === runId) bd.progress = 'Cerco le carte: ' + p.found + ' / ' + p.total;
      var el = document.getElementById('bd-prog'); if (el) el.textContent = bd.progress;
    }).then(function (found) {
      todo.forEach(function (e) { var c = found[getResolver().keyFor(e)]; if (c) e.card = c; else e.nf = true; });
      bd.busy = ''; bd.progress = '';
      var nf = todo.filter(function (e) { return e.nf; }).length;
      if (nf) H.toast(nf === 1 ? 'Una carta non è stata trovata su Scryfall.' : nf + ' carte non sono state trovate su Scryfall.');
      softRender(); syncTokens();
    }, function (err) {
      bd.busy = ''; bd.progress = '';
      H.toast('Non riesco a contattare Scryfall' + (err && err.status ? ' (errore ' + err.status + ')' : '') + ': controlla la connessione e riprova.', null, true);
      softRender();
    });
  }
  function softRender() { if (H.ui.view === 'builder') H.render(); }


  /* ---------- token dei mazzi (come Proxxied): compaiono in elenco, con quantità modificabile ---------- */
  function tsig(c) {
    var f = c.card_faces && !c.oracle_text ? c.card_faces[0] : c;
    return C.keyOf(c.name) + '|' + String(c.type_line || f.type_line || '').toLowerCase() + '|' + (c.colors || f.colors || []).join('') + '|' + (f.power == null ? '' : f.power) + '/' + (f.toughness == null ? '' : f.toughness) + '|' + String(f.oracle_text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  /* Stesso token in stampe diverse: nome, tipo, colori e forza/costituzione (il testo cambia spesso di formulazione tra una stampa e l'altra). */
  function tloose(c) {
    var f = c.card_faces && !c.oracle_text ? c.card_faces[0] : c;
    return C.keyOf(c.name) + '|' + String(c.type_line || f.type_line || '').toLowerCase().replace(/^token\s+/, '') + '|' + (c.colors || f.colors || []).join('') + '|' + (f.power == null ? '' : f.power) + '/' + (f.toughness == null ? '' : f.toughness);
  }
  function syncTokens() {
    if (!bd || !bd.tokens || !available()) return;
    if (bd.tokBusy) { bd.tokDirty = true; return; }
    var pend = bd.entries.filter(function (e) { return (e.design || e.fromDesign || e.mpc) && !e.card && !e.tokCard && !e.tokNf; });
    bd.tokBusy = true; bd.tokDirty = false; softRender();
    var r = getResolver(), pre = pend.length ? r.resolve(pend).then(function (found) { pend.forEach(function (e) { var c = found[r.keyFor(e)]; if (c) e.tokCard = c; else e.tokNf = true; }); }, function () { pend.forEach(function (e) { e.tokNf = true; }); }) : Promise.resolve();
    pre.then(function () {
      var src = bd.entries.filter(function (e) { return inc(e) && (e.card || e.tokCard); }).map(function (e) { return { e: e, card: e.card || e.tokCard }; });
      var sig = src.map(function (s) { return s.card.id; }).sort().join(',');
      if (sig === bd.tokSig) return;
      var parts = {}, order = [], own = src.map(function (s) { return s.card.id; });
      src.forEach(function (s) {
        X.tokenParts(s.card).forEach(function (t) {
          if (own.indexOf(t.id) >= 0) return;
          if (!parts[t.id]) { parts[t.id] = { part: t, from: [] }; order.push(t.id); }
          if (parts[t.id].from.indexOf(s.e.name) < 0) parts[t.id].from.push(s.e.name);
        });
      });
      return r.cardsByParts(order.map(function (id) { return parts[id].part; })).then(function (cards) {
        var bySig = {}, list = [];
        cards.forEach(function (c) {
          if (!X.faces(c, 'normal').length) return;
          var sg = tsig(c), from = parts[c.id] ? parts[c.id].from : [], ex = bySig[sg];
          if (ex) { from.forEach(function (f) { if (ex.from.indexOf(f) < 0) ex.from.push(f); }); return; }
          var old = bd.tokList.filter(function (t) { return t.tsig === sg; })[0], e = old || mkEntry({ name: c.name, qty: 1, set: c.set, cn: c.collector_number });
          if (!old) { e.card = c; e.token = true; e.tsig = sg; }
          e.from = from.slice(); bySig[sg] = e; list.push(e);
        });
        bd.tokList = list; bd.tokSig = sig;
      });
    }).catch(function () { H.toast('Non riesco a cercare i token: controlla la connessione e riprova.'); })
      .then(function () { bd.tokBusy = false; if (bd.tokDirty) syncTokens(); else softRender(); });
  }
  function tokTotal() { return bd.tokList.filter(function (e) { return e.qty > 0; }).reduce(function (t, e) { return t + e.qty; }, 0); }

  function readList() {
    var r = C.parseList(bd.text || '');
    if (!r.cards.length) { H.toast('Non trovo carte nel testo: incolla una lista con quantità e nome (es. «1 Sol Ring»).'); return; }
    var keep = bd.entries.filter(function (e) { return e.custom; });
    bd.entries = r.cards.map(mkEntry).concat(keep);
    bd.page = 1; bd.report = null; bd.picker = null;
    H.toast('Lista letta: ' + r.total + (r.total === 1 ? ' carta' : ' carte') + (r.excluded ? ' (' + r.excluded + ' del sideboard escluse)' : '') + '.');
    H.render(); resolveAll();
  }

  /* ---------- stampe alternative ---------- */
  function openPicker(e) {
    if (bd.picker === e.id) { bd.picker = null; bd.pickList = null; H.render(); return; }
    bd.picker = e.id; bd.pickList = 'load'; bd.pickQ = ''; bd.pickOnly = false; bd.pickTab = e.design && !e.token && window.CPADesigner ? 'dz' : e.mpc && !e.token ? 'mpc' : 'sf'; bd.mpcS = null; bd.mpcErr = ''; bd.mpcBusy = false; H.render();
    if (bd.pickTab === 'mpc') mpcSearch(e);
    if (bd.pickTab === 'dz' && window.CPADesigner) window.CPADesigner.ready().then(function () { bd.dzReady = true; H.render(); });
    var my = e.id;
    var tk = e.token && e.card ? tloose(e.card) : '';
    getResolver().printings(e.card && e.card.name ? e.card.name.split(' // ')[0] : e.name, e.token ? { token: true, keep: tk ? function (c) { return tloose(c) === tk; } : null } : null).then(function (list) {
      if (bd.picker !== my) return;
      bd.pickList = C.orderPrints(list, deckPset(), pgGet); H.render();
    }, function () { if (bd.picker === my) { bd.pickList = []; H.toast('Non riesco a caricare le stampe di questa carta.'); H.render(); } });
  }
  /* Set suggerito del mazzo (se la lista viene da un mazzo): le sue stampe vanno per prime. */
  function deckPset() { var d = bd && bd.source === 'deck' && bd.deckId ? H.getDeck(bd.deckId) : null; return d && d.pset || ''; }
  function pgGet(it) { return { set: it.set, name: it.setName, cn: it.cn, year: (it.released || '').slice(0, 4) }; }
  function pickGridHtml(e, list) {
    var ps = deckPset(), idx = C.filterPrints(list, { q: bd.pickQ, only: bd.pickOnly, pset: ps }, pgGet);
    if (!idx.length) return '<p class="bd-mwait">Nessuna stampa corrisponde: prova con meno parole o togli il filtro.</p>';
    return idx.map(function (i) {
      var it = list[i], f = X.faces(it.card, 'normal')[0], cur = e.card && e.card.id === it.card.id, yr = (it.released || '').slice(0, 4), mine = ps && it.set === ps;
      return '<button class="bd-mp' + (cur ? ' on' : '') + (mine ? ' sug' : '') + '" data-a="bd-pick" data-id="' + e.id + '" data-n="' + i + '" aria-label="' + esc(it.setName + ' ' + it.set.toUpperCase() + ' ' + it.cn) + '">' +
        '<span class="bd-mimg"><img src="' + esc(f ? f.url : '') + '" alt="" loading="lazy">' + (cur ? '<i>In uso</i>' : '') + '</span>' +
        '<b>' + esc(it.set.toUpperCase()) + ' · ' + esc(it.cn) + '</b><small>' + esc(it.setName) + (yr ? ' · ' + esc(yr) : '') + '</small></button>';
    }).join('');
  }
  function pickCountText(list) {
    var n = C.filterPrints(list, { q: bd.pickQ, only: bd.pickOnly, pset: deckPset() }, pgGet).length;
    return (n === list.length ? list.length + (list.length === 1 ? ' stampa' : ' stampe') : n + ' di ' + list.length + ' stampe');
  }
  /* Mentre si scrive nella ricerca si ridisegna solo la griglia, così la tastiera non si perde. */
  function paintPicker() {
    var e = bd.picker != null ? entryById(bd.picker) : null, list = bd.pickList; if (!e || !Array.isArray(list)) return;
    var g = document.querySelector('.bd-mgrid'), c = document.getElementById('bd-mcount'), p = document.querySelector('[data-a="bd-ponly"]');
    if (g) g.innerHTML = pickGridHtml(e, list);
    if (c) c.textContent = ' · ' + pickCountText(list);
    if (p) p.setAttribute('aria-pressed', bd.pickOnly ? 'true' : 'false');
  }
  function closePicker() { if (bd && bd.picker != null) { bd.picker = null; bd.pickList = null; H.render(); } }
  /* Toglie il design del Designer da una carta (e l'immagine che ne era uscita): torna a valere la stampa scelta. */
  function dropDesign(e) {
    if (e.design) delete e.design;
    if (e.fromDesign) { e.custom = null; e.customBack = null; e.fromDesign = false; e.thumb = null; e.thumbBack = null; }
  }
  function dzPick(e, id) {
    var D = window.CPADesigner; if (!D || !D.get(id)) return;
    clearMpcOn(e); dropDesign(e);
    if (e.custom && !e.fromDesign) { e.custom = null; e.customBack = null; e.thumb = null; e.thumbBack = null; }
    e.design = id; e.nf = false;
    bd.picker = null; bd.pickList = null; bd.mpcS = null; H.render();
    attachDesigns().then(function () { H.render(); });
  }
  function dzOff(e) {
    dropDesign(e); mark(e);
    bd.picker = null; bd.pickList = null; H.render(); resolveAll();
  }
  /* design che sembrano della carta (stesso nome, o «alterazione di» questa carta) prima degli altri */
  function dzSplit(e) {
    var D = window.CPADesigner, k = C.keyOf(String(e.name || '').split(' // ')[0]), mine = [], rest = [];
    (D ? D.list() : []).forEach(function (d) {
      (C.keyOf(String(d.name || '').split(' // ')[0]) === k || (d.alterOf && C.keyOf(d.alterOf) === k) ? mine : rest).push(d);
    });
    return { mine: mine, rest: rest };
  }
  function dzItem(e, d) {
    var cur = e.design === d.id;
    return '<button class="bd-mp dzp' + (cur ? ' on' : '') + '" data-a="bd-dzpick" data-id="' + e.id + '" data-d="' + esc(d.id) + '" aria-label="' + esc('Design ' + (d.name || 'senza nome')) + '">' +
      '<span class="bd-mimg"><img data-dz="' + esc(d.id) + '" alt=""' + (bd.dzTh[d.id] ? ' src="' + esc(bd.dzTh[d.id]) + '"' : '') + '>' + (cur ? '<i>In uso</i>' : '') + '</span>' +
      '<b>' + esc(d.name || 'Senza nome') + '</b><small>' + (D_hasBack(d.id) ? 'fronte e retro' : 'Designer') + '</small></button>';
  }
  function D_hasBack(id) { var D = window.CPADesigner; return !!(D && D.hasBack && D.hasBack(id)); }
  function dzTabHtml(e) {
    if (!window.CPADesigner) return '<p class="bd-mwait">Il Designer non è disponibile su questo dispositivo.</p>';
    if (!bd.dzReady) return '<p class="bd-mwait">Carico i tuoi design…</p>';
    var sp = dzSplit(e);
    if (!sp.mine.length && !sp.rest.length) return '<p class="bd-mwait">Non hai ancora nessun design: creane uno nel Designer e comparirà qui.</p>';
    return '<p class="hint bd-phint">I proxy fatti nel Designer. Il design scelto sostituisce l’immagine di Scryfall nel PDF (solo qui: non cambia il mazzo).</p>' +
      (sp.mine.length ? '<h3 class="bd-dzh">Per ' + esc(e.name) + '</h3><div class="bd-mgrid">' + sp.mine.map(function (d) { return dzItem(e, d); }).join('') + '</div>' : '') +
      (sp.rest.length ? '<h3 class="bd-dzh">' + (sp.mine.length ? 'Altri design' : 'I tuoi design') + '</h3><div class="bd-mgrid">' + sp.rest.map(function (d) { return dzItem(e, d); }).join('') + '</div>' : '') +
      (e.design ? '<div class="btns bd-mfoot"><button class="btn" data-a="bd-dzoff" data-id="' + e.id + '">Togli il design (torna a Scryfall)</button></div>' : '');
  }
  /* miniature dei design: disegnate una volta sola e tenute finché il Builder resta aperto */
  function paintDz() {
    var D = window.CPADesigner; if (!D || bd.pickTab !== 'dz') return;
    [].slice.call(document.querySelectorAll('img[data-dz]')).forEach(function (im) {
      var id = im.getAttribute('data-dz');
      if (bd.dzTh[id]) { if (im.getAttribute('src') !== bd.dzTh[id]) im.src = bd.dzTh[id]; return; }
      if (bd.dzTh['~' + id]) return; bd.dzTh['~' + id] = 1;
      D.renderBlob(id, { type: 'image/jpeg', quality: 0.8, scale: 0.6 }).then(function (b) {
        bd.dzTh[id] = URL.createObjectURL(b); var el = document.querySelector('img[data-dz="' + id + '"]'); if (el) el.src = bd.dzTh[id];
      }, function () { delete bd.dzTh['~' + id]; });
    });
  }
  function pickPrint(e, i) {
    var it = Array.isArray(bd.pickList) && bd.pickList[i]; if (!it) return;
    dropDesign(e);
    e.card = it.card; e.set = it.set; e.cn = it.cn; e.nf = false; clearMpcOn(e); mark(e);
    bd.picker = null; bd.pickList = null; H.render(); if (!e.token) syncTokens();
  }

  /* ---------- MPC Fill per tutto l'elenco («arte preferita», come in Proxxied) ---------- */
  function mpcApi() { return H.mpc ? H.mpc() : null; }
  /* carte che la scelta automatica può toccare: non i token, non le immagini proprie o i design, non quelle che hanno già una stampa MPC */
  function autoCands() { return bd.entries.filter(function (e) { return inc(e) && !e.token && !e.custom && !e.design && !e.mpc && !e.nf; }); }
  function undoToast(msg, snaps) {
    H.toast(msg, function () {
      snaps.forEach(function (sn) { var e = entryById(sn.id); if (!e) return; clearMpcOn(e); if (sn.m.mpc) setMpcOn(e, sn.m); });
      snaps.forEach(function (sn) { var e = entryById(sn.id); if (e) mark(e); });
      bd.autoMsg = ''; H.render(); resolveAll();
    });
  }
  function autoMpc() {
    var m = mpcApi(), list = autoCands();
    if (!m || bd.busy || !list.length) return;
    var my = ++runId;
    bd.busy = 'mpc'; bd.autoMsg = ''; bd.progress = 'Cerco su MPC Fill: ' + list.length + (list.length === 1 ? ' carta' : ' carte') + '…'; softRender();
    m.searchMany(list.map(function (e) { return e.name; }), { minDpi: bd.autoMin, top: 20 }, function (p) {
      if (my !== runId) return;
      bd.progress = 'Cerco su MPC Fill: passo ' + p.done + ' di ' + Math.max(p.total, p.done);
      var el = document.getElementById('bd-prog'); if (el) el.textContent = bd.progress;
    }).then(function (byQ) {
      if (my !== runId) return;
      var M = window.CPAMpc, snaps = [], got = 0, none = 0, uo = 0;
      list.forEach(function (e) {
        var c = M.best(byQ[M.queryName(e.name)] || [], { minDpi: bd.autoMin, official: bd.autoOff });
        if (!c) { none++; return; }
        snaps.push({ id: e.id, m: mpcSnap(e) });
        setMpcOn(e, { mpc: c.id, mdpi: c.dpi, muo: c.unofficial ? 1 : 0, msrc: c.src, mnm: c.name, mauto: 1 });
        got++; if (c.unofficial) uo++; mark(e);
      });
      bd.busy = ''; bd.progress = '';
      bd.autoMsg = got ? plural(got, 'carta ora usa', 'carte ora usano') + ' una stampa MPC Fill' + (uo ? ' (' + plural(uo, 'non ufficiale', 'non ufficiali') + ')' : '') + '.' +
        (none ? ' ' + (none === 1 ? 'Una è rimasta' : none + ' sono rimaste') + ' su Scryfall: nessuna stampa adatta' + (bd.autoMin ? ' da almeno ' + bd.autoMin + ' dpi' : '') + (bd.autoOff ? ' tra le ufficiali' : '') + '.' : '') +
        ' Per cambiarne una tocca «Stampa…».' : 'Nessuna carta trovata su MPC Fill con questi filtri: restano tutte su Scryfall.';
      softRender();
      if (got) undoToast(plural(got, 'stampa MPC Fill scelta', 'stampe MPC Fill scelte') + ' in automatico.', snaps);
    }, function (err) {
      if (my !== runId) return;
      var msg = (err && err.message) || 'Non riesco a contattare MPC Fill.';
      bd.busy = ''; bd.progress = ''; bd.autoMsg = msg;
      H.toast(msg, null, true); softRender();
    });
  }
  function clearAllMpc() {
    var list = bd.entries.filter(function (e) { return e.mpc; }); if (!list.length || bd.busy) return;
    var snaps = list.map(function (e) { return { id: e.id, m: mpcSnap(e) }; });
    list.forEach(function (e) { clearMpcOn(e); mark(e); });
    bd.autoMsg = ''; H.render(); resolveAll();
    undoToast(plural(list.length, 'carta torna', 'carte tornano') + ' alle immagini di Scryfall.', snaps);
  }
  /* Le scelte fatte qui (stampa Scryfall o MPC) si possono riportare nel mazzo da cui viene l'elenco. */
  function saveToDeck() {
    if (bd.source !== 'deck' || !bd.deckId || !H.saveRows) return;
    var rows = bd.entries.filter(function (e) { return e.src && e.chg && (!e.custom || e.fromMpc); }).map(function (e) {
      var r = { side: e.src.side, i: e.src.i, name: e.name, set: String(e.set || '').toUpperCase(), cn: String(e.cn || '') };
      if (e.mpc) Object.assign(r, { mpc: e.mpc, mdpi: e.mdpi, muo: e.muo, msrc: e.msrc, mnm: e.mnm });
      return r;
    });
    var n = H.saveRows(bd.deckId, rows, 'Stampe salvate nel mazzo «' + bd.deckName + '».');
    bd.entries.forEach(function (e) { delete e.chg; }); bd.dirty = false; H.render();
  }

  /* Scheda «MPC Fill» della finestra delle stampe: le stampe della comunità di una sola carta. */
  function mpcSearch(e) {
    var m = mpcApi(); if (!m) return;
    var my = e.id; bd.mpcBusy = true; bd.mpcErr = ''; bd.mpcS = null; H.render();
    m.search(e.name, { minDpi: 0 }).then(function (s) { return m.more(s, 40); }).then(function (s) {
      if (bd.picker !== my) return; bd.mpcBusy = false; bd.mpcS = s; H.render();
    }, function (err) { if (bd.picker !== my) return; bd.mpcBusy = false; bd.mpcErr = (err && err.message) || 'Non riesco a contattare MPC Fill.'; H.render(); });
  }
  function mpcMore(e) {
    var m = mpcApi(), s = bd.mpcS; if (!m || !s || bd.mpcBusy) return;
    var my = e.id; bd.mpcBusy = true; H.render();
    m.more(s, 40).then(function () { if (bd.picker !== my) return; bd.mpcBusy = false; H.render(); }, function () { if (bd.picker !== my) return; bd.mpcBusy = false; H.render(); });
  }
  function mpcView() {
    var s = bd.mpcS; if (!s) return [];
    return s.cards.slice().sort(function (a, b) { return (a.unofficial ? 1 : 0) - (b.unofficial ? 1 : 0) || (b.dpi || 0) - (a.dpi || 0); });
  }
  function mpcPickIn(e, i) {
    var c = mpcView()[i]; if (!c) return;
    dropDesign(e);
    setMpcOn(e, { mpc: c.id, mdpi: c.dpi, muo: c.unofficial ? 1 : 0, msrc: c.src, mnm: c.name });
    if (e.fromMpc) { e.custom = null; e.fromMpc = false; e.mpcQ = 0; }
    mark(e);
    bd.picker = null; bd.pickList = null; bd.mpcS = null; H.render();
  }
  function mpcToScryfall(e) {
    clearMpcOn(e); mark(e);
    bd.picker = null; bd.pickList = null; bd.mpcS = null; H.render(); resolveAll();
  }
  function dpiCls(d) { return d >= 1000 ? 'hi' : d >= 600 ? 'mid' : d >= 300 ? 'ok' : ''; }
  function mpcTabHtml(e) {
    if (!mpcApi()) return '<p class="bd-mwait">Le stampe di MPC Fill si cercano solo nell’app per Windows o Android: da una pagina web il sito le blocca.</p>';
    if (bd.mpcErr) return '<p class="bd-mwait">' + esc(bd.mpcErr) + '</p><div class="btns bd-mfoot"><button class="btn" data-a="bd-mpcgo" data-id="' + e.id + '">Riprova</button></div>';
    var s = bd.mpcS; if (!s) return '<p class="bd-mwait">Cerco «' + esc(e.name) + '» su MPC Fill…</p>';
    var view = mpcView();
    if (!view.length) return '<p class="bd-mwait">Su MPC Fill non c’è nessuna stampa di questa carta.</p>';
    var left = s.total - s.next;
    return (mpcApi().offline ? '<p class="hint bd-phint">Versione web: qui compaiono le stampe migliori di ogni carta (indice del sito). L’elenco completo si cerca nell’app per Windows o Android.</p>' : '') + '<p class="hint bd-phint">Stampe della comunità: in alto la risoluzione. Il bollino rosso segna arte o cornice fatte dai fan. Prima le ufficiali, poi per dpi.</p>' +
      '<div class="bd-mgrid">' + view.map(function (c, i) {
        var cur = e.mpc === c.id;
        return '<button class="bd-mp mpcp' + (cur ? ' on' : '') + (c.unofficial ? ' uo' : '') + '" data-a="bd-mpcpick" data-id="' + e.id + '" data-n="' + i + '" aria-label="' + esc(c.name + ' · ' + (c.dpi || '?') + ' dpi' + (c.unofficial ? ' · non ufficiale' : '')) + '">' +
          '<span class="bd-mimg mpc"><img src="' + esc(window.CPAMpc.thumbUrl(c.id)) + '" alt="" loading="lazy">' + (cur ? '<i>In uso</i>' : '') +
          (c.dpi ? '<em class="dpi ' + dpiCls(c.dpi) + '">' + c.dpi + ' dpi</em>' : '') + (c.unofficial ? '<em class="uob">non ufficiale</em>' : '') + '</span>' +
          '<b>' + esc(c.src || 'MPC Fill') + '</b><small>' + esc(c.name) + '</small></button>';
      }).join('') + '</div>' +
      (left > 0 ? '<div class="btns bd-mfoot"><button class="btn" data-a="bd-mpcmore" data-id="' + e.id + '"' + (bd.mpcBusy ? ' disabled' : '') + '>' + (bd.mpcBusy ? 'Carico…' : 'Carica altre (' + left + ')') + '</button></div>' : '');
  }
  function autoPanel() {
    var cands = autoCands(), withMpc = bd.entries.filter(function (e) { return e.mpc; }).length, m = mpcApi(), busy = !!bd.busy;
    if (!bd.entries.length) return '';
    var h = '<div class="bd-auto"><p class="bd-auto-t"><b>Arte preferita</b> · Scryfall (scansioni delle carte vere) o MPC Fill (immagini della comunità, fino a 1200 dpi)</p>';
    if (!m) h += '<p class="hint">Le stampe di MPC Fill si cercano solo nell’app per Windows o Android: da una pagina web il sito le blocca. Qui le carte usano Scryfall.</p>';
    else {
      h += '<div class="bd-auto-c"><label class="lbl">Risoluzione minima<select class="select" data-c="bd-amin">' + [[0, 'Qualsiasi'], [300, '300 dpi o più'], [600, '600 dpi o più'], [800, '800 dpi o più'], [1200, '1200 dpi']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === bd.autoMin ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' + chk('autoOff', 'Solo stampe ufficiali (niente arte dei fan)', bd.autoOff, 'bd-aoff') + '</div>' +
        '<div class="btns"><button class="btn primary" data-a="bd-auto"' + (busy || !cands.length ? ' disabled' : '') + '>' + (cands.length ? 'Usa MPC Fill per ' + plural(cands.length, 'carta', 'carte') : 'Tutte le carte hanno già una stampa scelta') + '</button>' +
        (withMpc ? '<button class="btn" data-a="bd-noauto"' + (busy ? ' disabled' : '') + '>Torna a Scryfall per tutte</button>' : '') + '</div>' +
        '<p class="hint">Sceglie per ogni carta la stampa con più dpi' + (bd.autoOff ? ' tra quelle ufficiali' : '') + '; se non ce n’è una adatta la carta resta su Scryfall. Dopo puoi cambiarle una per una con «Stampa…». Non tocca token, tue immagini e design.</p>';
    }
    if (bd.autoMsg) h += '<p class="bd-auto-r" role="status">' + esc(bd.autoMsg) + '</p>';
    if (bd.source === 'deck' && bd.dirty) h += '<div class="btns"><button class="btn" data-a="bd-save">Salva queste stampe nel mazzo</button><span class="hint">Altrimenti valgono solo per questo PDF.</span></div>';
    return h + '</div>';
  }

  /* ---------- file propri ---------- */
  function ownFile(e, file, side) {
    X.fromFile(file, P.parseJpeg).then(function (img) {
      var thumb = null; try { thumb = URL.createObjectURL(file); } catch (er) { thumb = null; }
      if (side === 'back') { e.customBack = img; e.thumbBack = thumb; } else { e.custom = img; e.thumb = thumb; e.nf = false; delete e.mpc; e.fromMpc = false; }
      H.render();
    }, function (err) { H.toast('«' + file.name + '»: ' + (err && err.message ? err.message : 'immagine non leggibile') + '.'); });
  }
  function addOwn(files) {
    var list = [].slice.call(files || []), pending = list.length;
    if (!pending) return;
    list.forEach(function (f) {
      X.fromFile(f, P.parseJpeg).then(function (img) {
        var e = mkEntry({ name: f.name.replace(/\.[^.]+$/, ''), qty: 1 });
        e.custom = img; try { e.thumb = URL.createObjectURL(f); } catch (er) { e.thumb = null; }
        bd.entries.push(e);
      }, function (err) { H.toast('«' + f.name + '»: ' + (err && err.message ? err.message : 'immagine non leggibile') + '.'); })
        .then(function () { if (--pending === 0) H.render(); });
    });
  }

  /* ---------- retro comune per tutte le carte ---------- */
  /* Un solo retro (immagine tua o design del Designer) dietro ogni carta che non ne ha già uno: restano com'è le carte a due facce e quelle con un retro scelto a mano. */
  function setCommonBack(img, thumb, design) {
    bd.commonBack = { img: img, thumb: thumb, design: design || '' };
    if (bd.opts.duplex === 'none') { bd.opts.duplex = 'long'; savePrefs(); }
    H.render();
  }
  function commonFile(file) {
    X.fromFile(file, P.parseJpeg).then(function (img) {
      var th = null; try { th = URL.createObjectURL(file); } catch (er) { th = null; }
      setCommonBack(img, th, '');
    }, function (err) { H.toast('«' + file.name + '»: ' + (err && err.message ? err.message : 'immagine non leggibile') + '.'); });
  }
  function commonDesign(id) {
    var D = window.CPADesigner; if (!D || !id) return;
    D.renderBlob(id, { type: 'image/jpeg', quality: 0.95, square: true }).then(function (blob) {
      return X.fromFile(blob, P.parseJpeg).then(function (img) { var th = null; try { th = URL.createObjectURL(blob); } catch (er) { th = null; } setCommonBack(img, th, id); });
    }).catch(function () { H.toast('Non riesco a usare questo design come retro.'); });
  }
  function commonBleed() { var c = bd.commonBack; if (c) c.img.bleed = c.design ? 0 : upMm(); return c; }
  function withCommonBack(items) {
    var c = commonBleed(); if (!c) return items;
    items.forEach(function (it) { if (!it.back) { it.back = c.img; it.backName = 'Retro'; } });
    return items;
  }
  function commonBackHtml() {
    var c = bd.commonBack, D = window.CPADesigner, des = D && bd.dzReady ? D.list() : [];
    if (D && !bd.dzReady) D.ready().then(function () { bd.dzReady = true; H.render(); }, function () { bd.dzReady = true; });
    return '<section class="panel bd-cb"><h2>Retro per tutte le carte</h2>' +
      '<p class="hint">Un solo retro dietro ogni carta. Le carte che si trasformano tengono il loro retro, e quelle con un retro scelto a mano il loro. Si stampa fronte-retro: i retri escono su pagine a parte, già specchiati.</p>' +
      (c && bd.opts.duplex === 'none' ? '<p class="bd-warn"><small>Con «Retro delle carte doppie: come carta a parte» il retro uscirebbe come una carta in più: scegli fronte-retro.</small></p>' : '') +
      (c ? '<div class="bd-cbrow"><span class="bd-cbth"><img src="' + esc(c.thumb || '') + '" alt="Retro scelto"></span><span><b>' + (c.design ? 'Design del Designer' : 'Tua immagine') + '</b></span>' +
        '<button class="btn small danger" data-a="bd-cboff">Togli</button></div>' : '') +
      '<div class="btns"><label class="btn small">' + (c ? 'Cambia immagine' : 'Scegli un’immagine') + '<input type="file" accept="image/*" hidden data-c="bd-cbfile"></label>' +
      (des.length ? '<label class="lbl bd-cbsel">Oppure dal Designer<select class="select" data-c="bd-cbdz"><option value="">— scegli un design —</option>' + des.map(function (d) { return '<option value="' + esc(d.id) + '"' + (c && c.design === d.id ? ' selected' : '') + '>' + esc(d.name || 'Senza nome') + '</option>'; }).join('') + '</select></label>' : '') + '</div></section>';
  }

  /* ---------- generazione ---------- */
  function jobEntries() {
    var up = parseFloat(String(bd.upBleed).replace(',', '.')) || 0;
    return bd.entries.filter(inc).map(function (e) {
      var o = { name: e.name, qty: e.qty, set: e.set, cn: e.cn, card: e.card, nf: e.nf };
      if (e.custom) { e.custom.bleed = e.fromMpc ? (window.CPAMpc ? window.CPAMpc.BLEED_MM : 3) : up; o.front = e.custom; }
      if (e.customBack) { e.customBack.bleed = up; o.back = e.customBack; o.backName = e.name + ' (retro)'; }
      return o;
    }).concat(bd.tokens ? bd.tokList.filter(inc).map(function (e) { return { name: e.name, qty: e.qty, set: e.set, cn: e.cn, card: e.card, nf: false }; }) : []);
  }
  /* ---------- stampe MPC Fill: si scaricano alla qualità scelta solo al momento di creare il PDF ---------- */
  function mpcBlob(url) {
    if (window.cpaNet && typeof window.cpaNet.image === 'function') {
      return window.cpaNet.image(url).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || 'rete');
        return new Blob([r.data], { type: r.type || 'image/png' });
      });
    }
    /* sul telefono le immagini sono binarie: serve il fetch originale della pagina, non quello nativo */
    return (window.CapacitorWebFetch || window.fetch).call(window, url).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); });
  }
  function mpcPending() { return bd.entries.filter(function (e) { return inc(e) && e.mpc && !(e.custom && e.mpcQ === bd.mpcDpi); }); }
  function loadMpc() {
    var M = window.CPAMpc, list = M ? mpcPending() : [];
    if (!list.length) return Promise.resolve();
    var done = 0, bad = 0, i = 0;
    /* non si chiede a Google più risoluzione di quella dell'originale: sarebbe solo un ingrandimento più pesante */
    function pxOf(e) { return M.pxForDpi(e.mdpi > 0 ? Math.min(bd.mpcDpi, e.mdpi) : bd.mpcDpi); }
    function one() {
      var e = list[i++]; if (!e) return Promise.resolve();
      return mpcBlob(M.imageUrl(e.mpc, pxOf(e))).then(function (blob) { return X.fromFile(blob, P.parseJpeg); }).then(function (img) {
        e.custom = img; e.fromMpc = true; e.mpcQ = bd.mpcDpi; e.mpcFail = false;
      }).catch(function () { e.custom = null; e.fromMpc = false; e.mpcFail = true; bad++; }).then(function () {
        done++; bd.progress = 'Scarico le stampe MPC Fill: ' + done + ' / ' + list.length;
        var el = document.getElementById('bd-prog'); if (el) el.textContent = bd.progress;
        return one();
      });
    }
    bd.progress = 'Scarico le stampe MPC Fill: 0 / ' + list.length; softRender();
    return Promise.all([one(), one()]).then(function () {
      if (bad) H.toast(bad === 1 ? 'Una stampa MPC Fill non si è scaricata: uso quella di Scryfall.' : bad + ' stampe MPC Fill non si sono scaricate: uso quelle di Scryfall.', null, true);
    });
  }
  /* finito il lavoro le immagini grandi si buttano via: erano solo per il PDF */
  function releaseMpc() { bd.entries.forEach(function (e) { if (e.fromMpc) { e.custom = null; e.fromMpc = false; e.mpcQ = 0; } }); }
  function mpcPanel() {
    var list = bd.entries.filter(function (e) { return inc(e) && e.mpc; });
    if (!list.length) return '';
    var uo = list.filter(function (e) { return e.muo; }).length, q = bd.mpcDpi, n = list.reduce(function (t, e) { return t + e.qty; }, 0);
    var mbEach = q >= 1200 ? 5 : q >= 900 ? 3.2 : q >= 600 ? 1.6 : 0.5, est = Math.round(list.length * mbEach);
    return '<div class="bd-mpc"><label class="lbl">Qualità delle stampe MPC Fill<select class="select" data-c="bd-mpcq">' + [[300, '300 dpi · leggero'], [600, '600 dpi · consigliato'], [900, '900 dpi · alta, a occhio come 1200'], [1200, '1200 dpi · massimo']].map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === q ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select></label><p class="hint">' + plural(list.length, 'carta usa', 'carte usano') + ' una stampa della comunità (' + n + ' copie): l’immagine si scarica da Google a ' + q + ' dpi (o meno, se l’originale ne ha meno), con 3 mm di abbondanza già compresi. PDF stimato: circa ' + est + ' MB' + (q >= 900 && list.length > 25 ? ' — molto pesante, ' + (q >= 1200 ? 'a occhio 900 dpi non si distingue' : 'se la stampante fatica scendi a 600 dpi') : '') + '.' +
      (uo ? ' <b>' + plural(uo, 'stampa è non ufficiale', 'stampe sono non ufficiali') + '</b> (arte o cornice fatte dalla comunità).' : '') + '</p></div>';
  }

  function prepareJob(label) {
    if (!available()) { H.toast('Il builder ha bisogno di internet per scaricare le immagini: non funziona dentro Claude.'); return Promise.reject(new Error('na')); }
    var ents = jobEntries();
    if (!ents.length) { H.toast('Non ci sono carte da stampare.'); return Promise.reject(new Error('empty')); }
    bd.busy = 'gen'; bd.report = null; bd.progress = label; softRender();
    return loadMpc().then(function () { ents = jobEntries(); return getResolver().prepare(ents, { parse: P.parseJpeg, tokens: false }, function (p) {
      bd.progress = p.phase === 'cards' ? 'Cerco le carte: ' + p.found + ' / ' + p.total : 'Scarico le immagini: ' + p.done + ' / ' + p.total;
      var el = document.getElementById('bd-prog'); if (el) el.textContent = bd.progress;
    }).then(function (res) {
      if (bd.tokens) res.report.tokens = bd.tokList.filter(inc).length;
      ents.forEach(function (o, i) { /* ricorda le carte trovate per non cercarle di nuovo */
        var e = bd.entries.filter(inc)[i]; if (e && !e.card && o.card) e.card = o.card; else if (e && !e.card && !o.front && !e.custom) e.nf = true;
      });
      return res;
    }); });
  }
  function fileName(ext) {
    var base = (bd.source === 'deck' && bd.deckName ? bd.deckName : 'proxy').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'proxy';
    return base + ext;
  }
  function describe(res, extra) {
    var rp = res.report, out = [];
    if (rp.missing.length) out.push({ k: 'err', t: plural(rp.missing.length, 'carta senza immagine', 'carte senza immagine') + ' (nel PDF c’è un riquadro vuoto): ' + rp.missing.join(', ') + '.' });
    if (rp.substituted.length) out.push({ k: 'warn', t: plural(rp.substituted.length, 'stampa non disponibile, ne ho usata un’altra', 'stampe non disponibili, ne ho usate altre') + ': ' + rp.substituted.map(function (s) { return s.name + ' (' + s.asked + ' → ' + s.got + ')'; }).join(', ') + '.' });
    if (rp.tokens) out.push({ k: 'ok', t: plural(rp.tokens, 'token aggiunto', 'token aggiunti') + '.' });
    if (rp.failed.length) out.push({ k: 'err', t: plural(rp.failed.length, 'immagine non scaricata', 'immagini non scaricate') + '.' });
    return out.concat(extra || []);
  }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function finish(msg, items) { releaseMpc(); bd.busy = ''; bd.progress = ''; bd.report = { msg: msg, items: items || [] }; softRender(); }
  function fail(err) {
    if (err && (err.message === 'na' || err.message === 'empty')) { bd.busy = ''; bd.progress = ''; softRender(); return; }
    releaseMpc(); bd.busy = ''; bd.progress = '';
    H.toast('Qualcosa non ha funzionato' + (err && err.status ? ' (errore ' + err.status + ')' : '') + ': controlla la connessione e riprova.' + (err && err.message && !err.status ? ' (' + err.message + ')' : ''), null, true);
    softRender();
  }

  function generate() {
    if (bd.busy) return;
    prepareJob('Preparo il PDF…').then(function (res) {
      bd.progress = 'Impagino…'; var out;
      try { out = P.build(bd.opts, withCommonBack(res.items)); } catch (e) { return fail(e); }
      return H.download(fileName('.pdf'), out.bytes, 'application/pdf').then(function (ok) {
        var mb = (out.bytes.length / 1048576).toFixed(1).replace('.', ',');
        finish(ok === false ? 'Non sono riuscito a salvare il file.' : 'PDF creato: ' + plural(out.pages, 'pagina', 'pagine') + (out.pages !== out.totalPages ? ' (su ' + out.totalPages + ')' : '') + ', ' + mb + ' MB' + (ok === 'declined' ? ' (download annullato)' : '') + '.', describe(res));
      });
    }).catch(fail);
  }
  function zipImages() {
    if (bd.busy) return;
    prepareJob('Scarico le immagini…').then(function (res) {
      var files = [], used = {};
      function nm(base, ext) { var n = base.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'carta', k = n, i = 2; while (used[k.toLowerCase()]) k = n + ' (' + (i++) + ')'; used[k.toLowerCase()] = 1; return k + ext; }
      res.items.forEach(function (it, i) {
        var pre = ('00' + (i + 1)).slice(-3) + ' ';
        if (it.front) files.push({ name: nm(pre + it.name + (it.qty > 1 ? ' x' + it.qty : ''), '.jpg'), bytes: it.front.bytes });
        if (it.back) files.push({ name: nm(pre + (it.backName || it.name + ' retro'), '.jpg'), bytes: it.back.bytes });
      });
      if (!files.length) { finish('Nessuna immagine da salvare.', describe(res)); return; }
      return H.download(fileName(' - immagini.zip'), X.zip(files), 'application/zip').then(function (ok) {
        finish(ok === false ? 'Non sono riuscito a salvare il file.' : 'Immagini salvate: ' + plural(files.length, 'file', 'file') + ' (.zip).', describe(res));
      });
    }).catch(fail);
  }
  function testPage() {
    var out;
    try { out = P.buildTest(bd.opts); } catch (e) { H.toast('Impossibile creare la pagina di prova.'); return; }
    H.download('pagina di prova.pdf', out.bytes, 'application/pdf').then(function (ok) { if (ok !== false) H.toast('Pagina di prova creata: stampala al 100% e controlla la barra da 100 mm.'); });
  }

  /* ---------- anteprima ---------- */
  /* L'anteprima esegue su un canvas le stesse operazioni di disegno che finiscono nel PDF (guide, abbondanza, angoli, intestazione),
     quindi mostra quello che uscirà davvero; le immagini sono versioni ridotte, il PDF usa quelle grandi. */
  var thumbs = {}, pvTimer = null, zoomed = false;
  function upMm() { return parseFloat(String(bd.upBleed).replace(',', '.')) || 0; }
  function planNow() {
    var up = upMm();
    var items = bd.entries.filter(inc).concat(bd.tokens ? bd.tokList.filter(inc) : []).map(function (e) {
      var fs = e.card ? X.faces(e.card, 'normal') : [], bord = e.card ? X.borderOf(e.card) : '#000000';
      var front, back = null;
      if (e.mpc && window.CPAMpc) front = { thumb: window.CPAMpc.thumbUrl(e.mpc), width: 690, height: 940, border: '#000000', cornerPatch: false, bleed: window.CPAMpc.BLEED_MM };
      else if (e.custom) front = { thumb: e.thumb || '', width: e.custom.width, height: e.custom.height, border: e.custom.border, cornerPatch: false, bleed: up };
      else if (e.nf) front = null;
      else front = { thumb: fs[0] ? fs[0].url : '', width: 488, height: 680, border: bord };
      if (e.customBack) back = { thumb: e.thumbBack || '', width: e.customBack.width, height: e.customBack.height, border: e.customBack.border, cornerPatch: false, bleed: up };
      else if (fs[1]) back = { thumb: fs[1].url, width: 488, height: 680, border: bord };
      else if (bd.commonBack) back = { thumb: bd.commonBack.thumb || '', width: bd.commonBack.img.width, height: bd.commonBack.img.height, border: bd.commonBack.img.border, cornerPatch: false, bleed: bd.commonBack.design ? 0 : up };
      return { name: e.name, qty: e.qty, set: e.set, cn: e.cn, front: front, back: back, backName: fs[1] ? fs[1].name : '' };
    });
    return P.makePlan(bd.opts, items);
  }
  function previewInner(plan) {
    if (!plan.pages.length) return '<p class="hint">Aggiungi delle carte per vedere l’anteprima.</p>';
    if (bd.page > plan.pages.length) bd.page = plan.pages.length;
    if (bd.page < 1) bd.page = 1;
    var pg = plan.pages[bd.page - 1];
    var nav = '<div class="pv-nav"><button class="btn small" data-a="bd-page" data-v="-1"' + (bd.page <= 1 ? ' disabled' : '') + '>←</button><span>Pagina ' + bd.page + ' di ' + plan.pages.length + ' · ' +
      (pg.kind === 'back' ? 'retro' : pg.kind === 'list' ? 'lista carte' : 'fronte') + '</span><button class="btn small" data-a="bd-page" data-v="1"' + (bd.page >= plan.pages.length ? ' disabled' : '') + '>→</button></div>';
    return nav + '<div class="pv-wrap' + (zoomed ? ' zoom' : '') + '" id="bd-pvbox"><canvas class="pv-canvas" id="bd-canvas" data-a="bd-zoom" role="img" aria-label="Anteprima della pagina ' + bd.page + '"></canvas></div>' +
      '<p class="hint">Anteprima con le impostazioni attuali: si aggiorna da sola. Tocca la pagina per ingrandirla.</p>';
  }
  function thumbImage(img) {
    var url = img && img.thumb; if (!url) return null;
    var t = thumbs[url];
    if (!t) {
      var im = new Image(); t = thumbs[url] = { im: im };
      im.onload = function () { schedulePreview(30); };
      im.src = url;
    }
    return t.im.complete && t.im.naturalWidth ? t.im : null;
  }
  function drawPreview() {
    var cv = document.getElementById('bd-canvas'); if (!cv || H.ui.view !== 'builder') return;
    var plan = planNow(); if (!plan.pages.length) return;
    var pg = plan.pages[Math.min(Math.max(bd.page, 1), plan.pages.length) - 1], page = P.pageOps(plan, pg);
    var box = document.getElementById('bd-pvbox'), avail = box ? box.clientWidth : 0;
    var cssW = zoomed ? Math.max(avail, 1000) : Math.min(avail || 380, 440);
    var dpr = Math.min(window.devicePixelRatio || 1, 3), wPx = Math.round(cssW * dpr);
    cv.width = wPx; cv.height = Math.round(wPx * page.heightPt / page.widthPt);
    cv.style.width = cssW + 'px'; cv.style.height = Math.round(cssW * page.heightPt / page.widthPt) + 'px';
    var ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    P.paint(ctx, page, thumbImage, wPx);
  }
  function schedulePreview(ms) { clearTimeout(pvTimer); pvTimer = setTimeout(drawPreview, ms == null ? 120 : ms); }
  /* Solo il riquadro dell'anteprima (mentre si scrive in un campo non si ridisegna tutta la schermata). */
  function refreshPreview() {
    var box = document.getElementById('bd-pv'); if (!box) return;
    box.innerHTML = previewInner(planNow()); drawPreview();
  }
  function after() {
    init(); document.body.classList.toggle('bd-lock', bd.picker != null); drawPreview(); paintDz();
    /* la guida resta aperta o chiusa anche quando la schermata si ridisegna (il clic arriva prima del cambio) */
    var gd = document.querySelector('.bd-guide'), sm = gd && gd.querySelector('summary');
    if (sm) sm.onclick = function () { bd.guideOpen = !gd.open; };
  }

  /* ---------- campi del modulo ---------- */
  function val(k) { var v = bd.opts[k]; return v == null ? '' : v; }
  /* Unità di misura: dentro tutto resta in millimetri; in modalità «px» i campi di lunghezza mostrano e leggono pixel a 300 dpi (come Proxxied). */
  var PX_MM = 25.4 / 300, LEN = { pageW: 1, pageH: 1, cardW: 1, cardH: 1, gapX: 1, gapY: 1, margin: 1, bleed: 1, guideLength: 1, guideWidth: 1, offsetX: 1, offsetY: 1, backOffsetX: 1, backOffsetY: 1, uploadBleed: 1 };
  function pxMode(k) { return bd.unit === 'px' && !!LEN[k]; }
  function toNum(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return n === n ? n : null; }
  function showLen(k, v) {
    if (!pxMode(k)) return v;
    var n = toNum(v); return n == null ? v : String(Math.round(n / PX_MM * 10) / 10);
  }
  function readLen(k, v) {
    if (!pxMode(k)) return v;
    var n = toNum(v); return n == null ? v : String(Math.round(n * PX_MM * 1000) / 1000);
  }
  function mmTxt2(w, h) { var a = toNum(w), b = toNum(h); return a == null || b == null || bd.unit !== 'px' ? w + ' × ' + h + ' mm' : Math.round(a / PX_MM) + ' × ' + Math.round(b / PX_MM) + ' px'; }
  function mmText(mm) { return bd.unit === 'px' ? Math.round(mm / PX_MM) + ' px' : mm + ' mm'; }
  function num(k, label, step, hint, up) {
    var kk = up ? 'uploadBleed' : k;
    if (pxMode(kk)) label = label.replace('(mm)', '(px)');
    return '<label class="lbl">' + label + '<input class="input" type="text" inputmode="decimal" data-c="' + (up ? 'bd-up' : 'bd-opt') + '" data-k="' + k + '" value="' + esc(showLen(kk, up ? bd.upBleed : val(k))) + '"' + (step ? ' placeholder="' + step + '"' : '') + '>' + (hint ? '<span class="sub2">' + hint + '</span>' : '') + '</label>';
  }
  function sel(k, label, opts) {
    return '<label class="lbl">' + label + '<select class="select" data-c="bd-opt" data-k="' + k + '">' + opts.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(val(k)) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select></label>';
  }
  function chk(k, label, on, c) {
    return '<label class="chk"><input type="checkbox" data-c="' + (c || 'bd-opt') + '" data-k="' + k + '"' + (on ? ' checked' : '') + '><span>' + label + '</span></label>';
  }
  function papers() { return Object.keys(P.PAPERS).map(function (k) { return [k, P.PAPERS[k].label + (k !== 'custom' ? ' (' + P.PAPERS[k].w + ' × ' + P.PAPERS[k].h + ' mm)' : '')]; }); }
  function cardSizes() { return Object.keys(P.CARD_SIZES).map(function (k) { return [k, P.CARD_SIZES[k].label]; }); }

  function rowHtml(e) {
    var fs = e.card ? X.faces(e.card, 'small') : [], th = e.mpc && window.CPAMpc ? window.CPAMpc.thumbUrl(e.mpc) : e.custom ? e.thumb : (fs[0] && fs[0].url), st = '', cls = '';
    if (e.token) { st = 'token di ' + e.from.slice(0, 3).join(', ') + (e.from.length > 3 ? ' e altre ' + (e.from.length - 3) : ''); cls = 'info'; }
    else if (e.mpc) { st = 'MPC Fill' + (e.mdpi ? ' · ' + e.mdpi + ' dpi' : '') + (e.muo ? ' · non ufficiale' : ''); cls = e.muo ? 'warn' : 'own'; }
    else if (e.custom) { st = e.fromDesign ? 'design Coglio' : 'immagine tua'; cls = 'own'; }
    else if (e.nf) { st = 'non trovata'; cls = 'err'; }
    else if (e.card) {
      var diff = e.set && (e.card.set !== String(e.set).toLowerCase() || (e.cn && String(e.card.collector_number).toLowerCase() !== String(e.cn).toLowerCase()));
      if (diff) { st = 'stampa diversa: ' + e.card.set.toUpperCase() + ' ' + e.card.collector_number; cls = 'warn'; }
      else if (fs.length === 2) { st = 'doppia faccia'; cls = 'info'; }
      else if (e.card.image_status === 'missing') { st = 'senza immagine'; cls = 'err'; }
    }
    var tag = e.card ? e.card.set.toUpperCase() + ' ' + e.card.collector_number : (e.set ? e.set + (e.cn ? ' ' + e.cn : '') : '');
    var h = '<div class="bd-row' + (inc(e) ? '' : ' off') + '"><span class="bd-th">' + (th ? '<img src="' + esc(th) + '" alt="" loading="lazy">' : '') + '</span>' +
      '<input class="input bd-q" type="number" min="0" max="99" inputmode="numeric" data-c="bd-qty" data-id="' + e.id + '" value="' + e.qty + '" aria-label="Quantità di ' + esc(e.name) + '">' +
      '<span class="bd-nm"><b>' + esc(e.name) + '</b><small>' + (e.side ? '<span class="tag">sideboard</span>' : '') + (tag ? '<span class="tag">' + esc(tag) + '</span>' : '') + (st ? '<span class="bd-st ' + cls + '">' + esc(st) + '</span>' : '') + '</small></span>' +
      '<span class="bd-acts">' +
      ((e.card || e.mpc || e.fromDesign) && (!e.custom || e.fromDesign) && !(e.token && e.mpc) ? '<button class="btn small" data-a="bd-prints" data-id="' + e.id + '" aria-label="Scegli un’altra stampa di ' + esc(e.name) + '">Stampa…</button>' : '') +
      (e.token ? '' : '<label class="btn small">' + (e.custom ? 'Cambia' : 'Tua immagine') + '<input type="file" accept="image/*" hidden data-c="bd-file" data-id="' + e.id + '" data-side="front"></label>') +
      (e.custom && !e.token ? '<label class="btn small">' + (e.customBack ? 'Cambia retro' : 'Retro') + '<input type="file" accept="image/*" hidden data-c="bd-file" data-id="' + e.id + '" data-side="back"></label>' : '') +
      (e.token ? '' : '<button class="btn small danger" data-a="bd-del" data-id="' + e.id + '" aria-label="Togli ' + esc(e.name) + '">×</button>') + '</span></div>';
    return h;
  }

  /* Finestra per scegliere un'altra stampa: carte grandi e ben leggibili, con collezione, numero e anno. */
  function pickerHtml() {
    var e = bd.picker != null ? entryById(bd.picker) : null; if (!e) return '';
    var list = bd.pickList, body, tabs = '';
    var tab = e.token ? 'sf' : bd.pickTab;
    if (!e.token) tabs = '<div class="lb-tabs bd-mtabs" role="tablist"><button class="btn small' + (tab === 'sf' ? ' on' : '') + '" role="tab" aria-selected="' + (tab === 'sf') + '" data-a="bd-ptab" data-v="sf" data-id="' + e.id + '">Scryfall · ufficiali</button>' +
      '<button class="btn small' + (tab === 'mpc' ? ' on' : '') + '" role="tab" aria-selected="' + (tab === 'mpc') + '" data-a="bd-ptab" data-v="mpc" data-id="' + e.id + '">MPC Fill · comunità</button>' +
      (window.CPADesigner ? '<button class="btn small' + (tab === 'dz' ? ' on' : '') + '" role="tab" aria-selected="' + (tab === 'dz') + '" data-a="bd-ptab" data-v="dz" data-id="' + e.id + '">Designer · i tuoi proxy</button>' : '') + '</div>';
    if (tab === 'dz') body = dzTabHtml(e);
    else if (bd.pickTab === 'mpc' && !e.token) body = mpcTabHtml(e) + (e.mpc ? '<div class="btns bd-mfoot"><button class="btn" data-a="bd-mpcoff" data-id="' + e.id + '">Usa l’immagine di Scryfall</button></div>' : '');
    else if (list === 'load') body = '<p class="bd-mwait">Carico le stampe di ' + esc(e.name) + '…</p>';
    else if (!Array.isArray(list) || !list.length) body = '<p class="bd-mwait">Non ho trovato altre stampe di questa carta.</p>';
    else {
      var ps = deckPset();
      body = '<div class="bd-ptools"><input class="input" data-c="bd-pq" type="search" placeholder="Cerca set, nome o numero" aria-label="Cerca tra le stampe" autocomplete="off" value="' + esc(bd.pickQ || '') + '">' +
        (ps ? '<button class="chip" data-a="bd-ponly" aria-pressed="' + !!bd.pickOnly + '" title="Mostra solo le stampe del set suggerito del mazzo">Solo ' + esc(ps.toUpperCase()) + '</button>' : '') + '</div>' +
        (ps ? '<p class="hint bd-phint">Set suggerito del mazzo: <b>' + esc(ps.toUpperCase()) + '</b>. Le sue stampe sono per prime e hanno il bordo evidenziato.</p>' : '') +
        '<div class="bd-mgrid">' + pickGridHtml(e, list) + '</div>';
    }
    return '<div class="bd-modal" data-a="bd-pclose" role="dialog" aria-modal="true" aria-label="Scegli la stampa"><div class="bd-mbox" data-a="bd-keep">' +
      '<div class="bd-mhead"><div><h2>Scegli la stampa</h2><p>' + esc(e.name) + '<span id="bd-mcount">' + (bd.pickTab === 'dz' && !e.token ? '' : bd.pickTab === 'mpc' && !e.token ? (bd.mpcS ? ' · ' + plural(bd.mpcS.total, 'stampa MPC Fill', 'stampe MPC Fill') : '') : Array.isArray(list) ? ' · ' + pickCountText(list) : '') + '</span></p></div>' +
      '<button class="btn" data-a="bd-pclose">Chiudi</button></div>' + tabs + body + '</div></div>';
  }

  function html() {
    init();
    var plan = planNow(), o = plan.opts, g = plan.geom, busy = !!bd.busy;
    var title = bd.source === 'deck' ? 'Crea PDF · ' + esc(bd.deckName) : 'Coglio Proxy Builder';
    var cards = bd.entries.filter(inc), rows = bd.entries.map(rowHtml).join('');
    var sourceBox = bd.source === 'deck' ? '' :
      '<section class="panel"><label class="lbl">Lista di carte<textarea class="input bd-ta" rows="7" data-c="bd-text" placeholder="1 Sol Ring&#10;1 Command Tower (C21) 263&#10;4 Lightning Bolt" spellcheck="false">' + esc(bd.text) + '</textarea></label>' +
      '<div class="btns"><button class="btn primary" data-a="bd-read"' + (busy ? ' disabled' : '') + '>Leggi la lista</button>' +
      '<label class="btn">Apri un file .txt<input type="file" accept=".txt,.dec,text/plain" hidden data-c="bd-listfile"></label>' +
      '<label class="btn">Aggiungi tue immagini<input type="file" accept="image/*" multiple hidden data-c="bd-addfiles"></label></div>' +
      '<p class="hint">Qui non si salva niente nell’archivio: incolla una lista qualsiasi (anche di altri programmi) e ottieni il PDF.</p></section>';
    var list = '<section class="panel"><div class="bd-head"><h2>Carte <span class="cnt">' + total() + '</span></h2><div class="bd-opts">' +
      chk('nobasic', 'Escludi le terre base', bd.nobasic, 'bd-top') + chk('tokens', 'Aggiungi i token', bd.tokens, 'bd-top') + '</div></div>' +
      (bd.source === 'deck' ? '<div class="btns"><label class="btn small">Aggiungi tue immagini<input type="file" accept="image/*" multiple hidden data-c="bd-addfiles"></label></div>' : '') +
      autoPanel() + mpcPanel() +
      '<div class="bd-list">' + (rows || '<p class="hint">Nessuna carta: incolla una lista e premi «Leggi la lista».</p>') + '</div></section>';
    if (bd.tokens) {
      list += '<section class="panel" id="bd-tok"><div class="bd-head"><h2>Token <span class="cnt">' + tokTotal() + '</span></h2></div>' +
        (bd.tokBusy ? '<p class="hint" role="status">Cerco i token delle carte…</p>' :
          bd.tokList.length ? '<p class="hint">I token collegati alle carte del mazzo, senza doppioni: una copia ciascuno. Cambia la quantità (0 = non stamparlo) o scegli un’altra stampa.</p><div class="bd-list">' + bd.tokList.map(rowHtml).join('') + '</div>' :
          '<p class="hint">' + (available() ? (cards.length ? 'Le carte di questo elenco non hanno token collegati.' : 'Aggiungi delle carte: qui compariranno i loro token.') : 'Serve internet per cercare i token.') + '</p>') + '</section>';
    }

    var page = '<section class="panel"><h2>Foglio e carte</h2><div class="bd-grid">' +
      '<label class="lbl">Unità di misura<select class="select" data-c="bd-unit"><option value="mm"' + (bd.unit === 'mm' ? ' selected' : '') + '>Millimetri (mm)</option><option value="px"' + (bd.unit === 'px' ? ' selected' : '') + '>Pixel (px, a 300 dpi)</option></select><span class="sub2">vale per tutte le misure qui sotto; 1 mm = 11,8 px</span></label>' +
      sel('paper', 'Carta', papers()) + sel('orientation', 'Orientamento', [['portrait', 'Verticale'], ['landscape', 'Orizzontale']]) +
      (o.paper === 'custom' ? num('pageW', 'Larghezza foglio (mm)') + num('pageH', 'Altezza foglio (mm)') : '') +
      sel('card', 'Misura carta', cardSizes()) + (o.card === 'custom' ? num('cardW', 'Larghezza carta (mm)') + num('cardH', 'Altezza carta (mm)') : '') +
      num('cols', 'Colonne', 'auto', '0 = quante ne entrano') + num('rows', 'Righe', 'auto', '0 = quante ne entrano') +
      num('gapX', 'Spazio orizzontale (mm)') + num('gapY', 'Spazio verticale (mm)') + num('margin', 'Margine minimo (mm)', '', 'per il calcolo automatico') +
      '</div>' + chk('rotateCards', 'Ruota le carte di 90°', o.rotateCards) +
      '<p class="hint">Griglia: <b>' + g.cols + ' × ' + g.rows + '</b> (' + g.perPage + ' per foglio) · carta ' + mmTxt2(o.cardW, o.cardH) + '</p></section>';

    var cut = '<section class="panel"><h2>Taglio</h2><div class="bd-grid">' +
      num('bleed', 'Abbondanza (mm)', '', 'bordo extra attorno alla carta: 1 mm basta per tagliare a mano, le tipografie di solito ne chiedono 3') +
      sel('fill', 'Riempimento abbondanza', [['auto', 'Come il bordo della carta'], ['mirror', 'Estendi l’immagine (specchio)'], ['#000000', 'Nero'], ['#ffffff', 'Bianco']]) +
      sel('corners', 'Angoli delle carte', [['keep', 'Arrotondati (come l’immagine)'], ['crop', 'Quadrati: ingrandisce ~3% e ritaglia'], ['black', 'Arrotondati, riempi di nero'], ['white', 'Arrotondati, riempi di bianco']]) +
      sel('guides', 'Guide di taglio', [['crop', 'Segni agli angoli'], ['lines', 'Linee tra le carte'], ['none', 'Nessuna']]) +
      (o.guides !== 'none' ? num('guideLength', 'Lunghezza segni (mm)') + num('guideWidth', 'Spessore (mm)') +
        '<label class="lbl">Colore guide<input class="input col" type="color" data-c="bd-opt" data-k="guideColor" value="' + esc(o.guideColor) + '"></label>' : '') +
      sel('reg', 'Segni per plotter', [['none', 'Nessuno'], ['silhouette', 'Silhouette (3 angoli)'], ['four', 'Quattro angoli']]) +
      num('uploadBleed', 'Abbondanza già nei tuoi file (mm)', '', '', true) +
      '</div>' + (o.guides !== 'none' ? chk('guideDash', 'Guide tratteggiate', o.guideDash) : '') + chk('header', 'Logo e nome dell’app in cima al foglio (se c’è spazio)', o.header) +
      '</section>';

    var prn = '<section class="panel"><h2>Stampa</h2><div class="bd-grid">' +
      num('offsetX', 'Sposta a destra (mm)', '', 'per correggere la stampante') + num('offsetY', 'Sposta in basso (mm)') +
      sel('duplex', 'Retro delle carte doppie', [['none', 'Come carta a parte'], ['long', 'Fronte-retro, bordo lungo'], ['short', 'Fronte-retro, bordo corto']]) +
      (o.duplex !== 'none' ? num('backOffsetX', 'Retro: sposta a destra (mm)') + num('backOffsetY', 'Retro: sposta in basso (mm)') : '') +
      num('pageRange', 'Pagine da stampare', 'tutte', 'es. 1-3, 5') +
      '</div>' + (o.duplex !== 'none' ? chk('interleave', 'Alterna fronte e retro (stampa fronte-retro automatica)', o.interleave) : '') +
      chk('decklist', 'Aggiungi una pagina con la lista delle carte', o.decklist) +
      '<div class="btns"><button class="btn small" data-a="bd-test">Scarica la pagina di prova</button></div>' +
      '<p class="hint">Stampa sempre al 100% («dimensioni reali»), mai «adatta alla pagina». La pagina di prova ha un righello e una barra da 100 mm per controllarlo.</p>' +
      '<details class="bd-guide"' + (bd.guideOpen ? ' open' : '') + '><summary>Come stampare bene, passo per passo</summary><ol>' +
      '<li><b>Apri il PDF con Adobe Acrobat Reader</b> (gratis, Windows e Mac). Le anteprime di sistema, soprattutto Anteprima su Mac, a volte ridimensionano la pagina senza dirlo.</li>' +
      '<li><b>Aggiorna il driver della stampante</b> dal sito del produttore (cerca modello + «driver»). I driver generici spesso nascondono qualità e tipo di carta; su Mac, in Impostazioni › Stampanti e scanner, sotto «Opzioni e forniture» devono comparire le opzioni del produttore.</li>' +
      '<li>Nella finestra di stampa: <b>formato carta</b> uguale a quello scelto qui (A4 o Letter), <b>dimensioni effettive / 100%</b>, niente «adatta» né «riduci pagine troppo grandi».</li>' +
      '<li><b>Qualità alta</b> e il <b>tipo di carta</b> giusto (opaca o fotografica): cambia quanto inchiostro mette la stampante.</li>' +
      '<li>Stampa prima la <b>pagina di prova</b> e misura la barra da 100 mm. Se le carte escono spostate, correggi con «Sposta a destra / in basso».</li>' +
      '<li>Fronte-retro: prova con un solo foglio e controlla in controluce che fronte e retro combacino; se no, usa «Retro: sposta».</li>' +
      '</ol></details></section>';

    var names = Object.keys(bd.presets).sort();
    var pre = '<section class="panel"><h2>Impostazioni salvate</h2><div class="bd-pre"><input class="input" data-c="bd-pname" placeholder="Nome (es. A4 con taglio a mano)" value="' + esc(bd.presetName) + '"><button class="btn small" data-a="bd-psave">Salva</button></div>' +
      (names.length ? '<div class="bd-names">' + names.map(function (n) { return '<span class="bd-pn"><button class="chip" data-a="bd-pload" data-n="' + esc(n) + '">' + esc(n) + '</button><button class="x" data-a="bd-pdel" data-n="' + esc(n) + '" aria-label="Elimina ' + esc(n) + '">×</button></span>'; }).join('') + '</div>' : '') +
      '<div class="btns"><button class="btn small" data-a="bd-reset">Ripristina le impostazioni iniziali</button></div></section>';

    var warn = plan.warnings.length ? '<div class="bd-warn">' + plan.warnings.map(function (w) { return '<p>' + esc(w) + '</p>'; }).join('') + '</div>' : '';
    var rep = bd.report ? '<div class="bd-report"><b>' + esc(bd.report.msg) + '</b>' + bd.report.items.map(function (i) { return '<p class="' + i.k + '">' + esc(i.t) + '</p>'; }).join('') + '</div>' : '';
    var na = available() ? '' : '<div class="bd-warn"><p>Il builder scarica le immagini da Scryfall e dentro Claude non può farlo: usa l’app per Windows, per Android o la versione web.</p></div>';

    var main = '<section class="panel bd-go"><div><b>' + plural(total() + (bd.tokens ? tokTotal() : 0), 'carta', 'carte') + (bd.tokens && tokTotal() ? ' (di cui ' + plural(tokTotal(), 'token', 'token') + ')' : '') + ' · ' + plural(plan.counts.pages, 'pagina', 'pagine') + '</b><span class="hint"> ' +
      (plan.counts.backs ? 'con ' + plural(plan.counts.backs, 'pagina di retro', 'pagine di retro') + ' · ' : '') + mmTxt2(o.pageW, o.pageH) + '</span></div>' + warn +
      '<div class="btns"><button class="btn primary" data-a="bd-go"' + (busy || !cards.length || !available() ? ' disabled' : '') + '>Genera il PDF</button>' +
      '<button class="btn" data-a="bd-zip"' + (busy || !cards.length || !available() ? ' disabled' : '') + '>Scarica le immagini (.zip)</button></div>' +
      '<p class="hint" id="bd-prog" role="status">' + esc(bd.progress) + '</p>' + rep + '</section>';

    var back = bd.source === 'deck' ? '<button class="back" data-a="open-deck" data-id="' + esc(bd.deckId) + '">← Mazzo</button>' : '';
    return '<header class="vh">' + back + '<h1>' + title + '</h1></header>' + na + sourceBox + list +
      '<div class="bd-cols"><div class="bd-form">' + page + cut + commonBackHtml() + prn + pre + '</div><div class="bd-side"><section class="panel"><h2>Anteprima</h2><div id="bd-pv">' + previewInner(plan) + '</div></section>' + main + '</div></div>' +
      pickerHtml() + '<p class="hint" style="margin-top:18px">Le immagini sono quelle di Scryfall, senza ritocchi (nome dell’artista e copyright restano visibili) e senza filigrana. Stampa solo per uso personale: le carte Magic sono © Wizards of the Coast.</p>';
  }

  /* ---------- eventi (inoltrati da app.js) ---------- */
  function click(a, el) {
    init();
    var e = el.dataset.id ? entryById(el.dataset.id) : null;
    switch (a) {
      case 'bd-read': readList(); break;
      case 'bd-go': generate(); break;
      case 'bd-zip': zipImages(); break;
      case 'bd-test': testPage(); break;
      case 'bd-page': bd.page += parseInt(el.dataset.v, 10) || 0; refreshPreview(); break;
      case 'bd-zoom': zoomed = !zoomed; refreshPreview(); break;
      case 'bd-del': if (e) { bd.entries.splice(bd.entries.indexOf(e), 1); if (bd.picker === e.id) bd.picker = null; H.render(); syncTokens(); } break;
      case 'bd-prints': if (e) openPicker(e); break;
      case 'bd-pick': if (e) pickPrint(e, parseInt(el.dataset.n, 10)); break;
      case 'bd-pclose': closePicker(); break;
      case 'bd-ponly': bd.pickOnly = !bd.pickOnly; paintPicker(); break;
      case 'bd-keep': break;
      case 'bd-auto': autoMpc(); break;
      case 'bd-noauto': clearAllMpc(); break;
      case 'bd-save': saveToDeck(); break;
      case 'bd-ptab': if (e) {
        bd.pickTab = el.dataset.v === 'mpc' ? 'mpc' : el.dataset.v === 'dz' && window.CPADesigner ? 'dz' : 'sf'; H.render();
        if (bd.pickTab === 'mpc' && !bd.mpcS && !bd.mpcBusy) mpcSearch(e);
        if (bd.pickTab === 'dz' && !bd.dzReady) window.CPADesigner.ready().then(function () { bd.dzReady = true; H.render(); }, function () { bd.dzReady = true; H.render(); });
      } break;
      case 'bd-dzpick': if (e) dzPick(e, el.dataset.d); break;
      case 'bd-dzoff': if (e) dzOff(e); break;
      case 'bd-cboff': bd.commonBack = null; H.render(); break;
      case 'bd-mpcgo': if (e) mpcSearch(e); break;
      case 'bd-mpcmore': if (e) mpcMore(e); break;
      case 'bd-mpcpick': if (e) mpcPickIn(e, parseInt(el.dataset.n, 10)); break;
      case 'bd-mpcoff': if (e) mpcToScryfall(e); break;
      case 'bd-psave':
        var nm = (bd.presetName || '').trim();
        if (!nm) { H.toast('Dai un nome alle impostazioni per salvarle.'); break; }
        bd.presets[nm] = { opts: JSON.parse(JSON.stringify(bd.opts)), upBleed: bd.upBleed };
        savePrefs(); H.toast('Impostazioni «' + nm + '» salvate.'); H.render(); break;
      case 'bd-pload':
        var pr = bd.presets[el.dataset.n];
        if (pr) { for (var k in P.DEFAULTS) bd.opts[k] = pr.opts && pr.opts[k] !== undefined ? pr.opts[k] : P.DEFAULTS[k]; bd.upBleed = String(pr.upBleed || '0'); bd.presetName = el.dataset.n; savePrefs(); H.render(); }
        break;
      case 'bd-pdel': delete bd.presets[el.dataset.n]; savePrefs(); H.render(); break;
      case 'bd-reset': bd.opts = JSON.parse(JSON.stringify(P.DEFAULTS)); bd.upBleed = '0'; savePrefs(); H.render(); break;
    }
  }
  function input(c, el) {
    init();
    if (c === 'bd-text') bd.text = el.value;
    else if (c === 'bd-pname') bd.presetName = el.value;
    else if (c === 'bd-pq') { bd.pickQ = el.value; paintPicker(); }
    else if (c === 'bd-opt') { bd.opts[el.dataset.k] = el.type === 'checkbox' ? el.checked : readLen(el.dataset.k, el.value); schedulePreview(); }
    else if (c === 'bd-up') { bd.upBleed = readLen('uploadBleed', el.value); schedulePreview(); }
  }
  function change(c, el) {
    init();
    var e = el.dataset.id ? entryById(el.dataset.id) : null;
    switch (c) {
      case 'bd-opt': bd.opts[el.dataset.k] = el.type === 'checkbox' ? el.checked : readLen(el.dataset.k, el.value); savePrefs(); H.render(); break;
      case 'bd-up': bd.upBleed = readLen('uploadBleed', el.value); savePrefs(); H.render(); break;
      case 'bd-cbfile': if (el.files && el.files[0]) commonFile(el.files[0]); break;
      case 'bd-cbdz': if (el.value) commonDesign(el.value); break;
      case 'bd-unit': bd.unit = el.value === 'px' ? 'px' : 'mm'; savePrefs(); H.render(); break;
      case 'bd-mpcq': bd.mpcDpi = DPIS.indexOf(parseInt(el.value, 10)) >= 0 ? parseInt(el.value, 10) : 600; savePrefs(); H.render(); break;
      case 'bd-amin': bd.autoMin = AUTO_MIN.indexOf(parseInt(el.value, 10)) >= 0 ? parseInt(el.value, 10) : 600; savePrefs(); break;
      case 'bd-aoff': bd.autoOff = !!el.checked; savePrefs(); H.render(); break;
      case 'bd-top': bd[el.dataset.k] = el.checked; savePrefs(); H.render(); if (el.dataset.k === 'tokens' || el.dataset.k === 'nobasic') { bd.tokSig = null; syncTokens(); } break;
      case 'bd-qty': if (e) { var q = parseInt(el.value, 10); e.qty = isFinite(q) && q > 0 ? Math.min(q, 99) : 0; H.render(); if (!e.token) { bd.tokSig = null; syncTokens(); } } break;
      case 'bd-file': if (e && el.files && el.files[0]) ownFile(e, el.files[0], el.dataset.side); break;
      case 'bd-addfiles': addOwn(el.files); break;
      case 'bd-listfile':
        if (el.files && el.files[0]) { var r = new FileReader(); r.onload = function () { bd.text = String(r.result || ''); H.render(); readList(); }; r.readAsText(el.files[0]); }
        break;
    }
  }

  window.CPABuilder = { open: open, html: html, after: after, escape: function () { if (bd && bd.picker != null) { closePicker(); return true; } return false; }, click: click, input: input, change: change, state: function () { init(); return bd; } };
})();
