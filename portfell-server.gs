/**
 * PORTFELL — andmeserver äpi jaoks (Apps Script web-app) ja Google Sheeti loogika ühes failis.
 *
 * Paigaldus (uus fail):
 *   1. Tee tühi Google Sheet → Extensions → Apps Script → kleebi kogu see fail.
 *   2. Pane allpool PF_PIN (muidu saab äpist ainult vaadata, tehinguid lisada ei saa).
 *   3. Käivita PF_seadista (ülevalt rippmenüüst) ja luba ligipääs.
 *   4. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone. Kopeeri link äppi (Seaded).
 *   Koodi muutes: Manage deployments → pliiats → New version (mitte New deployment, muidu muutub link).
 *
 * Lugemine on avatud kõigile, kellel on link (nagu vanas vaates). Tehingu lisamine nõuab PIN-i.
 */

var PF_PIN = '';            // ← pane siia oma PIN (vähemalt 4 märki)
var PF_GH_VOTI = '';        // ← GitHub Actionsi salajane võti (sama mis GitHubi secret PF_GH_VOTI), vähemalt 16 märki
var PF_PIN_KATSEID = 5;     // pärast nii mitut vale PIN-i on lisamine 15 minutiks lukus
var PF_VARSKENDUS_VAHE = 120;   // sekundit: äpi "Värskenda" ei küsi Yahoolt hindu tihemini
var PF_FG_GITHUB = 'https://raw.githubusercontent.com/raimoliiza-bot/stonks/main/data/fg.json';   // Fear & Greed koopia (GitHub Actions)

function doGet(e) {
  var p = (e && e.parameter) || {};
  var cb = p.cb || p.callback;
  if (cb) {                                                     // JSONP – varutee, kui fetch ei õnnestu
    if (!/^[A-Za-z0-9_]{1,40}$/.test(cb)) {
      return ContentService.createTextOutput('// vigane callback').setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
    return ContentService.createTextOutput(cb + '(' + JSON.stringify(PF_api(p.a || 'andmed', p.q || '{}')) + ')')
                         .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  if (p.a) {                                                    // JSON – allalaetud HTML-faili põhitee (fetch, ilma küpsisteta)
    return ContentService.createTextOutput(JSON.stringify(PF_api(p.a, p.q || '{}'))).setMimeType(ContentService.MimeType.JSON);
  }
  try {                                                         // kui projektis on ka HTML-fail "live", näidatakse lehte otse
    return HtmlService.createHtmlOutputFromFile('live')
                      .setTitle('Portfell')
                      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (err) {
    return ContentService.createTextOutput('Portfelli andmeserver töötab. Kleebi see link äpis vahekaardile Seaded.');
  }
}

/** Ainus sisenemispunkt. Tagastab alati objekti; vea korral {viga: '...'}. */
function PF_api(tegevus, q) {
  try {
    if (typeof q === 'string') q = JSON.parse(q || '{}');
    q = q || {};
    if ({ andmed: 1, statistika: 1, liikumine: 1, kuld: 1, posAjalugu: 1 }[tegevus]) {   // vastus vahemälust (kuni 5 min või järgmise muudatuseni)
      var vk = tegevus === 'posAjalugu' ? (q.p || '') + '|' + (q.t || '') : q.p;
      var vm = PF_vmLoe_(tegevus, vk); if (vm) return vm;
      var vr = tegevus === 'andmed' ? PF_andmed_(q.p) : tegevus === 'statistika' ? PF_statistika_(q.p) :
               tegevus === 'liikumine' ? PF_liikumine_(q.p) : tegevus === 'kuld' ? PF_kuldAndmed_(q.p) : PF_posAjalugu_(q.p, q.t);
      if (vr && !vr.viga) PF_vmPane_(tegevus, vk, vr);
      return vr;
    }
    if (!{ ghTickerid: 1, liikumine: 1, kuld: 1, posAjalugu: 1, teavitusProov: 1 }[tegevus]) PF_vmTyhjenda_();
    if (tegevus === 'ghTickerid') { PF_ghVoti_(q.v); return PF_ghTickerid_(); }
    if (tegevus === 'varskenda') {
      var hh0 = PF_loeHinnad_(), viimane = PF_viimaneUuendus_(hh0), uusTicker = false;
      try {                                                      // uus ticker (nt uus portfell) → hinnad kohe, mitte alles järgmisel ringil
        var pf0 = PF_portfellid_();
        for (var i0 = 0; i0 < pf0.length && !uusTicker; i0++) {
          var s0 = PF_arvuta_(PF_loeTehingud_(pf0[i0]));
          for (var t0 in s0.pos) if (s0.pos[t0].kogus > 0 && !(hh0[t0] && hh0[t0].hind > 0)) { uusTicker = true; break; }
        }
      } catch (e0) { }
      if (uusTicker || !viimane || (Date.now() - viimane.getTime()) / 1000 > PF_VARSKENDUS_VAHE) PF_varskendaHinnad(true);
      return PF_andmed_(q.p);
    }
    if (tegevus === 'vara') {
      PF_kontrolliPin_(q.pin);
      PF_salvestaVara_(q);
      var dv = PF_andmed_(q.p);
      dv.teade = 'Salvestatud';
      return dv;
    }
    if (tegevus === 'varaKustuta') {
      PF_kontrolliPin_(q.pin);
      PF_kustutaVara_(q.vara, q.p);
      var dk = PF_andmed_(q.p);
      dk.teade = 'Kustutatud';
      return dk;
    }
    if (tegevus === 'sihid') {
      PF_kontrolliPin_(q.pin);
      PF_salvestaSihid_(q.p, q.sihid);
      var ds = PF_andmed_(q.p);
      ds.teade = 'Sihid salvestatud';
      return ds;
    }
    if (tegevus === 'kullasiht') {
      PF_kontrolliPin_(q.pin);
      PF_salvestaKullaSiht_(q.p, q.siht, q.yhik);
      var dks = PF_andmed_(q.p);
      dks.teade = 'Kulla siht salvestatud';
      return dks;
    }
    if (tegevus === 'ostuaeg') {
      PF_kontrolliPin_(q.pin);
      var mo = PF_salvestaOstuaeg_(q.p, q.t, q.d);
      var dd2 = PF_andmed_(q.p);
      dd2.teade = 'Ostuaeg salvestatud (' + mo + ' rida)';
      return dd2;
    }
    if (tegevus === 'liikumine') return PF_liikumine_(q.p);
    if (tegevus === 'kuld') return PF_kuldAndmed_(q.p);
    if (tegevus === 'posAjalugu') return PF_posAjalugu_(q.p, q.t);
    if (tegevus === 'grupp') {
      PF_kontrolliPin_(q.pin);
      var gg = PF_salvestaGrupp_(q.t, q.g);
      var dg = PF_andmed_(q.p);
      dg.teade = gg ? 'Grupp: ' + gg : 'Vaikimisi grupp';
      return dg;
    }
    if (tegevus === 'teavitus') {
      PF_kontrolliPin_(q.pin);
      PF_salvestaTeavitus_(q);
      var dt = PF_andmed_(q.p);
      dt.teade = 'Teavituse seaded salvestatud';
      return dt;
    }
    if (tegevus === 'teavitusProov') {
      PF_kontrolliPin_(q.pin);
      return { teade: PF_proovikiri() };
    }
    if (tegevus === 'konto') {
      PF_kontrolliPin_(q.pin);
      var uus = PF_lisaKonto_(q.nimi);
      var dn = PF_andmed_(uus);
      dn.teade = 'Konto ' + uus + ' lisatud';
      return dn;
    }
    if (tegevus === 'tehing') {
      PF_kontrolliPin_(q.pin);
      var tt = PF_puhastaTehing_(q.t);
      tt.portfell = PF_konto_(tt.portfell);
      var teade = PF_lisaTehing(tt);
      var d = PF_andmed_(tt.portfell);
      d.teade = teade;
      return d;
    }
    throw new Error('Tundmatu tegevus');
  } catch (err) {
    return { viga: String((err && err.message) || err) };
  }
}

function PF_kontrolliPin_(pin) {
  if (!PF_PIN || String(PF_PIN).length < 4) throw new Error('PIN on määramata – lisa see faili liveapi.gs algusesse');
  var cache = CacheService.getScriptCache(), vigu = Number(cache.get('PF_pin_vead') || 0);
  if (vigu >= PF_PIN_KATSEID) throw new Error('Liiga palju valesid PIN-e. Proovi 15 minuti pärast uuesti.');
  if (String(pin || '') !== String(PF_PIN)) {
    cache.put('PF_pin_vead', String(vigu + 1), 900);
    throw new Error('Vale PIN');
  }
  cache.remove('PF_pin_vead');
}

var PF_VARA_PAIS = ['Portfell', 'Vara', 'Väärtus €', 'Kogus', 'Ostuhind € (ühiku kohta)', 'Ticker'];

function PF_varaLeht_() {
  var sh = PF_leht_(PF_CFG.lehed.seaded);
  sh.getRange(1, 1, 1, PF_VARA_PAIS.length).setValues([PF_VARA_PAIS]).setFontWeight('bold');
  var viimane = sh.getLastRow();
  return { sh: sh, read: viimane >= 2 ? sh.getRange(2, 1, viimane - 1, PF_VARA_PAIS.length).getValues() : [] };
}

/**
 * Muu vara lehel Seaded: muudab olemasolevat rida või lisab uue. Kaks liiki:
 *   summa   – v: väärtus eurodes (pension, korter jms), uuendatakse käsitsi
 *   kogus   – kogus + ost (ostuhind eurodes ühiku kohta) + ticker (vaikimisi GC=F ehk kuld untsides);
 *             väärtus arvutatakse turuhinnast
 */
function PF_salvestaVara_(q) {
  var portfell = PF_konto_(q.p);
  var vara = String(q.vara || '').replace(/^[=+\-@\s]+/, '').trim().slice(0, 30);
  if (!vara) throw new Error('Vara nimi puudub');
  var rida, kogus = PF_num_(q.kogus);
  if (kogus > 0) {
    var ost = PF_num_(q.ost), ticker = String(q.ticker || 'GC=F').trim().toUpperCase();
    if (!(ost >= 0)) throw new Error('Sisesta ostuhind eurodes ühiku kohta');
    if (!/^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/.test(ticker)) throw new Error('Vigane ticker');
    var h = PF_loeHinnad_()[ticker];
    if (!h || !(h.hind > 0)) throw new Error('Tickeril ' + ticker + ' pole lehel Hinnad hinda');
    rida = [portfell, vara, '', kogus, ost, ticker];
  } else {
    var vaartus = PF_num_(q.v);
    if (!(vaartus >= 0)) throw new Error('Sisesta väärtus eurodes');
    rida = [portfell, vara, vaartus, '', '', ''];
  }
  var L = PF_varaLeht_();
  for (var i = 0; i < L.read.length; i++) {
    if (String(L.read[i][0]).trim() === portfell && String(L.read[i][1]).trim().toLowerCase() === vara.toLowerCase()) {
      rida[1] = String(L.read[i][1]).trim();
      L.sh.getRange(i + 2, 1, 1, rida.length).setValues([rida]);
      return;
    }
  }
  L.sh.appendRow(rida);
}

function PF_kustutaVara_(vara, konto) {
  var portfell = PF_konto_(konto), L = PF_varaLeht_(), alles = [], leitud = false;
  vara = String(vara || '').trim().toLowerCase();
  for (var i = 0; i < L.read.length; i++) {
    if (!leitud && String(L.read[i][0]).trim() === portfell && String(L.read[i][1]).trim().toLowerCase() === vara) { leitud = true; continue; }
    alles.push(L.read[i]);
  }
  if (!leitud) throw new Error('Sellist vara ei leitud');
  L.sh.getRange(2, 1, L.read.length, PF_VARA_PAIS.length).clearContent();
  if (alles.length) L.sh.getRange(2, 1, alles.length, PF_VARA_PAIS.length).setValues(alles);
}

/** Uus konto samas failis. Nimi jääb meelde ka siis, kui kontol pole veel ühtegi tehingut. */
function PF_lisaKonto_(nimi) {
  nimi = String(nimi || '').trim();
  if (!/^[A-Za-zÀ-ž0-9][A-Za-zÀ-ž0-9 \-]{0,19}$/.test(nimi)) throw new Error('Konto nimi võib sisaldada tähti, numbreid, tühikut ja sidekriipsu (kuni 20 märki)');
  if (nimi.toLowerCase() === 'koos') throw new Error('Nimi „Koos“ on koondvaate jaoks kinni');
  var pf = PF_portfellid_();
  for (var i = 0; i < pf.length; i++) if (pf[i].toLowerCase() === nimi.toLowerCase()) throw new Error('Selline konto on juba olemas');
  var prop = PropertiesService.getScriptProperties(), k = [];
  try { k = JSON.parse(prop.getProperty('PF_KONTOD') || '[]'); } catch (e) {}
  if (!PF_loeTehingud_().length && pf.length === 1) k.push(pf[0]);   // tühja faili vaikimisi konto jääb esimeseks
  k.push(nimi);
  prop.setProperty('PF_KONTOD', JSON.stringify(k));
  return nimi;
}

/** Mitme konto seis kokku: sama ticker liidetakse üheks reaks (kogus ja soetus summana, ostuhind kaalutud keskmine). */
function PF_seisKoos_(nimed, hinnad, osad) {
  if (nimed.length === 1) { var yks = PF_seis_(nimed[0], hinnad); osad[nimed[0]] = yks; return yks; }
  var kokku = { read: [], raha: 0, aktsiad: 0, kokku: 0, netoSisse: 0, realiseeritud: 0, dividendid: 0, tasud: 0, tana: 0, puudu: [] }, rida = {};
  for (var i = 0; i < nimed.length; i++) {
    var s = PF_seis_(nimed[i], hinnad); osad[nimed[i]] = s;
    kokku.raha += s.raha; kokku.aktsiad += s.aktsiad; kokku.kokku += s.kokku; kokku.netoSisse += s.netoSisse;
    kokku.realiseeritud += s.realiseeritud; kokku.dividendid += s.dividendid; kokku.tasud += s.tasud; kokku.tana += s.tana;
    for (var p = 0; p < s.puudu.length; p++) if (kokku.puudu.indexOf(s.puudu[p]) < 0) kokku.puudu.push(s.puudu[p]);
    for (var j = 0; j < s.read.length; j++) {
      var r = s.read[j], m = rida[r.ticker];
      if (!m) {
        m = rida[r.ticker] = { ticker: r.ticker, kuva: r.kuva, nimi: r.nimi, valuuta: r.valuuta, kogus: 0, kuluOma: 0, soetus: 0, hind: r.hind,
                               vaartus: r.vaartus === null ? null : 0, kasum: null, kasumPr: null, tana: null, tanaPr: r.tanaPr,
                               nadalPr: r.nadalPr, aastaPr: r.aastaPr, osad: [] };
        kokku.read.push(m);
      }
      m.kogus += r.kogus; m.kuluOma += r.ostuhind * r.kogus; m.soetus += r.soetus;
      if (r.vaartus !== null && m.vaartus !== null) m.vaartus += r.vaartus;
      if (r.tana !== null) m.tana = (m.tana || 0) + r.tana;
      m.osad.push({ n: nimed[i], kogus: r.kogus });
    }
  }
  for (var k = 0; k < kokku.read.length; k++) {
    var x = kokku.read[k];
    x.ostuhind = x.kogus > 0 ? x.kuluOma / x.kogus : 0;
    if (x.vaartus !== null) { x.kasum = x.vaartus - x.soetus; x.kasumPr = x.soetus > 0 ? x.kasum / x.soetus : null; }
  }
  kokku.read.sort(function (a, b) { return (b.vaartus || 0) - (a.vaartus || 0); });
  return kokku;
}

/** Lubab läbi ainult oodatud väljad ja ei lase lahtrisse valemit kirjutada. */
function PF_puhastaTehing_(t) {
  if (!t) throw new Error('Tehing puudub');
  var ticker = String(t.ticker || '').trim().toUpperCase();
  if (ticker && !/^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/.test(ticker)) throw new Error('Vigane ticker: ' + ticker);
  var kuupaev = String(t.kuupaev || '');
  if (kuupaev && !/^\d{4}-\d{2}-\d{2}$/.test(kuupaev)) throw new Error('Vigane kuupäev');
  if (kuupaev && new Date(kuupaev).getTime() > Date.now() + 86400000) throw new Error('Kuupäev on tulevikus');
  if (t.tyyp === 'Korrektsioon' && !(Math.abs(PF_num_(t.summa)) >= 0.01)) throw new Error('Korrektsiooni summa puudub');
  var valuuta = String(t.valuuta || '').trim().toUpperCase();
  if (valuuta && !/^[A-Z]{3}$/.test(valuuta)) throw new Error('Vigane valuuta');
  return {
    portfell: String(t.portfell || ''), tyyp: String(t.tyyp || ''), ticker: ticker,
    kogus: PF_num_(t.kogus), hind: PF_num_(t.hind), tasu: PF_num_(t.tasu) || 0, summa: PF_num_(t.summa),
    valuuta: valuuta, kurss: PF_num_(t.kurss), kuupaev: kuupaev,
    markus: String(t.markus || '').replace(/^[=+\-@\s]+/, '').slice(0, 100)
  };
}

function PF_viimaneUuendus_(hinnad) {
  var m = null;
  for (var i = 0; i < hinnad._jarjekord.length; i++) {
    var u = hinnad[hinnad._jarjekord[i]].uuendatud;
    if (u instanceof Date && (!m || u > m)) m = u;
  }
  return m;
}

/** Kõik, mida vaade ühe portfelli kohta vajab. */
function PF_andmed_(soov) {
  // soov = konto nimi või '*' (kõik kontod koos, ainult vaatamiseks). Tühi konto on lubatud,
  // et esimese tehingu saaks lisada äpist.
  var portfellid = PF_portfellid_(), paris = portfellid.filter(function (n) { return !PF_onDemo_(n); }), koos = soov === '*' && paris.length > 1, nimi = 'Koos';
  if (!koos) { nimi = portfellid[0]; for (var pi = 0; pi < portfellid.length; pi++) if (portfellid[pi].toLowerCase() === String(soov || '').trim().toLowerCase()) nimi = portfellid[pi]; }
  var nimed = koos ? paris : [nimi], osaSeis = {};
  var omanik = function (x) { x = String(x).trim(); return nimed.indexOf(x) >= 0 ? x : null; };

  var hinnad = PF_loeHinnad_(), s = PF_seisKoos_(nimed, hinnad, osaSeis), r2 = function (x) { return PF_umarda_(x, 2); };
  var n = function (x, k) { return (typeof x === 'number' && isFinite(x)) ? PF_umarda_(x, k) : null; };
  var onFx = function (t) { return /=X$/.test(t); };

  // positsioonid
  var pos = [], peetud = {}, vanu = [], allikad = {};
  for (var j = 0; j < s.read.length; j++) {
    var r = s.read[j], h = hinnad[r.ticker] || {};
    peetud[r.ticker] = true;
    var ok = /^OK/.test(String(h.staatus || '')), all = (String(h.staatus || '').match(/^OK \((\w+)\)/) || [])[1] || (ok ? 'Yahoo' : '');
    if (!ok) vanu.push(r.kuva);
    allikad[all || 'puudub'] = (allikad[all || 'puudub'] || 0) + 1;
    pos.push({ t: r.ticker, kuva: r.kuva, nimi: r.nimi, val: r.valuuta, kogus: r.kogus, ost: n(r.ostuhind, 4),
               hind: n(r.hind, 4), v: n(r.vaartus, 2), soetus: n(r.soetus, 2), kasum: n(r.kasum, 2), kasumPr: n(r.kasumPr, 4),
               tana: n(r.tana, 2), tanaPr: n(r.tanaPr, 4), nadalPr: n(r.nadalPr, 4), aastaPr: n(r.aastaPr, 4),
               osakaal: s.kokku > 0 && r.vaartus !== null ? n(r.vaartus / s.kokku, 4) : null,
               max52: n(h.max52, 4), min52: n(h.min52, 4), ok: ok, allikas: all, osad: koos ? r.osad : undefined, g: PF_grupp_(r.ticker, h) });
  }

  // ajalugu + tänane seis reaalajas
  var ah = PF_leht_(PF_CFG.lehed.ajalugu), viimane = ah.getLastRow(), ajalugu = [];
  var read = viimane >= 2 ? ah.getRange(2, 1, viimane - 1, PF_AJALUGU_PAIS.length).getValues() : [];
  var tana = PF_paev_(new Date());
  var osak = 100, loeB = function (rida) { var bb = []; for (var bk = 0; bk < PF_CFG.vordlus.length; bk++) bb.push(n(PF_num_(rida[PF_AJALUGU_ALUS + bk]) || NaN, 2)); return bb; };
  if (!koos) {
    for (var a = 0; a < read.length; a++) {
      if (String(read[a][1]).trim() !== nimi || !(read[a][0] instanceof Date)) continue;
      var paev = PF_paev_(read[a][0]);
      if (paev >= tana) continue;                               // tänane punkt arvutatakse värskelt
      var mm = PF_num_(read[a][PF_AJALUGU_MUU]);
      ajalugu.push({ d: paev, v: r2(PF_num_(read[a][2])), s: r2(PF_num_(read[a][3])), h: PF_umarda_(PF_num_(read[a][6]), 4), b: loeB(read[a]), m: isFinite(mm) ? r2(mm) : null });
    }
    var eel = ajalugu.length ? ajalugu[ajalugu.length - 1] : null;
    if (eel) osak = eel.h * (1 + PF_dietz_(s.kokku, eel.v, s.netoSisse - eel.s));
  } else {
    // Koondajalugu: iga kuupäeva kohta kontode viimane teadaolev seis kokku. Osaku hind arvutatakse uuesti;
    // konto lisandumine loetakse rahavooks kogu selle väärtuses, et varasem kasum ei näiks ühe päeva tootlusena.
    var perKp = {}, kpd = [], viim = {}, hK = 100, eelV = null;
    for (var ka = 0; ka < read.length; ka++) {
      var om = omanik(read[ka][1]);
      if (!om || !(read[ka][0] instanceof Date)) continue;
      var kp = PF_paev_(read[ka][0]);
      if (kp >= tana) continue;
      if (!perKp[kp]) { perKp[kp] = {}; kpd.push(kp); }
      var km = PF_num_(read[ka][PF_AJALUGU_MUU]);
      perKp[kp][om] = { v: PF_num_(read[ka][2]) || 0, s: PF_num_(read[ka][3]) || 0, b: loeB(read[ka]), m: isFinite(km) ? km : null };
    }
    kpd.sort();
    for (var kd = 0; kd < kpd.length; kd++) {
      var paevas = perKp[kpd[kd]], voog = 0, bK = null, vK = 0, sK = 0, mK = 0, mTeada = true;
      for (var on in paevas) { voog += viim[on] ? paevas[on].s - viim[on].s : paevas[on].v; viim[on] = paevas[on]; bK = bK || paevas[on].b; }
      for (var vn in viim) { vK += viim[vn].v; sK += viim[vn].s; if (viim[vn].m === null) mTeada = false; else mK += viim[vn].m; }
      if (eelV !== null) hK = hK * (1 + PF_dietz_(vK, eelV, voog));
      ajalugu.push({ d: kpd[kd], v: r2(vK), s: r2(sK), h: PF_umarda_(hK, 4), b: bK, m: mTeada ? r2(mK) : null });
      eelV = vK;
    }
    var voogN = 0;
    for (var ni = 0; ni < nimed.length; ni++) { var cs = osaSeis[nimed[ni]]; voogN += viim[nimed[ni]] ? cs.netoSisse - viim[nimed[ni]].s : cs.kokku; }
    osak = eelV !== null ? hK * (1 + PF_dietz_(s.kokku, eelV, voogN)) : 100;
  }
  var bNyyd = [], vordlus = [];
  for (var bn = 0; bn < PF_CFG.vordlus.length; bn++) {
    var bh = hinnad[PF_CFG.vordlus[bn]] || {};
    bNyyd.push(n(bh.hind > 0 ? bh.hind : NaN, 2));
    vordlus.push({ t: PF_CFG.vordlus[bn], kuva: bh.kuva || PF_kuvanimi_(PF_CFG.vordlus[bn]),
                   tanaPr: bh.hind > 0 && bh.eelmine > 0 ? n(bh.hind / bh.eelmine - 1, 4) : null });
  }
  if (!s.puudu.length) ajalugu.push({ d: tana, v: r2(s.kokku), s: r2(s.netoSisse), h: PF_umarda_(osak, 4), b: bNyyd });
  var paev = [], pv = PF_CFG.paevaVordlus || PF_CFG.vordlus;
  for (var pk = 0; pk < pv.length; pk++) {
    var ph = hinnad[pv[pk]] || {};
    if (ph.hind > 0 && ph.eelmine > 0) paev.push({ t: pv[pk], kuva: ph.kuva || PF_kuvanimi_(pv[pk]), tanaPr: n(ph.hind / ph.eelmine - 1, 4) });
  }
  var aastaAlgus = null, sellAasta = tana.slice(0, 4);
  for (var b = 0; b < ajalugu.length; b++) if (ajalugu[b].d.slice(0, 4) < sellAasta) aastaAlgus = ajalugu[b];
  // Selle aasta netosissemaksed otse Tehingud lehelt (nagu Statistika vahelehel), mitte Ajalugu lehe s-i vahest:
  // Ajalugu vanad s väärtused võivad olla teise arvestuse järgi (nt 13.12.2026 import pangaväljavõtetest).
  var sisseAastal = 0;
  try {
    var kontod = {}; nimed.forEach(function (x) { kontod[x] = true; });
    PF_loeTehingud_().forEach(function (t) {
      if (!kontod[t.portfell] || !(t.kuupaev instanceof Date) || PF_paev_(t.kuupaev).slice(0, 4) !== sellAasta) return;
      if (t.tyyp === 'Sissemakse' || t.tyyp === 'Ettevõte') sisseAastal += t.summa;
      else if (t.tyyp === 'Väljamakse') sisseAastal -= t.summa;
    });
  } catch (sae) { sisseAastal = aastaAlgus ? s.netoSisse - aastaAlgus.s : 0; }
  var aastaKasum = aastaAlgus ? s.kokku - aastaAlgus.v - sisseAastal : null;

  // päeva jälg lehelt "Päev" + praegune hetk
  var joon = [], psh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Päev');
  var minut = function (dt) { var hm = Utilities.formatDate(dt, PF_CFG.ajavoond, 'HH:mm').split(':'); return (+hm[0]) * 60 + (+hm[1]); };
  if (psh && psh.getLastRow() >= 2) {
    var pread = psh.getRange(2, 1, psh.getLastRow() - 1, 3 + pv.length).getValues(), grupp = {}, mj = [];
    for (var pj = 0; pj < pread.length; pj++) {
      var pr = pread[pj], po = omanik(pr[1]);
      if (!(pr[0] instanceof Date) || PF_paev_(pr[0]) !== tana || !po) continue;
      var pb = []; for (var pc = 0; pc < pv.length; pc++) pb.push(n(PF_num_(pr[3 + pc]), 5));
      // koondvaates kaalutakse kontode päevamuutus nende aktsiate eilse väärtusega
      var kaal = koos ? Math.max(osaSeis[po].aktsiad - osaSeis[po].tana, 0) : 1, pm = minut(pr[0]), pp = PF_num_(pr[2]);
      if (!isFinite(pp) || !(kaal > 0)) continue;
      if (!grupp[pm]) { grupp[pm] = { wp: 0, w: 0, b: pb }; mj.push(pm); }
      grupp[pm].wp += pp * kaal; grupp[pm].w += kaal;
    }
    mj.sort(function (x, y) { return x - y; });
    for (var gi = 0; gi < mj.length; gi++) joon.push({ m: mj[gi], p: n(grupp[mj[gi]].wp / grupp[mj[gi]].w, 5), b: grupp[mj[gi]].b });
  }
  var eilneV = s.aktsiad - s.tana;
  if (!s.puudu.length && eilneV > 0) {
    var nb = []; for (var nk = 0; nk < pv.length; nk++) { var nh = hinnad[pv[nk]] || {}; nb.push(nh.hind > 0 && nh.eelmine > 0 ? n(nh.hind / nh.eelmine - 1, 5) : null); }
    var nm = minut(new Date());
    if (!joon.length || joon[joon.length - 1].m < nm) joon.push({ m: nm, p: n(s.tana / eilneV, 5), b: nb });
  }

  // turg, jälgimisnimekiri, vormi tickerid
  var turg = [], jalgin = [], tickerid = [];
  for (var c = 0; c < hinnad._jarjekord.length; c++) {
    var t = hinnad._jarjekord[c], x = hinnad[t];
    if (onFx(t)) continue;
    if (x.valuuta) tickerid.push({ t: t, kuva: x.kuva, val: x.valuuta, hind: n(x.hind, 4) });
    if (!(x.hind > 0)) continue;
    var rida = { t: t, kuva: x.kuva, nimi: x.nimi, val: x.valuuta, hind: n(x.hind, 4),
                 tanaPr: x.eelmine > 0 ? n(x.hind / x.eelmine - 1, 4) : null,
                 nadalPr: x.nadal > 0 ? n(x.hind / x.nadal - 1, 4) : null,
                 aastaPr: x.algus > 0 ? n(x.hind / x.algus - 1, 4) : null,
                 tipust: x.max52 > 0 ? n(Math.min(0, x.hind / x.max52 - 1), 4) : null };
    if (PF_CFG.turg.indexOf(t) >= 0) turg.push(rida);
    else if (!peetud[t]) jalgin.push(rida);
  }

  turg.sort(function (x, y) { return PF_CFG.turg.indexOf(x.t) - PF_CFG.turg.indexOf(y.t); });

  // kursid
  var kursid = {};
  for (var d = 0; d < hinnad._jarjekord.length; d++) {
    var m = hinnad._jarjekord[d].match(/^EUR([A-Z]{3})=X$/);
    if (m && hinnad[hinnad._jarjekord[d]].hind > 0) kursid[m[1]] = PF_umarda_(1 / hinnad[hinnad._jarjekord[d]].hind, 6);
  }

  // muud varad (kuld untsides turuhinnaga, pension jne)
  var mv = PF_muudVarad_(nimed, hinnad, koos), varad = mv.read, varadKokku = mv.kokku;
  for (var vi = 0; vi < varad.length; vi++) delete varad[vi].omanik;
  if (ajalugu.length) ajalugu[ajalugu.length - 1].m = ajalugu[ajalugu.length - 1].d === tana ? r2(varadKokku) : ajalugu[ajalugu.length - 1].m;

  // viimased tehingud (ilma algseisuta)
  var tehingud = [], tr = PF_tehRead_().length + 1;
  var tread = PF_tehRead_();
  for (var g = tread.length - 1; g >= 0 && tehingud.length < 12; g--) {
    var q = tread[g];
    var qo = omanik(q[1]);
    if (!qo || !q[2] || String(q[10]).indexOf('algseis') === 0) continue;
    var tk = String(q[3]).trim();
    tehingud.push({ d: q[0] instanceof Date ? PF_paev_(q[0]) : '', tyyp: String(q[2]), t: tk,
                    kuva: tk ? ((hinnad[tk] || {}).kuva || PF_kuvanimi_(tk)) : '',
                    kogus: n(PF_num_(q[4]), 6), hind: n(PF_num_(q[5]), 4), val: String(q[6]), summa: n(PF_num_(q[9]), 2),
                    markus: String(q[10] || ''), omanik: koos ? qo : undefined });
  }

  // häirekell, kalender, võrdlus, sihid
  var hairekell = null, kalender = null, vordlusAlt = null, sihid = null;
  try { hairekell = PF_hairekellSeis_(hinnad); } catch (he) { hairekell = null; }
  try {
    var kal = PF_loeKalender_(), syn = [], tanaMs = Date.parse(tana), divAastas = 0, divRead = [];
    var lisaS = function (t, kuva, tyyp, d, oma, hinn) { var ms2 = Date.parse(d); if (ms2 >= tanaMs - 86400000 && ms2 <= tanaMs + 60 * 86400000) syn.push({ t: t, kuva: kuva, tyyp: tyyp, d: d, oma: oma, h: hinn ? true : undefined }); };
    for (var kp2 = 0; kp2 < pos.length; kp2++) {
      var pk = pos[kp2], kk2 = kal[pk.t]; if (!kk2) continue;
      if (kk2.tul) lisaS(pk.t, pk.kuva, 'tulemused', kk2.tul, true);
      if (kk2.exd) lisaS(pk.t, pk.kuva, 'ex-dividend', kk2.exd, true, /hinnanguline/.test(kk2.markus || ''));
      if (kk2.divd && kk2.divd !== kk2.exd) lisaS(pk.t, pk.kuva, 'dividendi maksmine', kk2.divd, true);
      if (kk2.divA > 0) {
        var kv2 = 1; try { kv2 = PF_kurss_(kk2.val || pk.val, hinnad); } catch (fxe) { kv2 = null; }
        if (kv2) { var de = pk.kogus * kk2.divA * kv2; divAastas += de; divRead.push({ t: pk.t, kuva: pk.kuva, eur: n(de, 2), tootlus: n(kk2.divT, 4) }); }
      }
    }
    for (var kj = 0; kj < jalgin.length; kj++) { var jk = kal[jalgin[kj].t]; if (jk && jk.tul) lisaS(jalgin[kj].t, jalgin[kj].kuva, 'tulemused', jk.tul, false); }
    syn.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    divRead.sort(function (a, b) { return b.eur - a.eur; });
    var aastaD = 0, sellA = tana.slice(0, 4);
    for (var dr = 0; dr < tread.length; dr++) { var qd = tread[dr]; if (omanik(qd[1]) && String(qd[2]) === 'Dividend' && qd[0] instanceof Date && PF_paev_(qd[0]).slice(0, 4) === sellA) aastaD += PF_num_(qd[9]) || 0; }
    kalender = { syndmused: syn.slice(0, 20), divAastas: r2(divAastas), divRead: divRead.slice(0, 12), saadudSelAastal: r2(aastaD) };
  } catch (ke) { kalender = null; }
  try {
    var seeriad = PF_loeVordlus_(), voolud = PF_ajalooVoolud_(ajalugu);
    if (voolud.length) {
      vordlusAlt = { algus: voolud[0].d, sinu: { v: r2(s.kokku), sisse: r2(s.netoSisse) }, alt: [] };
      (PF_CFG.vordlusAlt || []).forEach(function (a) {
        var sr = seeriad[a.t]; if (!sr) return;
        var res = PF_simuleeri_(voolud, sr, (hinnad[a.t] || {}).hind);
        if (res) vordlusAlt.alt.push({ n: a.n, t: a.t, v: r2(res.vaartus), div: r2(res.div), kokku: r2(res.kokku) });
      });
      if (PF_CFG.vordlusFix > 0) { var fx2 = PF_simuleeriFix_(voolud, PF_CFG.vordlusFix, tana); if (fx2) vordlusAlt.alt.push({ n: 'Fikseeritud ' + String(PF_umarda_(PF_CFG.vordlusFix * 100, 1)).replace('.', ',') + '% aastas', t: '', v: r2(fx2.vaartus), div: r2(fx2.div), kokku: r2(fx2.kokku) }); }
      // positsioonide kaupa: ainult siis, kui esimene ost on üle 30 päeva tagasi
      var piir30 = PF_paev_(new Date(Date.now() - 30 * 86400000)), perT = {};
      for (var vr = 0; vr < tread.length; vr++) {
        var qv = tread[vr], ov = omanik(qv[1]), tv = String(qv[3]).trim(), tyv = String(qv[2]);
        if (!ov || !tv || !(qv[0] instanceof Date)) continue;
        var e = perT[tv] = perT[tv] || { voolud: [], div: 0, esimene: null, algseis: false };
        var dv = PF_paev_(qv[0]), sm = PF_num_(qv[9]) || 0, ts2 = PF_num_(qv[8]) || 0;
        if (tyv === 'Ost') { e.voolud.push({ d: dv, eur: sm + ts2 }); if (!e.esimene || dv < e.esimene) e.esimene = dv; if (String(qv[10]).indexOf('algseis') === 0) e.algseis = true; }
        else if (tyv === 'Müük') e.voolud.push({ d: dv, eur: -(sm - ts2) });
        else if (tyv === 'Dividend') e.div += sm;
      }
      for (var pv2 = 0; pv2 < pos.length; pv2++) {
        var pp2 = pos[pv2], ev = perT[pp2.t];
        if (!ev || !ev.esimene) continue;
        if (ev.esimene > piir30) { pos[pv2].vrd = { uus: true, algseis: ev.algseis, d: ev.esimene }; continue; }
        var vrd = { d: ev.esimene, sinu: r2((pp2.v || 0) + ev.div), alt: [] };
        (PF_CFG.vordlusAlt || []).forEach(function (a) { var sr2 = seeriad[a.t]; if (!sr2 || a.t === pp2.t) return; var rs = PF_simuleeri_(ev.voolud, sr2, (hinnad[a.t] || {}).hind); if (rs) vrd.alt.push({ n: a.n, kokku: r2(rs.kokku), div: r2(rs.div) }); });
        if (PF_CFG.vordlusFix > 0) { var fp = PF_simuleeriFix_(ev.voolud, PF_CFG.vordlusFix, tana); if (fp) vrd.alt.push({ n: 'Fikseeritud ' + String(PF_umarda_(PF_CFG.vordlusFix * 100, 1)).replace('.', ',') + '%', kokku: r2(fp.kokku), div: r2(fp.div) }); }
        pos[pv2].vrd = vrd;
      }
    }
  } catch (ve) { vordlusAlt = null; }
  if (!koos) { try { sihid = PF_loeSihid_(nimi); } catch (se2) { sihid = null; } }

  // analüütikute soovitused (positsioonid + jälgin) ja viimase 30 päeva muutused
  var soov = {}, soovMuut = [], vaja = {};
  for (var sp = 0; sp < pos.length; sp++) vaja[pos[sp].t] = true;
  for (var sj = 0; sj < jalgin.length; sj++) vaja[jalgin[sj].t] = true;
  try {
    var sv = typeof PF_loeSoovitused_ === 'function' ? PF_loeSoovitused_() : {};
    for (var st in sv) {
      var so = sv[st];
      if (!vaja[st] || !so.voti) continue;
      soov[st] = { k: so.voti, m: n(so.keskmine, 2), a: so.arv, l: so.lugemid, siht: n(so.siht, 2), val: so.valuuta,
                   u: so.uuendatud instanceof Date ? PF_paev_(so.uuendatud) : '', vana: so.staatus !== 'OK',
                   src: so.allikas || undefined, hA: so.allikas && so.allikaHind > 0 ? n(so.allikaHind, 4) : undefined };
    }
    var mh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Soovituste muutused');
    if (mh && mh.getLastRow() >= 2) {
      var ml = mh.getLastRow(), algus = Math.max(2, ml - 199), mread = mh.getRange(algus, 1, ml - algus + 1, 10).getValues(), piir = Date.now() - 30 * 86400000;
      for (var mi = mread.length - 1; mi >= 0 && soovMuut.length < 25; mi--) {
        var mr = mread[mi], mt = String(mr[1]).trim();
        if (!(mr[0] instanceof Date) || mr[0].getTime() < piir || !vaja[mt]) continue;
        soovMuut.push({ d: PF_paev_(mr[0]), ts: mr[0].getTime(), t: mt, kuva: String(mr[2] || mt), enne: String(mr[3]), nyyd: String(mr[4]),
                        mEnne: n(PF_num_(mr[5]), 2), mNyyd: n(PF_num_(mr[6]), 2), sEnne: n(PF_num_(mr[7]), 2), sNyyd: n(PF_num_(mr[8]), 2) });
      }
    }
  } catch (se) { soov = {}; soovMuut = []; }

  var labivaade = null, sektorid = null;
  try { labivaade = PF_labivaade_(pos); } catch (lve) { labivaade = null; }
  try { sektorid = PF_sektorid_(pos); } catch (ske) { sektorid = null; }
  var regioonid = null; try { regioonid = PF_regioonid_(pos); } catch (rge) { regioonid = null; }

  var uuendatud = PF_viimaneUuendus_(hinnad), eilne = s.aktsiad - s.tana;
  return {
    portfellid: portfellid, portfell: nimi, valik: koos ? '*' : nimi, koos: koos,
    uuendatud: uuendatud ? Utilities.formatDate(uuendatud, PF_CFG.ajavoond, 'dd.MM.yyyy HH:mm') : '',
    serveriVersioon: 25, vanu: vanu, hinnaAllikad: allikad,
    hinnadVanad: (function () { try { var om = {}; pos.forEach(function (x) { om[x.t] = true; }); var nn = new Date();
      return PF_vanadHinnad_(hinnad, om, nn).map(function (x) { return { kuva: x.kuva, u: x.u ? Utilities.formatDate(x.u, PF_CFG.ajavoond, 'dd.MM HH:mm') : '' }; }); } catch (ve) { return []; } })(), hinnata: s.puudu, pinOlemas: !!PF_PIN && String(PF_PIN).length >= 4,
    kokku: {
      vaartus: r2(s.kokku), aktsiad: r2(s.aktsiad), raha: r2(s.raha), netoSisse: r2(s.netoSisse),
      kasum: r2(s.kokku - s.netoSisse), kasumPr: s.netoSisse > 0 ? n((s.kokku - s.netoSisse) / s.netoSisse, 4) : null,
      realiseerimata: r2(s.kokku - s.netoSisse - s.realiseeritud - s.dividendid),
      realiseeritud: r2(s.realiseeritud), dividendid: r2(s.dividendid),
      tana: r2(s.tana), tanaPr: eilne > 0 ? n(s.tana / eilne, 4) : null,
      aastaPr: aastaAlgus && aastaAlgus.v + sisseAastal / 2 > 0 ? n(aastaKasum / (aastaAlgus.v + sisseAastal / 2), 4) : null,
      aastaEur: aastaAlgus ? r2(aastaKasum) : null, aastaSisse: aastaAlgus ? r2(sisseAastal) : null,
      algusestPr: ajalugu.length ? n(osak / ajalugu[0].h - 1, 4) : null,
      algus: ajalugu.length ? ajalugu[0].d : '',
      varad: r2(varadKokku), koik: r2(s.kokku + varadKokku)
    },
    pos: pos, ajalugu: ajalugu, turg: turg, jalgin: jalgin, tickerid: tickerid, kursid: kursid,
    varad: varad, tehingud: tehingud, vordlus: vordlus, paev: paev, paevaJoon: joon, paevaTickerid: pv,
    soov: soov, soovMuut: soovMuut, teavitus: (function () {
      if (typeof PF_soovSeaded_ !== 'function') return null;
      var se = PF_soovSeaded_();
      return { email: se.email, piir: Math.round(se.piir * 100),
               teemad: se.teemad, puhver: se.puhver };
    })(),
    hairekell: hairekell, kalender: kalender, vordlusAlt: vordlusAlt, sihid: sihid,
    labivaade: labivaade, sektorid: sektorid, regioonid: regioonid,
    kullaSiht: (function () { try { return PF_loeKullaSiht_(koos ? nimed : [nimi]); } catch (ke) { return null; } })()
  };
}


/**
 * PORTFELL v2 — uue, tühja Google Sheeti jaoks.
 * Hinnad (üks kood kõigile tickeritele), tehingute pearaamat, positsioonid, päevane hetktõmmis.
 * Kõik globaalid PF_ eesliitega.
 *
 * Paigaldus (üks kord, selles järjekorras):
 *   PF_seadista()               – loob lehed Tehingud, Hinnad, Positsioonid, Ajalugu, Seaded, toob esimesed hinnad
 *                                 ja paneb käima automaatse uuendamise (hinnad iga 15 min, hetktõmmis iga päev kell 23)
 *
 * Edaspidi:
 *   PF_lisaTehing({...})        – lisab tehingu ja kirjutab Positsioonid uuesti
 *   PF_varskendaHinnad(true)    – käsitsi värskendus (ka menüüst Portfell → Värskenda hinnad)
 *   PF_taidaVordlus()           – täidab Ajalugu lehel S&P 500 puuduvad tasemed
 *
 * Lehed:
 *   Tehingud      – ainus koht, kuhu sisestatakse
 *   Hinnad        – üks rida tickeri kohta; skript kirjutab VÄÄRTUSED (valemeid pole).
 *                   Veerg "Kuvanimi" on sinu muuta (nt HYPE32196-USD → Hyperliquid); skript seda üle ei kirjuta.
 *                   Lisa veergu A uus ticker ja see hakkab kaasa uuenema (jälgimisnimekiri).
 *                   Veerg "Grupp" (nt Krüpto, Indeksifondid, Spekulatiivsed) on samuti sinu oma; tühjana pakutakse vaikimisi gruppi.
 *   Positsioonid  – skript kirjutab tehingutest ja hindadest; käsitsi ei muudeta
 *   Ajalugu       – päevane hetktõmmis graafiku jaoks
 *   Seaded        – muud varad (kuld, pension), käsitsi
 */

var PF_CFG = {
  lehed: { tehingud: 'Tehingud', hinnad: 'Hinnad', positsioonid: 'Positsioonid', ajalugu: 'Ajalugu', seaded: 'Seaded' },
  ajavoond: 'Europe/Tallinn',
  nimi: 'Portfell',                       // portfelli nimi uues failis (olemasolevas failis kehtib Tehingud lehel olev nimi)
  turg: ['^GSPC', 'ES=F', '^VIX', 'GC=F', 'BTC-USD'],   // on alati Hinnad lehel (turuülevaade, häirekell)
  vordlus: ['^GSPC'],                     // võrdlusindeks: tase salvestatakse iga hetktõmmisega lehele Ajalugu
  // Päeva võrdlus: kui USA börs on kinni, näitab sama indeksi futuur (ES=F), kuhu S&P 500 parajasti liigub.
  paevaVordlus: ['^GSPC', 'ES=F'],
  varuKurss: { USD: 0.876 },              // ainult siis, kui valuutakurssi pole kunagi kätte saadud
  ooPaus: [0, 8],                         // automaatne värskendus jääb vahele kell 00–08
  pakk: 10,                               // mitu päringut korraga
  kuvanimed: { '^GSPC': 'S&P 500', 'ES=F': 'S&P 500 futuur', '^VIX': 'VIX', 'GC=F': 'Kuld', 'BTC-USD': 'Bitcoin', 'ETH-USD': 'Ethereum' },  // vaikimisi kuvanimed
  // Valikuline algseis (vaikimisi tühi: seis sisestatakse äpist sissemakse ja ostudena).
  // Kuju: { 'Nimi': { raha: 200, netoSisse: 10000, positsioonid: [['VWRL.AS','EUR',133.16,10]], ajalugu: [{aasta:2025,sisse:9000,vaartus:11000}], muudVarad: ['Kuld'] } }
  algseis: {},
  // "Mis oleks olnud": samad rahavood alternatiividesse. Ticker peab olema eurodes noteeritud (Yahoo).
  vordlusAlt: [{ t: 'VWRL.AS', n: 'VWRL (kogu maailm)' }, { t: 'ISPA.DE', n: 'Kõrge dividend (ISPA)' }],
  vordlusFix: 0.055                       // fikseeritud tootlus aastas (välja makstud, ei liitu)
};

var PF_TEHING_PAIS = ['Kuupäev', 'Portfell', 'Tüüp', 'Ticker', 'Kogus', 'Hind', 'Valuuta',
                      'Kurss (→EUR)', 'Tasu €', 'Summa €', 'Märkus'];
var PF_HIND_PAIS = ['Ticker', 'Kuvanimi', 'Nimi', 'Valuuta', 'Hind', 'Eelmine sulgemine', 'Nädal tagasi', 'Aasta algus',
                    '52n max', '52n min', 'Uuendatud', 'Staatus', 'Grupp'];
var PF_POS_PAIS = ['Portfell', 'Ticker', 'Kuvanimi', 'Nimi', 'Valuuta', 'Kogus', 'Ostuhind', 'Hind', 'Väärtus €', 'Soetus €',
                   'Kasum €', 'Kasum %', 'Täna €', 'Täna %', 'Nädal %', 'Aasta %', 'Osakaal %'];
var PF_AJALUGU_ALUS = 8;   // veergude arv enne võrdlusindekseid
var PF_AJALUGU_PAIS = ['Kuupäev', 'Portfell', 'Väärtus €', 'Netosissemaksed €', 'Kasum €',
                       'Osakuid', 'Osaku hind', 'Märkus'].concat(PF_CFG.vordlus.map(function (t) { return PF_kuvanimi_(t); })).concat(['Muu vara €']);
var PF_AJALUGU_MUU = PF_AJALUGU_ALUS + PF_CFG.vordlus.length;   // muu vara (kuld, pension jne) väärtus selle päeva seisuga
var PF_TYYBID = ['Ost', 'Müük', 'Sissemakse', 'Väljamakse', 'Dividend', 'Tasu', 'Korrektsioon', 'Välja', 'Sisse', 'Ettevõte'];
/** Demo-kontod (nimi algab sõnaga Demo) ei lähe koondvaatesse ega kokkuvõtetesse. */
function PF_onDemo_(n) { return /^demo/i.test(String(n || '').trim()); }

/* ================================================================ abid */

/** Parsib Eesti arvuvormingu: "7 575", "0,876", "0,44%", "1 303 €". */
function PF_num_(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined || v === '') return NaN;
  var s = String(v).replace(/[\s  €%]/g, '').replace('−', '-').replace(',', '.');
  return s === '' ? NaN : Number(s);
}
function PF_umarda_(x, kohti) { var k = Math.pow(10, kohti); return Math.round(x * k) / k; }
function PF_paev_(d) { return Utilities.formatDate(d, PF_CFG.ajavoond, 'yyyy-MM-dd'); }
function PF_leht_(nimi) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nimi);
  if (!sh) throw new Error('Lehte "' + nimi + '" ei leitud – käivita PF_seadista()');
  return sh;
}
/**
 * Kontode (portfellide) nimed: lehelt Tehingud esinemise järjekorras, siis lehelt Seaded ja äpist lisatud kontod.
 * Tühjas failis seadistuse nimi.
 */
