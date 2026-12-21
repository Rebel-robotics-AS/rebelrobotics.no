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
  tegnKategorier();
  lagOppslag();
  lagForside();
  rute();
}

/* ---------- liste ---------- */
function filtrert() {
  const ord = norm(sokTekst).split(' ').filter(Boolean);
  return alle.filter(o =>
    (valgtKat === 'Alle' || (valgtKat === 'Favoritter' ? erFav(o.id) : o.kategori === valgtKat)) &&
    ord.every(w => o.sok.includes(w)));
}
const ikon = navn => `<svg class="ikon" aria-hidden="true"><use href="#i-${navn}"/></svg>`;
const hurtigvalg = new Map([
  ['Alle','alle'], ['Kaker','kake'], ['Småkaker','kjeks'], ['Brød og gjærbakst','brod'],
  ['Vafler og munker','vaffel'], ['Desserter','dessert'], ['Middag og pålegg','middag']
]);
function tegnKategorier() {
  const knapp = (k, symbol) => `<button type="button" data-kat="${esc(k)}" aria-pressed="${k === valgtKat}">${symbol}${esc(k)}</button>`;
  $('kategorier').innerHTML = [...hurtigvalg].map(([k,s]) => knapp(k,ikon(s))).join('');
  $('ekstra').innerHTML = KATEGORIER.map(k => knapp(k, `<span class="prikk" style="${farge(k)}"></span>`)).join('');
  tilpassKategorier();
  visFavoritter();
}
// Mål hele knapper etter at skrifttypen er lastet. Alltid plass til «Alle» og «Flere».
function tilpassKategorier() {
  const rad = $('kategorier');
  if (!rad.clientWidth) return;
  const synlig = new Set();
  const knapper = [...rad.children];
  knapper.forEach(b => { b.hidden = false; });
  $('flere').innerHTML = 'Flere' + ikon('ned');
  const start = rad.getBoundingClientRect().left;
  const mål = knapper.map(b => b.getBoundingClientRect().right - start);
  const antall = bredde => Math.max(1,mål.filter(x => x <= bredde + .1).length);
  let n = antall(rad.getBoundingClientRect().width);
  const i = knapper.findIndex(b => b.dataset.kat === valgtKat);
  const iMeny = valgtKat !== 'Favoritter' && (i < 0 || i >= n);
  $('flere').classList.toggle('valgt', iMeny);
  if (iMeny) {
    $('flere').innerHTML = esc(valgtKat) + ikon('ned');
    n = antall(rad.getBoundingClientRect().width);
  }
  knapper.forEach((b,i) => {
    b.hidden = i >= n;
    if (!b.hidden) synlig.add(b.dataset.kat);
  });
  for (const b of $('ekstra').children) b.hidden = synlig.has(b.dataset.kat);
}
new ResizeObserver(tilpassKategorier).observe(document.querySelector('.kat'));
document.fonts.ready.then(tilpassKategorier);

