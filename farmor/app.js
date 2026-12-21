{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const KATEGORIER = ['Kaker', 'Småkaker', 'Vafler og munker', 'Brød og gjærbakst', 'Desserter', 'Krem, fyll og glasur', 'Middag og pålegg', 'Supper og sauser', 'Konfekt', 'Drikke', 'Diverse'];
const FARGE = {
  'Alle': '#2446c7', 'Kaker': '#e8436b', 'Småkaker': '#f2a516', 'Vafler og munker': '#f26b2d', 'Brød og gjærbakst': '#b9803f',
  'Desserter': '#8e4fd6', 'Krem, fyll og glasur': '#ec79b0', 'Middag og pålegg': '#2f9461', 'Supper og sauser': '#d8432f',
  'Konfekt': '#7b4a2b', 'Drikke': '#1d9ab3', 'Diverse': '#6c7391', 'Favoritter': '#d62a43'
};
const farge = k => `--k:${FARGE[k] || '#2446c7'}`;
/* Sett filnavnet her når portrettet av farmor ligger i img/, f.eks. 'img/farmor.jpg'. */
const PORTRETT = 'img/farmor.jpg';
const rolig = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Myk overgang der nettleseren kan det. Starter den ikke raskt, oppdateres siden uten overgang. */
function overgang(f) {
  if (!document.startViewTransition || rolig() || document.hidden) return f();
  let kjort = false;
  const g = () => { if (!kjort) { kjort = true; f(); } };
  let vt;
  try { vt = document.startViewTransition(g); } catch { return g(); }
  vt.finished?.catch(() => {});
  vt.updateCallbackDone?.catch(() => {});
  setTimeout(() => { if (!kjort) { try { vt.skipTransition(); } catch {} g(); } }, 250);
}

let alle = [], sider = [], perId = new Map();
let valgtKat = 'Alle', sokTekst = '', listeScroll = 0;

/* ---------- lagring (kun bekvemmelighet) ---------- */
const lagre = {
  hent(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  sett(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let favoritter = new Set(lagre.hent('farmor.fav', []));
const erFav = id => favoritter.has(id);
function vekslFav(id) {
  favoritter.has(id) ? favoritter.delete(id) : favoritter.add(id);
  lagre.sett('farmor.fav', [...favoritter]);
}

/* ---------- tekst ---------- */
function merk(s) {
  return esc(s)
    .replace(/\[uleselig\]/gi, '<span class="ul">uleselig</span>')
    .replace(/(\S+?)\s?\[\?\]/g, '<mark class="usikker" title="Usikker tolkning – se originalen">$1</mark>');
}
const rens = s => String(s ?? '').replace(/\[\?\]|\[uleselig\]/gi, '').replace(/\s+/g, ' ').trim();
const norm = s => rens(s).toLowerCase();

/* ---------- skalering ---------- */
const BROK = {'½': .5, '¼': .25, '¾': .75, '⅓': 1/3, '⅔': 2/3, '⅛': .125};
const TALL = '(?:\\d+\\s\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?(?:\\s?[½¼¾⅓⅔⅛])?|[½¼¾⅓⅔⅛])';
const MENGDE = new RegExp(`^(ca\\.?\\s*)?(${TALL})(\\[\\?\\])?(?:\\s*[-–]\\s*(${TALL})(\\[\\?\\])?)?(?![\\d/])`);
const STARTER_MED_TALL = /^\s*(ca\.?\s*)?[\d½¼¾⅓⅔⅛]/;
function tilTall(t) {
  t = t.trim();
  let m = t.match(/^(\d+)\s(\d+)\/(\d+)$/);
  if (m) return +m[1] + m[2] / m[3];
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return m[1] / m[2];
  m = t.replace(/\s/g, '').match(/^(\d+(?:[.,]\d+)?)?([½¼¾⅓⅔⅛])?$/);
  if (!m || (!m[1] && !m[2])) return NaN;
  return (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + (m[2] ? BROK[m[2]] : 0);
}
function fraTall(v) {
  const hel = Math.floor(v + 1e-9), rest = v - hel;
  const brok = [[0, ''], [.125, '⅛'], [.25, '¼'], [1/3, '⅓'], [.5, '½'], [2/3, '⅔'], [.75, '¾'], [1, '']];
  for (const [b, tegn] of brok) {
    if (Math.abs(rest - b) < .03) {
      const h = b === 1 ? hel + 1 : hel;
      return (h ? String(h) : '') + tegn || '0';
    }
  }
  return (Math.round(v * 10) / 10).toString().replace('.', ',');
}
/* Regner om mengden først på linjen. ok=false betyr at linjen ikke kan regnes om. */
function skaler(linje, f) {
  const m = linje.match(MENGDE);
  if (!m) return { ok: false };
  const a = tilTall(m[2]), b = m[4] ? tilTall(m[4]) : null;
  if (isNaN(a) || (m[4] && isNaN(b))) return { ok: false };
  const ny = (m[1] || '') + fraTall(a * f) + (m[4] ? '–' + fraTall(b * f) : '');
  return { ok: true, ny, usikker: !!(m[3] || m[5]), rest: linje.slice(m[0].length) };
}
function skalertTekst(l, f) {
  if (f === 1) return l;
  const s = skaler(l, f);
  return s.ok ? s.ny + (s.usikker ? '[?]' : '') + s.rest : l;
}

/* ---------- data ---------- */
async function last() {
  try {
    const [r1, r2] = await Promise.all([fetch('data/oppskrifter.json'), fetch('data/sider.json')]);
    alle = await r1.json();
    sider = await r2.json();
  } catch (e) {
    $('laster').textContent = 'Klarte ikke å hente oppskriftene. Prøv å laste siden på nytt.';
    return;
  }
  alle.forEach((o, i) => { o.rekke = i; o.sok = norm([o.tittel, o.undertittel, o.kategori, ...(o.ingredienser || []), o.fremgang, o.notater].join(' ')); perId.set(o.id, o); });
  const antSider = sider.filter(s => s.side && /^\d+$/.test(s.side)).length;
  $('lead').textContent = `${alle.length} oppskrifter fra ${antSider} håndskrevne sider og noen løse ark, avskrevet og søkbare. Åpne en oppskrift for å se farmors egen håndskrift ved siden av.`;
  tegnKategorier();
  lagBunke();
  visPortrett();
  rute();
}

/* ---------- liste ---------- */
function filtrert() {
  const ord = norm(sokTekst).split(' ').filter(Boolean);
  return alle.filter(o =>
    (valgtKat === 'Alle' || (valgtKat === 'Favoritter' ? erFav(o.id) : o.kategori === valgtKat)) &&
    ord.every(w => o.sok.includes(w)));
}
function tegnKategorier() {
  const tell = k => k === 'Alle' ? alle.length : k === 'Favoritter' ? alle.filter(o => erFav(o.id)).length : alle.filter(o => o.kategori === k).length;
  const liste = ['Alle', ...KATEGORIER.filter(k => tell(k)), ...(favoritter.size ? ['Favoritter'] : [])];
  if (!liste.includes(valgtKat)) valgtKat = 'Alle';
  $('kategorier').innerHTML = liste.map(k =>
    `<button type="button" data-kat="${esc(k)}" aria-pressed="${k === valgtKat}" style="${farge(k)}">${esc(k)}<span>${tell(k)}</span></button>`).join('');
}
function kort(o) {
  const ing = (o.ingredienser || []).filter(l => !/^—/.test(l)).slice(0, 6).map(rens).join(', ');
  return `<div class="kort"><a href="#r-${esc(o.id)}">
    <div class="snutt"><img src="${esc(o.snutt)}" alt="" loading="lazy"></div>
    <div class="tekst"><h3>${merk(o.tittel)}</h3>
    <p class="meta"><span>${o.side ? 'Side ' + esc(o.side) : esc(o.sidenavn || '')}</span>${o.undertittel ? `<span>${esc(rens(o.undertittel))}</span>` : ''}</p>
    ${ing ? `<p class="ing">${esc(ing)}</p>` : ''}</div></a>
    <button type="button" class="hjerte" data-fav="${esc(o.id)}" aria-label="${erFav(o.id) ? 'Fjern fra favoritter' : 'Legg til i favoritter'}" aria-pressed="${erFav(o.id)}">${erFav(o.id) ? '♥' : '♡'}</button>
  </div>`;
}
function tegnListe() {
  const treff = filtrert();
  if (!treff.length) {
    $('liste').innerHTML = `<p class="tom">Ingen oppskrifter passer${sokTekst ? ` «${esc(sokTekst)}»` : ''}. Prøv et annet ord, eller velg «Alle».</p>`;
    return;
  }
  const grupper = valgtKat === 'Alle' || valgtKat === 'Favoritter' ? KATEGORIER : [valgtKat];
  $('liste').innerHTML = grupper.map(k => {
    const g = treff.filter(o => o.kategori === k);
    return g.length ? `<section style="${farge(k)}"><h2><b>${esc(k)}</b><small>${g.length} ${g.length === 1 ? 'oppskrift' : 'oppskrifter'}</small></h2><div class="rutenett">${g.map(kort).join('')}</div></section>` : '';
  }).join('');
}

/* ---------- oppskrift ---------- */
let faktor = 1, aktivDel = 0, gjeldende = null, laas = null;
function tegnOppskrift(o) {
  gjeldende = o; faktor = 1; aktivDel = 0;
  const kanSkalere = (o.ingredienser || []).some(l => skaler(l, 2).ok);
  const i = o.rekke, forr = alle[i - 1], neste = alle[i + 1];
  const metode = (o.fremgang || '').split(/\n\s*\n/).filter(Boolean).map(p => `<p>${merk(p)}</p>`).join('');
  const deler = o.deler || [];
  const meta = [[o.kategori, 'k'], [o.side ? 'Side ' + o.side : o.sidenavn], [o.undertittel && rens(o.undertittel)],
    [o.kilde === 'clipping' ? 'Avisutklipp' : o.kilde === 'typed' ? 'Maskinskrevet' : null]].filter(([t]) => t);
  $('oppskrift').setAttribute('style', farge(o.kategori));
  $('oppskrift').innerHTML = `
    <header class="o-hode band"><div class="o-hode-in">
      <a class="tilbake" href="#">Alle oppskrifter</a>
      <h2>${merk(o.tittel)}</h2>
      <ul class="o-meta">${meta.map(([t, c]) => `<li${c ? ` class="${c}"` : ''}>${esc(t)}</li>`).join('')}</ul>
      <div class="o-verktoy">
        <button class="knapp" type="button" id="o-fav" aria-pressed="${erFav(o.id)}">${erFav(o.id) ? '♥ Favoritt' : '♡ Favoritt'}</button>
        <button class="knapp" type="button" id="o-koke" aria-pressed="false">Kokemodus</button>
        <button class="knapp" type="button" id="o-kopier">Kopier tekst</button>
      </div>
    </div></header>
    <div class="o-kropp band">
    <div class="o-grid">
      <div class="o-tekst">
        ${o.ingredienser?.length ? `<div class="ing-hode"><h3>Ingredienser</h3>
          <span class="framdrift" id="framdrift"><span class="bar"><i id="fram-bar"></i></span><span id="fram-tekst"></span></span></div>
          ${kanSkalere ? `<div class="skala" id="skala"><span>Mengde</span><div class="seg" id="seg"><i class="tommel" id="tommel"></i>${[.5, 1, 1.5, 2, 3].map(f => `<button type="button" data-f="${f}" aria-pressed="${f === 1}">${f === .5 ? '½' : f === 1.5 ? '1½' : f}×</button>`).join('')}</div></div>
          <p class="skala-merk" id="skalamerk" hidden>Mengder som står i teksten under «Slik gjør du», er ikke regnet om.</p>` : ''}
          <ul class="ingred" id="ingred"></ul>` : ''}
        ${metode ? `<h3>Slik gjør du</h3><div class="metode">${metode}</div>` : ''}
        ${o.notater ? `<div class="notat"><p>${merk(o.notater)}</p></div>` : ''}
        ${o.fortsetter ? `<div class="notat"><p>${esc(o.fortsetter)}</p></div>` : ''}
      </div>
      <aside class="original" aria-label="Originalen">
        <div class="foto"><div class="orig-ramme" id="orig" title="Trykk for å se hele siden stort"><img id="orig-img" alt="Farmors håndskrift: ${esc(rens(o.tittel))}"></div></div>
        <div class="orig-bar">
          <span id="orig-tekst"></span>
          <span>${deler.length > 1 ? deler.map((d, j) => `<button class="knapp" type="button" data-del="${j}">${esc(d.navn)}</button>`).join('') : ''}
          <button class="knapp" type="button" id="orig-hel">Hele siden</button></span>
        </div>
      </aside>
    </div>
    <nav class="nabo">
      ${forr ? `<a href="#r-${esc(forr.id)}"><small>← Forrige i boka</small><b>${merk(forr.tittel)}</b></a>` : ''}
      ${neste ? `<a class="neste" href="#r-${esc(neste.id)}"><small>Neste i boka →</small><b>${merk(neste.tittel)}</b></a>` : ''}
    </nav>
    </div>`;
  tegnIngredienser();
  visDel(0);
  requestAnimationFrame(flyttTommel);
}
function flyttTommel() {
  const b = document.querySelector('#seg button[aria-pressed=true]'), t = $('tommel');
  if (!b || !t) return;
  t.style.width = b.offsetWidth + 'px';
  t.style.transform = `translateX(${b.offsetLeft - 4}px)`;
}
function oppdaterFramdrift() {
  const ul = $('ingred'), f = $('framdrift'); if (!ul || !f) return;
  const bokser = ul.querySelectorAll('input'), n = bokser.length, k = ul.querySelectorAll('input:checked').length;
  $('fram-bar').style.width = (n ? k / n * 100 : 0) + '%';
  $('fram-tekst').textContent = k === n && n ? 'Alt er klart' : `${k} av ${n} krysset av`;
  f.classList.toggle('ferdig', k === n && n > 0);
}
function tegnIngredienser(endret) {
  const ul = $('ingred'); if (!ul) return;
  const o = gjeldende;
  const krysset = new Set([...ul.querySelectorAll('input:checked')].map(i => i.id));
  ul.innerHTML = o.ingredienser.map((l, j) => {
    if (/^—.*—$/.test(l.trim())) return `<li class="under">${esc(l.replace(/—/g, '').trim())}</li>`;
    let tekst = merk(l);
    if (faktor !== 1) {
      const s = skaler(l, faktor);
      if (s.ok) tekst = `<b${endret ? ' class="ny"' : ''}>${s.usikker ? `<mark class="usikker" title="Usikker tolkning – se originalen">${esc(s.ny)}</mark>` : esc(s.ny)}</b>${merk(s.rest)}`;
      if (s.ok && /\d/.test(s.rest)) tekst += ' <small class="ikke">(bare første mengde er regnet om)</small>';
      else if (!s.ok && STARTER_MED_TALL.test(l)) tekst += ' <small class="ikke">(ikke regnet om)</small>';
    }
    return `<li><label><input type="checkbox" id="ing-${j}"${krysset.has('ing-' + j) ? ' checked' : ''}><span><span class="t">${tekst}</span></span></label></li>`;
  }).join('');
  const sm = $('skalamerk'); if (sm) sm.hidden = faktor === 1;
  oppdaterFramdrift();
}
function visDel(j) {
  const o = gjeldende, d = (o.deler || [])[j]; if (!d) return;
  aktivDel = j;
  const ramme = $('orig'), img = $('orig-img');
  $('orig-tekst').textContent = `${d.navn}, foto ${d.foto}`;
  img.onload = () => plasser();
  img.src = `img/sider/${d.foto}.jpg`;
  if (img.complete) plasser();
}
function plasser() {
  const o = gjeldende; if (!o) return;
  const d = o.deler[aktivDel], ramme = $('orig'), img = $('orig-img'); if (!ramme || !img) return;
  const asp = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 4 / 3;
  const m = .025;
  let [x0, y0, x1, y1] = d.bbox || [0, 0, 1, 1];
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(1, x1 + m); y1 = Math.min(1, y1 + m);
  const cw = ramme.clientWidth, maksH = Math.max(320, window.innerHeight * .72);
  let D = cw / (x1 - x0);
  let h = (y1 - y0) * D * asp;
  if (h > maksH) { D = maksH / ((y1 - y0) * asp); h = maksH; }
  const bredde = (x1 - x0) * D;
  ramme.style.height = h + 'px';
  img.style.width = D + 'px';
  img.style.left = (-x0 * D + (cw - bredde) / 2) + 'px';
  img.style.top = (-y0 * D * asp) + 'px';
}
const omform = new ResizeObserver(() => { plasser(); flyttTommel(); });
omform.observe(document.body);

/* ---------- lysboks ---------- */
let zoom = 1;
function apneLysboks(foto, tittel) {
  $('lb-tittel').textContent = tittel;
  $('lysboks').hidden = false;          /* vis først: målene finnes bare når boksen er synlig */
  zoom = 1; settZoom();
  $('lb-img').src = `img/sider/${foto}.jpg`;
  $('lb-lukk').focus();
}
function settZoom() {
  const r = $('lb-rull');
  if ($('lysboks').hidden || !r.clientWidth) return;
  const hel = Math.min(r.clientWidth, (r.clientHeight || 800) * .75);
  $('lb-img').style.width = Math.max(200, zoom === 1 ? hel : r.clientWidth * zoom) + 'px';
}
addEventListener('resize', settZoom);
function lukkLysboks() { $('lysboks').hidden = true; $('lb-img').removeAttribute('src'); }

/* ---------- bok ---------- */
function tegnBok() {
  const rull = $('bokrull');
  if (rull.dataset.ferdig) return;
  rull.innerHTML = sider.map((s, j) => `<div class="side" data-i="${j}">
    <h3>${esc(s.navn)}</h3>
    <figure data-foto="${esc(s.foto)}" data-navn="${esc(s.navn)}"><img src="img/sider/${esc(s.foto)}.jpg" alt="${esc(s.navn)}" loading="lazy"></figure>
    <ul>${(s.oppskrifter || []).map(id => perId.get(id)).filter(Boolean).map(o => `<li><a href="#r-${esc(o.id)}">${merk(o.tittel)}</a></li>`).join('')}</ul>
  </div>`).join('');
  rull.dataset.ferdig = 1;
  oppdaterTeller();
}
function synligSide() {
  const rull = $('bokrull'), midt = rull.scrollLeft + rull.clientWidth / 2;
  let best = 0, bestD = Infinity;
  [...rull.children].forEach((c, j) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - midt); if (d < bestD) { bestD = d; best = j; } });
  return best;
}
function gaTilSide(j) {
  const rull = $('bokrull'), c = rull.children[Math.max(0, Math.min(sider.length - 1, j))];
  if (c) rull.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - rull.clientWidth / 2, behavior: rolig() ? 'auto' : 'smooth' });
}
function oppdaterTeller() { $('sideteller').textContent = `${synligSide() + 1} av ${sider.length}`; }

/* ---------- bunken på forsiden ---------- */
let bunke = [], iBunken = new Set();
const kanTrekkes = o => o.kategori !== 'Diverse' && o.ingredienser?.length && o.deler?.length;
function dagensIndeks(liste) {
  const d = new Date(), n = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  return (n * 7919) % liste.length;
}
function trekkOppskrift(liste) {
  const ledige = liste.filter(o => !iBunken.has(o.deler[0].foto));
  const fra = ledige.length ? ledige : liste;
  return fra[Math.floor(Math.random() * fra.length)];
}
function fyllArk(a, o) {
  a.href = '#r-' + o.id;
  a.dataset.id = o.id;
  a.dataset.foto = o.deler[0].foto;
  a.setAttribute('aria-label', rens(o.tittel));
  a.querySelector('img').src = `img/sider/${o.deler[0].foto}.jpg`;
}
function visToppen(hva) {
  const o = perId.get(bunke[0].dataset.id);
  $('bunke-hva').textContent = hva;
  $('bunke-tittel').innerHTML = merk(o.tittel);
  $('bunke-tittel').href = '#r-' + o.id;
  $('bunke-meta').textContent = [o.kategori, o.side ? 'side ' + o.side : o.sidenavn].filter(Boolean).join(', ');
}
function lagBunke() {
  const liste = alle.filter(kanTrekkes); if (!liste.length) return;
  const forst = liste[dagensIndeks(liste)];
  const valgt = [forst];
  iBunken = new Set([forst.deler[0].foto]);
  while (valgt.length < 3) { const o = trekkOppskrift(liste); valgt.push(o); iBunken.add(o.deler[0].foto); }
  $('bunke').innerHTML = valgt.map((o, j) => `<a class="ark" data-p="${j}" style="--i:${2 - j}"><img alt=""></a>`).join('');
  bunke = [...$('bunke').children];
  bunke.forEach((a, j) => fyllArk(a, valgt[j]));
  visToppen('Dagens oppskrift');
}
function trekk() {
  const liste = alle.filter(kanTrekkes); if (!bunke.length || !liste.length) return;
  const topp = bunke.shift();
  topp.classList.add('kast');
  bunke.push(topp);
  bunke.forEach((a, j) => { if (a !== topp) a.dataset.p = j; });
  visToppen('Trukket fra bunken');
  setTimeout(() => {
    iBunken = new Set(bunke.filter(a => a !== topp).map(a => a.dataset.foto));
    const o = trekkOppskrift(liste); iBunken.add(o.deler[0].foto);
    fyllArk(topp, o);
    topp.style.animation = 'none';
    topp.classList.remove('kast');
    topp.dataset.p = 2;
  }, rolig() ? 0 : 380);
}
function visPortrett() {
  if (!PORTRETT) return;
  $('portrett-img').onload = () => { $('portrett').hidden = false; };
  $('portrett-img').src = PORTRETT;
}

/* ---------- ruting ---------- */
async function kokemodus(på) {
  document.body.classList.toggle('kokemodus', på);
  try {
    if (på && navigator.wakeLock) laas = await navigator.wakeLock.request('screen');
    else if (laas) { await laas.release(); laas = null; }
  } catch { laas = null; }
}
function rute() {
  const h = location.hash.slice(1);
  const visListe = !h || h === 'topp';
  if (gjeldende && !h.startsWith('r-')) kokemodus(false);
  document.querySelector('.hero').hidden = !visListe;
  document.querySelector('.kat').hidden = !visListe;
  $('liste').hidden = !visListe;
  $('bok').hidden = h !== 'bok';
  $('oppskrift').hidden = !h.startsWith('r-');
  if (visListe) {
    tegnListe();
    requestAnimationFrame(() => window.scrollTo(0, listeScroll));
    gjeldende = null;
  } else if (h === 'bok') {
    tegnBok(); window.scrollTo(0, 0); gjeldende = null;
  } else if (h.startsWith('r-')) {
    const o = perId.get(h.slice(2));
    if (!o) { location.hash = ''; return; }
    tegnOppskrift(o);
    window.scrollTo(0, 0);
    document.title = `${rens(o.tittel)} – Farmors oppskrifter`;
    return;
  }
  document.title = 'Farmors oppskrifter';
}

/* ---------- hendelser ---------- */
addEventListener('hashchange', () => overgang(rute));
$('sokform').addEventListener('submit', e => e.preventDefault());
$('sok').addEventListener('input', e => { sokTekst = e.target.value; listeScroll = 0; if (location.hash && location.hash !== '#') location.hash = ''; else tegnListe(); });
$('kategorier').addEventListener('click', e => {
  const b = e.target.closest('button[data-kat]'); if (!b) return;
  valgtKat = b.dataset.kat; overgang(() => { tegnKategorier(); tegnListe(); });
  const kat = document.querySelector('.kat'); if (window.scrollY > kat.offsetTop) window.scrollTo(0, kat.offsetTop);
});
$('tilfeldig').addEventListener('click', trekk);
document.addEventListener('click', e => {
  const fav = e.target.closest('[data-fav]');
  if (fav) {
    e.preventDefault(); vekslFav(fav.dataset.fav);
    const p = erFav(fav.dataset.fav);
    fav.textContent = p ? '♥' : '♡'; fav.setAttribute('aria-pressed', p);
    fav.setAttribute('aria-label', p ? 'Fjern fra favoritter' : 'Legg til i favoritter');
    tegnKategorier(); if (valgtKat === 'Favoritter') tegnListe();
    return;
  }
  const lenke = e.target.closest('a[href^="#r-"]');
  if (lenke && !location.hash.startsWith('#r-') && location.hash !== '#bok') listeScroll = window.scrollY;
  if (e.target.closest('#orig') || e.target.id === 'orig-hel') {
    const d = gjeldende.deler[aktivDel]; apneLysboks(d.foto, `${rens(gjeldende.tittel)} – ${d.navn}`); return;
  }
  const del = e.target.closest('[data-del]'); if (del) { visDel(+del.dataset.del); return; }
  const fig = e.target.closest('figure[data-foto]'); if (fig) { apneLysboks(fig.dataset.foto, fig.dataset.navn); return; }
  const sk = e.target.closest('#skala button'); if (sk) {
    faktor = +sk.dataset.f;
    document.querySelectorAll('#skala button').forEach(b => b.setAttribute('aria-pressed', b === sk));
    tegnIngredienser(true); flyttTommel(); return;
  }
  if (e.target.id === 'o-fav') {
    vekslFav(gjeldende.id); const p = erFav(gjeldende.id);
    e.target.textContent = p ? '♥ Favoritt' : '♡ Favoritt'; e.target.setAttribute('aria-pressed', p); tegnKategorier(); return;
  }
  if (e.target.id === 'o-koke') {
    const p = e.target.getAttribute('aria-pressed') !== 'true';
    e.target.setAttribute('aria-pressed', p); kokemodus(p); return;
  }
  if (e.target.id === 'o-kopier') {
    const o = gjeldende;
    const txt = [rens(o.tittel) + (o.undertittel ? ' ' + rens(o.undertittel) : ''), '',
      ...(o.ingredienser || []).map(l => /^—/.test(l) ? '\n' + l.replace(/—/g, '').trim() + ':' : '• ' + rens(skalertTekst(l, faktor))), '',
      rens(o.fremgang).length ? (o.fremgang || '').split(/\n\s*\n/).map(rens).join('\n\n') : '',
      o.notater ? '\n' + rens(o.notater) : '', '', `Fra farmors oppskriftsbok${o.side ? ', side ' + o.side : ''}`].join('\n');
    navigator.clipboard?.writeText(txt).then(() => { e.target.textContent = 'Kopiert ✓'; }, () => { e.target.textContent = 'Kunne ikke kopiere'; });
    setTimeout(() => { if (e.target.isConnected) e.target.textContent = 'Kopier tekst'; }, 2500);
  }
});
$('lb-lukk').addEventListener('click', lukkLysboks);
$('lb-inn').addEventListener('click', () => { zoom = Math.min(4, zoom + .75); settZoom(); });
$('lb-ut').addEventListener('click', () => { zoom = Math.max(1, zoom - .75); settZoom(); });
$('lysboks').addEventListener('click', e => { if (e.target.id === 'lb-rull') lukkLysboks(); });
$('forrige').addEventListener('click', () => gaTilSide(synligSide() - 1));
$('neste').addEventListener('click', () => gaTilSide(synligSide() + 1));
$('bokrull').addEventListener('scroll', () => oppdaterTeller(), { passive: true });
document.addEventListener('change', e => { if (e.target.closest('#ingred')) oppdaterFramdrift(); });
addEventListener('keydown', e => {
  if (!$('lysboks').hidden) { if (e.key === 'Escape') lukkLysboks(); return; }
  if (location.hash === '#bok' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); gaTilSide(synligSide() + (e.key === 'ArrowRight' ? 1 : -1)); }
  if (gjeldende && !e.target.closest('input') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    const o = alle[gjeldende.rekke + (e.key === 'ArrowRight' ? 1 : -1)]; if (o) location.hash = 'r-' + o.id;
  }
});
addEventListener('claude:export', e => e.detail.setRows('#liste', filtrert().map(o => ({
  Tittel: rens(o.tittel), Kategori: o.kategori, Side: o.side || o.sidenavn || '',
  Ingredienser: (o.ingredienser || []).map(rens).join('; '), Fremgangsmåte: rens(o.fremgang), Notater: rens(o.notater),
  Favoritt: erFav(o.id) ? 'ja' : ''
}))));

last();
}