function PF_portfellid_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), out = [], olemas = {};
  var lisa = function (x) { var n = String(x || '').trim(); if (n && !olemas[n.toLowerCase()]) { olemas[n.toLowerCase()] = true; out.push(n); } };
  var loe = function (leht, veerg) {
    var sh = ss.getSheetByName(leht), viimane = sh ? sh.getLastRow() : 0;
    if (viimane < 2) return;
    var v = sh.getRange(2, veerg, viimane - 1, 1).getValues();
    for (var i = 0; i < v.length; i++) lisa(v[i][0]);
  };
  loe(PF_CFG.lehed.tehingud, 2);
  loe(PF_CFG.lehed.seaded, 1);
  try { var k = JSON.parse(PropertiesService.getScriptProperties().getProperty('PF_KONTOD') || '[]'); for (var j = 0; j < k.length; j++) lisa(k[j]); } catch (e) {}
  if (!out.length) { for (var a in PF_CFG.algseis) lisa(a); }
  return out.length ? out : [PF_CFG.nimi];
}
/** Konto, kuhu kirjutada: äpist tulnud nimi peab olema olemas. Kui kontosid on üks, kasutatakse seda. */
function PF_konto_(soov) {
  var pf = PF_portfellid_(), n = String(soov || '').trim().toLowerCase();
  for (var i = 0; i < pf.length; i++) if (pf[i].toLowerCase() === n) return pf[i];
  if (pf.length === 1) return pf[0];
  throw new Error('Vali konto, mida muuta');
}
function PF_fxTicker_(valuuta) { return 'EUR' + valuuta + '=X'; }
/**
 * Vaikimisi kuvanimi tickerist: VWRL.AS → VWRL, HYPE32196-USD → HYPE, EURUSD=X → EUR/USD.
 * Kasutatakse ainult siis, kui Hinnad lehe veerg "Kuvanimi" on tühi – sinna kirjutatud nimi jääb alati alles.
 */
function PF_kuvanimi_(ticker) {
  if (PF_CFG.kuvanimed[ticker]) return PF_CFG.kuvanimed[ticker];
  var m = ticker.match(/^([A-Z]{3})([A-Z]{3})=X$/);
  if (m) return m[1] + '/' + m[2];
  if (/-USD$/.test(ticker)) return ticker.replace(/-USD$/, '').replace(/\d+$/, '');
  return ticker.replace(/^\^/, '').replace(/=[A-Z]$/, '').replace(/\.[A-Z]+$/, '');
}
function PF_tyhiVoiArv_(x) { return (typeof x === 'number' && isFinite(x)) ? x : ''; }

/* ================================================================ hinnad (Yahoo chart, üks päring tickeri kohta) */

/**
 * Üks päring annab kõik: hind, nimi, valuuta, eelmine sulgemine, nädalatagune ja aasta alguse hind.
 * Aken algab eelmise aasta 15. detsembrist, et aasta viimane sulgemine oleks sees.
 */
function PF_hinnaUrl_(ticker, host, nowSek) {
  var aasta = Number(Utilities.formatDate(new Date(nowSek * 1000), PF_CFG.ajavoond, 'yyyy'));
  var p1 = Math.floor(Date.UTC(aasta - 1, 11, 15) / 1000);
  return 'https://' + host + '.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ticker) +
         '?period1=' + p1 + '&period2=' + nowSek + '&interval=1d';
}

/** Parsib chart-vastuse. Viskab vea, kui hinda pole. */
function PF_parsiChart_(tekst, nowSek) {
  var j = JSON.parse(tekst);
  if (!j.chart || !j.chart.result || !j.chart.result[0]) {
    var v = j.chart && j.chart.error ? (j.chart.error.description || j.chart.error.code) : 'tühi vastus';
    throw new Error(v);
  }
  var res = j.chart.result[0], meta = res.meta || {};
  var hind = meta.regularMarketPrice;
  if (!(typeof hind === 'number' && isFinite(hind))) throw new Error('hind puudub');

  var ts = res.timestamp || [];
  var closes = (res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || [];
  var nihe = meta.gmtoffset || 0;                               // börsi kohalik aeg
  var paev = function (sek) { return Math.floor((sek + nihe) / 86400); };
  var aasta = function (sek) { return new Date((sek + nihe) * 1000).getUTCFullYear(); };
  var turuAeg = meta.regularMarketTime || nowSek;
  var tana = paev(turuAeg), sellAastal = aasta(turuAeg), nadalSiht = nowSek - 7 * 86400;

  var eelmine = null, nadal = null, algus = null, esimene = null;
  for (var i = 0; i < ts.length; i++) {
    var c = closes[i];
    if (c === null || c === undefined) continue;
    if (esimene === null) esimene = c;
    if (paev(ts[i]) < tana) eelmine = c;                        // viimane sulgemine enne tänast kauplemispäeva
    if (ts[i] <= nadalSiht) nadal = c;                          // viimane sulgemine vähemalt 7 päeva tagasi
    if (aasta(ts[i]) < sellAastal) algus = c;                   // eelmise aasta viimane sulgemine
  }
  if (eelmine === null && typeof meta.previousClose === 'number') eelmine = meta.previousClose;
  if (nadal === null) nadal = esimene;                          // uus ticker: esimene olemasolev sulgemine
  if (algus === null) algus = esimene;

  var valuuta = String(meta.currency || '').trim();
  var jagaja = 1;
  if (valuuta === 'GBp' || valuuta === 'GBX') { jagaja = 100; valuuta = 'GBP'; }   // Londoni börs: pennid
  var f = function (x) { return (typeof x === 'number' && isFinite(x)) ? x / jagaja : null; };
  return {
    nimi: meta.longName || meta.shortName || '',
    valuuta: valuuta.toUpperCase(),
    hind: f(hind), eelmine: f(eelmine), nadal: f(nadal), algus: f(algus),
    max52: f(meta.fiftyTwoWeekHigh), min52: f(meta.fiftyTwoWeekLow)
  };
}

/**
 * Toob hinnad paralleelselt (fetchAll), pakkidena. Ebaõnnestunud proovitakse üks kord uuesti teise serveri pealt.
 * Tagastab {ticker: {ok:true, ...} | {ok:false, viga:'HTTP 429'}} – ei viska kunagi viga.
 */
function PF_tooHinnad_(tickerid) {
  var nowSek = Math.floor(Date.now() / 1000);
  var tulem = {}, jarel = tickerid.slice(), hostid = ['query1', 'query2'];
  for (var katse = 0; katse < hostid.length && jarel.length; katse++) {
    if (katse > 0) Utilities.sleep(2000);
    var uuesti = [];
    for (var i = 0; i < jarel.length; i += PF_CFG.pakk) {
      if (i > 0) Utilities.sleep(300);
      var osa = jarel.slice(i, i + PF_CFG.pakk);
      var paringud = [];
      for (var k = 0; k < osa.length; k++) {
        paringud.push({ url: PF_hinnaUrl_(osa[k], hostid[katse], nowSek), muteHttpExceptions: true });
      }
      var vastused = null, pakiViga = '';
      try { vastused = UrlFetchApp.fetchAll(paringud); } catch (e) { pakiViga = String(e.message || e).slice(0, 60); }
      for (var m = 0; m < osa.length; m++) {
        var t = osa[m];
        if (!vastused) { tulem[t] = { ok: false, viga: pakiViga }; uuesti.push(t); continue; }
        var kood = vastused[m].getResponseCode();
        if (kood === 200) {
          try {
            var h = PF_parsiChart_(vastused[m].getContentText(), nowSek);
            h.ok = true; tulem[t] = h; continue;
          } catch (e2) { tulem[t] = { ok: false, viga: String(e2.message || e2).slice(0, 60) }; }
        } else {
          tulem[t] = { ok: false, viga: kood === 404 ? 'tickerit ei leitud' : 'HTTP ' + kood };
        }
        if (kood !== 404) uuesti.push(t);                       // tundmatut tickerit pole mõtet uuesti küsida
      }
    }
    jarel = uuesti;
  }
  return tulem;
}

/** Loeb Hinnad lehe: {ticker: {kuva, nimi, valuuta, hind, eelmine, nadal, algus, max52, min52, uuendatud, staatus}}. */
function PF_loeHinnad_() {
  var sh = PF_leht_(PF_CFG.lehed.hinnad), viimane = sh.getLastRow(), out = { _jarjekord: [] };
  if (viimane < 2) return out;
  var v = sh.getRange(2, 1, viimane - 1, PF_HIND_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim();
    if (!t || out[t]) continue;
    out._jarjekord.push(t);
    out[t] = { kuva: String(v[i][1]).trim() || PF_kuvanimi_(t), nimi: v[i][2],
               valuuta: String(v[i][3]).trim().toUpperCase(), hind: PF_num_(v[i][4]),
               eelmine: PF_num_(v[i][5]), nadal: PF_num_(v[i][6]), algus: PF_num_(v[i][7]),
               max52: PF_num_(v[i][8]), min52: PF_num_(v[i][9]), uuendatud: v[i][10], staatus: v[i][11],
               grupp: String(v[i][12] || '').trim() };
  }
  return out;
}

/**
 * Positsiooni grupp: lehe Hinnad veerg "Grupp", tühjana vaikimisi Krüpto (…-USD), Indeksifondid (ETF/UCITS nimes) või Aktsiad.
 */
function PF_grupp_(t, h) {
  var g = h && h.grupp ? String(h.grupp).trim() : '';
  if (g) return g;
  if (/-(USD|EUR)$/.test(t)) return 'Krüpto';
  if (/\b(ETF|UCITS|ETC|ETN|iShares|Vanguard|Xtrackers|Amundi|SPDR|Lyxor)\b/i.test(String((h && h.nimi) || ''))) return 'Indeksifondid';
  return 'Aktsiad';
}
/** Äpist: tickeri grupp lehele Hinnad. Tühi = vaikimisi grupp. */
function PF_salvestaGrupp_(t, g) {
  t = String(t || '').trim().toUpperCase();
  g = String(g || '').replace(/^[=+\-@\s]+/, '').trim().slice(0, 24);
  if (!t) throw new Error('Ticker puudub');
  var sh = PF_leht_(PF_CFG.lehed.hinnad), viimane = sh.getLastRow();
  sh.getRange(1, 1, 1, PF_HIND_PAIS.length).setValues([PF_HIND_PAIS]).setFontWeight('bold');
  var v = viimane >= 2 ? sh.getRange(2, 1, viimane - 1, 1).getValues() : [];
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0]).trim().toUpperCase() === t) { sh.getRange(i + 2, PF_HIND_PAIS.length).setValue(g); return g; }
  }
  throw new Error('Tickerit ' + t + ' pole lehel Hinnad');
}

/** Valuuta → EUR kordaja Hinnad lehe põhjal (EURUSD=X hind 1,14 → USD kordaja 0,877). */
function PF_kurss_(valuuta, hinnad) {
  if (!valuuta || valuuta === 'EUR') return 1;
  var h = hinnad[PF_fxTicker_(valuuta)];
  if (h && h.hind > 0) return 1 / h.hind;
  if (PF_CFG.varuKurss[valuuta]) return PF_CFG.varuKurss[valuuta];
  throw new Error('Valuuta ' + valuuta + ' kurss puudub – värskenda hinnad');
}

/**
 * Värskendab Hinnad lehe ja kirjutab Positsioonid uuesti.
 * sunni=true: käsitsi värskendus (öine paus ei kehti). Triggerist käivitades on argument sündmuse objekt → paus kehtib.
 * Kui tickeri päring ebaõnnestub, jäävad vanad numbrid alles ja staatuseks läheb "VANA – põhjus".
 */
function PF_varskendaHinnad(sunni) {
  if (sunni !== true) {
    var tund = Number(Utilities.formatDate(new Date(), PF_CFG.ajavoond, 'H'));
    if (tund >= PF_CFG.ooPaus[0] && tund < PF_CFG.ooPaus[1]) return 'Öine paus';
  }
  var lukk = LockService.getScriptLock();
  if (!lukk.tryLock(20000)) return 'Teine värskendus käib juba';
  try {
    var vanad = PF_loeHinnad_();
    var nimekiri = vanad._jarjekord.slice(), olemas = {};
    for (var i = 0; i < nimekiri.length; i++) olemas[nimekiri[i]] = true;
    var lisa = function (t) { if (t && !olemas[t]) { olemas[t] = true; nimekiri.push(t); } };

    var pfd = PF_portfellid_();
    for (var p = 0; p < pfd.length; p++) {
      var seis = PF_arvuta_(PF_loeTehingud_(pfd[p]));
      for (var tk in seis.pos) {
        if (seis.pos[tk].kogus > 0) { lisa(tk); if (seis.pos[tk].valuuta !== 'EUR') lisa(PF_fxTicker_(seis.pos[tk].valuuta)); }
      }
    }
    for (var q = 0; q < PF_CFG.turg.length; q++) lisa(PF_CFG.turg[q]);
    if (!nimekiri.length) return 'Tickereid pole';

    var uued = PF_tooHinnad_(nimekiri), nyyd = new Date(), read = [], vead = [], varu = [];
    var gh = null, gf = null;
    try { PF_uuendaGfLeht_(nimekiri); } catch (ge) { Logger.log('GF leht: ' + ge.message); }
    for (var r = 0; r < nimekiri.length; r++) {
      var t = nimekiri[r], u = uued[t], v = vanad[t], kuva = v ? v.kuva : PF_kuvanimi_(t);
      if (!(u && u.ok)) {                                        // varuallikad: GitHub, siis GOOGLEFINANCE
        if (gh === null) { try { gh = PF_loeGh_(); } catch (e1) { gh = {}; } try { gf = PF_loeGf_(); } catch (e2) { gf = {}; } }
        var vh = PF_varuHind_(t, v, gh, gf, nyyd);
        if (vh) {
          varu.push(t + ' (' + vh.allikas + ')');
          read.push([t, kuva, vh.nimi, vh.valuuta, vh.hind, PF_tyhiVoiArv_(vh.eelmine), PF_tyhiVoiArv_(vh.nadal), PF_tyhiVoiArv_(vh.algus),
                     PF_tyhiVoiArv_(vh.max52), PF_tyhiVoiArv_(vh.min52), nyyd, 'OK (' + vh.allikas + ')', v ? v.grupp : '']);
          continue;
        }
      }
      if (u && u.ok) {
        // jälgimisnimekirja valuuta võib anda uue kursi vajaduse – lisatakse järgmisel ringil
        read.push([t, kuva, u.nimi, u.valuuta, u.hind, PF_tyhiVoiArv_(u.eelmine), PF_tyhiVoiArv_(u.nadal),
                   PF_tyhiVoiArv_(u.algus), PF_tyhiVoiArv_(u.max52), PF_tyhiVoiArv_(u.min52), nyyd, 'OK', v ? v.grupp : '']);
      } else {
        var pohjus = u ? u.viga : 'vastust ei tulnud';
        vead.push(t + ' (' + pohjus + ')');
        if (v) read.push([t, kuva, v.nimi, v.valuuta, PF_tyhiVoiArv_(v.hind), PF_tyhiVoiArv_(v.eelmine), PF_tyhiVoiArv_(v.nadal),
                          PF_tyhiVoiArv_(v.algus), PF_tyhiVoiArv_(v.max52), PF_tyhiVoiArv_(v.min52), v.uuendatud,
                          (isFinite(v.hind) ? 'VANA – ' : 'PUUDUB – ') + pohjus, v.grupp]);
        else read.push([t, kuva, '', '', '', '', '', '', '', '', '', 'PUUDUB – ' + pohjus, '']);
      }
    }
    var hl = PF_leht_(PF_CFG.lehed.hinnad);
    hl.getRange(1, 1, 1, PF_HIND_PAIS.length).setValues([PF_HIND_PAIS]).setFontWeight('bold');
    hl.getRange(2, 1, read.length, PF_HIND_PAIS.length).setValues(read);
    PF_kirjutaPositsioonid_();
    try {                                                        // häire, kui omatava tickeri hind on liiga vana
      var omatavad = {}, uusH = PF_loeHinnad_();
      for (var p2 = 0; p2 < pfd.length; p2++) { var s2 = PF_arvuta_(PF_loeTehingud_(pfd[p2])); for (var tk2 in s2.pos) if (s2.pos[tk2].kogus > 0) omatavad[tk2] = true; }
      var hh = PF_hinnaHaire_(PF_vanadHinnad_(uusH, omatavad, nyyd)); if (hh) Logger.log('Hinnahäire: ' + hh);
    } catch (hhe) { Logger.log('Hinnahäire: ' + hhe.message); }
    try { PF_logiPaev_(); } catch (pe) { Logger.log('Päeva logi: ' + pe.message); }
    try { PF_kontrolliHairekell_(); } catch (he) { Logger.log('Häirekell: ' + he.message); }
    var s = (nimekiri.length - vead.length) + '/' + nimekiri.length + ' uuendatud' +
            (varu.length ? '; varuallikast: ' + varu.join(', ') : '') + (vead.length ? '; vead: ' + vead.join(', ') : '');
    Logger.log(s);
    return s;
  } finally {
    lukk.releaseLock();
  }
}