function visFavoritter() {
  $('favoritter').setAttribute('aria-pressed', valgtKat === 'Favoritter');
  $('ant-fav').textContent = favoritter.size || '';
}
function flere(åpen) {
  $('ekstra').hidden = !åpen;
  $('flere').setAttribute('aria-expanded', åpen);
}
function velgKategori(k) {
  const fokus = document.activeElement;
  valgtKat = k;
  flere(false);
  document.querySelectorAll('[data-kat]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kat === k));
  tilpassKategorier();
  visFavoritter();
  if (fokus?.dataset.kat) {
    const valgt = $('kategorier').querySelector('[aria-pressed=true]:not([hidden])') || $('flere');
    valgt.focus({preventScroll:true});
  }
  tegnListe();
  if ($('samling').getBoundingClientRect().top < 0) $('samling').scrollIntoView();
}
function kort(o) {
  const tekst = erFav(o.id) ? 'Fjern fra favoritter' : 'Legg til i favoritter';
  return `<div class="kort" style="${farge(o.kategori)}">
    <a href="#r-${esc(o.id)}">
      <div class="snutt"><img src="${esc(o.snutt)}" alt="" loading="lazy"></div>
      <h3>${merk(o.tittel)}</h3>
      <p class="meta"><span class="prikk"></span>${esc(o.kategori)}<span>${o.side ? 'Side ' + esc(o.side) : esc(o.sidenavn)}</span></p>
      ${o.undertittel ? `<p class="undertekst">${merk(o.undertittel)}</p>` : ''}
    </a>
    <button type="button" class="hjerte" data-fav="${esc(o.id)}" aria-label="${tekst}, ${esc(rens(o.tittel))}" aria-pressed="${erFav(o.id)}">${ikon('hjerte')}</button>
  </div>`;
}
function tegnListe() {
  const treff = filtrert();
  const fav = valgtKat === 'Favoritter';
  const tittel = sokTekst.trim() ? 'Søketreff' : fav ? 'Favoritter' : 'Oppskrifter';
  $('overskrift').innerHTML = `${tittel} <span>${treff.length}</span>`;
  if (!treff.length) {
    $('liste').innerHTML = fav && !favoritter.size ?
      '<p class="tom">Trykk på hjertet ved en oppskrift for å lagre den her.</p>' :
      `<p class="tom">Ingen oppskrifter passer${sokTekst ? ` «${esc(sokTekst)}»` : ''}. Prøv et annet ord eller en annen kategori.</p>`;
    return;
  }
  // Samle varianter fra samme kategori, i den rekkefølgen farmor skrev dem.
  treff.sort((a,b) => KATEGORIER.indexOf(a.kategori) - KATEGORIER.indexOf(b.kategori));
  $('liste').innerHTML = `<div class="rutenett">${treff.map(kort).join('')}</div>`;
}

/* ---------- oppskrift ---------- */
let faktor = 1, aktivDel = 0, gjeldende = null, laas = null, fraFoto = null;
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
      <div class="o-lenker"><a class="tilbake" href="#">Alle oppskrifter</a>
        <a id="i-boka" href="#bok">${ikon('bok')} Vis i boka</a></div>
      <h2>${merk(o.tittel)}</h2>
      <ul class="o-meta">${meta.map(([t, c]) => `<li${c ? ` class="${c}"` : ''}>${esc(t)}</li>`).join('')}</ul>
      <div class="o-verktoy">
        <button class="knapp" type="button" id="o-fav" aria-pressed="${erFav(o.id)}">${ikon('hjerte')} Favoritt</button>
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
        <div class="foto"><button type="button" class="papir" id="orig" aria-label="Forstørr hele siden"><img id="orig-img" alt="Farmors håndskrift: ${esc(rens(o.tittel))}"></button></div>
        <div class="orig-bar">
          <span id="orig-tekst"></span>
          <span>${deler.length > 1 ? deler.map((d, j) => `<button class="knapp" type="button" data-del="${j}">${esc(d.navn)}</button>`).join('') : ''}
          <button class="knapp" type="button" id="orig-hel">Hele siden</button></span>
        </div>
      </aside>
    </div>
    <div class="trekk-igjen"><button type="button" class="knapp" id="trekk-ny">${ikon('trekk')}Trekk en ny oppskrift</button></div>
    <nav class="nabo">
      ${forr ? `<a href="#r-${esc(forr.id)}"><small>← Forrige i boka</small><b>${merk(forr.tittel)}</b></a>` : ''}
      ${neste ? `<a class="neste" href="#r-${esc(neste.id)}"><small>Neste i boka →</small><b>${merk(neste.tittel)}</b></a>` : ''}
    </nav>
    </div>`;
  tegnIngredienser();
  visDel(Math.max(0,deler.findIndex(d => d.foto === fraFoto)));
  fraFoto = null;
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
  const d = gjeldende.deler[j];
  if (!d) return;
  aktivDel = j;
  $('orig-tekst').textContent = d.navn;
  document.querySelectorAll('[data-del]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.del === j));
  sidefoto.vis($('orig'), d.foto, d.bbox);
}
new ResizeObserver(flyttTommel).observe(document.body);

/* ---------- lysboks ---------- */
let zoom = 1, forrigeFokus;
function apneLysboks(foto, tittel) {
  forrigeFokus = document.activeElement;
  $('lb-tittel').textContent = tittel;
  $('lb-img').alt = tittel;
  $('lysboks').hidden = false;
  document.body.classList.add('viser-foto');
  sidefoto.vis($('lb-ark'), foto);
  visOriginal(false);
  $('lb-lukk').focus();
}
function visOriginal(på) {
  $('lb-original').setAttribute('aria-pressed', på);
  $('lb-original').textContent = på ? 'Vis utsnitt' : 'Hele fotoet';
  $('lb-ark').classList.toggle('ubeskåret', på);
  zoom = 1;
  settZoom();
  $('lb-rull').scrollTo(0,0);
}
function settZoom() {
  const r = $('lb-rull'), ark = $('lb-ark');
  if ($('lysboks').hidden || !r.clientWidth) return;
  r.classList.toggle('kan-bla', !$('bok').hidden && zoom === 1);
  const forhold = ark.classList.contains('ubeskåret') ? .75 : ark.utsnitt.forhold;
  const hel = Math.min(r.clientWidth, r.clientHeight * forhold);
  const x = (r.scrollLeft + r.clientWidth/2) / r.scrollWidth;
  const y = (r.scrollTop + r.clientHeight/2) / r.scrollHeight;
  ark.style.width = Math.floor(hel * zoom) + 'px';
  r.scrollLeft = x*r.scrollWidth - r.clientWidth/2;
  r.scrollTop = y*r.scrollHeight - r.clientHeight/2;
  $('lb-inn').disabled = zoom >= 5;
  $('lb-ut').disabled = zoom <= 1;
}
addEventListener('resize', settZoom);
new ResizeObserver(settZoom).observe($('lb-rull'));
function lukkLysboks() {
  $('lysboks').hidden = true;
  document.body.classList.remove('viser-foto');
  $('lb-img').removeAttribute('src');
  const fokus = !$('bok').hidden ? $('oppslag').querySelector(`[data-foto="${bokFoto}"]`) : forrigeFokus;
  fokus?.focus({preventScroll:true});
}

/* ---------- oppslag ---------- */
// Ta vare på fotoet, ikke nummeret på oppslaget, når skjermen endrer form.
const enkeltsider = matchMedia('(max-aspect-ratio: 9/10)');
let oppslag = [], bokNr = 0, bokFoto = null, vending;
function finnOppslag(foto) {
  return Math.max(0,oppslag.findIndex(par => par.some(s => s.foto === foto)));
}
function visBokmeny(åpen) {
  $('vis-lenker').setAttribute('aria-expanded', åpen);
}
function bokmenyÅpen() {
  return $('vis-lenker').getAttribute('aria-expanded') === 'true';
}
enkeltsider.addEventListener('change', () => {
  if (!sider.length) return;
  lagOppslag();
  if (!$('bok').hidden) visOppslag(bokNr);
});
function lagOppslag() {
  oppslag = [];
  bokFoto ??= sider.find(s => s.side === '1')?.foto ?? sider[0].foto;
  for (const s of sider) {
    // Omslaget er venstresiden før side 1. Legg bare påfølgende oddetall til høyre.
    const venstre = oppslag.at(-1)?.[0];
    if (!enkeltsider.matches && +s.side % 2 === 1 && venstre && +venstre.side === +s.side - 1) oppslag.at(-1).push(s);
    else oppslag.push([s]);
  }
  bokNr = finnOppslag(bokFoto);
  const enhet = enkeltsider.matches ? 'side' : 'oppslag';
  $('forrige').setAttribute('aria-label','Forrige ' + enhet);
  $('neste').setAttribute('aria-label','Neste ' + enhet);
  const førsteArk = oppslag.findIndex(([s]) => s.navn === 'Løst ark');
  $('sideteller').innerHTML = oppslag.map(([v,h], i) => {
    const navn = h ? (v.side ? `Side ${v.side}–${h.side}` : 'Omslag og side 1')
      : v.side ? v.navn : i < førsteArk ? 'Omslag' : `Løst ark ${i - førsteArk + 1}`;
    return `<option value="${i}">${esc(navn)}</option>`;
  }).join('');
}
function boksiden(s, klasse) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'papir ' + klasse;
  b.dataset.foto = s.foto;
  b.dataset.navn = s.navn;
  b.setAttribute('aria-label', 'Forstørr ' + s.navn.toLowerCase());
  b.innerHTML = '<img alt="" draggable="false">';
  sidefoto.vis(b,s.foto);
  return b;
}
function sideLenker() {
  $('bok-lenker').innerHTML = oppslag[bokNr].map(s => {
    const lenker = s.oppskrifter.map(id => perId.get(id)).filter(Boolean).map(o =>
      `<li><a data-fra-foto="${esc(s.foto)}" href="#r-${esc(o.id)}">${merk(o.tittel)}</a></li>`).join('');
    return `<div><h3>${esc(s.navn)}</h3><ul>${lenker}</ul></div>`;
  }).join('');
  for (const nabo of [oppslag[bokNr-1],oppslag[bokNr+1]]) {
    nabo?.forEach(s => { const img = new Image(); img.src = `img/sider/${s.foto}.jpg`; });
  }
}
function visOppslag(nr, bla = false) {
  const bok = $('oppslag'), forrige = bokNr;
  vending?.finish();
  const gamle = [...bok.children];
  const neste = oppslag[nr].map((s,i) => boksiden(s,i ? 'høyre' : 'venstre'));
  bokNr = nr;
  if (!oppslag[nr].some(s => s.foto === bokFoto)) bokFoto = oppslag[nr][0].foto;
  visBokmeny(false);
  $('sideteller').value = nr;
  $('kortnummer').textContent = $('sideteller').selectedOptions[0].textContent
    .replace('Omslag og side 1', '1').replace('Side ', '').replace('Løst ark ', 'Ark ');
  $('forrige').disabled = !nr;
  $('neste').disabled = nr === oppslag.length-1;
  sideLenker();
  const vend = bla && !rolig() && bok.animate;
  if (!vend || gamle.length !== 2 || neste.length !== 2) {
    bok.classList.toggle('enkelt', neste.length === 1);
    bok.style.setProperty('--format', neste.length === 1 ? neste[0].utsnitt.forhold : 1.25);
    bok.replaceChildren(...neste);
    if (vend && gamle.length === 1 && neste.length === 1 && gamle[0].utsnitt.forhold === neste[0].utsnitt.forhold) {
      // På en smal skjerm vender arket rundt venstre kant.
      const frem = nr > forrige;
      const ark = frem ? gamle[0] : neste[0];
      ark.inert = true;
      ark.classList.add('vendes');
      bok.replaceChildren(frem ? neste[0] : gamle[0],ark);
      const anim = ark.animate([
        {transform:'rotateY(0)',filter:'brightness(1)'},
        {transform:'rotateY(-58deg)',filter:'brightness(.84)',offset:.65},
        {transform:'rotateY(-94deg)',filter:'brightness(.7)'}
      ], {duration:360, direction:frem ? 'normal' : 'reverse', easing:'ease-in-out',fill:'forwards'});
      vending = {finish() {
        anim.cancel();
        ark.inert = false;
        ark.classList.remove('vendes');
        bok.replaceChildren(...neste);
        vending = null;
      }};
      anim.onfinish = () => { if (ark.classList.contains('vendes')) vending?.finish(); };
    } else if (vend) {
      bok.animate([{opacity:.55,transform:`translateX(${nr > forrige ? 18 : -18}px)`},{}],{duration:210});
    }
    return;
  }

  // La den gamle venstresiden ligge til baksiden av bladet dekker den.
  // Baklengs får høyresiden samme rolle. Begge sider av bladet er ekte fotografier.
  const fram = nr > forrige, fra = fram ? 1 : 0, til = 1-fra;
  const blad = document.createElement('div');
  blad.className = 'blad ' + (fram ? 'fram' : 'bakover');
  blad.inert = true;
  blad.append(gamle[fra], neste[til]);
  bok.replaceChildren(fram ? gamle[0] : neste[0], fram ? neste[1] : gamle[1], blad);
  const retning = fram ? -1 : 1;
  // Skyggen smalner når arket reiser seg, og faller over på motsatt side av falsen.
  const skygge = document.createElement('div');
  skygge.className = 'bladskygge';
  bok.append(skygge);
  const tid = {duration:740, easing:'cubic-bezier(.36,.08,.24,1)',fill:'forwards'};
  skygge.animate([
    {transform:`scaleX(${-retning})`, opacity:0},
    {transform:`scaleX(${-retning*.72})`, opacity:1, offset:.27},
    {transform:'scaleX(0)', opacity:.65, offset:.52},
    {transform:`scaleX(${retning*.7})`, opacity:1, offset:.76},
    {transform:`scaleX(${retning})`, opacity:0}
  ],tid);
  // Bytt synlig flate idet arket står på høykant. WebKit kan ellers
  // tegne baksiden gjennom forsiden når fotoet har sin egen 3D-matrise.
  const flater = [...blad.children].map((side,i) => side.animate([
    {opacity:1-i,offset:0}, {opacity:1-i,offset:.5},
    {opacity:i,offset:.5}, {opacity:i,offset:1}
  ],tid));
  const anim = blad.animate([
    {transform:'rotateY(0)'},
    {transform:`rotateY(${retning*90}deg) skewY(${retning*2}deg)`,offset:.5},
    {transform:`rotateY(${retning*180}deg)`}
  ],tid);
  vending = {finish() {
    anim.cancel();
    flater.forEach(f => f.cancel());
    bok.replaceChildren(...neste);
    vending = null;
  }};
  anim.onfinish = () => { if (blad.isConnected) vending?.finish(); };
}
function blaTil(nr) {
  if (nr < 0 || nr >= oppslag.length || nr === bokNr) return;
  const par = oppslag[nr];
  bokFoto = (nr < bokNr ? par.at(-1) : par[0]).foto;
  visOppslag(nr, true);
}
// Lås retningen først etter litt bevegelse. Vanlig trykk, rulling og
// tofingerzoom må ikke ende i et sideskift eller et utilsiktet klikk.
function lyttEtterSveip(felt, aktiv, bla) {
  let start, flyttet = false;
  function avbryt() {
    start = null;
    flyttet = true;
  }
  felt.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !aktiv()) return avbryt();
    start = e;
    flyttet = false;
  });
  felt.addEventListener('pointermove', e => {
    if (!start || start.pointerId !== e.pointerId || flyttet) return;
    const dx = Math.abs(e.clientX-start.clientX), dy = Math.abs(e.clientY-start.clientY);
    if (Math.max(dx,dy) < 10) return;
    if (dy > dx) return avbryt();
    flyttet = true;
    if (felt.hasPointerCapture !== undefined && !felt.hasPointerCapture(e.pointerId)) {
      try { felt.setPointerCapture(e.pointerId); } catch { /* Fingeren kan allerede være løftet. */ }
    }
  });
  felt.addEventListener('pointercancel', avbryt);
  felt.addEventListener('pointerup', e => {
    if (!start || e.pointerId !== start.pointerId) return;
    const dx = e.clientX-start.clientX, dy = e.clientY-start.clientY;
    const tid = e.timeStamp - start.timeStamp;
    start = null;
    if (Math.max(Math.abs(dx),Math.abs(dy)) >= 10) flyttet = true;
    const terskel = tid < 240 ? 28 : Math.min(60, felt.clientWidth * .115);
    if (!aktiv() || Math.abs(dx) < Math.max(terskel, Math.abs(dy)*1.25)) return;
    bla(dx < 0 ? 1 : -1);
  });
  felt.addEventListener('click', e => {
    if (flyttet && e.detail) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    flyttet = false;
  },true);
}
function blaMedSveip() {
  const felt = $('bokbord');
  const normal = () => (window.visualViewport?.scale ?? 1) <= 1.01;
  lyttEtterSveip(felt, normal, retning => blaTil(bokNr + retning));
  felt.addEventListener('click', e => {
    if (bokmenyÅpen()) return;
    const b = e.target.closest('[data-foto]');
    if (!b) return;
    bokFoto = b.dataset.foto;
    apneLysboks(bokFoto, b.dataset.navn);
  });
  lyttEtterSveip($('lb-rull'), () => !$('bok').hidden && zoom === 1 && normal(), retning => {
    const s = sider[sider.findIndex(s => s.foto === bokFoto) + retning];
    if (!s) return;
    bokFoto = s.foto;
    visOppslag(finnOppslag(bokFoto));
    $('lb-tittel').textContent = $('lb-img').alt = s.navn;
    sidefoto.vis($('lb-ark'),bokFoto);
    settZoom();
    if (!rolig()) $('lb-ark').animate([{opacity:.6,transform:`translateX(${retning*24}px)`},{}],{duration:180});
  });
}

/* ---------- forside ---------- */
let utvalg = [];
function lagForside() {
  $('lead').textContent = `${alle.length} oppskrifter fra farmors håndskrevne bok.`;
  sidefoto.vis($('manuskript'), '03', [.18,.15,.72,.58]);
  if (PORTRETT) {
    $('portrett-img').onload = () => { $('portrett').hidden = false; };
    $('portrett-img').src = PORTRETT;
  }
  utvalg = alle.filter(o => o.kategori !== 'Diverse' && o.ingredienser?.length && o.deler?.length);
  if (!utvalg.length) return;
  const d = new Date(), n = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  const dagens = utvalg[(n * 7919) % utvalg.length];
  $('dagens').href = '#r-' + dagens.id;
  $('dagens').title = rens(dagens.tittel);
  $('dagens').setAttribute('aria-label','Dagens oppskrift, ' + rens(dagens.tittel));
  $('dagens').hidden = false;
}
function trekk() {
  const ledige = utvalg.filter(o => gjeldende !== o);
  if (!ledige.length) return;
  if (!gjeldende) listeScroll = window.scrollY;
  location.hash = 'r-' + ledige[Math.floor(Math.random()*ledige.length)].id;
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
  if (!$('lysboks').hidden) lukkLysboks();
  flere(false);
  const h = location.hash.slice(1);
  const visListe = h !== 'bok' && !h.startsWith('r-');
  if (gjeldende) kokemodus(false);
  document.querySelector('.hero').hidden = !visListe;
  $('samling').hidden = !visListe;
  $('bok').hidden = h !== 'bok';
  visBokmeny(false);
  $('oppskrift').hidden = !h.startsWith('r-');
  if (visListe) {
    tilpassKategorier();
    tegnListe();
    requestAnimationFrame(() => window.scrollTo(0, listeScroll));
    gjeldende = null;
  } else if (h === 'bok') {
    visOppslag(bokNr); window.scrollTo(0, 0); gjeldende = null;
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
$('sokform').addEventListener('submit', e => {
  e.preventDefault();
  $('sok').blur();
  $('samling').scrollIntoView();
});
$('sok').addEventListener('input', e => { sokTekst = e.target.value; tegnListe(); });
$('favoritter').addEventListener('click', () => velgKategori(valgtKat === 'Favoritter' ? 'Alle' : 'Favoritter'));
$('flere').addEventListener('click', () => flere($('ekstra').hidden));
document.querySelector('.kat').addEventListener('click', e => {
  const b = e.target.closest('[data-kat]');
  if (b) velgKategori(b.dataset.kat);
});
$('tilfeldig').addEventListener('click', trekk);
document.addEventListener('click', e => {
  if (!e.target.closest('#flere,#ekstra')) flere(false);
  if (!e.target.closest('#vis-lenker,#bok-lenker')) visBokmeny(false);
  if (e.target.closest('#trekk-ny')) { trekk(); return; }
  if (e.target.closest('#i-boka')) {
    const foto = gjeldende.deler[aktivDel].foto;
    bokFoto = foto;
    bokNr = finnOppslag(foto);
  }
  if (e.target.closest('a[href="#bok"]') && !gjeldende) listeScroll = window.scrollY;
  const fav = e.target.closest('[data-fav]');
  if (fav) {
    e.preventDefault(); vekslFav(fav.dataset.fav);
    const p = erFav(fav.dataset.fav);
    fav.setAttribute('aria-pressed', p);
    fav.setAttribute('aria-label', (p ? 'Fjern fra favoritter, ' : 'Legg til i favoritter, ') + rens(perId.get(fav.dataset.fav).tittel));
    visFavoritter(); if (valgtKat === 'Favoritter') tegnListe();
    return;
  }
  const lenke = e.target.closest('a[href^="#r-"]');
  if (lenke) {
    fraFoto = lenke.dataset.fraFoto;
    if (fraFoto) bokFoto = fraFoto;
  }
  if (lenke && !location.hash.startsWith('#r-') && location.hash !== '#bok') listeScroll = window.scrollY;
  if (e.target.closest('#orig') || e.target.id === 'orig-hel') {
    const d = gjeldende.deler[aktivDel]; apneLysboks(d.foto, `${rens(gjeldende.tittel)} – ${d.navn}`); return;
  }
  const del = e.target.closest('[data-del]'); if (del) { visDel(+del.dataset.del); return; }
  const sk = e.target.closest('#skala button'); if (sk) {
    faktor = +sk.dataset.f;
    document.querySelectorAll('#skala button').forEach(b => b.setAttribute('aria-pressed', b === sk));
    tegnIngredienser(true); flyttTommel(); return;
  }
  if (e.target.closest('#o-fav')) {
    vekslFav(gjeldende.id); const p = erFav(gjeldende.id);
    $('o-fav').setAttribute('aria-pressed', p); visFavoritter(); return;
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
// Noen mobilnettlesere utelater klikket rett etter et raskt sveip.
// Bruk bare stillestående enkelttrykk på verktøylinjen.
function trykkPåFotoknapp() {
  const bar = document.querySelector('.lb-bar');
  let start;
  bar.addEventListener('touchstart', e => {
    start = e.touches.length === 1 && e.target.closest('button') ? e.touches[0] : null;
  }, {passive:true});
  bar.addEventListener('touchcancel', () => { start = null; });
  bar.addEventListener('touchend', e => {
    const fra = start, til = e.changedTouches[0];
    start = null;
    if (!fra || !til || !e.cancelable || e.touches.length || fra.identifier !== til.identifier) return;
    if (Math.hypot(fra.clientX-til.clientX, fra.clientY-til.clientY) > 10) return;
    e.preventDefault();
    fra.target.closest('button').click();
  }, {passive:false});
}
trykkPåFotoknapp();
$('lb-original').addEventListener('click', () => visOriginal(!$('lb-ark').classList.contains('ubeskåret')));
$('lb-lukk').addEventListener('click', lukkLysboks);
$('lb-inn').addEventListener('click', () => { zoom = Math.min(5, zoom + 1); settZoom(); });
$('lb-ut').addEventListener('click', () => { zoom = Math.max(1, zoom - 1); settZoom(); });
$('lysboks').addEventListener('click', e => { if (e.target.id === 'lb-rull') lukkLysboks(); });
$('vis-lenker').addEventListener('click', () => visBokmeny(!bokmenyÅpen()));
$('forrige').addEventListener('click', () => blaTil(bokNr-1));
$('neste').addEventListener('click', () => blaTil(bokNr+1));
$('sideteller').addEventListener('change', e => blaTil(+e.target.value));
blaMedSveip();
document.addEventListener('change', e => { if (e.target.closest('#ingred')) oppdaterFramdrift(); });
addEventListener('keydown', e => {
  if (!$('lysboks').hidden) {
    if (e.key === 'Escape') lukkLysboks();
    if (e.key === 'Tab') {
      if (e.shiftKey && e.target === $('lb-original')) { e.preventDefault(); $('lb-lukk').focus(); }
      else if (!e.shiftKey && e.target === $('lb-lukk')) { e.preventDefault(); $('lb-original').focus(); }
    }
    return;
  }
  if (e.key === 'Escape' && bokmenyÅpen()) { visBokmeny(false); $('vis-lenker').focus(); }
  if (e.key === 'Escape' && !$('ekstra').hidden) { flere(false); $('flere').focus(); }
  if (e.target.closest('select')) return;
  if (location.hash === '#bok' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); blaTil(bokNr + (e.key === 'ArrowRight' ? 1 : -1)); }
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