/* ================================================================ tehingud ja arvutus */

/** Tehingud lehe read; loetakse ühe käivituse jooksul ainult üks kord (pärast kirjutamist tühjendatakse). */
var PF__teh = null;
function PF_tehRead_() {
  if (PF__teh) return PF__teh;
  var sh = PF_leht_(PF_CFG.lehed.tehingud), viimane = sh.getLastRow();
  PF__teh = viimane >= 2 ? sh.getRange(2, 1, viimane - 1, PF_TEHING_PAIS.length).getValues() : [];
  return PF__teh;
}
/** Kuupäev lahtrist: Date jääb samaks; tekst 2020-02-03, 03.02.2020 või 03/02/2020 (päev enne kuud) → Date. */
function PF_kpLoe_(v) {
  if (v instanceof Date) return v;
  var t = String(v || '').trim(), m;
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return new Date(+m[1], +m[2] - 1, +m[3], 12);
  if ((m = t.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/))) return new Date(+m[3], +m[2] - 1, +m[1], 12);
  return v;
}
function PF_loeTehingud_(portfell) {
  var v = PF_tehRead_(), out = [];
  if (!v.length) return [];
  for (var i = 0; i < v.length; i++) {
    var r = v[i];
    if (!r[2]) continue;
    if (/^t[üu]{1,2}p$/i.test(String(r[2]).trim()) || /^portfell$/i.test(String(r[1]).trim())) continue; // kogemata kleebitud päiserida
    if (portfell && String(r[1]).trim() !== portfell) continue;
    var kurss = PF_num_(r[7]);
    out.push({
      kuupaev: PF_kpLoe_(r[0]), portfell: String(r[1]).trim(), tyyp: String(r[2]).trim(), ticker: String(r[3]).trim(),
      kogus: PF_num_(r[4]) || 0, hind: PF_num_(r[5]) || 0,
      valuuta: String(r[6]).trim().toUpperCase() || 'EUR',
      kurss: kurss > 0 ? kurss : 1, tasu: PF_num_(r[8]) || 0, summa: PF_num_(r[9]) || 0
    });
  }
  return out;
}

/**
 * Arvutab tehingutest seisu. FIFO: müük katab vanimad ostupartiid.
 * Välja + Sisse (järjestikused read): split, tickeri muutus, ühinemine – partiid liiguvad uue tickeri alla,
 * kogus muutub suhtega, soetusmaksumus jääb samaks. Sisse ilma Välja-ta = tasuta saadud aktsiad (soetus 0).
 * Välja ilma Sisse-ta = mahakandmine (pankrot, kustutatud õigus): soetus läheb realiseeritud kahjumisse.
 * valjund.myygid (kui antud) saab iga müügi/mahakandmise detailid statistika jaoks.
 */
function PF_arvuta_(tehingud, valjund) {
  var s = { raha: 0, netoSisse: 0, realiseeritud: 0, dividendid: 0, tasud: 0, korrektsioon: 0, ettevote: 0, pos: {} }, ootel = null;
  var pos = function (t) {
    var p = s.pos[t.ticker];
    if (!p) p = s.pos[t.ticker] = { ticker: t.ticker, valuuta: t.valuuta, kogus: 0, kuluOma: 0, kuluEur: 0, realiseeritud: 0, partiid: [] };
    return p;
  };
  var summad = function (p) {
    var q = 0, o = 0, e = 0;
    for (var j = 0; j < p.partiid.length; j++) { q += p.partiid[j].q; o += p.partiid[j].oma; e += p.partiid[j].eur; }
    if (q < 1e-9) { p.partiid = []; q = 0; o = 0; e = 0; }
    p.kogus = q; p.kuluOma = o; p.kuluEur = e;
  };
  var vota = function (p, kogus) {           // FIFO: võtab partiidest kogus tükki, tagastab võetud osad
    var jaak = kogus, out = [];
    while (jaak > 1e-9 && p.partiid.length) {
      var L = p.partiid[0], v = Math.min(jaak, L.q), osa = v / L.q;
      out.push({ q: v, oma: L.oma * osa, eur: L.eur * osa, d: L.d });
      L.q -= v; L.oma -= L.oma * osa; L.eur -= L.eur * osa; jaak -= v;
      if (L.q < 1e-9) p.partiid.shift();
    }
    return { osad: out, puudu: jaak };
  };
  var mahakanna = function () {
    if (!ootel) return;
    var kulu = 0; ootel.osad.forEach(function (x) { kulu += x.eur; });
    if (kulu > 0.005) {
      s.realiseeritud -= kulu; s.pos[ootel.ticker].realiseeritud -= kulu;
      if (valjund) valjund.myygid.push({ d: ootel.d, t: ootel.ticker, q: ootel.q, tulu: 0, kulu: kulu, kasum: -kulu, paevi: PF_paevi_(ootel.osad, ootel.d), maha: true });
    }
    ootel = null;
  };
  for (var i = 0; i < tehingud.length; i++) {
    var t = tehingud[i], tasu = t.tasu || 0;
    if (ootel && t.tyyp !== 'Sisse') mahakanna();
    if (t.tyyp === 'Ost' || t.tyyp === 'Müük') {
      var eur = t.kogus * t.hind * t.kurss, p = pos(t);
      if (t.tyyp === 'Ost') {
        p.partiid.push({ q: t.kogus, oma: t.kogus * t.hind, eur: eur + tasu, d: t.kuupaev });
        s.raha -= eur + tasu;
      } else {
        if (t.kogus > p.kogus + 1e-6) throw new Error('Müük ületab positsiooni: ' + t.ticker);
        var v = vota(p, t.kogus), kulu = 0;
        v.osad.forEach(function (x) { kulu += x.eur; });
        var kasum = eur - tasu - kulu;
        p.realiseeritud += kasum; s.realiseeritud += kasum;
        s.raha += eur - tasu;
        if (valjund) valjund.myygid.push({ d: t.kuupaev, t: t.ticker, q: t.kogus, tulu: eur - tasu, kulu: kulu, kasum: kasum, paevi: PF_paevi_(v.osad, t.kuupaev) });
      }
      summad(p);
      s.tasud += tasu;
    } else if (t.tyyp === 'Välja') {
      var pv = pos(t), vv = vota(pv, t.kogus); summad(pv);
      ootel = { ticker: t.ticker, q: t.kogus, osad: vv.osad, d: t.kuupaev };
    } else if (t.tyyp === 'Sisse') {
      var ps = pos(t);
      if (ootel && ootel.q > 0) {
        var suhe = t.kogus / ootel.q;
        ootel.osad.forEach(function (x) { ps.partiid.push({ q: x.q * suhe, oma: x.oma, eur: x.eur, d: x.d }); });
        ootel = null;
      } else {
        ps.partiid.push({ q: t.kogus, oma: 0, eur: 0, d: t.kuupaev });
      }
      summad(ps);
    }
    else if (t.tyyp === 'Sissemakse') { s.raha += t.summa; s.netoSisse += t.summa; }
    else if (t.tyyp === 'Väljamakse')   { s.raha -= t.summa; s.netoSisse -= t.summa; }
    else if (t.tyyp === 'Dividend')     { s.raha += t.summa; s.dividendid += t.summa; }
    else if (t.tyyp === 'Tasu')         { s.raha -= t.summa; s.tasud += t.summa; }
    else if (t.tyyp === 'Korrektsioon') { s.raha += t.summa; s.korrektsioon += t.summa; }
    else if (t.tyyp === 'Ettevõte')    { s.raha += t.summa; s.netoSisse += t.summa; s.ettevote += t.summa; }   // ettevõtte raha (+ sisse, − välja): investeeritud kapital, aga mitte isiklik sissemakse; kasum jääb kasumiks
    else throw new Error('Tundmatu tehingu tüüp: ' + t.tyyp);
  }
  mahakanna();
  return s;
}
/** Kaalutud hoidmisaeg päevades (partiide ostukuupäevadest müügipäevani). */
function PF_paevi_(osad, d) {
  var q = 0, w = 0, t1 = d instanceof Date ? d.getTime() : NaN;
  osad.forEach(function (x) { var t0 = x.d instanceof Date ? x.d.getTime() : NaN; if (isFinite(t0) && isFinite(t1)) { q += x.q; w += x.q * (t1 - t0) / 864e5; } });
  return q > 0 ? Math.round(w / q) : null;
}

/** Portfelli seis hindadega: read positsioonide kaupa + kogusummad. puudu = tickerid, millel pole hinda. */
function PF_seis_(nimi, hinnad) {
  var s = PF_arvuta_(PF_loeTehingud_(nimi)), read = [], aktsiad = 0, puudu = [], tanaKokku = 0;
  for (var tk in s.pos) {
    var p = s.pos[tk];
    if (!(p.kogus > 0)) continue;
    var h = hinnad[tk] || {};
    var r = { ticker: tk, kuva: h.kuva || PF_kuvanimi_(tk), nimi: h.nimi || '', valuuta: p.valuuta, kogus: p.kogus, ostuhind: p.kuluOma / p.kogus,
              hind: null, vaartus: null, soetus: p.kuluEur, kasum: null, kasumPr: null,
              tana: null, tanaPr: null, nadalPr: null, aastaPr: null };
    if (h.hind > 0) {
      var k = PF_kurss_(p.valuuta, hinnad);
      r.hind = h.hind;
      r.vaartus = p.kogus * h.hind * k;
      r.kasum = r.vaartus - p.kuluEur;
      r.kasumPr = p.kuluEur > 0 ? r.kasum / p.kuluEur : null;
      if (h.eelmine > 0) { r.tana = p.kogus * (h.hind - h.eelmine) * k; r.tanaPr = h.hind / h.eelmine - 1; tanaKokku += r.tana; }
      if (h.nadal > 0) r.nadalPr = h.hind / h.nadal - 1;
      if (h.algus > 0) r.aastaPr = h.hind / h.algus - 1;
      aktsiad += r.vaartus;
    } else {
      puudu.push(tk);
    }
    read.push(r);
  }
  read.sort(function (a, b) { return (b.vaartus || 0) - (a.vaartus || 0); });
  return { read: read, raha: s.raha, aktsiad: aktsiad, kokku: aktsiad + s.raha, netoSisse: s.netoSisse,
           realiseeritud: s.realiseeritud + s.korrektsioon, dividendid: s.dividendid, tasud: s.tasud,
           tana: tanaKokku, puudu: puudu };
}

/** Kirjutab Positsioonid lehe nullist (väärtused, valemeid pole). */
function PF_kirjutaPositsioonid_() {
  PF_vmTyhjenda_();
  var hinnad = PF_loeHinnad_(), valja = [];
  var n = function (x, kohti) { return (typeof x === 'number' && isFinite(x)) ? PF_umarda_(x, kohti) : ''; };
  var pfd = PF_portfellid_();
  for (var i = 0; i < pfd.length; i++) {
    var nimi = pfd[i];
    if (!PF_loeTehingud_(nimi).length) continue;
    var s = PF_seis_(nimi, hinnad);
    for (var j = 0; j < s.read.length; j++) {
      var r = s.read[j];
      valja.push([nimi, r.ticker, r.kuva, r.nimi, r.valuuta, r.kogus, n(r.ostuhind, 4), n(r.hind, 4), n(r.vaartus, 2),
                  n(r.soetus, 2), n(r.kasum, 2), n(r.kasumPr, 4), n(r.tana, 2), n(r.tanaPr, 4), n(r.nadalPr, 4),
                  n(r.aastaPr, 4), s.kokku > 0 ? n(r.vaartus / s.kokku, 4) : '']);
    }
    valja.push([nimi, 'RAHA', 'Raha', 'Vaba raha', 'EUR', '', '', '', n(s.raha, 2), '', '', '', '', '', '', '',
                s.kokku > 0 ? n(s.raha / s.kokku, 4) : '']);
  }
  var sh = PF_leht_(PF_CFG.lehed.positsioonid), viimane = sh.getLastRow();
  if (viimane >= 2) sh.getRange(2, 1, viimane - 1, PF_POS_PAIS.length).clearContent();
  if (valja.length) sh.getRange(2, 1, valja.length, PF_POS_PAIS.length).setValues(valja);
}

/** Kokkuvõte live vaate jaoks. */
function PF_kokkuvote(nimi) {
  var s = PF_seis_(nimi, PF_loeHinnad_());
  return {
    vaartus: PF_umarda_(s.kokku, 2), aktsiad: PF_umarda_(s.aktsiad, 2), raha: PF_umarda_(s.raha, 2),
    netoSisse: PF_umarda_(s.netoSisse, 2), kasum: PF_umarda_(s.kokku - s.netoSisse, 2),
    realiseerimata: PF_umarda_(s.kokku - s.netoSisse - s.realiseeritud - s.dividendid, 2),
    realiseeritud: PF_umarda_(s.realiseeritud, 2), dividendid: PF_umarda_(s.dividendid, 2),
    tasud: PF_umarda_(s.tasud, 2), tana: PF_umarda_(s.tana, 2), hinnataTickerid: s.puudu
  };
}

/* ================================================================ tehingu lisamine */

/**
 * Näited:
 *   PF_lisaTehing({tyyp:'Ost',  ticker:'GOOGL', kogus:5, hind:340, tasu:1})
 *   PF_lisaTehing({tyyp:'Müük', ticker:'GOOGL', kogus:2, hind:345})
 *   PF_lisaTehing({tyyp:'Sissemakse', summa:500})
 *   PF_lisaTehing({tyyp:'Dividend', ticker:'VWRL.AS', summa:112.40})
 * Valikulised: kuupaev, valuuta (vaikimisi Hinnad lehelt), kurss (vaikimisi tänane), markus.
 * Uue tickeri puhul kontrollitakse kõigepealt, et Yahoo seda tunneb.
 */
function PF_lisaTehing(t) {
  if (!t) throw new Error('Tehing puudub');
  t.portfell = PF_konto_(t.portfell);
  if (PF_TYYBID.indexOf(t.tyyp) < 0) throw new Error('Tundmatu tüüp: ' + t.tyyp);
  var kaup = t.tyyp === 'Ost' || t.tyyp === 'Müük';
  var ticker = String(t.ticker || '').trim(), tasu = PF_num_(t.tasu) || 0;
  var kogus = '', hind = '', valuuta = 'EUR', kurss = 1, summa, uusTicker = false;

  if (kaup) {
    kogus = PF_num_(t.kogus); hind = PF_num_(t.hind);
    if (!ticker || !(kogus > 0) || !(hind >= 0)) throw new Error('Ost/müük vajab tickerit, kogust ja hinda');
    var hinnad = PF_loeHinnad_();
    if (t.tyyp === 'Müük') {
      var p = PF_arvuta_(PF_loeTehingud_(t.portfell)).pos[ticker];
      if (!p || p.kogus + 1e-9 < kogus) throw new Error('Müüa ei saa: ' + ticker + ' positsioon on ' + (p ? p.kogus : 0));
      valuuta = p.valuuta;
    } else {
      if (!hinnad[ticker] || !hinnad[ticker].valuuta) {
        var u = PF_tooHinnad_([ticker])[ticker];
        if (!u.ok && !t.valuuta) throw new Error('Tickerit ' + ticker + ' ei saanud kontrollida (' + u.viga + ') – paranda ticker või anna valuuta käsitsi');
        valuuta = u.ok ? u.valuuta : '';
        uusTicker = true;
      } else {
        valuuta = hinnad[ticker].valuuta;
      }
    }
    if (t.valuuta) valuuta = String(t.valuuta).toUpperCase();
    kurss = PF_num_(t.kurss);
    if (!(kurss > 0)) {
      if (valuuta !== 'EUR' && !(hinnad[PF_fxTicker_(valuuta)] && hinnad[PF_fxTicker_(valuuta)].hind > 0)) {
        var fx = PF_tooHinnad_([PF_fxTicker_(valuuta)])[PF_fxTicker_(valuuta)];
        if (fx.ok) hinnad[PF_fxTicker_(valuuta)] = fx;
        uusTicker = true;
      }
      kurss = PF_kurss_(valuuta, hinnad);
    }
    summa = PF_umarda_(kogus * hind * kurss, 2);
  } else {
    summa = PF_num_(t.summa);
    if (!(summa > 0) && t.tyyp !== 'Korrektsioon' && t.tyyp !== 'Ettevõte') throw new Error('Summa (EUR) puudub');
  }
  var kuupaev = t.kuupaev ? new Date(t.kuupaev) : new Date();
  PF_leht_(PF_CFG.lehed.tehingud).appendRow(
    [kuupaev, t.portfell, t.tyyp, ticker, kogus, hind, valuuta, PF_umarda_(kurss, 6), tasu, summa, t.markus || '']);
  PF__teh = null; PF_vmTyhjenda_();
  if (uusTicker) PF_varskendaHinnad(true); else PF_kirjutaPositsioonid_();
  return t.tyyp + (ticker ? ' ' + ticker : '') + ' lisatud (' + summa + ' €)';
}

/* ================================================================ hetktõmmis ja osaku hind */

/** Perioodi tootlus, kui sissemaksed loetakse perioodi keskele (Modified Dietz). */
function PF_dietz_(vaartus, eelmineVaartus, netoSissePerioodis) {
  var alus = eelmineVaartus + netoSissePerioodis / 2;
  if (!(alus > 0)) return 0;
  return (vaartus - eelmineVaartus - netoSissePerioodis) / alus;
}

/** Aastatabelist osaku hinna rida: esimese aasta lõpp = 100. */
function PF_ajalooRead_(portfell, ajalugu) {
  var read = [], hind = 100;
  for (var i = 0; i < ajalugu.length; i++) {
    var a = ajalugu[i];
    if (i > 0) { var e = ajalugu[i - 1]; hind = hind * (1 + PF_dietz_(a.vaartus, e.vaartus, a.sisse - e.sisse)); }
    var rida = [new Date(a.aasta, 11, 31), portfell, a.vaartus, a.sisse, a.vaartus - a.sisse,
                PF_umarda_(a.vaartus / hind, 4), PF_umarda_(hind, 4), 'aastalõpp (hinnang)'];
    while (rida.length < PF_AJALUGU_PAIS.length) rida.push('');        // võrdlus: PF_taidaVordlus(); muu vara pole teada
    read.push(rida);
  }
  return read;
}

/** Päevane hetktõmmis: värskendab hinnad ja kirjutab iga portfelli kohta rea lehele Ajalugu. */
function PF_hetktommis() {
  var logi = [PF_varskendaHinnad(true)];
  var pfd = PF_portfellid_();
  for (var i = 0; i < pfd.length; i++) {
    try { logi.push(PF_hetktommisYks_(pfd[i])); }
    catch (e) { logi.push(pfd[i] + ': VIGA – ' + e.message); }
  }
  try { logi.push(PF_ohtuKokkuvote_(false)); } catch (oe) { logi.push('Õhtu: VIGA – ' + oe.message); }
  try { logi.push(PF_kuuKokkuvote_(false)); } catch (ke) { logi.push('Kuu: VIGA – ' + ke.message); }
  Logger.log(logi.join('\n'));
  return logi.join('\n');
}

function PF_hetktommisYks_(nimi) {
  if (!PF_loeTehingud_(nimi).length) return nimi + ': tehinguid pole, jätan vahele';
  var hinnad = PF_loeHinnad_(), s = PF_seis_(nimi, hinnad);
  if (s.puudu.length) throw new Error('hind puudub: ' + s.puudu.join(', ') + ' – hetktõmmist ei kirjutatud');
  var vanad = [];
  for (var i = 0; i < s.read.length; i++) {
    if (String((hinnad[s.read[i].ticker] || {}).staatus).indexOf('VANA') === 0) vanad.push(s.read[i].ticker);
  }
  var vaartus = PF_umarda_(s.kokku, 2);

  var ah = PF_leht_(PF_CFG.lehed.ajalugu), viimane = ah.getLastRow();
  var read = viimane >= 2 ? ah.getRange(2, 1, viimane - 1, PF_AJALUGU_PAIS.length).getValues() : [], omad = [];
  for (var r = 0; r < read.length; r++) {
    if (String(read[r][1]).trim() === nimi && read[r][0] instanceof Date) {
      omad.push({ rida: r + 2, paev: PF_paev_(read[r][0]), vaartus: PF_num_(read[r][2]),
                  sisse: PF_num_(read[r][3]), hind: PF_num_(read[r][6]) });
    }
  }
  var tana = new Date(), sihtRida = viimane + 1, alus = omad.length ? omad[omad.length - 1] : null;
  if (alus && alus.paev === PF_paev_(tana)) {                   // sama päeva rida kirjutatakse üle
    sihtRida = alus.rida;
    alus = omad.length > 1 ? omad[omad.length - 2] : null;
  }
  var hind = 100;
  if (alus) hind = alus.hind * (1 + PF_dietz_(vaartus, alus.vaartus, s.netoSisse - alus.sisse));
  var rida = [tana, nimi, vaartus, PF_umarda_(s.netoSisse, 2), PF_umarda_(vaartus - s.netoSisse, 2),
              PF_umarda_(vaartus / hind, 4), PF_umarda_(hind, 4), vanad.length ? 'vana hind: ' + vanad.join(', ') : ''];
  for (var k = 0; k < PF_CFG.vordlus.length; k++) {
    var vh = hinnad[PF_CFG.vordlus[k]];
    rida.push(vh && vh.hind > 0 ? vh.hind : '');
  }
  var muud = PF_muudVarad_([nimi], hinnad, false);
  rida.push(PF_umarda_(muud.kokku, 2));
  PF_ajalooPais_(ah);
  ah.getRange(sihtRida, 1, 1, rida.length).setValues([rida]);
  try { PF_logiPositsioonid_(nimi, s, muud, tana); } catch (pe) { Logger.log('Positsioonide päevaseis: ' + pe.message); }
  return nimi + ': väärtus ' + vaartus + ' €, raha ' + PF_umarda_(s.raha, 2) + ' €, osaku hind ' + PF_umarda_(hind, 2);
}

/**
 * Päeva jälg: iga hinnavärskendusega üks rida portfelli kohta lehele "Päev" (portfelli ja võrdluse tänane muutus).
 * Leht luuakse vajadusel ise ja tühjendatakse uue päeva esimesel värskendusel. Lisapäringuid Yahoole ei tehta.
 */
function PF_logiPaev_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), pv = PF_CFG.paevaVordlus || PF_CFG.vordlus;
  var pais = ['Aeg', 'Portfell', 'Portfell %'].concat(pv.map(function (t) { return PF_kuvanimi_(t) + ' %'; }));
  var sh = ss.getSheetByName('Päev');
  if (!sh) { sh = ss.insertSheet('Päev'); sh.setFrozenRows(1); }
  var viimane = sh.getLastRow(), nyyd = new Date();
  if (viimane >= 2) {
    var esimene = sh.getRange(2, 1, 1, 1).getValues()[0][0];
    if (!(esimene instanceof Date) || PF_paev_(esimene) !== PF_paev_(nyyd)) { sh.getRange(2, 1, viimane - 1, pais.length).clearContent(); }
  }
  sh.getRange(1, 1, 1, pais.length).setValues([pais]).setFontWeight('bold');
  var hinnad = PF_loeHinnad_(), vb = [];
  for (var k = 0; k < pv.length; k++) {
    var h = hinnad[pv[k]] || {};
    vb.push(h.hind > 0 && h.eelmine > 0 ? PF_umarda_(h.hind / h.eelmine - 1, 5) : '');
  }
  var pfd = PF_portfellid_();
  for (var i = 0; i < pfd.length; i++) {
    var nimi = pfd[i];
    if (!PF_loeTehingud_(nimi).length) continue;
    var s = PF_seis_(nimi, hinnad), eilne = s.aktsiad - s.tana;
    if (s.puudu.length || !(eilne > 0)) continue;
    sh.appendRow([nyyd, nimi, PF_umarda_(s.tana / eilne, 5)].concat(vb));
  }
}

/**
 * Muud varad lehelt Seaded: summana (käsitsi) või kogusena, mille väärtus tuleb turuhinnast (nt kuld untsides).
 * Tagastab {read: [...], kokku}. koos=true lisab nimele omaniku (koondvaate jaoks).
 */
function PF_muudVarad_(nimed, hinnad, koos) {
  var out = [], kokku = 0, sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_CFG.lehed.seaded);
  var vr = sh ? sh.getLastRow() : 0, v = vr >= 2 ? sh.getRange(2, 1, vr - 1, 6).getValues() : [];
  var n = function (x, k) { return (typeof x === 'number' && isFinite(x)) ? PF_umarda_(x, k) : null; };
  for (var f = 0; f < v.length; f++) {
    var om = String(v[f][0]).trim(), nimi = String(v[f][1]).trim();
    if (nimed.indexOf(om) < 0 || !nimi) continue;
    var vv = PF_num_(v[f][2]), kogus = PF_num_(v[f][3]);
    var x = { vara: nimi + (koos ? ' (' + om + ')' : ''), omanik: om, v: vv > 0 ? PF_umarda_(vv, 2) : 0 };
    var tk0 = String(v[f][5]).trim().toUpperCase() || 'GC=F';
    if (tk0 === 'GC=F' && kogus > 0) {                                   // kuld: kogus ja ostuhind lehelt "Kuld", kui kontol on münte
      if (!PF_muudVarad_.mundid) { try { PF_muudVarad_.mundid = PF_loeMundid_(null); } catch (me) { PF_muudVarad_.mundid = []; } }
      var mm = PF_muudVarad_.mundid.filter(function (m) { return m.konto === om; });
      if (mm.length) { var oz = 0, eur = 0; mm.forEach(function (m) { oz += m.oz; eur += m.eur; }); if (oz > 0) { kogus = oz; v[f][4] = eur / oz; x.mundid = mm.length; } }
    }
    if (kogus > 0) {
      var t = tk0, h = hinnad[t] || {}, ost = PF_num_(v[f][4]) || 0;
      x.kogus = kogus; x.ost = ost; x.ticker = t; x.v = 0;
      if (h.hind > 0) {
        var k = PF_kurss_(h.valuuta, hinnad);
        x.hind = PF_umarda_(h.hind * k, 2);                     // turuhind eurodes ühiku kohta
        x.v = PF_umarda_(kogus * h.hind * k, 2);
        x.soetus = PF_umarda_(kogus * ost, 2);
        x.kasum = PF_umarda_(x.v - x.soetus, 2);
        x.kasumPr = x.soetus > 0 ? n(x.kasum / x.soetus, 4) : null;
        x.tanaPr = h.eelmine > 0 ? n(h.hind / h.eelmine - 1, 4) : null;
      }
    }
    out.push(x);
    if (x.v > 0) kokku += x.v;
  }
  return { read: out, kokku: kokku };
}

/**
 * Positsioonide päevaseis lehele "Positsioonid ajas": iga hetktõmmisega konto iga positsioon, raha ja muu vara.
 * Sama päeva read kirjutatakse üle (vaadatakse ainult lehe lõppu, vanu ridu ei puudutata).
 */
var PF_POSAJ_PAIS = ['Kuupäev', 'Konto', 'Ticker', 'Kogus', 'Hind', 'Valuuta', 'Väärtus €', 'Soetus €'];
function PF_logiPositsioonid_(nimi, s, muud, tana) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Positsioonid ajas');
  if (!sh) { sh = ss.insertSheet('Positsioonid ajas'); sh.setFrozenRows(1); }
  sh.getRange(1, 1, 1, PF_POSAJ_PAIS.length).setValues([PF_POSAJ_PAIS]).setFontWeight('bold');
  var uued = [], u2 = function (x) { return (typeof x === 'number' && isFinite(x)) ? PF_umarda_(x, 2) : ''; };
  for (var i = 0; i < s.read.length; i++) {
    var r = s.read[i];
    uued.push([tana, nimi, r.ticker, r.kogus, PF_tyhiVoiArv_(r.hind), r.valuuta, u2(r.vaartus), u2(r.soetus)]);
  }
  uued.push([tana, nimi, 'RAHA', '', '', 'EUR', u2(s.raha), '']);
  for (var m = 0; m < muud.read.length; m++) {
    var x = muud.read[m];
    uued.push([tana, nimi, 'VARA: ' + x.vara, x.kogus || '', x.hind || '', 'EUR', u2(x.v), x.soetus !== undefined ? u2(x.soetus) : '']);
  }
  var viimane = sh.getLastRow(), plokk = Math.min(Math.max(viimane - 1, 0), 400), algus = viimane - plokk + 1, paev = PF_paev_(tana);
  var vana = plokk > 0 ? sh.getRange(algus, 1, plokk, PF_POSAJ_PAIS.length).getValues() : [], alles = [];
  for (var j = 0; j < vana.length; j++) {
    if (vana[j][0] instanceof Date && PF_paev_(vana[j][0]) === paev && String(vana[j][1]).trim() === nimi) continue;
    alles.push(vana[j]);
  }
  var kokku = alles.concat(uued);
  if (plokk > 0) sh.getRange(algus, 1, plokk, PF_POSAJ_PAIS.length).clearContent();
  sh.getRange(plokk > 0 ? algus : 2, 1, kokku.length, PF_POSAJ_PAIS.length).setValues(kokku);
}

/** Loeb lehe "Positsioonid ajas" valitud kontode kohta: {paev: [{konto, t, kogus, hind, v, soetus}]}. */
function PF_loePosAjalugu_(nimed, ticker) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Positsioonid ajas'), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_POSAJ_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var r = v[i]; if (!(r[0] instanceof Date)) continue;
    var konto = String(r[1]).trim(), t = String(r[2]).trim();
    if (nimed.indexOf(konto) < 0 || (ticker && t !== ticker)) continue;
    var d = PF_paev_(r[0]);
    (out[d] = out[d] || []).push({ konto: konto, t: t, kogus: PF_num_(r[3]), hind: PF_num_(r[4]), v: PF_num_(r[6]), soetus: PF_num_(r[7]) });
  }
  return out;
}
function PF_nimed_(soov) {
  var pf = PF_portfellid_(), paris = pf.filter(function (n) { return !PF_onDemo_(n); });
  if (soov === '*' && paris.length > 1) return paris;
  for (var i = 0; i < pf.length; i++) if (pf[i].toLowerCase() === String(soov || '').trim().toLowerCase()) return [pf[i]];
  return [pf[0]];
}
/**
 * "Liikumine": iga päeva lõppseis gruppide kaupa + päeva turumuutus (väärtuse muutus miinus soetuse muutus,
 * st sissemaksed ja ostud ei loe) ja päeva suurimad liigutajad.
 */
function PF_liikumine_(soov) {
  var nimed = PF_nimed_(soov), hinnad = PF_loeHinnad_(), aj = PF_loePosAjalugu_(nimed, ''), paevad = Object.keys(aj).sort();
  var r2 = function (x) { return PF_umarda_(x, 2); }, grupid = [], gOlemas = {}, eel = null, out = [];
  for (var i = 0; i < paevad.length; i++) {
    var read = aj[paevad[i]], g = {}, raha = 0, muu = 0, pl = {}, kuva = {};
    for (var j = 0; j < read.length; j++) {
      var x = read[j], val = isFinite(x.v) ? x.v : 0;
      if (x.t === 'RAHA') { raha += val; continue; }
      if (x.t.indexOf('VARA: ') === 0) { muu += val; continue; }
      var gr = PF_grupp_(x.t, hinnad[x.t]);
      if (!gOlemas[gr]) { gOlemas[gr] = true; grupid.push(gr); }
      g[gr] = (g[gr] || 0) + val;
      pl[x.t] = (pl[x.t] || 0) + val - (isFinite(x.soetus) ? x.soetus : 0);
      kuva[x.t] = (hinnad[x.t] || {}).kuva || PF_kuvanimi_(x.t);
    }
    var aktsiad = 0; for (var k in g) { aktsiad += g[k]; g[k] = r2(g[k]); }
    var p = { d: paevad[i], g: g, raha: r2(raha), muu: r2(muu), v: r2(aktsiad + raha) };
    if (eel) {
      var muut = 0, lii = [];
      for (var t in pl) { var dd = pl[t] - (eel.pl[t] || 0); if (eel.pl[t] === undefined) dd = 0; muut += dd; if (Math.abs(dd) >= 1) lii.push({ k: kuva[t], e: r2(dd) }); }
      lii.sort(function (a, b) { return Math.abs(b.e) - Math.abs(a.e); });
      p.m = r2(muut); p.top = lii.slice(0, 4);
    }
    out.push(p); eel = { pl: pl };
  }
  return { paevad: out, grupid: grupid };
}
/** Ühe positsiooni ajalugu (koondvaates kontod kokku). */
function PF_posAjalugu_(soov, ticker) {
  ticker = String(ticker || '').trim().toUpperCase();
  if (!ticker) throw new Error('Ticker puudub');
  var aj = PF_loePosAjalugu_(PF_nimed_(soov), ticker), out = [];
  Object.keys(aj).sort().forEach(function (d) {
    var kog = 0, v = 0, so = 0, hind = null;
    aj[d].forEach(function (x) { kog += x.kogus || 0; v += isFinite(x.v) ? x.v : 0; so += isFinite(x.soetus) ? x.soetus : 0; if (isFinite(x.hind)) hind = x.hind; });
    out.push({ d: d, kogus: kog, hind: hind, v: PF_umarda_(v, 2), s: PF_umarda_(so, 2) });
  });
  return { t: ticker, paevad: out };
}

/** Kirjutab Ajalugu lehe päise (lisab võrdlusindeksite veerud, kui leht on tehtud vanema versiooniga). */
function PF_ajalooPais_(ah) {
  ah.getRange(1, 1, 1, PF_AJALUGU_PAIS.length).setValues([PF_AJALUGU_PAIS]).setFontWeight('bold');
}

/** Ühe tickeri päevased sulgemised alates kuupäevast. Tagastab {ok, read:[{d:'yyyy-MM-dd', c}]} või {ok:false, viga}. */
function PF_tooAjalugu_(ticker, algusSek) {
  var nowSek = Math.floor(Date.now() / 1000), hostid = ['query1', 'query2'], viga = '';
  for (var k = 0; k < hostid.length; k++) {
    if (k > 0) Utilities.sleep(2000);
    try {
      var url = 'https://' + hostid[k] + '.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ticker) +
                '?period1=' + algusSek + '&period2=' + nowSek + '&interval=1d';
      var r = UrlFetchApp.fetchAll([{ url: url, muteHttpExceptions: true }])[0];
      if (r.getResponseCode() !== 200) { viga = 'HTTP ' + r.getResponseCode(); continue; }
      var res = JSON.parse(r.getContentText()).chart.result[0];
      var ts = res.timestamp || [], cl = res.indicators.quote[0].close || [], nihe = (res.meta && res.meta.gmtoffset) || 0, read = [];
      for (var i = 0; i < ts.length; i++) {
        if (cl[i] === null || cl[i] === undefined) continue;
        read.push({ d: new Date((ts[i] + nihe) * 1000).toISOString().slice(0, 10), c: cl[i] });
      }
      return { ok: true, read: read };
    } catch (e) { viga = String(e.message || e).slice(0, 60); }
  }
  return { ok: false, viga: viga };
}

/**
 * Täidab lehel Ajalugu võrdlusindeksite tühjad lahtrid (nt aastalõpu read) selle päeva sulgemistasemega.
 * Käivita üks kord pärast uuendust; edaspidi kirjutab hetktõmmis taseme ise.
 */
function PF_taidaVordlus() {
  var ah = PF_leht_(PF_CFG.lehed.ajalugu), viimane = ah.getLastRow();
  if (viimane < 2) return 'Ajalugu on tühi';
  // Kui veerus on varasema võrdlusindeksi andmed (päis ei klapi), tühjendatakse veerg enne täitmist.
  var pais = ah.getRange(1, 1, 1, PF_AJALUGU_PAIS.length).getValues()[0], logi = [];
  for (var c = PF_AJALUGU_ALUS; c < PF_AJALUGU_PAIS.length; c++) {
    if (String(pais[c]).trim() && String(pais[c]).trim() !== PF_AJALUGU_PAIS[c]) {
      ah.getRange(2, c + 1, viimane - 1, 1).clearContent();
      logi.push('Veerg "' + pais[c] + '" tühjendatud ja asendatud: ' + PF_AJALUGU_PAIS[c]);
    }
  }
  // Varasemast versioonist jäänud lisaveerud (nt teine võrdlusindeks) eemaldatakse.
  var ule = ah.getRange(1, PF_AJALUGU_PAIS.length + 1, 1, 3).getValues()[0];
  for (var u = 0; u < ule.length; u++) {
    if (String(ule[u]).trim()) {
      ah.getRange(1, PF_AJALUGU_PAIS.length + 1 + u, viimane, 1).clearContent();
      logi.push('Veerg "' + ule[u] + '" eemaldatud');
    }
  }
  PF_ajalooPais_(ah);
  var v = ah.getRange(2, 1, viimane - 1, PF_AJALUGU_PAIS.length).getValues();
  for (var k = 0; k < PF_CFG.vordlus.length; k++) {
    var t = PF_CFG.vordlus[k], col = PF_AJALUGU_ALUS + k, vaja = [], varaseim = null;
    for (var i = 0; i < v.length; i++) {
      if (v[i][0] instanceof Date && !(PF_num_(v[i][col]) > 0)) { vaja.push(i); if (!varaseim || v[i][0] < varaseim) varaseim = v[i][0]; }
    }
    if (!vaja.length) { logi.push(PF_kuvanimi_(t) + ': kõik read täidetud'); continue; }
    var aj = PF_tooAjalugu_(t, Math.floor(varaseim.getTime() / 1000) - 14 * 86400);
    if (!aj.ok) { logi.push(PF_kuvanimi_(t) + ': ei saanud ajalugu (' + aj.viga + ')'); continue; }
    var taidetud = 0, veerg = [];
    for (var r = 0; r < v.length; r++) veerg.push([v[r][col]]);
    for (var j = 0; j < vaja.length; j++) {
      var paev = PF_paev_(v[vaja[j]][0]), leitud = null;
      for (var m = 0; m < aj.read.length && aj.read[m].d <= paev; m++) leitud = aj.read[m].c;
      if (leitud !== null) { veerg[vaja[j]][0] = PF_umarda_(leitud, 2); taidetud++; }
    }
    ah.getRange(2, col + 1, veerg.length, 1).setValues(veerg);
    logi.push(PF_kuvanimi_(t) + ': täidetud ' + taidetud + '/' + vaja.length + ' rida');
  }
  Logger.log(logi.join('\n'));
  return logi.join('\n');
}

/* ================================================================ analüütikute soovitused + teavitus */

/**
 * Lehed "Soovitused" (viimane seis tickeri kohta) ja "Soovituste muutused" (logi).
 * PF_uuendaSoovitused käib iga päev kell 22: toob portfelli ja jälgimisnimekirja aktsiatele Yahoo konsensuse
 * (tugev osta … müü, keskmine hinnang 1–5, analüütikute arv, keskmine sihthind). Kui hinnang muutub või sihthind
 * liigub rohkem kui PF_SOOV.sihtMuutus, lisatakse rida logisse ja saadetakse e-kiri (telefoni tuleb Gmaili teavitus).
 * ETF-idel, krüptol, indeksitel ja valuutadel soovitusi pole – neid ei küsita.
 */
var PF_SOOV = {
  saajad: [],            // tühi = skripti omaniku e-post; lisa siia teiste aadressid: ['nimi@gmail.com']
  email: true,           // false = kirja ei saadeta
  sihtMuutus: 0.15,      // sihthinna muutus, millest alates teavitada (15%)
  tund: 22,              // mis kell iga päev uuendatakse
  // Kõrvalnoteeringud, millel Yahoo analüütikute andmeid ei hoia: hinnang võetakse põhinoteeringult.
  // Tõusuruum arvutatakse allika enda hinnast, nii et valuuta erinevus ei sega.
  allikas: { 'NOV.DE': 'NVO', 'NOVO-B.CO': 'NVO' }
};
/** Kehtivad teavituse seaded: koodis olev PF_SOOV + äpist muudetud väärtused (Script Properties). */
function PF_soovSeaded_() {
  var s = { email: PF_SOOV.email !== false, piir: PF_SOOV.sihtMuutus,
            teemad: { analyytikud: true, hairekell: true, kalender: true, hinnad: true, ohtu: true, nadal: true, kuu: true }, puhver: 0 };
  try {
    var p = JSON.parse(PropertiesService.getScriptProperties().getProperty('PF_TEAVITUS') || '{}');
    if (typeof p.email === 'boolean') s.email = p.email;
    if (p.piir > 0) s.piir = Number(p.piir);
    if (p.teemad) for (var tk in s.teemad) if (typeof p.teemad[tk] === 'boolean') s.teemad[tk] = p.teemad[tk];
    if (p.puhver >= 0) s.puhver = Number(p.puhver);
  } catch (e) {}
  return s;
}
function PF_soovAllikas_(t) { return (PF_SOOV.allikas && PF_SOOV.allikas[t]) || t; }
var PF_SOOV_PAIS = ['Ticker', 'Soovitus', 'Hinnang (1–5)', 'Analüütikuid', 'Tugev osta', 'Osta', 'Hoia', 'Müü', 'Tugev müü',
                    'Sihthind', 'Valuuta', 'Uuendatud', 'Staatus', 'Allikas', 'Allika hind'];
var PF_SOOVM_PAIS = ['Kuupäev', 'Ticker', 'Kuvanimi', 'Enne', 'Nüüd', 'Hinnang enne', 'Hinnang nüüd', 'Sihthind enne', 'Sihthind nüüd', 'Kellel'];
var PF_SOOV_TASE = { strong_buy: 1, buy: 2, hold: 3, underperform: 4, sell: 5 };
var PF_SOOV_NIMI = { strong_buy: 'Tugev osta', buy: 'Osta', hold: 'Hoia', underperform: 'Alla turu', sell: 'Müü' };

/** Kas tickeril võib analüütikute katet olla (mitte ETF, krüpto, indeks, futuur, valuuta). */
function PF_soovKolbab_(t, h) {
  // küsitakse aktsiaid ja fonde (fondidel on dividendid, analüütikute hinnangut pole); mitte krüpto, indeks, futuur, valuuta
  return !/^\^|=[XF]$|-USD$|-EUR$/.test(t);
}
/** Keskmisest hinnangust (1 = tugev osta … 5 = müü) kategooria, kui Yahoo seda ise ei anna. */
function PF_soovVoti_(voti, keskmine) {
  voti = String(voti || '').toLowerCase();
  if (PF_SOOV_TASE[voti]) return voti;
  if (!(keskmine > 0)) return '';
  return keskmine <= 1.5 ? 'strong_buy' : keskmine <= 2.5 ? 'buy' : keskmine <= 3.5 ? 'hold' : keskmine <= 4.5 ? 'underperform' : 'sell';
}

/** Yahoo v10 nõuab küpsist + crumb'i. Hoitakse 6 tundi vahemälus. */
function PF_yahooCrumb_(uuesti) {
  var cache = CacheService.getScriptCache();
  if (!uuesti) { var c = cache.get('PF_crumb'), k = cache.get('PF_cookie'); if (c && k) return { crumb: c, cookie: k }; }
  var ua = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };
  var kupsis = '';
  var allikad = ['https://fc.yahoo.com/', 'https://finance.yahoo.com/quote/AAPL/'];
  for (var i = 0; i < allikad.length && !kupsis; i++) {
    try {
      var r = UrlFetchApp.fetch(allikad[i], { muteHttpExceptions: true, followRedirects: false, headers: ua });
      var hdr = r.getAllHeaders()['Set-Cookie'] || [];
      if (!(hdr instanceof Array)) hdr = [hdr];
      kupsis = hdr.map(function (x) { return String(x).split(';')[0]; }).filter(function (x) { return /^A[13S]=/.test(x); }).join('; ');
    } catch (e) {}
  }
  if (!kupsis) throw new Error('Yahoo küpsist ei saanud');
  var r2 = UrlFetchApp.fetch('https://query2.finance.yahoo.com/v1/test/getcrumb',
                             { muteHttpExceptions: true, headers: { 'User-Agent': ua['User-Agent'], Cookie: kupsis } });
  var crumb = String(r2.getContentText() || '').trim();
  if (r2.getResponseCode() !== 200 || !crumb || crumb.length > 40 || /[<{\s]/.test(crumb)) throw new Error('Yahoo crumb ebaõnnestus (HTTP ' + r2.getResponseCode() + ')');
  cache.put('PF_crumb', crumb, 21600); cache.put('PF_cookie', kupsis, 21600);
  return { crumb: crumb, cookie: kupsis };
}

/** Parsib quoteSummary vastuse (moodulid financialData + recommendationTrend). */
function PF_parsiSoovitus_(tekst) {
  var j = JSON.parse(tekst), r = j.quoteSummary && j.quoteSummary.result && j.quoteSummary.result[0];
  if (!r) throw new Error((j.quoteSummary && j.quoteSummary.error && j.quoteSummary.error.description) || 'tühi vastus');
  var f = r.financialData || {}, raw = function (x) { return x && typeof x.raw === 'number' ? x.raw : (typeof x === 'number' ? x : null); };
  var trend = (r.recommendationTrend && r.recommendationTrend.trend) || [], t0 = null;
  for (var i = 0; i < trend.length; i++) if (trend[i].period === '0m') t0 = trend[i];
  if (!t0 && trend.length) t0 = trend[0];
  var keskmine = raw(f.recommendationMean), arv = raw(f.numberOfAnalystOpinions);
  var lugemid = t0 ? [t0.strongBuy || 0, t0.buy || 0, t0.hold || 0, t0.sell || 0, t0.strongSell || 0] : [0, 0, 0, 0, 0];
  if (!(arv > 0)) arv = lugemid.reduce(function (a, b) { return a + b; }, 0);
  var ce = r.calendarEvents || {}, sd = r.summaryDetail || {}, er = (ce.earnings && ce.earnings.earningsDate) || [];
  var paevS = function (x) { var v = raw(x); return v ? Utilities.formatDate(new Date(v * 1000), PF_CFG.ajavoond, 'yyyy-MM-dd') : ''; };
  var hindS = raw(sd.previousClose) || raw(f.currentPrice);
  var divA = raw(sd.dividendRate) || raw(sd.trailingAnnualDividendRate) || (raw(sd.dividendYield) && hindS ? raw(sd.dividendYield) * hindS : null) ||
             (raw(sd.yield) && hindS ? raw(sd.yield) * hindS : null);
  var divT = raw(sd.dividendYield) || raw(sd.yield) || (divA && hindS ? divA / hindS : null);
  return { voti: arv > 0 ? PF_soovVoti_(f.recommendationKey, keskmine) : '', keskmine: keskmine, arv: arv || 0,
           lugemid: lugemid, siht: raw(f.targetMeanPrice), hind: raw(f.currentPrice), valuuta: String(f.financialCurrency || ''),
           kal: { tul: er.length ? paevS(er[0]) : '', exd: paevS(ce.exDividendDate), divd: paevS(ce.dividendDate),
                  divA: divA, divT: divT, val: String(sd.currency || f.financialCurrency || '') } };
}

/** Toob soovitused. Tagastab {ticker: {ok, ...} | {ok:false, viga}} – ei viska viga, v.a kui crumb'i ei saa. */
function PF_tooSoovitused_(tickerid) {
  var tulem = {}, cr = PF_yahooCrumb_(false), jarel = tickerid.slice();
  for (var katse = 0; katse < 2 && jarel.length; katse++) {
    if (katse > 0) { Utilities.sleep(1500); cr = PF_yahooCrumb_(true); }
    var uuesti = [];
    for (var i = 0; i < jarel.length; i += PF_CFG.pakk) {
      if (i > 0) Utilities.sleep(400);
      var osa = jarel.slice(i, i + PF_CFG.pakk), paringud = [];
      for (var k = 0; k < osa.length; k++) {
        paringud.push({ url: 'https://query2.finance.yahoo.com/v10/finance/quoteSummary/' + encodeURIComponent(osa[k]) +
                             '?modules=financialData,recommendationTrend,calendarEvents,summaryDetail&crumb=' + encodeURIComponent(cr.crumb),
                        muteHttpExceptions: true, headers: { Cookie: cr.cookie, 'User-Agent': 'Mozilla/5.0' } });
      }
      var vastused = null;
      try { vastused = UrlFetchApp.fetchAll(paringud); } catch (e) { for (var a = 0; a < osa.length; a++) { tulem[osa[a]] = { ok: false, viga: String(e.message || e).slice(0, 60) }; uuesti.push(osa[a]); } continue; }
      for (var m = 0; m < osa.length; m++) {
        var t = osa[m], kood = vastused[m].getResponseCode();
        if (kood === 200) {
          try { var s = PF_parsiSoovitus_(vastused[m].getContentText()); s.ok = true; tulem[t] = s; continue; }
          catch (e2) { tulem[t] = { ok: false, viga: String(e2.message || e2).slice(0, 60) }; continue; }
        }
        tulem[t] = { ok: false, viga: kood === 404 ? 'andmeid pole' : 'HTTP ' + kood };
        if (kood === 401 || kood === 403 || kood === 429 || kood >= 500) uuesti.push(t);
      }
    }
    jarel = uuesti;
  }
  return tulem;
}

/** Loeb lehe Soovitused: {ticker: {voti, keskmine, arv, lugemid, siht, valuuta, uuendatud, staatus}}. */
function PF_loeSoovitused_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Soovitused'), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_SOOV_PAIS.length).getValues(), nimiVoti = {};
  for (var key in PF_SOOV_NIMI) nimiVoti[PF_SOOV_NIMI[key].toLowerCase()] = key;
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(); if (!t) continue;
    var voti = String(v[i][1]).trim(); voti = PF_SOOV_TASE[voti] ? voti : (nimiVoti[voti.toLowerCase()] || '');
    out[t] = { voti: voti, keskmine: PF_num_(v[i][2]), arv: PF_num_(v[i][3]) || 0,
               lugemid: [4, 5, 6, 7, 8].map(function (c) { return PF_num_(v[i][c]) || 0; }),
               siht: PF_num_(v[i][9]), valuuta: String(v[i][10]), uuendatud: v[i][11], staatus: String(v[i][12]),
               allikas: String(v[i][13] || '').trim(), allikaHind: PF_num_(v[i][14]) };
  }
  return out;
}

/** Millised tickerid kuuluvad kellele: {ticker: ['Konto1','Konto2'] | ['jälgin']}. */
function PF_soovOmanikud_(hinnad) {
  var out = {}, pf = PF_portfellid_();
  for (var i = 0; i < pf.length; i++) {
    var p = PF_arvuta_(PF_loeTehingud_(pf[i])).pos || {};
    for (var t in p) if (p[t].kogus > 1e-9) (out[t] = out[t] || []).push(pf[i]);
  }
  for (var j = 0; j < hinnad._jarjekord.length; j++) {
    var tk = hinnad._jarjekord[j];
    if (!out[tk] && PF_CFG.turg.indexOf(tk) < 0) out[tk] = ['jälgin'];
  }
  return out;
}

/** Iga päev kell PF_SOOV.tund: analüütikud + kalender, häirekella lisaandmed, võrdluse ajalugu, teavitused. */
function PF_uuendaSoovitused() {
  var logi = [];
  try { logi.push(PF_uuendaSoovitusedYks_()); } catch (e) { logi.push('Soovitused: ' + e.message); }
  try { logi.push(PF_uuendaTurgLisa_()); } catch (e2) { logi.push('Turu lisaandmed: ' + e2.message); }
  try { logi.push(PF_uuendaEtfSisu_(false)); } catch (e2b) { logi.push('ETF sisu: ' + e2b.message); }
  try { logi.push(PF_uuendaKullaAjalugu_(false)); } catch (e2c) { logi.push('Kulla hind: ' + e2c.message); }
  try { logi.push(PF_uuendaVordlus_()); } catch (e3) { logi.push('Võrdlus: ' + e3.message); }
  try { logi.push(PF_kontrolliHairekell_()); } catch (e4) { logi.push('Häirekell: ' + e4.message); }
  try { logi.push(PF_kalendriTeavitus_()); } catch (e5) { logi.push('Kalender: ' + e5.message); }
  Logger.log(logi.join('\n'));
  if (/^Soovitused: (Yahoo|crumb)/.test(logi[0]) && !Object.keys(PF_loeSoovitused_()).length) throw new Error(logi[0]);
  return logi.join('\n');
}
function PF_uuendaSoovitusedYks_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), hinnad = PF_loeHinnad_(), omanik = PF_soovOmanikud_(hinnad);
  var tickerid = [];
  for (var t in omanik) if (PF_soovKolbab_(t, hinnad[t])) tickerid.push(t);
  if (!tickerid.length) return 'Soovitusi pole kellegi jaoks küsida';
  var paritavad = [], nahtud = {};
  for (var pa = 0; pa < tickerid.length; pa++) { var al = PF_soovAllikas_(tickerid[pa]); if (!nahtud[al]) { nahtud[al] = true; paritavad.push(al); } }
  var seaded = PF_soovSeaded_(), toored = PF_tooSoovitused_(paritavad), uus = {};
  for (var pb = 0; pb < tickerid.length; pb++) uus[tickerid[pb]] = toored[PF_soovAllikas_(tickerid[pb])];
  var vana = PF_loeSoovitused_(), nyyd = new Date(), read = [], muutused = [], vigu = 0;
  for (var i = 0; i < tickerid.length; i++) {
    var tk = tickerid[i], u = uus[tk], v = vana[tk];
    if (!u || !u.ok) {
      vigu++;
      if (v) read.push([tk, v.voti, PF_tyhiVoiArv_(v.keskmine), v.arv, v.lugemid[0], v.lugemid[1], v.lugemid[2], v.lugemid[3], v.lugemid[4],
                        PF_tyhiVoiArv_(v.siht), v.valuuta, v.uuendatud, 'VANA – ' + (u ? u.viga : 'puudub'), v.allikas || '', PF_tyhiVoiArv_(v.allikaHind)]);
      else read.push([tk, '', '', 0, 0, 0, 0, 0, 0, '', '', nyyd, u ? u.viga : 'puudub', PF_soovAllikas_(tk) !== tk ? PF_soovAllikas_(tk) : '', '']);
      continue;
    }
    read.push([tk, u.voti, PF_tyhiVoiArv_(u.keskmine === null ? NaN : PF_umarda_(u.keskmine, 2)), u.arv,
               u.lugemid[0], u.lugemid[1], u.lugemid[2], u.lugemid[3], u.lugemid[4],
               PF_tyhiVoiArv_(u.siht === null ? NaN : PF_umarda_(u.siht, 2)), u.valuuta || (hinnad[tk] || {}).valuuta || '', nyyd, 'OK',
               PF_soovAllikas_(tk) !== tk ? PF_soovAllikas_(tk) : '', PF_tyhiVoiArv_(u.hind === null || u.hind === undefined ? NaN : PF_umarda_(u.hind, 4))]);
    if (!v || !v.voti && !(v.siht > 0)) continue;                       // esimene kord: võrrelda pole millega
    var hinnangMuutus = v.voti && u.voti && v.voti !== u.voti;
    var sihtMuutus = v.siht > 0 && u.siht > 0 && Math.abs(u.siht / v.siht - 1) >= seaded.piir;
    if (hinnangMuutus || sihtMuutus) {
      muutused.push([nyyd, tk, (hinnad[tk] || {}).kuva || PF_kuvanimi_(tk), v.voti || '', u.voti || '',
                     PF_tyhiVoiArv_(v.keskmine), PF_tyhiVoiArv_(u.keskmine === null ? NaN : PF_umarda_(u.keskmine, 2)),
                     PF_tyhiVoiArv_(v.siht), PF_tyhiVoiArv_(u.siht === null ? NaN : PF_umarda_(u.siht, 2)), omanik[tk].join(', ')]);
    }
  }
  if (vigu === tickerid.length && !Object.keys(vana).length) throw new Error('Yahoo ei andnud ühtegi soovitust (' + (uus[tickerid[0]] || {}).viga + ')');

  var sh = ss.getSheetByName('Soovitused');
  if (!sh) { sh = ss.insertSheet('Soovitused'); sh.setFrozenRows(1); }
  sh.getRange(1, 1, 1, PF_SOOV_PAIS.length).setValues([PF_SOOV_PAIS]).setFontWeight('bold');
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, PF_SOOV_PAIS.length).clearContent();
  sh.getRange(2, 1, read.length, PF_SOOV_PAIS.length).setValues(read);
  sh.getRange(2, 12, read.length, 1).setNumberFormat('dd.MM.yyyy HH:mm');

  // kalender (tulemused, dividendid): uued read õnnestunud päringutest, vanad jäävad alles
  var kv = PF_loeKalender_(), kread = [];
  for (var kk = 0; kk < tickerid.length; kk++) {
    var kt = tickerid[kk], ku = uus[kt], kvn = kv[kt];
    if (ku && ku.ok && ku.kal) kread.push([kt, ku.kal.tul, ku.kal.exd, ku.kal.divd, PF_tyhiVoiArv_(ku.kal.divA === null ? NaN : PF_umarda_(ku.kal.divA, 4)),
                                           PF_tyhiVoiArv_(ku.kal.divT === null ? NaN : PF_umarda_(ku.kal.divT, 4)), ku.kal.val, nyyd, '']);
    else if (kvn) kread.push([kt, kvn.tul, kvn.exd, kvn.divd, PF_tyhiVoiArv_(kvn.divA), PF_tyhiVoiArv_(kvn.divT), kvn.val, kvn.uuendatud, kvn.markus || '']);
    else kread.push([kt, '', '', '', '', '', '', nyyd, '']);
  }
  // Euroopa fondidel puudub Yahoo kokkuvõttes sageli dividend: arvuta hinnaajaloo dividendidest (viimased 12 kuud)
  var puudu = kread.filter(function (r) { return !(r[4] > 0); }).map(function (r) { return r[0]; });
  if (puudu.length) {
    var da = PF_divAjalugu_(puudu.map(PF_soovAllikas_));
    for (var dk = 0; dk < kread.length; dk++) {
      var dr = kread[dk], dx = da[PF_soovAllikas_(dr[0])];
      if (!dr[4] && dx && dx.divA > 0) {
        var hh = (hinnad[dr[0]] || {}).hind;
        dr[4] = PF_umarda_(dx.divA, 4); dr[6] = dx.val || dr[6] || (hinnad[dr[0]] || {}).valuuta || '';
        if (!(dr[5] > 0) && hh > 0 && (!dx.val || dx.val === (hinnad[dr[0]] || {}).valuuta)) dr[5] = PF_umarda_(dx.divA / hh, 4);
        if (!dr[2] && dx.jargmine) { dr[2] = dx.jargmine; dr[8] = 'ex-dividend hinnanguline (eelmine ' + dx.viimane + ')'; }
        else dr[8] = dr[8] || 'dividend hinnaajaloost';
      }
    }
  }
  var kh = ss.getSheetByName('Kalender');
  if (!kh) { kh = ss.insertSheet('Kalender'); kh.setFrozenRows(1); }
  kh.getRange(1, 1, 1, PF_KAL_PAIS.length).setValues([PF_KAL_PAIS]).setFontWeight('bold');
  if (kh.getLastRow() >= 2) kh.getRange(2, 1, kh.getLastRow() - 1, PF_KAL_PAIS.length).clearContent();
  if (kread.length) kh.getRange(2, 1, kread.length, PF_KAL_PAIS.length).setValues(kread);

  if (muutused.length) {
    var mh = ss.getSheetByName('Soovituste muutused');
    if (!mh) { mh = ss.insertSheet('Soovituste muutused'); mh.setFrozenRows(1); }
    mh.getRange(1, 1, 1, PF_SOOVM_PAIS.length).setValues([PF_SOOVM_PAIS]).setFontWeight('bold');
    mh.getRange(mh.getLastRow() + 1, 1, muutused.length, PF_SOOVM_PAIS.length).setValues(muutused);
    if (seaded.teemad.analyytikud && seaded.email) { try { PF_saadaSoovKiri_(muutused); } catch (me) { Logger.log('Kiri jäi saatmata: ' + me.message); } }
  }
  var logi = 'Soovitused: ' + (tickerid.length - vigu) + '/' + tickerid.length + ' uuendatud, muutusi ' + muutused.length;
  Logger.log(logi);
  return logi;
}

function PF_saadaSoovKiri_(muutused) {
  var saajad = (PF_SOOV.saajad || []).filter(function (x) { return /@/.test(String(x)); });
  if (!saajad.length) saajad = [Session.getEffectiveUser().getEmail()];
  if (!saajad.length || !saajad[0]) return;
  var nimi = function (k) { return PF_SOOV_NIMI[k] || '–'; };
  var suund = function (a, b) { return (PF_SOOV_TASE[b] || 9) < (PF_SOOV_TASE[a] || 9) ? '⬆' : (PF_SOOV_TASE[b] || 0) > (PF_SOOV_TASE[a] || 0) ? '⬇' : '•'; };
  var arv = function (x) { return typeof x === 'number' ? String(PF_umarda_(x, 2)).replace('.', ',') : '–'; };
  var lyhi = muutused.map(function (m) { return m[2] + (m[3] !== m[4] ? ' ' + nimi(m[4]) : ' siht ' + arv(m[8])); });
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px"><p>Analüütikute konsensus muutus:</p><table cellpadding="6" style="border-collapse:collapse">' +
    '<tr style="background:#eee"><th align="left">Aktsia</th><th align="left">Hinnang</th><th align="right">Sihthind</th><th align="left">Kellel</th></tr>' +
    muutused.map(function (m) {
      return '<tr><td><b>' + m[2] + '</b> <small>' + m[1] + '</small></td><td>' + suund(m[3], m[4]) + ' ' + nimi(m[3]) + ' → <b>' + nimi(m[4]) + '</b></td>' +
             '<td align="right">' + arv(m[7]) + ' → <b>' + arv(m[8]) + '</b></td><td>' + m[9] + '</td></tr>';
    }).join('') + '</table><p style="color:#888;font-size:12px">Allikas: Yahoo Finance konsensus. Detailid äpis ja Sheeti lehel "Soovituste muutused".</p></div>';
  MailApp.sendEmail({ to: saajad.join(','), subject: 'Portfell: ' + lyhi.slice(0, 3).join(', ') + (lyhi.length > 3 ? ' +' + (lyhi.length - 3) : ''),
                      htmlBody: html, name: 'Portfell' });
}

/* ================================================================ üldine teavitus */

/** Teavitus kõigisse sisse lülitatud kanalitesse, kui teema on lubatud. read: tekstiread. */
function PF_teavita_(teema, pealkiri, read, tags, prioriteet) {
  var se = PF_soovSeaded_(), logi = [];
  if (se.teemad[teema] === false) return 'teema ' + teema + ' on välja lülitatud';
  if (se.email) {
    try {
      var saajad = (PF_SOOV.saajad || []).filter(function (x) { return /@/.test(String(x)); });
      if (!saajad.length) saajad = [Session.getEffectiveUser().getEmail()];
      MailApp.sendEmail({ to: saajad.join(','), subject: 'Portfell: ' + pealkiri, name: 'Portfell',
                          htmlBody: '<div style="font-family:Arial,sans-serif;font-size:14px">' + read.map(function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }).join('<br>') + '</div>' });
      logi.push('e-kiri OK');
    } catch (me) { logi.push('e-kirja viga: ' + me.message); }
  }
  return logi.join(', ') || 'kanaleid pole';
}

/* ================================================================ häirekell */

/** Kord päevas: Fear & Greed (CNN), HY krediidivahe (FRED), S&P 500 200 päeva keskmine, VIX päevade loendur. */
function PF_uuendaTurgLisa_() {
  var prop = PropertiesService.getScriptProperties(), L = {}, logi = [];
  try { L = JSON.parse(prop.getProperty('PF_TURG_LISA') || '{}'); } catch (e) {}
  // CNN blokeerib Google'i serverid sageli (418/403). Esmalt proovitakse otse brauseri päistega,
  // siis GitHub Actionsi koopiat (stonks repo data/fg.json, sama meetod mis kodutahvlis).
  var fgLoe = function (j, allikas) {
    var fg = (j && j.fear_and_greed) || j || {}, sk = typeof fg.score === 'number' ? fg.score : fg.s;
    if (typeof sk !== 'number') return false;
    var nr = function (v) { return typeof v === 'number' ? PF_umarda_(v, 0) : null; };
    L.fg = { s: PF_umarda_(sk, 1), r: String(fg.rating || fg.r || ''), d: PF_paev_(new Date()),
             e: nr(fg.previous_close !== undefined ? fg.previous_close : fg.e), w: nr(fg.previous_1_week !== undefined ? fg.previous_1_week : fg.w),
             m: nr(fg.previous_1_month !== undefined ? fg.previous_1_month : fg.m), a: allikas, ts: fg.ts || fg.timestamp || '' };
    logi.push('F&G ' + L.fg.s + ' (' + allikas + ')'); return true;
  };
  var fgOk = false;
  try {
    var r = UrlFetchApp.fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', { muteHttpExceptions: true, headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://edition.cnn.com/', 'Origin': 'https://edition.cnn.com' } });
    if (r.getResponseCode() === 200) fgOk = fgLoe(JSON.parse(r.getContentText()), 'CNN');
    if (!fgOk) logi.push('F&G CNN: HTTP ' + r.getResponseCode());
  } catch (e1) { logi.push('F&G CNN: ' + String(e1.message || e1).slice(0, 60)); }
  if (!fgOk) {
    try {
      var rg = UrlFetchApp.fetch(PF_FG_GITHUB + '?t=' + Date.now(), { muteHttpExceptions: true });
      if (rg.getResponseCode() === 200) fgOk = fgLoe(JSON.parse(rg.getContentText()), 'GitHub');
      if (!fgOk) logi.push('F&G GitHub: HTTP ' + rg.getResponseCode());
    } catch (e1b) { logi.push('F&G GitHub: ' + String(e1b.message || e1b).slice(0, 60)); }
  }
  try {
    var r2 = UrlFetchApp.fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2', { muteHttpExceptions: true });
    var rid = String(r2.getContentText() || '').split(/\r?\n/), pts = [];
    for (var i = 1; i < rid.length; i++) { var c = rid[i].split(','), v = Number(c[1]); if (c[0] && isFinite(v) && c[1] !== '' && c[1] !== '.') pts.push({ d: c[0], v: v }); }
    if (pts.length) {
      var last = pts[pts.length - 1], piir = new Date(new Date(last.d).getTime() - 30 * 86400000).toISOString().slice(0, 10), v30 = null;
      for (var k = pts.length - 1; k >= 0; k--) if (pts[k].d <= piir) { v30 = pts[k].v; break; }
      L.hy = { v: last.v, v30: v30, d: last.d }; logi.push('HY ' + last.v);
    } else logi.push('HY: andmeid pole (HTTP ' + r2.getResponseCode() + ')');
  } catch (e2) { logi.push('HY: ' + String(e2.message || e2).slice(0, 60)); }
  try {
    var aj = PF_tooAjalugu_('^GSPC', Math.floor(Date.now() / 1000) - 420 * 86400);
    if (aj.ok && aj.read.length >= 200) { var vi = aj.read.slice(-200), sum = 0; for (var m = 0; m < vi.length; m++) sum += vi[m].c; L.ma200 = PF_umarda_(sum / 200, 2); logi.push('MA200 ' + L.ma200); }
  } catch (e3) { logi.push('MA200: ' + String(e3.message || e3).slice(0, 60)); }
  var vix = (PF_loeHinnad_()['^VIX'] || {}).hind, tana = PF_paev_(new Date());
  if (vix > 0 && L.vixKp !== tana) { L.vixPaevi = vix > 25 ? (L.vixPaevi || 0) + 1 : 0; L.vixKp = tana; }
  L.uuendatud = tana;
  prop.setProperty('PF_TURG_LISA', JSON.stringify(L));
  return 'Turu lisaandmed: ' + logi.join(', ');
}

/** Käivita see Apps Scripti redaktorist (rippmenüüst), et Fear & Greed kohe ära tuua ja logist allikat näha. */
function PF_proovFearGreed() { var t = PF_uuendaTurgLisa_(); Logger.log(t); return t; }

/** Häirekella seis praeguste hindade ja päevaste lisaandmete järgi (sinu reeglid). */
function PF_hairekellSeis_(hinnad) {
  var L = {};
  try { L = JSON.parse(PropertiesService.getScriptProperties().getProperty('PF_TURG_LISA') || '{}'); } catch (e) {}
  var sp = hinnad['^GSPC'] || {}, vx = hinnad['^VIX'] || {}, se = PF_soovSeaded_();
  var dd = sp.hind > 0 && sp.max52 > 0 ? Math.min(0, sp.hind / sp.max52 - 1) : null, vix = vx.hind > 0 ? vx.hind : null;
  var fg = L.fg || null, hy = L.hy || null, ma = L.ma200 || null, hyMuut = hy && hy.v30 !== null && hy.v30 !== undefined ? hy.v - hy.v30 : null;
  var etapp = 0;
  if (dd !== null && dd <= -0.10) etapp = 1;
  if (dd !== null && dd <= -0.20) etapp = 2;
  if ((dd !== null && dd <= -0.30) || (vix !== null && vix > 40)) etapp = 3;
  var akt = [];
  if (etapp >= 1) akt.push({ k: 'osta' + etapp, t: 'osta', tekst: ['', 'S&P 500 on tipust −10% või rohkem: kasuta puhvri 1. kolmandik', 'S&P 500 on tipust −20%: kasuta puhvri 2. kolmandik', 'S&P 500 −30% või VIX üle 40: kasuta ülejäänud puhver'][etapp] });
  if (fg && fg.s < 15) akt.push({ k: 'fg15', t: 'kinnitus', tekst: 'Fear & Greed ' + fg.s + ' (alla 15): äärmine hirm kinnitab ostusignaali' });
  if (vix !== null && vix > 25 && (L.vixPaevi || 0) >= 3 && ma && sp.hind < ma) akt.push({ k: 'vix25', t: 'hoiatus', tekst: 'VIX püsivalt üle 25 ja S&P 500 alla 200 päeva keskmise: ettevaatust' });
  if (hy && (hyMuut !== null && hyMuut >= 1.0)) akt.push({ k: 'hy', t: 'hoiatus', tekst: 'HY krediidivahe kasvas kuuga ' + PF_umarda_(hyMuut, 2) + ' pp (' + hy.v + '%): kriisihoiatus' });
  if (fg && fg.s > 85) akt.push({ k: 'fg85', t: 'hoiatus', tekst: 'Fear & Greed ' + fg.s + ' (üle 85): ära tee uusi riskiostusid' });
  var puhver = se.puhver || 0, osa = [0, 1 / 3, 2 / 3, 1][etapp];
  return { sp: { hind: sp.hind || null, tipp: sp.max52 || null, dd: dd, ma200: ma, allaMa: ma && sp.hind ? sp.hind < ma : null },
           vix: { v: vix, paevi: L.vixPaevi || 0 }, fg: fg, hy: hy ? { v: hy.v, muutus: hyMuut, d: hy.d } : null,
           etapp: etapp, aktiivsed: akt, puhver: puhver, kasuta: puhver ? PF_umarda_(puhver * osa, 0) : null, uuendatud: L.uuendatud || '' };
}

/** Teavitab, kui häirekella signaal lülitub sisse (sama signaal uuesti alles pärast seda, kui see vahepeal kadus). */
function PF_kontrolliHairekell_() {
  var seis = PF_hairekellSeis_(PF_loeHinnad_()), prop = PropertiesService.getScriptProperties(), olek = {};
  try { olek = JSON.parse(prop.getProperty('PF_HAIRE_OLEK') || '{}'); } catch (e) {}
  var uued = seis.aktiivsed.filter(function (a) { return !olek[a.k]; }), uusOlek = {};
  seis.aktiivsed.forEach(function (a) { uusOlek[a.k] = olek[a.k] || PF_paev_(new Date()); });
  prop.setProperty('PF_HAIRE_OLEK', JSON.stringify(uusOlek));
  if (!uued.length) return 'Häirekell: uusi signaale pole (' + seis.aktiivsed.length + ' aktiivset)';
  var osta = uued.some(function (a) { return a.t === 'osta'; }), read = uued.map(function (a) { return (a.t === 'hoiatus' ? '⚠ ' : '🔔 ') + a.tekst; });
  if (osta && seis.kasuta) read.push('Puhvrist kasutada kokku: ' + seis.kasuta + ' € (puhver ' + seis.puhver + ' €)');
  if (seis.sp.dd !== null) read.push('S&P 500 tipust ' + PF_umarda_(seis.sp.dd * 100, 1) + '%' + (seis.vix.v ? ', VIX ' + PF_umarda_(seis.vix.v, 1) : ''));
  return 'Häirekell: ' + uued.length + ' uut signaali, ' + PF_teavita_('hairekell', osta ? 'Häirekell: OSTUSIGNAAL' : 'Häirekell: hoiatus', read, [osta ? 'rotating_light' : 'warning'], osta ? 5 : 4);
}

/* ================================================================ kalender (tulemused, dividendid) */

var PF_KAL_PAIS = ['Ticker', 'Tulemused', 'Ex-dividend', 'Dividendi maksmine', 'Dividend aastas', 'Dividenditootlus', 'Valuuta', 'Uuendatud', 'Märkus'];
function PF_loeKalender_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Kalender'), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_KAL_PAIS.length).getValues();
  var kp = function (x) { return x instanceof Date ? PF_paev_(x) : String(x || '').slice(0, 10); };
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(); if (!t) continue;
    out[t] = { tul: kp(v[i][1]), exd: kp(v[i][2]), divd: kp(v[i][3]), divA: PF_num_(v[i][4]), divT: PF_num_(v[i][5]), val: String(v[i][6] || ''), uuendatud: v[i][7],
               markus: String(v[i][8] || '') };
  }
  return out;
}
/** Teavitus päev enne tulemusi ja ex-dividendi päeva (ainult kellegi portfellis olevad tickerid). */
function PF_kalendriTeavitus_() {
  var kal = PF_loeKalender_(), hinnad = PF_loeHinnad_(), omanik = PF_soovOmanikud_(hinnad), homme = PF_paev_(new Date(Date.now() + 86400000));
  var prop = PropertiesService.getScriptProperties(), tehtud = [];
  try { tehtud = JSON.parse(prop.getProperty('PF_KAL_TEHTUD') || '[]'); } catch (e) {}
  var read = [], uued = [];
  for (var t in kal) {
    if (!omanik[t] || omanik[t][0] === 'jälgin') continue;
    var kuva = (hinnad[t] || {}).kuva || PF_kuvanimi_(t), k = kal[t];
    if (k.tul === homme && tehtud.indexOf(t + ':tul:' + homme) < 0) { read.push('📊 ' + kuva + ': homme tulemused (' + omanik[t].join(', ') + ')'); uued.push(t + ':tul:' + homme); }
    if (k.exd === homme && tehtud.indexOf(t + ':exd:' + homme) < 0) { read.push('💶 ' + kuva + ': homme ex-dividend' + (k.divA > 0 ? ' (' + PF_umarda_(k.divA, 2) + ' ' + k.val + ' aastas)' : '') + ' – ' + omanik[t].join(', ')); uued.push(t + ':exd:' + homme); }
  }
  if (!read.length) return 'Kalender: homme sündmusi pole';
  prop.setProperty('PF_KAL_TEHTUD', JSON.stringify(tehtud.concat(uued).slice(-60)));
  return 'Kalender: ' + read.length + ' sündmust, ' + PF_teavita_('kalender', 'Homme: ' + read.length + ' sündmus' + (read.length > 1 ? 't' : ''), read, ['calendar'], 3);
}

/**
 * Dividendid Yahoo hinnaajaloost (events=div): viimase 12 kuu summa, viimane ex-päev ja hinnanguline järgmine
 * (viimane + tavaline vahe, nt kvartal). Tagastab {ticker: {divA, val, viimane, jargmine}}.
 */
function PF_divAjalugu_(tickerid) {
  var out = {}, now = Math.floor(Date.now() / 1000), alg = now - 800 * 86400;
  for (var i = 0; i < tickerid.length; i += PF_CFG.pakk) {
    var osa = tickerid.slice(i, i + PF_CFG.pakk), vastused;
    try {
      vastused = UrlFetchApp.fetchAll(osa.map(function (t) {
        return { url: 'https://query2.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(t) + '?period1=' + alg + '&period2=' + now + '&interval=1mo&events=div', muteHttpExceptions: true };
      }));
    } catch (e) { continue; }
    for (var k = 0; k < osa.length; k++) {
      try {
        if (vastused[k].getResponseCode() !== 200) continue;
        var res = JSON.parse(vastused[k].getContentText()).chart.result[0], ev = (res.events && res.events.dividends) || {}, list = [];
        for (var key in ev) if (ev[key].amount > 0) list.push({ t: ev[key].date, a: ev[key].amount });
        if (!list.length) continue;
        list.sort(function (a, b) { return a.t - b.t; });
        var aasta = list.filter(function (x) { return x.t >= now - 365 * 86400; }), summa = aasta.reduce(function (a, x) { return a + x.a; }, 0);
        if (!(summa > 0)) continue;
        var vahed = []; for (var j = 1; j < list.length; j++) vahed.push(list[j].t - list[j - 1].t);
        vahed.sort(function (a, b) { return a - b; });
        var vahe = vahed.length ? vahed[Math.floor(vahed.length / 2)] : 0, viimane = list[list.length - 1].t, jargmine = '';
        if (vahe > 20 * 86400) { var j2 = viimane; while (j2 + vahe < now) j2 += vahe; j2 += vahe; if (j2 - now < 400 * 86400) jargmine = PF_paev_(new Date(j2 * 1000)); }
        var val = String((res.meta && res.meta.currency) || '').toUpperCase();
        out[osa[k]] = { divA: val === 'GBP' && /^GBp$/.test(String(res.meta.currency)) ? summa / 100 : summa, val: val, viimane: PF_paev_(new Date(viimane * 1000)), jargmine: jargmine };
      } catch (e2) {}
    }
  }
  return out;
}

/* ================================================================ võrdlus: mis oleks olnud */

/** Kord päevas: alternatiivide nädala hinnad ja dividendid lehele "Võrdlus". */
function PF_uuendaVordlus_() {
  var alg = Math.floor(Date.UTC(2018, 0, 1) / 1000), now = Math.floor(Date.now() / 1000), read = [], logi = [];
  var alt = PF_CFG.vordlusAlt || [];
  for (var a = 0; a < alt.length; a++) {
    var t = alt[a].t, ok = false;
    for (var k = 0; k < 2 && !ok; k++) {
      try {
        var url = 'https://' + ['query1', 'query2'][k] + '.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(t) + '?period1=' + alg + '&period2=' + now + '&interval=1wk&events=div';
        var r = UrlFetchApp.fetchAll([{ url: url, muteHttpExceptions: true }])[0];
        if (r.getResponseCode() !== 200) { logi.push(t + ' HTTP ' + r.getResponseCode()); continue; }
        var res = JSON.parse(r.getContentText()).chart.result[0], ts = res.timestamp || [], cl = res.indicators.quote[0].close || [];
        var div = (res.events && res.events.dividends) || {}, divPaev = {};
        for (var dk in div) { var dd = Utilities.formatDate(new Date(div[dk].date * 1000), 'UTC', 'yyyy-MM-dd'); divPaev[dd] = (divPaev[dd] || 0) + div[dk].amount; }
        var rr = [];
        for (var i = 0; i < ts.length; i++) if (cl[i] !== null && cl[i] !== undefined) rr.push([t, Utilities.formatDate(new Date(ts[i] * 1000), 'UTC', 'yyyy-MM-dd'), PF_umarda_(cl[i], 4), 0]);
        for (var dp in divPaev) rr.push([t, dp, '', PF_umarda_(divPaev[dp], 4)]);
        rr.sort(function (x, y) { return x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0; });
        read = read.concat(rr); ok = true; logi.push(t + ' ' + rr.length + ' rida');
      } catch (e) { logi.push(t + ': ' + String(e.message || e).slice(0, 60)); }
    }
  }
  if (!read.length) return 'Võrdlus: ' + logi.join(', ');
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Võrdlus');
  if (!sh) { sh = ss.insertSheet('Võrdlus'); sh.setFrozenRows(1); }
  sh.getRange(1, 1, 1, 4).setValues([['Ticker', 'Kuupäev', 'Hind', 'Dividend']]).setFontWeight('bold');
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 4).clearContent();
  sh.getRange(2, 1, read.length, 4).setValues(read);
  return 'Võrdlus: ' + logi.join(', ');
}
function PF_loeVordlus_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Võrdlus'), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(), d = v[i][1] instanceof Date ? Utilities.formatDate(v[i][1], 'UTC', 'yyyy-MM-dd') : String(v[i][1]).slice(0, 10);
    if (!t || !d) continue;
    (out[t] = out[t] || []).push({ d: d, c: PF_num_(v[i][2]), div: PF_num_(v[i][3]) || 0 });
  }
  for (var k in out) out[k].sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  return out;
}
/**
 * Simuleerib rahavood [{d, eur}] alternatiivi: ost/müük nädala sulgemishinnaga, dividendid välja makstud (ei investeerita uuesti).
 * Tagastab {vaartus, div, kokku} või null, kui ajalugu ei kata algust.
 */
function PF_simuleeri_(voolud, seeria, hindNyyd) {
  var hinnad = seeria.filter(function (x) { return x.c > 0; });
  if (!hinnad.length || !voolud.length) return null;
  voolud = voolud.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  if (voolud[0].d < hinnad[0].d) return null;
  var yh = 0, raha = 0, vi = 0, viimane = hinnad[0].c;
  var tee = function (v, hind) { if (v.eur > 0) yh += v.eur / hind; else yh = Math.max(0, yh + v.eur / hind); };
  for (var i = 0; i < seeria.length; i++) {
    var x = seeria[i];
    if (x.div > 0 && yh > 0) raha += yh * x.div;          // dividend enne sama nädala oste
    if (x.c > 0) { viimane = x.c; while (vi < voolud.length && voolud[vi].d <= x.d) tee(voolud[vi++], x.c); }
  }
  var lopp = hindNyyd > 0 ? hindNyyd : viimane;
  while (vi < voolud.length) tee(voolud[vi++], lopp);
  return { vaartus: yh * lopp, div: raha, kokku: yh * lopp + raha };
}
/** Fikseeritud tootlus: põhiosa jääb samaks, intress makstakse välja (ei liitu). */
function PF_simuleeriFix_(voolud, maar, tana) {
  if (!voolud.length) return null;
  voolud = voolud.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  var pohi = 0, intress = 0, eel = new Date(voolud[0].d).getTime(), lopp = new Date(tana).getTime();
  for (var i = 0; i < voolud.length; i++) {
    var t = new Date(voolud[i].d).getTime();
    intress += pohi * maar * Math.max(0, t - eel) / (365.25 * 86400000); eel = t;
    pohi = Math.max(0, pohi + voolud[i].eur);
  }
  intress += pohi * maar * Math.max(0, lopp - eel) / (365.25 * 86400000);
  return { vaartus: pohi, div: intress, kokku: pohi + intress };
}
/** Netosissemaksete muutused ajaloo punktide vahel; aasta-punktide vool pannakse perioodi keskele. */
function PF_ajalooVoolud_(ajalugu) {
  var out = [], eel = null;
  for (var i = 0; i < ajalugu.length; i++) {
    var p = ajalugu[i]; if (!(p.s >= 0 || p.s < 0)) continue;
    var muut = p.s - (eel ? eel.s : 0);
    if (Math.abs(muut) >= 0.01) {
      var t1 = new Date(p.d).getTime(), t0 = eel ? new Date(eel.d).getTime() : t1 - 182 * 86400000;
      out.push({ d: new Date((t0 + t1) / 2).toISOString().slice(0, 10), eur: muut });
    }
    eel = p;
  }
  return out;
}

/* ================================================================ sihtjaotus, ostuaeg */

/** Grupi sihid konto kohta: {grupp: osakaal 0–1}. */
function PF_loeSihid_(konto) {
  try { var k = JSON.parse(PropertiesService.getScriptProperties().getProperty('PF_SIHID') || '{}'); return k[konto] || {}; } catch (e) { return {}; }
}
function PF_salvestaSihid_(konto, sihid) {
  konto = PF_konto_(konto);
  var prop = PropertiesService.getScriptProperties(), k = {}, puhas = {}, summa = 0;
  try { k = JSON.parse(prop.getProperty('PF_SIHID') || '{}'); } catch (e) {}
  for (var g in (sihid || {})) {
    var nimi = String(g).replace(/^[=+\-@\s]+/, '').trim().slice(0, 24), v = PF_num_(sihid[g]);
    if (!nimi || !(v > 0)) continue;
    if (v > 100) throw new Error('Siht ei saa olla üle 100%');
    puhas[nimi] = PF_umarda_(v / 100, 4); summa += v;
  }
  if (summa > 100.5) throw new Error('Sihtide summa on ' + PF_umarda_(summa, 1) + '% – peab olema kuni 100%');
  k[konto] = puhas;
  prop.setProperty('PF_SIHID', JSON.stringify(k));
  return puhas;
}
/** Kulla siht konto kohta: {u: troiuntse, y: 'oz'|'g'|'kg'}. Koondvaates summeeritakse kontode sihid. */
function PF_loeKullaSiht_(kontod) {
  var k = {}; try { k = JSON.parse(PropertiesService.getScriptProperties().getProperty('PF_KULLASIHT') || '{}'); } catch (e) {}
  var u = 0, y = null, mitu = 0;
  (kontod || []).forEach(function (n) { var x = k[n]; if (x && x.u > 0) { u += x.u; mitu++; y = y === null || y === x.y ? x.y : 'g'; } });
  return mitu ? { u: PF_umarda_(u, 6), y: y || 'g' } : null;
}
/** siht = arv valitud ühikus; 0 või tühi eemaldab sihi (äpp kasutab siis 1 kg). */
function PF_salvestaKullaSiht_(konto, siht, yhik) {
  konto = PF_konto_(konto);
  var prop = PropertiesService.getScriptProperties(), k = {};
  try { k = JSON.parse(prop.getProperty('PF_KULLASIHT') || '{}'); } catch (e) {}
  var v = PF_num_(siht), y = ({ oz: 'oz', g: 'g', kg: 'kg' })[String(yhik || 'kg')] || 'kg';
  if (!(v > 0)) { delete k[konto]; prop.setProperty('PF_KULLASIHT', JSON.stringify(k)); return null; }
  var u = y === 'oz' ? v : y === 'g' ? v / 31.1034768 : v * 1000 / 31.1034768;
  if (u > 100000) throw new Error('Siht on liiga suur');
  k[konto] = { u: PF_umarda_(u, 6), y: y };
  prop.setProperty('PF_KULLASIHT', JSON.stringify(k));
  return k[konto];
}
/** Algseisuna sisestatud ostude kuupäev (võrdluse jaoks): kõik selle konto ja tickeri "algseis" ostud. */
function PF_salvestaOstuaeg_(konto, ticker, kuupaev) {
  konto = PF_konto_(konto); ticker = String(ticker || '').trim().toUpperCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(kuupaev || ''))) throw new Error('Vigane kuupäev');
  var d = new Date(kuupaev + 'T12:00:00');
  if (d.getTime() > Date.now() || d.getFullYear() < 1990) throw new Error('Kuupäev peab olema minevikus');
  var sh = PF_leht_(PF_CFG.lehed.tehingud), viimane = sh.getLastRow(), muudetud = 0;
  var v = viimane >= 2 ? sh.getRange(2, 1, viimane - 1, PF_TEHING_PAIS.length).getValues() : [];
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][1]).trim() === konto && String(v[i][2]) === 'Ost' && String(v[i][3]).trim().toUpperCase() === ticker && String(v[i][10]).indexOf('algseis') === 0) {
      sh.getRange(i + 2, 1).setValue(d); muudetud++;
    }
  }
  PF__teh = null; if (!muudetud) throw new Error('Algseisu ostu ei leitud – kuupäeva saab muuta ainult algseisuna sisestatud positsioonil');
  return muudetud;
}

/* ================================================================ seadistus, triggerid, menüü */

function PF_seadista() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), L = PF_CFG.lehed, nimi;
  for (var k in L) {
    if (ss.getSheetByName(L[k])) throw new Error('Leht "' + L[k] + '" on juba olemas. Seadistus on mõeldud tühja faili jaoks.');
  }
  var teeLeht = function (nimi, pais) {
    var sh = ss.insertSheet(nimi);
    sh.getRange(1, 1, 1, pais.length).setValues([pais]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return sh;
  };
  var th = teeLeht(L.tehingud, PF_TEHING_PAIS);
  var hh = teeLeht(L.hinnad, PF_HIND_PAIS);
  var ph = teeLeht(L.positsioonid, PF_POS_PAIS);
  var ah = teeLeht(L.ajalugu, PF_AJALUGU_PAIS);
  var sh = teeLeht(L.seaded, ['Portfell', 'Vara', 'Väärtus €']);
  th.getRange(2, 1, 3000, 1).setNumberFormat('dd.MM.yyyy');
  ah.getRange(2, 1, 6000, 1).setNumberFormat('dd.MM.yyyy');
  hh.getRange(2, 11, 500, 1).setNumberFormat('dd.MM.yyyy HH:mm');
  ph.getRange(2, 12, 500, 1).setNumberFormat('0.00%');
  ph.getRange(2, 14, 500, 4).setNumberFormat('0.00%');

  // 1) tickerid Hinnad lehele ja esimene hinnapäring
  var tickerid = [], olemas = {};
  var lisa = function (t) { if (!olemas[t]) { olemas[t] = true; tickerid.push([t]); } };
  for (nimi in PF_CFG.algseis) {
    var pp = PF_CFG.algseis[nimi].positsioonid;
    for (var i = 0; i < pp.length; i++) { lisa(pp[i][0]); if (pp[i][1] !== 'EUR') lisa(PF_fxTicker_(pp[i][1])); }
  }
  lisa(PF_fxTicker_('USD'));
  for (var q = 0; q < PF_CFG.turg.length; q++) lisa(PF_CFG.turg[q]);
  hh.getRange(2, 1, tickerid.length, 1).setValues(tickerid);
  var logi = ['Hinnad: ' + PF_varskendaHinnad(true)];
  var hinnad = PF_loeHinnad_();

  // 2) algseisu tehingud
  var tana = new Date(), tehinguRead = [], ajalooRead = [], varad = [];
  for (nimi in PF_CFG.algseis) {
    var a = PF_CFG.algseis[nimi], kuluEur = 0, ostud = [];
    for (var j = 0; j < a.positsioonid.length; j++) {
      var p = a.positsioonid[j], kurss = PF_kurss_(p[1], hinnad), eur = p[3] * p[2] * kurss;
      kuluEur += eur;
      ostud.push([tana, nimi, 'Ost', p[0], p[3], p[2], p[1], PF_umarda_(kurss, 6), 0, PF_umarda_(eur, 2), 'algseis']);
    }
    // Vahe = varem realiseeritud kasum + dividendid − tasud, mis on juba positsioonidesse tagasi pandud.
    var korr = PF_umarda_(kuluEur + a.raha - a.netoSisse, 2);
    tehinguRead.push([tana, nimi, 'Sissemakse', '', '', '', 'EUR', 1, 0, a.netoSisse, 'algseis: netosissemaksed kokku']);
    tehinguRead.push([tana, nimi, 'Korrektsioon', '', '', '', 'EUR', 1, 0, korr, 'algseis: varasem realiseeritud kasum']);
    tehinguRead = tehinguRead.concat(ostud);
    ajalooRead = ajalooRead.concat(PF_ajalooRead_(nimi, a.ajalugu || []));
    for (var m = 0; m < (a.muudVarad || []).length; m++) varad.push([nimi, a.muudVarad[m], '']);
    logi.push(nimi + ': ' + a.positsioonid.length + ' positsiooni, soetusmaksumus ' + PF_umarda_(kuluEur, 0) +
              ' €, korrektsioon ' + korr + ' €');
  }
  if (tehinguRead.length) th.getRange(2, 1, tehinguRead.length, PF_TEHING_PAIS.length).setValues(tehinguRead);
  if (ajalooRead.length) ah.getRange(2, 1, ajalooRead.length, PF_AJALUGU_PAIS.length).setValues(ajalooRead);
  if (varad.length) sh.getRange(2, 1, varad.length, 3).setValues(varad);

  // 3) positsioonid ja esimene hetktõmmis
  PF_kirjutaPositsioonid_();
  for (nimi in PF_CFG.algseis) {
    try { logi.push(PF_hetktommisYks_(nimi)); } catch (e) { logi.push(nimi + ': hetktõmmis jäi tegemata – ' + e.message); }
  }
  try { logi.push(PF_paigaldaTriggerid()); } catch (te) { logi.push('Triggerid jäid paigaldamata (' + te.message + ') – käivita PF_paigaldaTriggerid()'); }
  Logger.log(logi.join('\n'));
  return logi.join('\n');
}

function PF_paigaldaTriggerid() {
  var t = ScriptApp.getProjectTriggers();
  for (var i = 0; i < t.length; i++) {
    var f = t[i].getHandlerFunction();
    if (f === 'PF_varskendaHinnad' || f === 'PF_hetktommis' || f === 'PF_uuendaSoovitused' || f === 'PF_nadalaKokkuvote') ScriptApp.deleteTrigger(t[i]);
  }
  ScriptApp.newTrigger('PF_varskendaHinnad').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('PF_hetktommis').timeBased().everyDays(1).atHour(23).inTimezone(PF_CFG.ajavoond).create();
  ScriptApp.newTrigger('PF_uuendaSoovitused').timeBased().everyDays(1).atHour(PF_SOOV.tund).inTimezone(PF_CFG.ajavoond).create();
  ScriptApp.newTrigger('PF_nadalaKokkuvote').timeBased().onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(10).inTimezone(PF_CFG.ajavoond).create();
  return 'Hinnad iga 15 min (paus 00–08), analüütikute soovitused kell ' + PF_SOOV.tund + ', hetktõmmis iga päev kell 23–24';
}

function PF_varskendaKohe() { return PF_varskendaHinnad(true); }

/** Saadab näidiskirja, et näha, kas teavitus jõuab telefoni. Annab ühtlasi kirja saatmise loa. */
function PF_proovikiri() {
  var m = [[new Date(), 'TEST', 'Proov', 'buy', 'strong_buy', 2.1, 1.4, 100, 120, 'proovikiri']], logi = [];
  var se = PF_soovSeaded_();
  if (se.email) { try { PF_saadaSoovKiri_(m); logi.push('e-kiri saadetud'); } catch (e) { logi.push('e-kiri EBAÕNNESTUS: ' + e.message); } }
  else logi.push('e-kiri on välja lülitatud');
  Logger.log(logi.join(', '));
  return logi.join(', ');
}

/** Äpist: teavituse lülitid. piir: protsentides. */
function PF_salvestaTeavitus_(q) {
  var prop = PropertiesService.getScriptProperties(), p = {};
  try { p = JSON.parse(prop.getProperty('PF_TEAVITUS') || '{}'); } catch (e) {}
  if (typeof q.email === 'boolean') p.email = q.email;
  delete p.ntfy; delete p.kanal;
  if (q.piir !== undefined && q.piir !== '') { var pr = PF_num_(q.piir); if (!(pr >= 5 && pr <= 50)) throw new Error('Sihthinna piir peab olema 5–50%'); p.piir = pr / 100; }
  if (q.teemad && typeof q.teemad === 'object') { p.teemad = p.teemad || {}; ['analyytikud', 'hairekell', 'kalender', 'hinnad', 'ohtu', 'nadal', 'kuu'].forEach(function (k) { if (typeof q.teemad[k] === 'boolean') p.teemad[k] = q.teemad[k]; }); }
  if (q.puhver !== undefined && q.puhver !== '') { var pu = PF_num_(q.puhver); if (!(pu >= 0 && pu < 1e8)) throw new Error('Puhver peab olema summa eurodes'); p.puhver = PF_umarda_(pu, 0); }
  prop.setProperty('PF_TEAVITUS', JSON.stringify(p));
  return PF_soovSeaded_();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Portfell')
    .addItem('Värskenda hinnad', 'PF_varskendaKohe')
    .addItem('Tee hetktõmmis', 'PF_hetktommis')
    .addItem('Uuenda analüütikute soovitused', 'PF_uuendaSoovitused')
    .addItem('Saada proovikiri', 'PF_proovikiri')
    .addToUi();
}

/* ================================================================ ETF-ide sisu (läbivaade) */
/*
 * Kord nädalas (kell 22 käivituses, kui andmed on üle 6 päeva vanad) küsitakse Yahoolt iga omatava fondi top 10 positsiooni
 * (quoteSummary moodul topHoldings) ja kirjutatakse lehele "ETF sisu". Andmepäringul jagatakse ETF-i väärtus kaalude järgi
 * ettevõtete vahel ja liidetakse otse omatavate aktsiatega. Sama ettevõtte aktsiaklassid (nt GOOGL ja GOOG) on üks rida.
 * Täielik sisu fondi väljastajalt (iShares CSV, Vanguard) võib hiljem tulla GitHub Actionsist samale lehele.
 */
var PF_ETF_LEHT = 'ETF sisu';
var PF_ETF_PAIS = ['ETF', 'Ettevõte', 'Sümbol', 'Kaal', 'Uuendatud', 'Allikas'];
// Sümbolid, mis tähendavad sama ettevõtet (muidu otsustab normaliseeritud nimi).
var PF_ETTEVOTE_ALIAS = { 'GOOG': 'alphabet', 'GOOGL': 'alphabet', 'ABEA': 'alphabet', 'ABEC': 'alphabet', 'BRK-A': 'berkshire hathaway', 'BRK-B': 'berkshire hathaway' };
var PF_NIMI_MYRA = ['inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited', 'plc', 'sa', 'ag', 'nv', 'se', 'asa', 'ab', 'oyj', 'spa',
                    'the', 'class', 'cl', 'a', 'b', 'c', 'adr', 'ads', 'holding', 'holdings', 'group', 'registered', 'shares', 'share', 'ord', 'ordinary', 'common', 'stock', 'reg', 'new'];

/** Ettevõtte võti ühendamiseks: alias sümboli järgi, muidu nimi ilma juriidilise vormi ja aktsiaklassita. */
function PF_ettevoteVoti_(symbol, nimi) {
  var s = String(symbol || '').toUpperCase().replace(/\.[A-Z]{1,3}$/, '');
  if (PF_ETTEVOTE_ALIAS[s]) return PF_ETTEVOTE_ALIAS[s];
  var sonad = String(nimi || symbol || '').toLowerCase().replace(/[.,'’()\/]/g, ' ').replace(/&/g, ' and ').split(/[\s\-]+/)
    .filter(function (w) { return w && PF_NIMI_MYRA.indexOf(w) < 0; });
  return sonad.join(' ') || s.toLowerCase();
}

/** Yahoo topHoldings: {ticker: {ok, tyyp, top:[{s, n, w}]} | {ok:false, viga}}. */
function PF_tooEtfSisu_(tickerid) {
  var tulem = {}, cr = PF_yahooCrumb_(false), jarel = tickerid.slice();
  for (var katse = 0; katse < 2 && jarel.length; katse++) {
    if (katse > 0) { Utilities.sleep(1500); cr = PF_yahooCrumb_(true); }
    var uuesti = [];
    for (var i = 0; i < jarel.length; i += PF_CFG.pakk) {
      if (i > 0) Utilities.sleep(400);
      var osa = jarel.slice(i, i + PF_CFG.pakk), vastused;
      try {
        vastused = UrlFetchApp.fetchAll(osa.map(function (t) {
          return { url: 'https://query2.finance.yahoo.com/v10/finance/quoteSummary/' + encodeURIComponent(t) + '?modules=topHoldings,quoteType,assetProfile&crumb=' + encodeURIComponent(cr.crumb),
                   muteHttpExceptions: true, headers: { Cookie: cr.cookie, 'User-Agent': 'Mozilla/5.0' } };
        }));
      } catch (e) { osa.forEach(function (t) { tulem[t] = { ok: false, viga: String(e.message || e).slice(0, 60) }; uuesti.push(t); }); continue; }
      for (var m = 0; m < osa.length; m++) {
        var t = osa[m], kood = vastused[m].getResponseCode();
        if (kood !== 200) { tulem[t] = { ok: false, viga: kood === 404 ? 'andmeid pole' : 'HTTP ' + kood }; if (kood === 401 || kood === 403 || kood === 429 || kood >= 500) uuesti.push(t); continue; }
        try {
          var j = JSON.parse(vastused[m].getContentText()), r = j.quoteSummary && j.quoteSummary.result && j.quoteSummary.result[0];
          if (!r) throw new Error('tühi vastus');
          var tyyp = String((r.quoteType && r.quoteType.quoteType) || ''), hold = (r.topHoldings && r.topHoldings.holdings) || [];
          var raw = function (x) { return x && typeof x === 'object' ? x.raw : x; };
          var top = hold.map(function (h) { return { s: String(h.symbol || ''), n: String(h.holdingName || h.symbol || ''), w: Number(raw(h.holdingPercent)) }; })
                        .filter(function (h) { return h.n && h.w > 0 && h.w < 1; });
          var sekt = {};                                          // fondil sektorite jaotus, aktsial üks sektor
          ((r.topHoldings && r.topHoldings.sectorWeightings) || []).forEach(function (o) { for (var k in o) { var w = Number(raw(o[k])); if (w > 0) sekt[PF_sektorVoti_(k)] = (sekt[PF_sektorVoti_(k)] || 0) + w; } });
          if (!Object.keys(sekt).length && r.assetProfile && r.assetProfile.sector) sekt[PF_sektorVoti_(r.assetProfile.sector)] = 1;
          tulem[t] = { ok: true, tyyp: tyyp, top: top, sekt: sekt, riik: (r.assetProfile && r.assetProfile.country) || '' };
        } catch (e2) { tulem[t] = { ok: false, viga: String(e2.message || e2).slice(0, 60) }; }
      }
    }
    jarel = uuesti;
  }
  return tulem;
}

/** Uuendab lehte "ETF sisu". sund = true küsib kohe, muidu ainult siis, kui viimasest korrast on üle 6 päeva. */
function PF_uuendaEtfSisu_(sund) {
  var prop = PropertiesService.getScriptProperties(), meta = {};
  try { meta = JSON.parse(prop.getProperty('PF_ETF_META') || '{}'); } catch (e) {}
  if (!sund && meta.ts && Date.now() - meta.ts < 6 * 86400000) return 'ETF sisu: värske (' + meta.d + ')';
  var hinnad = PF_loeHinnad_(), omanik = PF_soovOmanikud_(hinnad), tickerid = [];
  for (var t in omanik) if (omanik[t][0] !== 'jälgin' && PF_soovKolbab_(t, hinnad[t])) tickerid.push(t);
  if (!tickerid.length) return 'ETF sisu: positsioone pole';
  var toored = PF_tooEtfSisu_(tickerid), ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_ETF_LEHT);
  var vana = PF_loeEtfSisu_(), read = [], nyyd = new Date(), logi = [], fondid = 0, kasitsi = {};
  // Käsitsi lisatud read (Allikas ei alga sõnaga Yahoo ega VANA) jäävad alles ja nende fonde Yahoost üle ei kirjutata.
  for (var vt in vana) vana[vt].forEach(function (h) { if (!/^(Yahoo|VANA)/.test(h.a)) { kasitsi[vt] = true; read.push([vt, h.n, h.s, h.w, h.d, h.a]); } });
  for (var i = 0; i < tickerid.length; i++) {
    var tk = tickerid[i], u = toored[tk];
    if (kasitsi[tk]) { fondid++; logi.push(tk + ': käsitsi'); continue; }
    if (u && u.ok && u.top.length) {
      fondid++;
      u.top.forEach(function (h) { read.push([tk, h.n, h.s, PF_umarda_(h.w, 5), nyyd, 'Yahoo top 10']); });
      logi.push(tk + ' ' + u.top.length + ' (' + PF_umarda_(u.top.reduce(function (a, h) { return a + h.w; }, 0) * 100, 1) + '%)');
    } else if (u && u.ok) {
      if (/ETF|MUTUALFUND/.test(u.tyyp)) logi.push(tk + ': ' + u.tyyp + ', sisu puudub');
    } else {
      if (vana[tk]) vana[tk].forEach(function (h) { read.push([tk, h.n, h.s, h.w, h.d, 'VANA – ' + (u ? u.viga : 'puudub')]); });
      logi.push(tk + ': ' + (u ? u.viga : 'puudub'));
    }
  }
  if (!sh) sh = ss.insertSheet(PF_ETF_LEHT);
  sh.clearContents();
  sh.getRange(1, 1, 1, PF_ETF_PAIS.length).setValues([PF_ETF_PAIS]).setFontWeight('bold');
  if (read.length) { sh.getRange(2, 1, read.length, PF_ETF_PAIS.length).setValues(read); sh.getRange(2, 4, read.length, 1).setNumberFormat('0.00%'); }
  sh.setFrozenRows(1);
  prop.setProperty('PF_ETF_META', JSON.stringify({ ts: Date.now(), d: PF_paev_(nyyd) }));
  var sekLogi = '';
  try { sekLogi = PF_kirjutaSektorid_(tickerid, toored, nyyd); } catch (se) { sekLogi = 'sektorid: ' + se.message; }
  try { sekLogi += ', ' + PF_kirjutaRegioonid_(tickerid, toored, nyyd); } catch (re) { sekLogi += ', regioonid: ' + re.message; }
  return 'ETF sisu: ' + fondid + ' fondi' + (logi.length ? ' – ' + logi.join(', ') : '') + (sekLogi ? '; ' + sekLogi : '');
}

/** Käivita redaktorist: küsib ETF-ide sisu kohe ja näitab logis, milliste fondide kohta Yahoo andmeid andis. */
function PF_proovEtfSisu() { var t = PF_uuendaEtfSisu_(true); Logger.log(t); return t; }

/** Lehelt "ETF sisu": {ETF: [{n, s, w, d, k}]}. */
function PF_loeEtfSisu_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_ETF_LEHT), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_ETF_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(), w = PF_num_(v[i][3]);
    if (!t || !(w > 0)) continue;
    if (w > 1) w = PF_umarda_(w / 100, 6);                        // käsitsi sisestatud protsent
    (out[t] = out[t] || []).push({ n: String(v[i][1]), s: String(v[i][2]), w: w, d: v[i][4], a: String(v[i][5] || 'käsitsi'), k: PF_ettevoteVoti_(v[i][2], v[i][1]) });
  }
  return out;
}

/** Läbivaade: kui palju raha on igas ettevõttes otse + ETF-ide kaudu. Lisab pos-ridadele .sisu (ETF) ja .lv (aktsia). */
function PF_labivaade_(pos) {
  var sisu = PF_loeEtfSisu_();
  if (!Object.keys(sisu).length) return null;
  var r2 = function (x) { return PF_umarda_(x, 2); }, by = {}, kokku = 0, etfV = 0, teada = 0, etfid = [];
  var kirje = function (k, n) { return by[k] || (by[k] = { k: k, n: n, otse: 0, etf: [], kokku: 0, tk: [] }); };
  pos.forEach(function (p) { if (p.v > 0) kokku += p.v; });
  pos.forEach(function (p) {
    if (!(p.v > 0)) return;
    var s = sisu[p.t];
    if (s && s.length) {
      var katvus = 0; etfV += p.v;
      p.sisu = s.map(function (h) { return { n: h.n, w: PF_umarda_(h.w, 5), v: r2(p.v * h.w) }; });
      s.forEach(function (h) {
        var e = kirje(h.k, h.n), v = p.v * h.w, olemas = null;
        for (var q = 0; q < e.etf.length; q++) if (e.etf[q].t === p.t) olemas = e.etf[q];   // GOOGL + GOOG samas fondis
        if (olemas) olemas.v += v; else e.etf.push({ t: p.t, kuva: p.kuva, v: v });
        e.kokku += v; teada += v; katvus += h.w;
      });
      etfid.push({ t: p.t, kuva: p.kuva, v: r2(p.v), katvus: PF_umarda_(katvus, 4) });
      return;
    }
    if (/^\^|=[XF]$|-USD$|-EUR$/.test(p.t) || p.g === 'Indeksifondid') {        // krüpto ja sisuta fondid ei ole ettevõtted
      if (p.g === 'Indeksifondid') etfid.push({ t: p.t, kuva: p.kuva, v: r2(p.v), katvus: 0 });
      return;
    }
    var e2 = kirje(PF_ettevoteVoti_(p.t, p.nimi || p.kuva), p.kuva);
    if (!e2.tk.length) e2.n = p.kuva;                                           // oma kuvanimi on tuttavam
    e2.tk.push(p.t); e2.otse += p.v; e2.kokku += p.v;
  });
  var read = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.kokku - a.kokku; });
  read.forEach(function (e) {
    e.etf.sort(function (a, b) { return b.v - a.v; });
    if (e.tk.length && e.etf.length) {
      var etfSum = e.etf.reduce(function (a, x) { return a + x.v; }, 0);
      pos.forEach(function (p) { if (e.tk.indexOf(p.t) >= 0) p.lv = { etf: e.etf.map(function (x) { return { kuva: x.kuva, v: r2(x.v) }; }), etfKokku: r2(etfSum), kokku: r2(e.kokku), osa: kokku > 0 ? PF_umarda_(e.kokku / kokku, 4) : null }; });
    }
  });
  var meta = {}; try { meta = JSON.parse(PropertiesService.getScriptProperties().getProperty('PF_ETF_META') || '{}'); } catch (e) {}
  return {
    read: read.slice(0, 40).map(function (e) { return { n: e.n, otse: r2(e.otse), etf: e.etf.map(function (x) { return { t: x.t, kuva: x.kuva, v: r2(x.v) }; }), kokku: r2(e.kokku), osa: kokku > 0 ? PF_umarda_(e.kokku / kokku, 4) : null, oma: e.tk.length > 0 }; }),
    kokku: r2(kokku), etfV: r2(etfV), teada: r2(teada), etfid: etfid, uuendatud: meta.d || ''
  };
}

/* ================================================================ varuhinnad: GitHub + GOOGLEFINANCE */
/*
 * Kui Yahoo päring Apps Scriptist ebaõnnestub, otsitakse hinda järjekorras:
 *  1) leht "Hinnad GH" – GitHub Actions (scripts/hinnad.py) toob Yahoost teise IP pealt ja saadab siia (doPost, võti PF_GH_VOTI);
 *  2) leht "Hinnad GF" – GOOGLEFINANCE valemid (Google'i oma andmevoog). Veergu "GF kood" võib käsitsi parandada.
 * Varuhind võetakse ainult siis, kui see ei erine viimasest teadaolevast hinnast üle 2 korra (vale noteering / valuuta).
 * Häire: kui omatava tickeri viimane õnnestunud hind on vanem kui PF_HIND_VANA_TUNDI, tuleb teavitus (teema "hinnad") kord päevas.
 */
var PF_GH_LEHT = 'Hinnad GH';
var PF_GH_PAIS = ['Ticker', 'Nimi', 'Valuuta', 'Hind', 'Eelmine sulgemine', 'Nädal tagasi', 'Aasta algus', '52n max', '52n min', 'Saabunud', 'Staatus'];
var PF_GF_LEHT = 'Hinnad GF';
var PF_GF_PAIS = ['Ticker', 'GF kood', 'Hind', 'Eelmine sulgemine', 'Valuuta', '52n max', '52n min', 'Tehingu aeg'];
var PF_GH_VARSKE_MIN = 90;          // GitHubi hind kehtib nii mitu minutit pärast saabumist
var PF_HIND_VANA_TUNDI = 3;         // nii vana omatava tickeri hind annab hoiatuse

/** Yahoo ticker → GOOGLEFINANCE kood. Tühi = Google ei toeta (või ei tea). */
function PF_gfKood_(t) {
  t = String(t || '').trim().toUpperCase();
  var m;
  if ((m = t.match(/^([A-Z0-9]+)-(USD|EUR)$/))) return 'CURRENCY:' + m[1] + m[2];
  if ((m = t.match(/^([A-Z]{6})=X$/))) return 'CURRENCY:' + m[1];
  var ind = { '^GSPC': 'INDEXSP:.INX', '^VIX': 'INDEXCBOE:VIX', '^IXIC': 'INDEXNASDAQ:.IXIC', '^DJI': 'INDEXDJX:.DJI', '^GDAXI': 'INDEXDB:DAX', '^STOXX50E': 'INDEXSTOXX:SX5E' };
  if (ind[t]) return ind[t];
  if (/^\^|=F$/.test(t)) return '';
  var b = { DE: 'ETR', F: 'FRA', AS: 'AMS', PA: 'EPA', BR: 'EBR', MI: 'BIT', L: 'LON', SW: 'SWX', MC: 'BME', VI: 'VIE',
            HE: 'HEL', ST: 'STO', CO: 'CPH', OL: 'OSL', TO: 'TSE', T: 'TYO', HK: 'HKG' };
  if ((m = t.match(/^(.+)\.([A-Z]{1,3})$/))) return b[m[2]] ? b[m[2]] + ':' + m[1] : '';
  return t;                                                       // USA: Google leiab ise
}

/** Hoiab lehe "Hinnad GF" vastavuses tickerite nimekirjaga. Käsitsi muudetud GF kood jääb alles. */
function PF_uuendaGfLeht_(tickerid) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_GF_LEHT), vana = {};
  if (sh && sh.getLastRow() >= 2) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim()) vana[String(v[i][0]).trim()] = String(v[i][1]).trim();
    var sama = v.length === tickerid.length && tickerid.every(function (t, k) { return String(v[k][0]).trim() === t; });
    if (sama) return sh;
  }
  if (!sh) sh = ss.insertSheet(PF_GF_LEHT);
  sh.clearContents();
  sh.getRange(1, 1, 1, PF_GF_PAIS.length).setValues([PF_GF_PAIS]).setFontWeight('bold');
  var read = tickerid.map(function (t, k) {
    var kood = vana.hasOwnProperty(t) ? vana[t] : PF_gfKood_(t), r = k + 2;
    var f = function (atr) { return '=IF($B' + r + '="","",IFERROR(GOOGLEFINANCE($B' + r + ',"' + atr + '"),""))'; };
    return [t, kood, f('price'), f('closeyest'), f('currency'), f('high52'), f('low52'), f('tradetime')];
  });
  if (read.length) sh.getRange(2, 1, read.length, PF_GF_PAIS.length).setValues(read);
  sh.setFrozenRows(1);
  return sh;
}

/** {ticker: {hind, eelmine, valuuta, max52, min52, aeg, kood}} lehelt "Hinnad GF" (ainult need, millel on hind). */
function PF_loeGf_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_GF_LEHT), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  SpreadsheetApp.flush();
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_GF_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(), kood = String(v[i][1]).trim(), hind = typeof v[i][2] === 'number' ? v[i][2] : NaN;
    if (!t || !(hind > 0)) continue;
    var val = String(v[i][4] || '').trim().toUpperCase(), m = kood.match(/^CURRENCY:[A-Z0-9]*?([A-Z]{3})$/);
    if (!val && m) val = m[1];
    var jag = 1; if (val === 'GBX') { jag = 100; val = 'GBP'; }
    var nr = function (x) { return typeof x === 'number' && isFinite(x) && x > 0 ? x / jag : null; };
    out[t] = { hind: hind / jag, eelmine: nr(v[i][3]), valuuta: val, max52: nr(v[i][5]), min52: nr(v[i][6]), aeg: v[i][7] instanceof Date ? v[i][7] : null, kood: kood };
  }
  return out;
}

/** {ticker: {...Yahoo väljad, saabunud}} lehelt "Hinnad GH". */
function PF_loeGh_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_GH_LEHT), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_GH_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim();
    if (!t || String(v[i][10]) !== 'OK' || !(PF_num_(v[i][3]) > 0)) continue;
    out[t] = { nimi: v[i][1], valuuta: String(v[i][2]).trim().toUpperCase(), hind: PF_num_(v[i][3]), eelmine: PF_num_(v[i][4]), nadal: PF_num_(v[i][5]),
               algus: PF_num_(v[i][6]), max52: PF_num_(v[i][7]), min52: PF_num_(v[i][8]), saabunud: v[i][9] instanceof Date ? v[i][9] : null };
  }
  return out;
}

/** Varuhind ühele tickerile või null. v = vana rida Hinnad lehelt. */
function PF_varuHind_(t, v, gh, gf, nyyd) {
  var mojub = function (h) {                                     // kaitse vale noteeringu / valuuta vastu
    if (!(h > 0)) return false;
    if (!v || !(v.hind > 0)) return true;
    var s = h / v.hind; return s > 0.5 && s < 2;
  };
  var g = gh[t];
  if (g && g.saabunud && nyyd - g.saabunud < PF_GH_VARSKE_MIN * 60000 && mojub(g.hind) && (!v || !v.valuuta || !g.valuuta || g.valuuta === v.valuuta)) {
    return { nimi: g.nimi || (v && v.nimi) || '', valuuta: g.valuuta || (v && v.valuuta) || '', hind: g.hind, eelmine: g.eelmine, nadal: g.nadal,
             algus: g.algus, max52: g.max52, min52: g.min52, allikas: 'GitHub' };
  }
  var f = gf[t];
  if (f && mojub(f.hind) && (!v || !v.valuuta || !f.valuuta || f.valuuta === v.valuuta)) {
    var vv = v || {};
    return { nimi: vv.nimi || '', valuuta: f.valuuta || vv.valuuta || '', hind: f.hind, eelmine: f.eelmine || vv.eelmine, nadal: vv.nadal, algus: vv.algus,
             max52: f.max52 || vv.max52, min52: f.min52 || vv.min52, allikas: 'Google' };
  }
  return null;
}

/** Omatavad tickerid, mille viimane õnnestunud hind on vanem kui PF_HIND_VANA_TUNDI: [{t, kuva, u}]. */
function PF_vanadHinnad_(hinnad, omatavad, nyyd) {
  var out = [];
  for (var t in omatavad) {
    var h = hinnad[t], u = h && h.uuendatud instanceof Date ? h.uuendatud : null;
    if (!u || nyyd - u > PF_HIND_VANA_TUNDI * 3600000) out.push({ t: t, kuva: h ? h.kuva : PF_kuvanimi_(t), u: u });
  }
  return out;
}

/** Teavitus vanadest hindadest – kord päevas sama komplekti kohta; uuesti, kui komplekt muutub. */
function PF_hinnaHaire_(vanad) {
  var prop = PropertiesService.getScriptProperties(), eel = {};
  try { eel = JSON.parse(prop.getProperty('PF_HIND_HAIRE') || '{}'); } catch (e) {}
  var tana = PF_paev_(new Date()), sig = vanad.map(function (x) { return x.t; }).sort().join(',');
  if (!vanad.length) { if (eel.sig) prop.setProperty('PF_HIND_HAIRE', JSON.stringify({ d: tana, sig: '' })); return ''; }
  if (eel.sig === sig && eel.d === tana) return '';
  prop.setProperty('PF_HIND_HAIRE', JSON.stringify({ d: tana, sig: sig }));
  var aeg = function (u) { return u ? Utilities.formatDate(u, PF_CFG.ajavoond, 'dd.MM HH:mm') : 'puudub'; };
  return PF_teavita_('hinnad', 'Hinnad ei uuene (' + vanad.length + ')',
    vanad.map(function (x) { return x.kuva + ' – viimati ' + aeg(x.u); }).concat(['Yahoo, GitHub ja Google Finance ei andnud värsket hinda. Vaata lehte Hinnad, veerg Staatus.']),
    ['warning'], 4);
}

/* ---------- GitHub Actions liides (salajane võti PF_GH_VOTI) ---------- */

function PF_ghVoti_(v) {
  if (!PF_GH_VOTI || String(PF_GH_VOTI).length < 16) throw new Error('PF_GH_VOTI on seadmata (vähemalt 16 märki)');
  if (String(v || '') !== String(PF_GH_VOTI)) throw new Error('Vale võti');
}
/** GitHubile: millised tickerid tuua. */
function PF_ghTickerid_() { return { tickerid: PF_loeHinnad_()._jarjekord }; }

/** GitHubilt: {hinnad: {t: {nimi, valuuta, hind, eelmine, nadal, algus, max52, min52}}, vead: {t: tekst}} → leht "Hinnad GH". */
function PF_ghSalvesta_(keha) {
  var h = keha.hinnad || {}, vead = keha.vead || {}, nyyd = new Date(), read = [], arv = function (x) { return typeof x === 'number' && isFinite(x) ? x : ''; };
  Object.keys(h).forEach(function (t) {
    var x = h[t] || {}; if (!(x.hind > 0)) return;
    read.push([String(t).slice(0, 20), String(x.nimi || '').slice(0, 80), String(x.valuuta || '').slice(0, 4).toUpperCase(), x.hind, arv(x.eelmine), arv(x.nadal), arv(x.algus), arv(x.max52), arv(x.min52), nyyd, 'OK']);
  });
  Object.keys(vead).forEach(function (t) { if (!h[t]) read.push([String(t).slice(0, 20), '', '', '', '', '', '', '', '', nyyd, 'VIGA – ' + String(vead[t]).slice(0, 60)]); });
  if (read.length > 500) throw new Error('Liiga palju ridu');
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_GH_LEHT) || ss.insertSheet(PF_GH_LEHT);
  sh.clearContents();
  sh.getRange(1, 1, 1, PF_GH_PAIS.length).setValues([PF_GH_PAIS]).setFontWeight('bold');
  if (read.length) sh.getRange(2, 1, read.length, PF_GH_PAIS.length).setValues(read);
  sh.setFrozenRows(1);
  PF_vmTyhjenda_();
  return { ok: true, read: read.length };
}

function doPost(e) {
  var out;
  try {
    var keha = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    PF_ghVoti_(keha.v);
    if (keha.a === 'ghHinnad') out = PF_ghSalvesta_(keha);
    else throw new Error('Tundmatu tegevus');
  } catch (err) { out = { viga: String(err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Käivita redaktorist: loob/uuendab lehe "Hinnad GF" ja võrdleb Google'i hindu Yahoo omadega. Näitab ka GitHubi lehe seisu. */
function PF_proovVaruHinnad() {
  var hinnad = PF_loeHinnad_(), t = hinnad._jarjekord;
  PF_uuendaGfLeht_(t); SpreadsheetApp.flush(); Utilities.sleep(4000);
  var gf = PF_loeGf_(), gh = PF_loeGh_(), ok = [], halb = [], puudub = [];
  t.forEach(function (x) {
    var y = hinnad[x], g = gf[x];
    if (!g) { puudub.push(x + (PF_gfKood_(x) ? '' : ' (koodi pole)')); return; }
    var d = y && y.hind > 0 ? (g.hind / y.hind - 1) * 100 : null;
    (d !== null && Math.abs(d) > 3 ? halb : ok).push(x + (d !== null ? ' ' + (d >= 0 ? '+' : '') + PF_umarda_(d, 1) + '%' : ''));
  });
  var ghAeg = null; for (var k in gh) if (gh[k].saabunud && (!ghAeg || gh[k].saabunud > ghAeg)) ghAeg = gh[k].saabunud;
  var s = 'GOOGLEFINANCE: ' + ok.length + '/' + t.length + ' sobib' + (ok.length ? ' (' + ok.join(', ') + ')' : '') +
          (halb.length ? '\nErineb Yahoost üle 3% (kontrolli GF koodi): ' + halb.join(', ') : '') +
          (puudub.length ? '\nGoogle ei leia: ' + puudub.join(', ') : '') +
          '\nGitHub: ' + (ghAeg ? Object.keys(gh).length + ' hinda, viimati ' + Utilities.formatDate(ghAeg, PF_CFG.ajavoond, 'dd.MM HH:mm') : 'andmeid pole veel saabunud');
  Logger.log(s); return s;
}

/* ================================================================ sektorid */
var PF_SEKT_LEHT = 'Sektorid';
var PF_SEKT_PAIS = ['Ticker', 'Sektor', 'Kaal', 'Uuendatud', 'Allikas'];
var PF_SEKTOR_NIMI = { technology: 'Tehnoloogia', communication_services: 'Side ja meedia', financial_services: 'Finants', consumer_cyclical: 'Tarbekaubad',
  consumer_defensive: 'Esmatarbekaubad', healthcare: 'Tervishoid', industrials: 'Tööstus', energy: 'Energia', utilities: 'Kommunaal',
  realestate: 'Kinnisvara', basic_materials: 'Toorained', kruepto: 'Krüpto', muu: 'Muu / teadmata' };

/** Yahoo sektori nimi või võti → ühtne võti (nt "Communication Services" → communication_services). */
function PF_sektorVoti_(x) {
  var k = String(x || '').toLowerCase().trim().replace(/[\s\-]+/g, '_');
  if (k === 'real_estate') k = 'realestate';
  if (k === 'financial' || k === 'financials') k = 'financial_services';
  if (k === 'health_care') k = 'healthcare';
  return PF_SEKTOR_NIMI[k] ? k : 'muu';
}

/** Kirjutab lehe "Sektorid" Yahoo andmetest. Käsitsi read (Allikas ≠ Yahoo) jäävad alles ja nende tickerit üle ei kirjutata. */
function PF_kirjutaSektorid_(tickerid, toored, nyyd) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_SEKT_LEHT), read = [], kasitsi = {}, vana = PF_loeSektorid_(), mitu = 0;
  for (var vt in vana) vana[vt].forEach(function (x) { if (!/^(Yahoo|VANA)/.test(x.a)) { kasitsi[vt] = true; read.push([vt, PF_SEKTOR_NIMI[x.k] || x.k, x.w, x.d, x.a]); } });
  tickerid.forEach(function (t) {
    if (kasitsi[t]) return;
    var u = toored[t];
    if (u && u.ok && u.sekt && Object.keys(u.sekt).length) {
      mitu++;
      Object.keys(u.sekt).forEach(function (k) { read.push([t, PF_SEKTOR_NIMI[k], PF_umarda_(u.sekt[k], 5), nyyd, 'Yahoo']); });
    } else if (vana[t]) vana[t].forEach(function (x) { read.push([t, PF_SEKTOR_NIMI[x.k] || x.k, x.w, x.d, 'VANA']); });
  });
  if (!sh) sh = ss.insertSheet(PF_SEKT_LEHT);
  sh.clearContents();
  sh.getRange(1, 1, 1, PF_SEKT_PAIS.length).setValues([PF_SEKT_PAIS]).setFontWeight('bold');
  if (read.length) { sh.getRange(2, 1, read.length, PF_SEKT_PAIS.length).setValues(read); sh.getRange(2, 3, read.length, 1).setNumberFormat('0.0%'); }
  sh.setFrozenRows(1);
  return 'sektorid ' + mitu + ' tickerile';
}

/** Lehelt "Sektorid": {ticker: [{k, w, d, a}]}. Sektori võib kirjutada eesti või inglise keeles. */
function PF_loeSektorid_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_SEKT_LEHT), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var tagasi = {}; for (var k in PF_SEKTOR_NIMI) tagasi[PF_SEKTOR_NIMI[k].toLowerCase()] = k;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_SEKT_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(), nimi = String(v[i][1]).trim(), w = PF_num_(v[i][2]);
    if (!t || !nimi || !(w > 0)) continue;
    if (w > 1) w = PF_umarda_(w / 100, 6);
    (out[t] = out[t] || []).push({ k: tagasi[nimi.toLowerCase()] || PF_sektorVoti_(nimi), w: w, d: v[i][3], a: String(v[i][4] || 'käsitsi') });
  }
  return out;
}

/** Portfelli sektorite jaotus (läbivaatena) + võrdlus VWRL-iga, kui see on lehel. */
function PF_sektorid_(pos) {
  var sek = PF_loeSektorid_(), by = {}, kokku = 0, teada = 0;
  if (!Object.keys(sek).length) return null;
  pos.forEach(function (p) {
    if (!(p.v > 0)) return;
    kokku += p.v;
    if (/-USD$|-EUR$/.test(p.t)) { by.kruepto = (by.kruepto || 0) + p.v; teada += p.v; return; }
    var s = sek[p.t], sum = 0;
    if (s) s.forEach(function (x) { by[x.k] = (by[x.k] || 0) + p.v * x.w; sum += x.w; });
    sum = Math.min(sum, 1); teada += p.v * sum;
    if (sum < 0.999) by.muu = (by.muu || 0) + p.v * (1 - sum);
  });
  if (!(kokku > 0)) return null;
  var vrd = {}, vw = sek['VWRL.AS'] || sek['VWRL.L'] || sek['VWRL.MI'] || null;
  if (vw) { var vsum = 0; vw.forEach(function (x) { vrd[x.k] = (vrd[x.k] || 0) + x.w; vsum += x.w; }); if (vsum < 0.999) vrd.muu = 1 - vsum; }
  var read = Object.keys(by).map(function (k) { return { k: k, n: PF_SEKTOR_NIMI[k] || k, v: PF_umarda_(by[k], 2), osa: PF_umarda_(by[k] / kokku, 4), vwrl: vw ? PF_umarda_(vrd[k] || 0, 4) : null }; })
    .sort(function (a, b) { return (a.k === 'muu') - (b.k === 'muu') || b.v - a.v; });
  return { read: read, kokku: PF_umarda_(kokku, 2), katvus: PF_umarda_(teada / kokku, 4), vordlus: vw ? 'VWRL' : '' };
}

/* ================================================================ regioonid ja valuutad */
/*
 * Ühik = piirkond, millel on üks valuuta (nt Euroala → EUR, Ühendkuningriik → GBP). Regioonide plokk liidab ühikud
 * suuremateks piirkondadeks, valuutade plokk näitab ühikute valuutat. Aktsiad saavad riigi Yahoo assetProfile'ist,
 * fondid vaikimisi jaotuse allolevast tabelist (allikad: Vanguard 30.09.2026, justETF 31.08.2026; "muu" osa hinnanguline).
 * Leht "Regioonid" on käsitsi parandatav: rida Allikaga "käsitsi" jääb alles ja selle tickeri vaikeväärtusi ei kirjutata üle.
 */
var PF_REG_LEHT = 'Regioonid';
var PF_REG_PAIS = ['Ticker', 'Piirkond', 'Kaal', 'Uuendatud', 'Allikas'];
var PF_REG_YHIK = {   // võti: [nimi lehel, regioon, valuuta]
  US: ['USA', 'pohja_ameerika', 'USD'], CA: ['Kanada', 'pohja_ameerika', 'CAD'],
  EZ: ['Euroala', 'euroopa', 'EUR'], GB: ['Ühendkuningriik', 'euroopa', 'GBP'], CH: ['Šveits', 'euroopa', 'CHF'],
  NORD: ['Põhjamaad (v.a Soome)', 'euroopa', 'SEK/DKK/NOK'], EUMUU: ['Muu Euroopa', 'euroopa', 'muu Euroopa'],
  JP: ['Jaapan', 'jaapan', 'JPY'], ASIA: ['Aasia (v.a Jaapan ja India)', 'aasia', 'Aasia valuutad'], IN: ['India', 'india', 'INR'],
  OC: ['Austraalia ja Uus-Meremaa', 'okeaania', 'AUD/NZD'], LATAM: ['Ladina-Ameerika', 'latam', 'Ladina-Ameerika'], MUU: ['Muu', 'muu', 'muu']
};
var PF_REGIOON_NIMI = { pohja_ameerika: 'Põhja-Ameerika', euroopa: 'Euroopa', jaapan: 'Jaapan', aasia: 'Aasia (v.a Jaapan, India)', india: 'India',
  okeaania: 'Austraalia ja Okeaania', latam: 'Ladina-Ameerika', muu: 'Muu / teadmata', kruepto: 'Krüpto' };
var PF_REG_VAIKIMISI = {   // fondi jaotus ühikutes; summa 1
  'VWRL': { allikas: 'Vanguard 30.09.2026', j: { US: 0.6224, CA: 0.0291, EZ: 0.0734, GB: 0.0312, CH: 0.0188, NORD: 0.015, JP: 0.0606, ASIA: 0.1001, IN: 0.015, OC: 0.0158, LATAM: 0.008, MUU: 0.0106 } },
  'EUN1': { allikas: 'justETF 31.08.2026', j: { GB: 0.2352, CH: 0.1807, EZ: 0.5241, NORD: 0.06 } },
  'EXSH': { allikas: 'justETF 31.08.2026', j: { GB: 0.2851, EZ: 0.6029, NORD: 0.072, EUMUU: 0.04 } },
  'IQQF': { allikas: 'justETF 31.08.2026', j: { ASIA: 1 } },
  'IQQX': { allikas: 'justETF 31.08.2026', j: { OC: 0.4589, ASIA: 0.4506, JP: 0.0905 } },
  'FLXI': { allikas: 'Franklin FTSE India', j: { IN: 1 } }
};
var PF_RIIK_YHIK = {
  'united states': 'US', 'usa': 'US', 'canada': 'CA', 'united kingdom': 'GB', 'jersey': 'GB', 'guernsey': 'GB', 'isle of man': 'GB', 'switzerland': 'CH',
  'denmark': 'NORD', 'sweden': 'NORD', 'norway': 'NORD', 'iceland': 'NORD', 'japan': 'JP', 'india': 'IN', 'australia': 'OC', 'new zealand': 'OC',
  'china': 'ASIA', 'hong kong': 'ASIA', 'taiwan': 'ASIA', 'south korea': 'ASIA', 'korea': 'ASIA', 'singapore': 'ASIA', 'thailand': 'ASIA', 'malaysia': 'ASIA',
  'indonesia': 'ASIA', 'philippines': 'ASIA', 'vietnam': 'ASIA', 'macau': 'ASIA',
  'brazil': 'LATAM', 'mexico': 'LATAM', 'argentina': 'LATAM', 'chile': 'LATAM', 'colombia': 'LATAM', 'peru': 'LATAM', 'uruguay': 'LATAM',
  'poland': 'EUMUU', 'czech republic': 'EUMUU', 'czechia': 'EUMUU', 'hungary': 'EUMUU', 'romania': 'EUMUU', 'bulgaria': 'EUMUU', 'turkey': 'MUU'
};
['germany', 'france', 'netherlands', 'spain', 'italy', 'ireland', 'belgium', 'finland', 'austria', 'portugal', 'luxembourg', 'greece', 'estonia',
 'latvia', 'lithuania', 'slovakia', 'slovenia', 'croatia', 'malta', 'cyprus'].forEach(function (r) { PF_RIIK_YHIK[r] = 'EZ'; });

/** Ühiku võti lehel olevast nimest või võtmest. */
function PF_regYhik_(x) {
  var s = String(x || '').trim();
  if (PF_REG_YHIK[s.toUpperCase()]) return s.toUpperCase();
  for (var k in PF_REG_YHIK) if (PF_REG_YHIK[k][0].toLowerCase() === s.toLowerCase()) return k;
  return PF_RIIK_YHIK[s.toLowerCase()] || 'MUU';
}
function PF_regVaikimisi_(t) { return PF_REG_VAIKIMISI[String(t).toUpperCase().replace(/\.[A-Z]{1,3}$/, '')] || null; }

/** Kirjutab lehe "Regioonid": käsitsi read alles, fondid vaikejaotusest, aktsiad Yahoo riigist. */
function PF_kirjutaRegioonid_(tickerid, toored, nyyd) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_REG_LEHT), read = [], kasitsi = {}, vana = PF_loeRegioonid_(), mitu = 0;
  for (var vt in vana) vana[vt].forEach(function (x) { if (!/^(Yahoo|VANA|vaikimisi)/.test(x.a)) { kasitsi[vt] = true; read.push([vt, PF_REG_YHIK[x.k][0], x.w, x.d, x.a]); } });
  tickerid.forEach(function (t) {
    if (kasitsi[t] || /-USD$|-EUR$|=X$|=F$|^\^/.test(t)) return;
    var vk = PF_regVaikimisi_(t), u = toored[t];
    if (vk) { mitu++; Object.keys(vk.j).forEach(function (k) { read.push([t, PF_REG_YHIK[k][0], vk.j[k], nyyd, 'vaikimisi – ' + vk.allikas]); }); }
    else if (u && u.ok && u.riik && !/ETF|MUTUALFUND/.test(u.tyyp)) { mitu++; read.push([t, PF_REG_YHIK[PF_regYhik_(u.riik)][0], 1, nyyd, 'Yahoo (' + u.riik + ')']); }
    else if (vana[t]) vana[t].forEach(function (x) { read.push([t, PF_REG_YHIK[x.k][0], x.w, x.d, 'VANA']); });
  });
  if (!sh) sh = ss.insertSheet(PF_REG_LEHT);
  sh.clearContents();
  sh.getRange(1, 1, 1, PF_REG_PAIS.length).setValues([PF_REG_PAIS]).setFontWeight('bold');
  if (read.length) { sh.getRange(2, 1, read.length, PF_REG_PAIS.length).setValues(read); sh.getRange(2, 3, read.length, 1).setNumberFormat('0.0%'); }
  sh.setFrozenRows(1);
  return 'regioonid ' + mitu + ' tickerile';
}

/** Lehelt "Regioonid": {ticker: [{k (ühik), w, d, a}]}. */
function PF_loeRegioonid_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_REG_LEHT), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_REG_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var t = String(v[i][0]).trim(), w = PF_num_(v[i][2]);
    if (!t || !String(v[i][1]).trim() || !(w > 0)) continue;
    if (w > 1) w = PF_umarda_(w / 100, 6);
    (out[t] = out[t] || []).push({ k: PF_regYhik_(v[i][1]), w: w, d: v[i][3], a: String(v[i][4] || 'käsitsi') });
  }
  return out;
}

/** Regioonide ja valuutade jaotus läbivaatena + võrdlus VWRL-iga. */
function PF_regioonid_(pos) {
  var reg = PF_loeRegioonid_(), yh = {}, kokku = 0, teada = 0, kr = 0;
  if (!Object.keys(reg).length) return null;
  pos.forEach(function (p) {
    if (!(p.v > 0)) return;
    kokku += p.v;
    if (/-USD$|-EUR$/.test(p.t)) { kr += p.v; teada += p.v; return; }
    var r = reg[p.t], sum = 0;
    if (!r) { var vk = PF_regVaikimisi_(p.t); if (vk) r = Object.keys(vk.j).map(function (k) { return { k: k, w: vk.j[k] }; }); }
    if (r) r.forEach(function (x) { yh[x.k] = (yh[x.k] || 0) + p.v * x.w; sum += x.w; });
    sum = Math.min(sum, 1); teada += p.v * sum;
    if (sum < 0.999) yh.MUU = (yh.MUU || 0) + p.v * (1 - sum);
  });
  if (!(kokku > 0)) return null;
  var vw = reg['VWRL.AS'] || reg['VWRL.L'] || reg['VWRL.MI'] || null, vyh = {};
  if (!vw) { var vd = PF_REG_VAIKIMISI.VWRL; vw = Object.keys(vd.j).map(function (k) { return { k: k, w: vd.j[k] }; }); }
  vw.forEach(function (x) { vyh[x.k] = (vyh[x.k] || 0) + x.w; });
  var koonda = function (indeks) {                                 // indeks 1 = regioon, 2 = valuuta
    var by = {}, vb = {};
    Object.keys(yh).forEach(function (k) { var g = PF_REG_YHIK[k][indeks]; by[g] = (by[g] || 0) + yh[k]; });
    Object.keys(vyh).forEach(function (k) { var g = PF_REG_YHIK[k][indeks]; vb[g] = (vb[g] || 0) + vyh[k]; });
    if (kr > 0) by.kruepto = kr;
    var muu = indeks === 1 ? 'muu' : 'muu';
    return Object.keys(by).map(function (g) {
      return { k: g, n: indeks === 1 ? (PF_REGIOON_NIMI[g] || g) : (g === 'kruepto' ? 'Krüpto' : g === 'muu' ? 'Muu / teadmata' : g),
               v: PF_umarda_(by[g], 2), osa: PF_umarda_(by[g] / kokku, 4), vwrl: PF_umarda_(vb[g] || 0, 4) };
    }).sort(function (a, b) { return (a.k === muu) - (b.k === muu) || b.v - a.v; });
  };
  return { regioonid: koonda(1), valuutad: koonda(2), kokku: PF_umarda_(kokku, 2), katvus: PF_umarda_(teada / kokku, 4), vordlus: 'VWRL' };
}

/* ================================================================ kokkuvõtted: õhtu, nädal ja kuu (e-kiri) */
/*
 * Õhtune lühike e-kiri: iga USA kauplemispäeva õhtul PF_hetktommis lõpus (~23 Tallinna aja järgi, pärast USA sulgemist).
 * Nädala kokkuvõte: laupäeval kell 10 (trigger PF_nadalaKokkuvote) – e-kiri.
 * Kuu kokkuvõte: kuu viimasel USA kauplemispäeval PF_hetktommis lõpus – e-kiri.
 * Teemad (äpi teavituste seadetes): ohtu, nadal, kuu. Uudised: Google News RSS (inglise keeles).
 * Testimiseks redaktorist: PF_proovOhtu, PF_proovNadal, PF_proovKuu (saadavad kohe, sõltumata päevast).
 */
var PF_KV = {
  appUrl: 'https://raimoliiza-bot.github.io/stonks/',
  turg: [['^GSPC', 'S&P 500', ''], ['GC=F', 'Kuld', ' $'], ['BTC-USD', 'BTC', ' $']],
  uudisteAktsiaid: 5,      // mitme suurima üksikaktsia uudised
  uudiseidTeemal: 2,
  nadalUudiseidKontol: 5   // nädalakirjas: mitme enim liikunud aktsia alla pannakse pealkiri (konto kohta)
};
// NYSE pühad (turg suletud). Uuenda kord aastas.
var PF_USA_PUHAD = ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
                    '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'];

function PF_kauplemisPaev_(d) {
  var wd = Number(Utilities.formatDate(d, PF_CFG.ajavoond, 'u'));      // 1 = E … 7 = P
  return wd <= 5 && PF_USA_PUHAD.indexOf(PF_paev_(d)) < 0;
}
function PF_kuuViimaneKauplemisPaev_(d) {
  if (!PF_kauplemisPaev_(d)) return false;
  var kuu = Utilities.formatDate(d, PF_CFG.ajavoond, 'MM');
  for (var i = 1; i <= 7; i++) {
    var j = new Date(d.getTime() + i * 86400000);
    if (Utilities.formatDate(j, PF_CFG.ajavoond, 'MM') !== kuu) return true;
    if (PF_kauplemisPaev_(j)) return false;
  }
  return true;
}
function PF_kvNr_(x, k) {
  if (typeof x !== 'number' || !isFinite(x)) return '–';
  var s = Math.abs(x).toFixed(k || 0).split('.');
  return (x < 0 ? '−' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (s[1] ? ',' + s[1] : '');
}
function PF_kvPr_(x) { return typeof x === 'number' && isFinite(x) ? (x >= 0 ? '+' : '') + PF_kvNr_(x * 100, Math.abs(x) < 0.1 ? 1 : 0).replace(/^\+?−/, '−') + '%' : '–'; }
function PF_kvEur_(x) { return typeof x === 'number' && isFinite(x) ? (x >= 0 ? '+' : '') + PF_kvNr_(x, 0) + ' €' : '–'; }
function PF_kvEsc_(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

/** Õhtune lühike e-kiri: kogu info on teemareal, sees samad read + link äppi. */
function PF_lyhiKiri_(teema, pealkiri, read) {
  var html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">' +
    read.map(function (r) { return '<div>' + PF_kvEsc_(r) + '</div>'; }).join('') +
    (PF_KV.appUrl ? '<p style="margin-top:12px"><a href="' + PF_KV.appUrl + '">Ava portfell</a></p>' : '') + '</div>';
  return PF_kvKiri_(teema, pealkiri, html);
}
function PF_kvKiri_(teema, pealkiri, html) {
  var se = PF_soovSeaded_();
  if (se.teemad[teema] === false) return 'teema ' + teema + ' välja lülitatud';
  if (!se.email) return 'e-post välja lülitatud';
  var saajad = (PF_SOOV.saajad || []).filter(function (x) { return /@/.test(String(x)); });
  if (!saajad.length) saajad = [Session.getEffectiveUser().getEmail()];
  MailApp.sendEmail({ to: saajad.join(','), subject: 'Portfell: ' + pealkiri, name: 'Portfell', htmlBody: html });
  return 'e-kiri OK';
}

/** Kontode andmed: [{nimi, d}] + koond (mitme konto korral '*'). */
function PF_kvAndmed_() {
  var pf = PF_portfellid_(), kontod = [];
  pf.forEach(function (n) { if (!PF_onDemo_(n) && PF_loeTehingud_(n).length) kontod.push({ nimi: n, d: PF_andmed_(n) }); });
  var koond = kontod.length > 1 ? PF_andmed_('*') : (kontod[0] ? kontod[0].d : null);
  return { kontod: kontod, koond: koond };
}
/** Perioodi muutus ajaloost: TWR % (osaku hind) ja € ilma sissemakseteta. piir = 'yyyy-MM-dd', võrdlus viimase punktiga enne/sel päeval. */
function PF_kvPeriood_(ajalugu, piir) {
  if (!ajalugu || ajalugu.length < 2) return null;
  var nyyd = ajalugu[ajalugu.length - 1], enne = null;
  for (var i = ajalugu.length - 2; i >= 0; i--) if (ajalugu[i].d <= piir) { enne = ajalugu[i]; break; }
  if (!enne) enne = ajalugu[0];
  if (enne === nyyd || !(enne.h > 0)) return null;
  return { pr: nyyd.h / enne.h - 1, eur: (nyyd.v - nyyd.s) - (enne.v - enne.s), alates: enne.d, v: nyyd.v };
}
function PF_kvTurg_(d) {
  var by = {}; (d.turg || []).forEach(function (m) { by[m.t] = m; }); return by;
}
function PF_kvLiikujad_(pos, vali, n) {
  var r = (pos || []).filter(function (p) { return p.v > 0 && typeof vali(p) === 'number' && isFinite(vali(p)); });
  var kokku = r.reduce(function (a, p) { return a + p.v; }, 0);
  r = r.filter(function (p) { return p.v >= kokku * 0.005; });                     // väga väikesed positsioonid välja
  r.sort(function (a, b) { return vali(b) - vali(a); });
  return { yles: r.slice(0, n).filter(function (p) { return vali(p) > 0; }), alla: r.slice(-n).reverse().filter(function (p) { return vali(p) < 0; }) };
}

/* ---------- õhtu ---------- */
function PF_ohtuKokkuvote_(sund) {
  var nyyd = new Date();
  if (!sund && !PF_kauplemisPaev_(nyyd)) return 'Õhtu: USA turg täna suletud';
  var A = PF_kvAndmed_(); if (!A.koond) return 'Õhtu: andmeid pole';
  var read = [], pealk = [];
  A.kontod.forEach(function (k) {
    var c = k.d.kokku; read.push((A.kontod.length > 1 ? k.nimi + ' ' : 'Portfell ') + PF_kvPr_(c.tanaPr) + ' (' + PF_kvEur_(c.tana) + ')');
    pealk.push(PF_kvPr_(c.tanaPr));
  });
  var T = PF_kvTurg_(A.koond);
  read.push(PF_KV.turg.filter(function (x) { return T[x[0]]; }).map(function (x) {
    var m = T[x[0]]; return x[1] + (x[2] ? ' ' + PF_kvNr_(m.hind, 0) + x[2] : '') + ' ' + PF_kvPr_(m.tanaPr);
  }).join(' · '));
  var L = PF_kvLiikujad_(A.koond.pos, function (p) { return p.tanaPr; }, 2);
  var lk = [];
  if (L.yles.length) lk.push('▲ ' + L.yles.map(function (p) { return p.kuva + ' ' + PF_kvPr_(p.tanaPr); }).join(', '));
  if (L.alla.length) lk.push('▼ ' + L.alla.map(function (p) { return p.kuva + ' ' + PF_kvPr_(p.tanaPr); }).join(', '));
  if (lk.length) read.push(lk.join(' · '));
  var hk = A.koond.hairekell;
  if (hk && hk.aktiivsed && hk.aktiivsed.length) read.push(hk.aktiivsed.map(function (x) { return (x.t === 'hoiatus' ? '⚠ ' : '🔔 ') + x.tekst; }).join('\n'));
  var tags = [(A.koond.kokku.tanaPr || 0) >= 0 ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend'];
  return 'Õhtu: ' + PF_lyhiKiri_('ohtu', 'Turg suletud: ' + pealk.join(' / '), read);
}

/* ---------- uudised (Google News RSS) ---------- */
function PF_kvUudised_(paring, paevi, n) {
  try {
    var url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(paring + ' when:' + paevi + 'd') + '&hl=en-US&gl=US&ceid=US:en';
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() !== 200) return [];
    var items = XmlService.parse(r.getContentText()).getRootElement().getChild('channel').getChildren('item'), out = [], nahtud = {};
    for (var i = 0; i < items.length && out.length < n; i++) {
      var t = items[i].getChildText('title') || '', src = items[i].getChildText('source') || '';
      var pealkiri = src && t.slice(-(src.length + 3)) === ' - ' + src ? t.slice(0, -(src.length + 3)) : t;
      var voti = pealkiri.toLowerCase().slice(0, 50); if (nahtud[voti]) continue; nahtud[voti] = true;
      out.push({ t: pealkiri, src: src, link: items[i].getChildText('link') || '' });
    }
    return out;
  } catch (e) { return []; }
}
function PF_kvOnAktsia_(p) { return p.v > 0 && !/ETF|UCITS|iShares|Vanguard|Franklin|Xtrackers|Amundi/i.test(p.nimi || '') && !/-USD$|-EUR$|=/.test(p.t); }
function PF_kvParing_(p) {
  return '"' + String(p.nimi || p.kuva).replace(/,?\s+(Inc\.?|Corp\.?|Corporation|Holdings?|Ltd\.?|plc|N\.V\.|A\/S|AG|SE|Class [A-C])\b.*$/i, '').trim() + '" stock';
}
function PF_kvUudisteBlokk_(koond, paevi, ainultTurg) {
  var teemad = [['Turud', 'stock market'], ['Kuld', 'gold price']];
  if (!ainultTurg) (koond.pos || []).filter(PF_kvOnAktsia_).sort(function (a, b) { return b.v - a.v; }).slice(0, PF_KV.uudisteAktsiaid)
    .forEach(function (p) { teemad.push([p.kuva, PF_kvParing_(p)]); });
  var html = '';
  teemad.forEach(function (tm) {
    var u = PF_kvUudised_(tm[1], paevi, PF_KV.uudiseidTeemal);
    if (!u.length) return;
    html += '<p style="margin:10px 0 2px"><b>' + PF_kvEsc_(tm[0]) + '</b></p><ul style="margin:0;padding-left:18px">' + u.map(function (x) {
      return '<li style="margin:2px 0"><a href="' + PF_kvEsc_(x.link) + '" style="color:#1a56db;text-decoration:none">' + PF_kvEsc_(x.t) + '</a> <span style="color:#888">– ' + PF_kvEsc_(x.src) + '</span></li>';
    }).join('') + '</ul>';
  });
  return html ? '<h3 style="margin:18px 0 4px">Uudisnupud</h3>' + html : '';
}

/* ---------- e-kirja plokid ---------- */
function PF_kvTabel_(read, paised) {
  return '<table cellpadding="4" style="border-collapse:collapse;font-size:13px">' + (paised ? '<tr style="background:#f0f0f0">' + paised.map(function (p, i) { return '<th align="' + (i ? 'right' : 'left') + '" style="white-space:nowrap">' + p + '</th>'; }).join('') + '</tr>' : '') +
    read.map(function (r) { return '<tr>' + r.map(function (x, i) { return '<td align="' + (i ? 'right' : 'left') + '" style="border-bottom:1px solid #eee;white-space:nowrap">' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
}
function PF_kvVarv_(x, tekst) { return '<span style="color:' + ((x || 0) >= 0 ? '#0a7d3b' : '#c62828') + '">' + tekst + '</span>'; }
function PF_kvSihid_(k) {
  var d = k.d, sihid = d.sihid || {}; if (!Object.keys(sihid).length) return '';
  var by = {}, tot = 0; (d.pos || []).forEach(function (p) { if (p.v > 0) { by[p.g || 'Muu'] = (by[p.g || 'Muu'] || 0) + p.v; tot += p.v; } });
  if (!(tot > 0)) return '';
  var read = Object.keys(sihid).map(function (g) { var o = (by[g] || 0) / tot; return [PF_kvEsc_(g), PF_kvNr_(o * 100, 1) + '%', PF_kvNr_(sihid[g] * 100, 0) + '%', (o - sihid[g] >= 0 ? '+' : '') + PF_kvNr_((o - sihid[g]) * 100, 1).replace(/^\+?−/, '−') + ' pp']; })
    .sort(function (a, b) { return 0; });
  return '<p style="margin:12px 0 4px"><b>Sihtjaotus – ' + PF_kvEsc_(k.nimi) + '</b></p>' + PF_kvTabel_(read, ['Grupp', 'Praegu', 'Siht', 'Vahe']);
}
function PF_kvKalender_(koond, alates, paevi) {
  var kal = PF_loeKalender_(), out = [], omad = {};
  (koond.pos || []).forEach(function (p) { omad[p.t] = p.kuva; });
  var lopp = PF_paev_(new Date(alates.getTime() + paevi * 86400000)), alg = PF_paev_(alates);
  for (var t in kal) {
    if (!omad[t]) continue;
    var k = kal[t];
    if (k.tul > alg && k.tul <= lopp) out.push([k.tul, '📊 ' + omad[t] + ' – tulemused']);
    if (k.exd > alg && k.exd <= lopp) out.push([k.exd, '💶 ' + omad[t] + ' – ex-dividend']);
  }
  out.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
  if (!out.length) return '';
  return '<h3 style="margin:18px 0 4px">Tulemas</h3><ul style="margin:0;padding-left:18px">' + out.map(function (x) {
    return '<li>' + Utilities.formatDate(new Date(x[0] + 'T12:00:00Z'), PF_CFG.ajavoond, 'dd.MM') + ' ' + PF_kvEsc_(x[1]) + '</li>'; }).join('') + '</ul>';
}
function PF_kvKiriHtml_(pealkiri, sisu) {
  return '<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;max-width:640px"><h2 style="margin:0 0 8px">' + PF_kvEsc_(pealkiri) + '</h2>' + sisu +
    '<p style="color:#888;font-size:12px;margin-top:20px">Protsent = ajaliselt kaalutud tootlus (sissemaksed ei mõjuta), € = muutus ilma sissemakseteta. <a href="' + PF_KV.appUrl + '">Ava äpp</a></p></div>';
}

/* ---------- nädal ---------- */
/** Positsiooni nädala muutus eurodes hinna järgi. Nädala sees ostetud osa arvestatakse ostuhinnast, mitte nädalatagusest hinnast. */
function PF_kvNadalEur_(p, ostud) {
  if (!(p.v > 0) || !(p.hind > 0) || !(p.kogus > 0) || typeof p.nadalPr !== 'number' || !isFinite(p.nadalPr) || p.nadalPr <= -1) return null;
  var vana = p.hind / (1 + p.nadalPr), k = p.v / (p.kogus * p.hind), eur = p.kogus * (p.hind - vana) * k, q = 0, vahe = 0;
  (ostud || []).forEach(function (t) { if (t.valuuta === p.val && t.hind > 0) { q += t.kogus; vahe += t.kogus * (vana - t.hind); } });
  if (q > 0) eur += vahe * Math.min(1, p.kogus / q) * k;
  return eur;
}
/** Ühe konto plokk: positsioonid gruppide kaupa, nädala muutus % ja €, sihtjaotus grupi real, enim liikunud aktsiate all pealkiri. */
function PF_kvKontoPlokk_(k, periood, piir, uudis) {
  var d = k.d, sihid = d.sihid || {}, ostud = {}, gr = {}, tot = 0;
  PF_loeTehingud_(k.nimi).forEach(function (t) {
    if (t.tyyp === 'Ost' && t.kuupaev instanceof Date && PF_paev_(t.kuupaev) > piir) (ostud[t.ticker] = ostud[t.ticker] || []).push(t);
  });
  var read = (d.pos || []).filter(function (p) { return p.v > 0; }).map(function (p) { return { p: p, eur: PF_kvNadalEur_(p, ostud[p.t]), ost: !!ostud[p.t] }; });
  read.forEach(function (r) {
    var g = r.p.g || 'Muu', x = gr[g] = gr[g] || { n: g, v: 0, eur: 0, alus: 0, read: [] };
    x.v += r.p.v; tot += r.p.v; x.read.push(r);
    if (r.eur !== null) { x.eur += r.eur; x.alus += r.p.v - r.eur; }
  });
  Object.keys(sihid).forEach(function (g) { if (!gr[g] && sihid[g] > 0) gr[g] = { n: g, v: 0, eur: 0, alus: 0, read: [] }; });
  var uus = {};
  read.filter(function (r) { return r.eur !== null && PF_kvOnAktsia_(r.p); }).sort(function (a, b) { return Math.abs(b.eur) - Math.abs(a.eur); })
    .slice(0, PF_KV.nadalUudiseidKontol).forEach(function (r) { uus[r.p.t] = uudis(r.p); });

  var td = function (x, stiil, span) { return '<td' + (span ? ' colspan="' + span + '"' : '') + ' style="padding:6px 4px;' + stiil + '">' + x + '</td>'; };
  var P = 'text-align:right;white-space:nowrap;vertical-align:top;', J = 'border-top:1px solid #eee;', G = 'background:#eef2f8;border-top:2px solid #c9d4e5;';
  var lyh = function (t, m) { t = String(t || ''); return t.length > m ? t.slice(0, m - 1).trim() + '…' : t; };
  var html = '<h3 style="margin:26px 0 2px;font-size:18px">' + PF_kvEsc_(k.nimi) + '</h3><div style="margin:0 0 8px;color:#555">' + PF_kvNr_(d.kokku.vaartus, 0) + ' €' +
    (periood ? ' · nädal ' + PF_kvVarv_(periood.pr, '<b>' + PF_kvPr_(periood.pr) + '</b> (' + PF_kvEur_(periood.eur) + ')') : '') + '</div>' +
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px"><tr style="color:#777;font-size:12px">' +
    td('', '') + td('Väärtus', P) + td('Nädal', P) + td('Nädal €', P) + '</tr>';
  Object.keys(gr).map(function (g) { return gr[g]; }).sort(function (a, b) { return b.v - a.v; }).forEach(function (x) {
    var osa = tot > 0 ? x.v / tot : 0, pr = x.alus > 0 ? x.eur / x.alus : null;
    html += '<tr>' + td('<b>' + PF_kvEsc_(x.n) + '</b><br><span style="color:#666;font-size:11px">' + PF_kvNr_(osa * 100, 0) + '%' + (sihid[x.n] > 0 ? ' · siht ' + PF_kvNr_(sihid[x.n] * 100, 0) + '%' : '') + '</span>', G) +
      td('<b>' + PF_kvNr_(x.v, 0) + ' €</b>', P + G) + td(pr !== null ? '<b>' + PF_kvVarv_(pr, PF_kvPr_(pr)) + '</b>' : '–', P + G) + td(pr !== null ? '<b>' + PF_kvVarv_(x.eur, PF_kvEur_(x.eur)) + '</b>' : '–', P + G) + '</tr>';
    x.read.sort(function (a, b) { return b.p.v - a.p.v; }).forEach(function (r) {
      var p = r.p, u = uus[p.t], onPr = typeof p.nadalPr === 'number' && isFinite(p.nadalPr);
      html += '<tr>' + td('<b>' + PF_kvEsc_(p.kuva) + '</b>' + (r.ost ? ' <span style="background:#fff3cd;color:#7a5b00;font-size:10px;padding:1px 4px;border-radius:3px">ost</span>' : '') +
        (p.nimi && p.nimi !== p.kuva ? '<br><span style="color:#888;font-size:11px">' + PF_kvEsc_(lyh(p.nimi, 22)) + '</span>' : ''), J) +
        td(PF_kvNr_(p.v, 0) + ' €', P + J) + td(onPr ? PF_kvVarv_(p.nadalPr, PF_kvPr_(p.nadalPr)) : '–', P + J) + td(r.eur !== null ? PF_kvVarv_(r.eur, PF_kvEur_(r.eur)) : '–', P + J) + '</tr>';
      if (u) html += '<tr>' + td('📰 <a href="' + PF_kvEsc_(u.link) + '" style="color:#1a56db;text-decoration:none">' + PF_kvEsc_(lyh(u.t, 110)) + '</a> <span style="color:#888">– ' + PF_kvEsc_(u.src) + '</span>', 'padding-top:0;font-size:12px;line-height:1.35;', 4) + '</tr>';
    });
  });
  if (Math.abs(d.kokku.raha || 0) >= 1) html += '<tr>' + td('<b>Vaba raha</b>', G) + td('<b>' + PF_kvNr_(d.kokku.raha, 0) + ' €</b>', P + G) + td('', G) + td('', G) + '</tr>';
  return html + '</table>';
}
function PF_nadalaKokkuvote() { return PF_nadalaKokkuvote_(false); }
function PF_nadalaKokkuvote_(sund) {
  var A = PF_kvAndmed_(); if (!A.koond) return 'Nädal: andmeid pole';
  var nyyd = new Date(), piir = PF_paev_(new Date(nyyd.getTime() - 7 * 86400000)), sisu = '', lyhi = [];
  var kRead = A.kontod.map(function (k) {
    var p = PF_kvPeriood_(k.d.ajalugu, piir); lyhi.push((A.kontod.length > 1 ? k.nimi + ' ' : 'Portfell ') + (p ? PF_kvPr_(p.pr) + ' (' + PF_kvEur_(p.eur) + ')' : '–'));
    return [PF_kvEsc_(k.nimi), PF_kvNr_(k.d.kokku.vaartus, 0) + ' €', p ? PF_kvVarv_(p.pr, PF_kvPr_(p.pr)) : '–', p ? PF_kvVarv_(p.eur, PF_kvEur_(p.eur)) : '–'];
  });
  sisu += PF_kvTabel_(kRead, ['Konto', 'Väärtus', 'Nädal', 'Nädal €']);
  var T = PF_kvTurg_(A.koond), tRead = PF_KV.turg.filter(function (x) { return T[x[0]]; }).map(function (x) {
    var m = T[x[0]]; return [x[1], PF_kvNr_(m.hind, x[0] === '^GSPC' ? 0 : 0) + x[2], PF_kvVarv_(m.nadalPr, PF_kvPr_(m.nadalPr))]; });
  var fg = A.koond.hairekell && A.koond.hairekell.fg;
  if (fg) tRead.push(['Fear & Greed', PF_kvNr_(fg.s, 0), fg.w != null ? 'nädal tagasi ' + fg.w : '']);
  sisu += '<h3 style="margin:18px 0 4px">Turg</h3>' + PF_kvTabel_(tRead);
  var vahemalu = {}, uudis = function (p) {                                        // sama aktsia mõlemal kontol: üks päring
    if (!(p.t in vahemalu)) vahemalu[p.t] = PF_kvUudised_(PF_kvParing_(p), 7, 1)[0] || null;
    return vahemalu[p.t];
  };
  A.kontod.forEach(function (k) { sisu += PF_kvKontoPlokk_(k, PF_kvPeriood_(k.d.ajalugu, piir), piir, uudis); });
  sisu += '<p style="color:#888;font-size:12px;margin:8px 0 0">Aktsia ja grupi real on hinna muutus. Konto real on sees ka valuutakursid ja dividendid, seega ei pruugi summad täpselt klappida.</p>';
  sisu += PF_kvKalender_(A.koond, nyyd, 9);
  sisu += PF_kvUudisteBlokk_(A.koond, 7, true);
  var pk = 'Nädala kokkuvõte ' + Utilities.formatDate(nyyd, PF_CFG.ajavoond, 'dd.MM');
  var r1 = PF_kvKiri_('nadal', pk, PF_kvKiriHtml_(pk, sisu));
  return 'Nädal: ' + r1;
}

/* ---------- kuu ---------- */
/** Ticker'i muutus kuu algusest (eelmise kuu viimane sulgemine → praegu), Yahoo päevagraafikust. */
function PF_kvKuuMuutus_(t) {
  try {
    var r = UrlFetchApp.fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(t) + '?range=3mo&interval=1d', { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() !== 200) return null;
    var res = JSON.parse(r.getContentText()).chart.result[0], ts = res.timestamp || [], c = res.indicators.quote[0].close || [];
    var kuu = Utilities.formatDate(new Date(), PF_CFG.ajavoond, 'yyyy-MM'), enne = null, viim = res.meta.regularMarketPrice;
    for (var i = 0; i < ts.length; i++) { if (c[i] == null) continue; if (Utilities.formatDate(new Date(ts[i] * 1000), 'America/New_York', 'yyyy-MM') < kuu) enne = c[i]; }
    return enne > 0 && viim > 0 ? viim / enne - 1 : null;
  } catch (e) { return null; }
}
function PF_kuuKokkuvote_(sund) {
  var nyyd = new Date();
  if (!sund && !PF_kuuViimaneKauplemisPaev_(nyyd)) return 'Kuu: täna pole kuu viimane kauplemispäev';
  var A = PF_kvAndmed_(); if (!A.koond) return 'Kuu: andmeid pole';
  var kuuAlg = Utilities.formatDate(nyyd, PF_CFG.ajavoond, 'yyyy-MM') + '-01', piir = PF_paev_(new Date(new Date(kuuAlg + 'T12:00:00Z').getTime() - 86400000));
  var KUUD = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
  var kuuNimi = KUUD[Number(Utilities.formatDate(nyyd, PF_CFG.ajavoond, 'M')) - 1] + ' ' + Utilities.formatDate(nyyd, PF_CFG.ajavoond, 'yyyy');
  var sisu = '', lyhi = [];
  var kRead = A.kontod.map(function (k) {
    var p = PF_kvPeriood_(k.d.ajalugu, piir), c = k.d.kokku;
    var sisse = 0, div = 0;
    PF_loeTehingud_(k.nimi).forEach(function (t) {
      if (!(t.kuupaev instanceof Date) || PF_paev_(t.kuupaev) < kuuAlg) return;
      if (t.tyyp === 'Sissemakse') sisse += t.summa || 0; if (t.tyyp === 'Väljamakse') sisse -= Math.abs(t.summa || 0); if (t.tyyp === 'Dividend') div += t.summa || 0;
    });
    lyhi.push((A.kontod.length > 1 ? k.nimi + ' ' : 'Portfell ') + (p ? PF_kvPr_(p.pr) + ' (' + PF_kvEur_(p.eur) + ')' : '–') + ', YTD ' + PF_kvPr_(c.aastaPr));
    return [PF_kvEsc_(k.nimi), PF_kvNr_(c.vaartus, 0) + ' €', p ? PF_kvVarv_(p.pr, PF_kvPr_(p.pr)) : '–', p ? PF_kvVarv_(p.eur, PF_kvEur_(p.eur)) : '–', PF_kvVarv_(c.aastaPr, PF_kvPr_(c.aastaPr)),
            PF_kvNr_(sisse, 0) + ' €', div ? PF_kvNr_(div, 0) + ' €' : '–'];
  });
  sisu += PF_kvTabel_(kRead, ['Konto', 'Väärtus', 'Kuu', 'Kuu €', 'YTD', 'Sisse', 'Div.']);
  var T = PF_kvTurg_(A.koond), tRead = PF_KV.turg.filter(function (x) { return T[x[0]]; }).map(function (x) {
    var m = T[x[0]], km = PF_kvKuuMuutus_(x[0]); return [x[1], PF_kvNr_(m.hind, 0) + x[2], km != null ? PF_kvVarv_(km, PF_kvPr_(km)) : '–', PF_kvVarv_(m.aastaPr, PF_kvPr_(m.aastaPr))]; });
  sisu += '<h3 style="margin:18px 0 4px">Turg</h3>' + PF_kvTabel_(tRead, ['', 'Hind', 'Kuu', 'YTD']);
  // kuu liikujad: hind kuu alguses lehelt "Positsioonid ajas"
  try {
    var pa = PF_loePosAjalugu_(PF_portfellid_()), paevad = Object.keys(pa).filter(function (d) { return d <= piir; }).sort(), algHind = {};
    if (paevad.length) pa[paevad[paevad.length - 1]].forEach(function (x) { if (x.hind > 0) algHind[x.t] = x.hind; });
    (A.koond.pos || []).forEach(function (p) { p.kuuPr = algHind[p.t] > 0 && p.hind > 0 ? p.hind / algHind[p.t] - 1 : null; });
    var L = PF_kvLiikujad_(A.koond.pos, function (p) { return p.kuuPr; }, 3);
    if (L.yles.length || L.alla.length) sisu += '<h3 style="margin:18px 0 4px">Kuu liikujad</h3>' + PF_kvTabel_(
      L.yles.map(function (p) { return ['▲ ' + PF_kvEsc_(p.kuva), PF_kvVarv_(p.kuuPr, PF_kvPr_(p.kuuPr))]; }).concat(
      L.alla.map(function (p) { return ['▼ ' + PF_kvEsc_(p.kuva), PF_kvVarv_(p.kuuPr, PF_kvPr_(p.kuuPr))]; })));
  } catch (le) {}
  A.kontod.forEach(function (k) { sisu += PF_kvSihid_(k); });
  sisu += PF_kvKalender_(A.koond, nyyd, 31);
  sisu += PF_kvUudisteBlokk_(A.koond, 30);
  var pk = 'Kuu kokkuvõte – ' + kuuNimi;
  var r1 = PF_kvKiri_('kuu', pk, PF_kvKiriHtml_(pk, sisu));
  return 'Kuu: ' + r1;
}

/** Paigaldab nädala kokkuvõtte triggeri (laupäev kell 10). Teisi triggereid ei puuduta. */
function PF_paigaldaKokkuvoted() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'PF_nadalaKokkuvote') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('PF_nadalaKokkuvote').timeBased().onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(10).inTimezone(PF_CFG.ajavoond).create();
  var s = 'Nädala kokkuvõte: laupäeviti kell 10. Õhtune lühike kiri ja kuu kokkuvõte käivad koos hetktõmmisega (kell 23).';
  Logger.log(s); return s;
}
function PF_proovOhtu() { var s = PF_ohtuKokkuvote_(true); Logger.log(s); return s; }
function PF_proovNadal() { var s = PF_nadalaKokkuvote_(true); Logger.log(s); return s; }
function PF_proovKuu() { var s = PF_kuuKokkuvote_(true); Logger.log(s); return s; }

/* ================================================================ kuld: mündid ja hinnaajalugu */
/*
 * Leht "Kuld": üks rida mündi kohta (Kuupäev, Hind € = makstud summa koos preemiaga, Nimetus, Kaal oz, Konto, Märkus).
 * Kaal on troiuntsides; grammides kirjuta "20 g" (tekstina).
 * Tühi Konto = esimene konto. Kui kontol on münte, arvutatakse lehe Seaded kulla rea kogus ja ostuhind müntidest.
 * Leht "Kulla hind": päevane kulla hind (GC=F, $/oz), EUR/USD ja €/oz alates esimesest ostust; uueneb kell 22 käivituses.
 * Alustamiseks: PF_seadistaKuld() loob lehe; kleebi mündid; PF_uuendaKullaAjalugu() toob ajaloo kohe.
 */
var PF_KULD_LEHT = 'Kuld', PF_KULD_PAIS = ['Kuupäev', 'Hind €', 'Nimetus', 'Kaal (oz)', 'Konto', 'Märkus'];
var PF_KHIND_LEHT = 'Kulla hind', PF_KHIND_PAIS = ['Kuupäev', 'Kuld $/oz', 'EUR/USD', 'Kuld €/oz'];
var PF_OZ_G = 31.1034768;

function PF_seadistaKuld() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_KULD_LEHT), s;
  if (!sh) {
    sh = ss.insertSheet(PF_KULD_LEHT);
    sh.getRange(1, 1, 1, PF_KULD_PAIS.length).setValues([PF_KULD_PAIS]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('dd.mm.yyyy'); sh.getRange('B:B').setNumberFormat('#,##0.00');
    s = 'Leht "Kuld" loodud. Kleebi mündid alates teisest reast: kuupäev, makstud hind €, nimetus, kaal (oz), konto (tühi = ' + PF_portfellid_()[0] + ').';
  } else s = 'Leht "Kuld" on juba olemas (' + Math.max(0, sh.getLastRow() - 1) + ' rida).';
  Logger.log(s); return s;
}

/** [{d, nimi, oz, eur, konto, markus}] kuupäeva järgi. nimed = kontod (tühi = kõik). */
function PF_loeMundid_(nimed) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_KULD_LEHT), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var esimene = PF_portfellid_()[0], v = sh.getRange(2, 1, sh.getLastRow() - 1, PF_KULD_PAIS.length).getValues();
  for (var i = 0; i < v.length; i++) {
    var r = v[i], d = r[0] instanceof Date ? PF_paev_(r[0]) : String(r[0] || '').trim(), eur = PF_num_(r[1]), ks = String(r[3]).trim().toLowerCase();
    if (/^\d{1,2}[.\/]\d{1,2}[.\/]\d{4}$/.test(d)) { var p = d.split(/[.\/]/); d = p[2] + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[0]).slice(-2); }
    var kog = PF_num_(String(r[3]).replace(/[a-z]/gi, '')), oz = /kg$/.test(ks) ? kog * 1000 / PF_OZ_G : /g$/.test(ks) ? kog / PF_OZ_G : kog;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(oz > 0)) continue;
    var konto = String(r[4] || '').trim() || esimene;
    if (nimed && nimed.length && nimed.indexOf(konto) < 0) continue;
    out.push({ d: d, nimi: String(r[2] || '').trim() || 'Münt', oz: PF_umarda_(oz, 5), eur: eur > 0 ? PF_umarda_(eur, 2) : 0, konto: konto, markus: String(r[5] || '').trim() });
  }
  return out.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
}

/** Yahoo päevased sulgemised: {yyyy-MM-dd: close}. */
function PF_kvAjalugu_(t, alates) {
  var p1 = Math.floor(new Date(alates + 'T00:00:00Z').getTime() / 1000), p2 = Math.floor(Date.now() / 1000), out = {};
  for (var k = 0; k < 2; k++) {
    try {
      var r = UrlFetchApp.fetch('https://' + ['query1', 'query2'][k] + '.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(t) + '?period1=' + p1 + '&period2=' + p2 + '&interval=1d',
        { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.getResponseCode() !== 200) continue;
      var res = JSON.parse(r.getContentText()).chart.result[0], ts = res.timestamp || [], c = (res.indicators.quote[0] || {}).close || [], tz = (res.meta && res.meta.exchangeTimezoneName) || 'America/New_York';
      for (var i = 0; i < ts.length; i++) if (c[i] > 0) out[Utilities.formatDate(new Date(ts[i] * 1000), tz, 'yyyy-MM-dd')] = c[i];
      return out;
    } catch (e) {}
  }
  return out;
}

/** Uuendab lehte "Kulla hind". sund = kogu ajalugu uuesti alates esimesest mündist. */
function PF_uuendaKullaAjalugu_(sund) {
  var mundid = PF_loeMundid_(null); if (!mundid.length) return 'Kulla hind: münte pole';
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PF_KHIND_LEHT), vana = {};
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
    var d = r[0] instanceof Date ? PF_paev_(r[0]) : String(r[0]).slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) vana[d] = [PF_num_(r[1]), PF_num_(r[2])];
  });
  var esim = mundid[0].d, olemas = Object.keys(vana).sort();
  var alates = (!sund && olemas.length && olemas[0] <= esim) ? PF_paev_(new Date(new Date(olemas[olemas.length - 1] + 'T12:00:00Z').getTime() - 10 * 86400000))
                                                            : PF_paev_(new Date(new Date(esim + 'T12:00:00Z').getTime() - 10 * 86400000));
  var g = PF_kvAjalugu_('GC=F', alates), fx = PF_kvAjalugu_('EURUSD=X', alates);
  var gp = Object.keys(g); if (!gp.length) return 'Kulla hind: Yahoo ei andnud andmeid';
  var fxp = Object.keys(fx).sort(), viimFx = null, j = 0;
  gp.sort().forEach(function (d) {
    while (j < fxp.length && fxp[j] <= d) { viimFx = fx[fxp[j]]; j++; }
    var k = viimFx || (vana[d] && vana[d][1]) || null; if (k > 0) vana[d] = [g[d], k];
  });
  var read = Object.keys(vana).sort().filter(function (d) { return d >= PF_paev_(new Date(new Date(esim + 'T12:00:00Z').getTime() - 10 * 86400000)); })
    .map(function (d) { return [d, PF_umarda_(vana[d][0], 2), PF_umarda_(vana[d][1], 5), PF_umarda_(vana[d][0] / vana[d][1], 2)]; });
  if (!sh) { sh = ss.insertSheet(PF_KHIND_LEHT); sh.setFrozenRows(1); }
  sh.clearContents();
  sh.getRange(1, 1, 1, 4).setValues([PF_KHIND_PAIS]).setFontWeight('bold');
  if (read.length) sh.getRange(2, 1, read.length, 4).setValues(read);
  return 'Kulla hind: ' + read.length + ' päeva (' + read[0][0] + ' … ' + read[read.length - 1][0] + ')';
}
function PF_uuendaKullaAjalugu() { var s = PF_uuendaKullaAjalugu_(true); Logger.log(s); return s; }

/** API "kuld": mündid (koos ostupäeva turuhinna ja preemiaga), päevane hinnaajalugu ja tänane hind. */
function PF_kuldAndmed_(soov) {
  var nimed = PF_nimed_(soov), mundid = PF_loeMundid_(nimed);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_KHIND_LEHT);
  if (mundid.length && (!sh || sh.getLastRow() < 2)) { PF_uuendaKullaAjalugu_(true); sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PF_KHIND_LEHT); }
  var aj = [];
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
    var d = r[0] instanceof Date ? PF_paev_(r[0]) : String(r[0]).slice(0, 10), u = PF_num_(r[1]), e = PF_num_(r[3]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && u > 0 && e > 0) aj.push({ d: d, u: PF_umarda_(u, 2), e: PF_umarda_(e, 2) });
  });
  aj.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  var spot = function (d) { var x = null; for (var i = 0; i < aj.length && aj[i].d <= d; i++) x = aj[i]; return x; };
  var hinnad = PF_loeHinnad_(), g = hinnad['GC=F'] || {}, k = g.hind > 0 ? PF_kurss_(g.valuuta || 'USD', hinnad) : null;
  var hetk = g.hind > 0 && k ? { u: PF_umarda_(g.hind, 2), e: PF_umarda_(g.hind * k, 2), tanaPr: g.eelmine > 0 ? PF_umarda_(g.hind / g.eelmine - 1, 4) : null, d: PF_paev_(new Date()) } : null;
  mundid.forEach(function (m) { var s = spot(m.d); if (s) { m.spotE = s.e; m.spotU = s.u; m.preemia = m.eur > 0 ? PF_umarda_(m.eur - s.e * m.oz, 2) : null; } });
  return { mundid: mundid, ajalugu: aj.filter(function (x) { return !mundid.length || x.d >= PF_paev_(new Date(new Date(mundid[0].d + 'T12:00:00Z').getTime() - 10 * 86400000)); }), hetk: hetk, kontod: nimed };
}

/* ================================================================ statistika (server 20) */

/**
 * Statistika vahekaardi andmed tehingute ajaloost (FIFO): aastad, dividendid ajas ja ettevõtete kaupa,
 * suletud positsioonid, parimad/halvimad müügid, hoidmisaeg ja muud faktid.
 * soov = konto nimi või '*' (kõik pärisportfellid koos; iga konto FIFO arvutatakse eraldi).
 */
function PF_statistika_(soov) {
  var nimed = PF_nimed_(soov), hinnad = {};
  try { hinnad = PF_loeHinnad_(); } catch (e) {}
  var nimi = function (t) { var h = hinnad[t] || {}; return { kuva: h.kuva || PF_kuvanimi_(t), nimi: h.nimi || '' }; };
  var paev = function (d) { return d instanceof Date ? PF_paev_(d) : String(d || '').slice(0, 10); };
  var r2 = function (x) { return Math.round((x || 0) * 100) / 100; };
  var aastad = {}, kuud = {}, divT = {}, tick = {}, myygid = [], orderid = {}, ostud = [], esimene = null, tasudKokku = 0;
  var A = function (y) { return aastad[y] = aastad[y] || { y: y, sisse: 0, valja: 0, real: 0, div: 0, tasud: 0, korr: 0, ost: 0, myyk: 0, ettev: 0 }; };
  var T = function (t) { return tick[t] = tick[t] || { t: t, real: 0, div: 0, myyke: 0, oste: 0, inv: 0, tulu: 0, esim: null, viim: null, hoitud: 0, kontod: {}, suletud: {} }; };
  nimed.forEach(function (konto) {
    var teh = PF_loeTehingud_(konto), out = { myygid: [] }, s;
    try { s = PF_arvuta_(teh, out); } catch (e) { throw new Error(konto + ': ' + e.message); }
    teh.forEach(function (t) {
      var d = paev(t.kuupaev), y = d.slice(0, 4), m = +d.slice(5, 7);
      if (!/^\d{4}$/.test(y)) return;
      if (!esimene || d < esimene) esimene = d;
      var a = A(y);
      if (t.tyyp === 'Sissemakse') a.sisse += t.summa;
      else if (t.tyyp === 'Väljamakse') a.valja += t.summa;
      else if (t.tyyp === 'Dividend') {
        a.div += t.summa;
        (kuud[y] = kuud[y] || [0,0,0,0,0,0,0,0,0,0,0,0])[m - 1] += t.summa;
        if (t.ticker) { var x = T(t.ticker); x.div += t.summa; x.kontod[konto] = 1; var dv = divT[t.ticker] = divT[t.ticker] || { y: {}, n: 0, esim: d, viim: d }; dv.y[y] = (dv.y[y] || 0) + t.summa; if (t.summa > 0) dv.n++; if (d < dv.esim) dv.esim = d; if (d > dv.viim) dv.viim = d; }
      }
      else if (t.tyyp === 'Tasu') { a.tasud += t.summa; tasudKokku += t.summa; }
      else if (t.tyyp === 'Korrektsioon') a.korr += t.summa;
      else if (t.tyyp === 'Ettevõte') a.ettev += t.summa;
      else if (t.tyyp === 'Ost' || t.tyyp === 'Müük') {
        var eur = t.kogus * t.hind * t.kurss, z = T(t.ticker); z.kontod[konto] = 1;
        a.tasud += t.tasu || 0; tasudKokku += t.tasu || 0;
        var ok = d + '|' + t.ticker + '|' + t.tyyp + '|' + konto;
        if (!orderid[ok]) { orderid[ok] = { d: d, t: t.ticker, ty: t.tyyp, eur: 0 }; if (t.tyyp === 'Ost') z.oste++; }
        orderid[ok].eur += eur;
        if (t.tyyp === 'Ost') { a.ost += eur + (t.tasu || 0); z.inv += eur + (t.tasu || 0); if (!z.esim || d < z.esim) z.esim = d; }
        else { a.myyk += eur - (t.tasu || 0); z.tulu += eur - (t.tasu || 0); if (!z.viim || d > z.viim) z.viim = d; }
      }
    });
    out.myygid.forEach(function (mm) {
      var d = paev(mm.d), z = T(mm.t);
      A(d.slice(0, 4)).real += mm.kasum; z.real += mm.kasum; if (!mm.maha) { z.mp = z.mp || {}; if (!z.mp[d + konto]) { z.mp[d + konto] = 1; z.myyke++; } }
      myygid.push({ d: d, t: mm.t, konto: konto, kasum: mm.kasum, kulu: mm.kulu, paevi: mm.paevi, maha: !!mm.maha });
    });
    for (var tk in s.pos) { var p = s.pos[tk]; if (!tick[tk]) continue; if (p.kogus > 1e-9) tick[tk].hoitud += p.kogus; else tick[tk].suletud[konto] = 1; }
  });
  // müügid koondatult (ticker + päev + konto)
  var koond = {};
  myygid.forEach(function (m) { var k = m.d + '|' + m.t + '|' + m.konto; var x = koond[k] = koond[k] || { d: m.d, t: m.t, konto: m.konto, kasum: 0, kulu: 0, pw: 0, pq: 0, maha: m.maha }; x.kasum += m.kasum; x.kulu += m.kulu; if (m.paevi != null) { x.pw += m.paevi * m.kulu; x.pq += m.kulu; } });
  var mk = Object.keys(koond).map(function (k) { var x = koond[k]; return { d: x.d, t: x.t, kuva: nimi(x.t).kuva, konto: x.konto, kasum: r2(x.kasum), pr: x.kulu > 0 ? x.kasum / x.kulu : null, paevi: x.pq > 0 ? Math.round(x.pw / x.pq) : null, maha: x.maha }; });
  // edetabelid ettevõtte kaupa: kõik sama tickeri müügid (ja mahakandmine) ühel real
  var et = {};
  myygid.forEach(function (m) {
    var x = et[m.t] = et[m.t] || { t: m.t, kasum: 0, kulu: 0, pw: 0, pq: 0, paevad: {}, d: m.d, d1: m.d, maha: false, ainultMaha: true };
    x.kasum += m.kasum; x.kulu += m.kulu;
    if (m.paevi != null) { x.pw += m.paevi * m.kulu; x.pq += m.kulu; }
    if (m.maha) x.maha = true; else { x.ainultMaha = false; x.paevad[m.d] = 1; }
    if (m.d > x.d) x.d = m.d; if (m.d < x.d1) x.d1 = m.d;
  });
  var el = Object.keys(et).map(function (k) { var x = et[k]; return { t: x.t, kuva: nimi(x.t).kuva, d: x.d, d1: x.d1, n: Object.keys(x.paevad).length, kasum: r2(x.kasum),
    pr: x.kulu > 0 ? x.kasum / x.kulu : null, kulu: x.kulu, paevi: x.pq > 0 ? Math.round(x.pw / x.pq) : null, maha: x.maha, ainultMaha: x.ainultMaha }; });
  var parimad = el.filter(function (x) { return !x.ainultMaha; }).sort(function (a, b) { return b.kasum - a.kasum; });
  var halvimad = el.slice().sort(function (a, b) { return a.kasum - b.kasum; });
  var protsent = el.filter(function (x) { return !x.ainultMaha && x.pr != null && x.kulu > 300; }).sort(function (a, b) { return b.pr - a.pr; });
  el.forEach(function (x) { delete x.kulu; delete x.ainultMaha; });
  var vahemik = [[0, 90, 'Alla 3 kuu'], [90, 365, '3–12 kuud'], [365, 730, '1–2 aastat'], [730, 1e9, 'Üle 2 aasta']].map(function (b) {
    var xs = mk.filter(function (x) { return !x.maha && x.paevi != null && x.paevi >= b[0] && x.paevi < b[1]; });
    return { n: b[2], myyke: xs.length, plussis: xs.filter(function (x) { return x.kasum > 0; }).length, kasum: r2(xs.reduce(function (a, x) { return a + x.kasum; }, 0)) };
  });
  var kuuK = {}; mk.forEach(function (x) { var m = x.d.slice(0, 7); kuuK[m] = (kuuK[m] || 0) + x.kasum; });
  var kuuL = Object.keys(kuuK).map(function (m) { return { m: m, k: r2(kuuK[m]) }; }).sort(function (a, b) { return b.k - a.k; });
  var ord = Object.keys(orderid).map(function (k) { return orderid[k]; });
  var cnt = {}; ord.forEach(function (o) { cnt[o.t] = (cnt[o.t] || 0) + 1; });
  var enim = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 5).map(function (t) { return { kuva: nimi(t).kuva, n: cnt[t] }; });
  var suurOst = ord.filter(function (o) { return o.ty === 'Ost'; }).sort(function (a, b) { return b.eur - a.eur; })[0] || null;
  var suurMyyk = ord.filter(function (o) { return o.ty === 'Müük'; }).sort(function (a, b) { return b.eur - a.eur; })[0] || null;
  var tl = Object.keys(tick).map(function (t) {
    var x = tick[t], kontod = Object.keys(x.kontod), sul = Object.keys(x.suletud), n = nimi(t);
    return { t: t, kuva: n.kuva, nimi: n.nimi, real: r2(x.real), div: r2(x.div), kokku: r2(x.real + x.div), myyke: x.myyke, oste: x.oste, inv: r2(x.inv), tulu: r2(x.tulu),
             esim: x.esim, viim: x.viim, hoitud: x.hoitud > 1e-9, suletud: sul.length > 0, kontod: kontod };
  });
  var suletud = tl.filter(function (x) { return x.suletud && !x.hoitud && x.myyke > 0; }).sort(function (a, b) { return b.kokku - a.kokku; });
  var dl = Object.keys(divT).map(function (t) { var x = divT[t], k = 0; for (var y in x.y) { x.y[y] = r2(x.y[y]); k += x.y[y]; } return { t: t, kuva: nimi(t).kuva, y: x.y, kokku: r2(k), n: x.n, esim: x.esim, viim: x.viim, hoitud: !!(tick[t] && tick[t].hoitud > 1e-9) }; })
               .filter(function (x) { return Math.abs(x.kokku) >= 0.01; }).sort(function (a, b) { return b.kokku - a.kokku; });
  var al = Object.keys(aastad).sort().map(function (y) { var a = aastad[y]; return { y: y, sisse: r2(a.sisse), valja: r2(a.valja), real: r2(a.real), div: r2(a.div), tasud: r2(a.tasud), korr: r2(a.korr), ost: r2(a.ost), myyk: r2(a.myyk), ettev: r2(a.ettev) }; });
  var ku = {}; for (var y in kuud) ku[y] = kuud[y].map(r2);
  var plussis = mk.filter(function (x) { return !x.maha && x.kasum > 0; }).length, myykeN = mk.filter(function (x) { return !x.maha; }).length;
  return {
    portfellid: nimed, esimene: esimene, aastad: al, kuud: ku, dividendid: dl, suletud: suletud, tickerid: tl.sort(function (a, b) { return b.kokku - a.kokku; }),
    parimad: parimad.slice(0, 10), halvimad: halvimad.slice(0, 10), protsent: protsent.slice(0, 5), hoidmine: vahemik,
    faktid: { myyke: myykeN, plussis: plussis, enim: enim, suurOst: suurOst ? { d: suurOst.d, kuva: nimi(suurOst.t).kuva, eur: r2(suurOst.eur) } : null,
              suurMyyk: suurMyyk ? { d: suurMyyk.d, kuva: nimi(suurMyyk.t).kuva, eur: r2(suurMyyk.eur) } : null,
              parimKuu: kuuL[0] || null, halvimKuu: kuuL[kuuL.length - 1] || null, tasud: r2(tasudKokku), tickereid: tl.filter(function (x) { return x.oste > 0; }).length }
  };
}

/* ================================================================ vastuste vahemälu (server 20) */
// CacheService: väärtus max 100 KB võtme kohta → pikk JSON tükeldatakse. Versioon muutub iga muudatusega,
// vanad võtmed aeguvad ise. Kehtivus 5 min (hinnad uuenevad iga 15 min ja tühjendavad vahemälu).
var PF_VM_AEG = 300, PF_VM_TYKK = 45000;
function PF_vmVer_() {
  var c = CacheService.getScriptCache(), v = c.get('PF_vm_ver');
  if (!v) { v = String(Date.now()); c.put('PF_vm_ver', v, 21600); }
  return v;
}
function PF_vmVoti_(tegevus, p) { return 'PF_vm_' + PF_vmVer_() + '_' + tegevus + '_' + String(p || '').slice(0, 40).replace(/[^A-Za-z0-9*_-]/g, '_'); }
function PF_vmLoe_(tegevus, p) {
  try {
    var c = CacheService.getScriptCache(), k = PF_vmVoti_(tegevus, p), n = Number(c.get(k + '_n') || 0);
    if (!(n > 0)) return null;
    var keys = []; for (var i = 0; i < n; i++) keys.push(k + '_' + i);
    var m = c.getAll(keys), s = '';
    for (var j = 0; j < n; j++) { if (m[keys[j]] == null) return null; s += m[keys[j]]; }
    var o = JSON.parse(s); o.vahemalust = true; return o;
  } catch (e) { return null; }
}
function PF_vmPane_(tegevus, p, obj) {
  try {
    var c = CacheService.getScriptCache(), k = PF_vmVoti_(tegevus, p), s = JSON.stringify(obj), m = {}, n = Math.ceil(s.length / PF_VM_TYKK);
    if (n > 40) return;   // üle ~1,8 MB ei hoia
    for (var i = 0; i < n; i++) m[k + '_' + i] = s.slice(i * PF_VM_TYKK, (i + 1) * PF_VM_TYKK);
    m[k + '_n'] = String(n);
    c.putAll(m, PF_VM_AEG);
  } catch (e) {}
}
function PF_vmTyhjenda_() { try { CacheService.getScriptCache().put('PF_vm_ver', String(Date.now()), 21600); } catch (e) {} }


/**
 * ÜHEKORDNE (14.12.2026): Wenbrise raha arvestus.
 * Ettevõtte raha investeerimiskontole/-lt ei ole enam Sissemakse/Väljamakse, vaid tüüp "Ettevõte" (+ sisse, − välja).
 * Wenbrise dividendid Raimo LHV investeerimiskontole (02.04.2024 33 000 €, 04.04.2025 3 500 €) lähevad Sissemakseks.
 * Raha jääk ja aktsiate kasum ei muutu. Käivita Apps Scriptis üks kord: vali PF_wenbrisYmber → Run.
 */
function PF_wenbrisYmber() {
  var sh = PF_leht_(PF_CFG.lehed.tehingud), n = sh.getLastRow() - 1;
  if (n < 1) return 'Tehinguid pole';
  var v = sh.getRange(2, 1, n, 11).getValues(), muudetud = 0, juba = false;
  for (var i = 0; i < v.length; i++) {
    var pf = String(v[i][1]).trim(), ty = String(v[i][2]).trim(), km = String(v[i][10]);
    if (/Wenbrise dividend isiklikule/.test(km)) juba = true;
    if (pf !== 'Raimo' || !/wenbris/i.test(km)) continue;
    var su = Math.abs(PF_num_(v[i][9]) || 0);
    if (ty === 'Sissemakse') { sh.getRange(i + 2, 3).setValue('Ettevõte'); sh.getRange(i + 2, 10).setValue(su); muudetud++; }
    else if (ty === 'Väljamakse') { sh.getRange(i + 2, 3).setValue('Ettevõte'); sh.getRange(i + 2, 10).setValue(-su); muudetud++; }
  }
  if (!juba) {
    [[new Date(2024, 3, 2, 12), 33000], [new Date(2025, 3, 4, 12), 3500]].forEach(function (x) {
      sh.appendRow([x[0], 'Raimo', 'Ettevõte', '', '', '', 'EUR', 1, 0, -x[1], 'Wenbrise dividend isiklikule kontole (ettevõttest välja)']);
      sh.appendRow([x[0], 'Raimo', 'Sissemakse', '', '', '', 'EUR', 1, 0, x[1], 'Wenbrise dividend isiklikule kontole · LHV']);
    });
  }
  PF__teh = null; PF_vmTyhjenda_();
  try { PF_kirjutaPositsioonid_(); } catch (e) {}
  return 'Muudetud ' + muudetud + ' rida' + (juba ? ', dividendiread olid juba olemas' : ', lisatud 4 rida');
}
