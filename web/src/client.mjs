/**
 * Viewer della piramide: pan, pinch, tastiera, luce, meteo, cornice a nuvole,
 * luoghi con racconti, giro a piedi e timbri GPS.
 * Copyright (c) 2026 NVerlini
 */

import {
  METEO, TILE, ZOOM_NATIVO, fontePiramide, indiceTile, livelloVista, pixelLuogo,
  regioneVista, urlMeteo, urlOsm, urlSegnalazione, zoomMassimo, etichettaFonte, leggiMeteo,
  baseTile, urlRisorsa, PUNTI_LIVATA, URL_NEVE_LIVE, URL_IMPIANTI_LIVE, urlMeteoLivata, leggiMeteoLivata, statoNeveLive, stagioneEffettiva,
  urlAria, leggiAria, riepilogoAria, testoMeteo,
} from "./vista.mjs";
import {
  CATEGORIE, GIRO, LUOGHI, NASCOSTI, esitoTimbro, filtraLuoghi, grado, luceEffettiva,
  creaGestorePuntatori, zoomAdatto, limitaCentro, quotaDa, daAt, svgOggetto, ancoraLuogo, NOTA_FUORI_AREA, NOTA_BORDO, distanzaMetri,
} from "./contenuti.mjs";
import { giornoRoma, orariSole, oraEsattaRoma } from "./sole.mjs";
import { disegnaClimaMeteo } from "./clima.mjs";
import { distanzaAnello, nelPoligono } from "../../pipeline/src/geo.mjs";
import { disegnaDati, percorsoArea, trovaArea } from "./info.mjs";
import { formattaStatoImpianti } from "../../pipeline/src/impianti-livata.mjs";
import { urlTerremotiIngv, leggiTerremotiIngv } from "../../pipeline/src/dati-extra.mjs";
import { ICONE, defsSimboli, latoSimbolo, zoomSimbolo, svgSimbolo, simboliSenzaSovrapposizioni, ZOOM_SENTIERI } from "./simboli.mjs";
import { creaControlloLive } from "./live-ui.mjs";
import { valutaPosizioneGps, testoFuoriMappa, testoUv, riepilogoPollini } from "./gps.mjs";
import { inizializzaNatura } from "./natura.mjs";
import { svgProfilo, creaGpx, nomeFileGpx, formatTempo } from "./sentieri-profilo.mjs";
import {
  leggiLinguaIniziale, salvaLingua, applicaLinguaDom, t,
  traduciCategoria, traduciSezione, traduciGrado, traduciAriaEtichetta, traduciMeteoTesto, traduciNeveSintesi, traduciFonte,
} from "./lingua.mjs";
import { traduciLuogo, traduciDatiScheda, traduciTestoScheda } from "./traduzioni-schede.mjs";

const AVIF_1PX = "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAA5waXRtAAAAAAABAAAAImlsb2MAAAAAREAAAQABAAAAAAD6AAEAAAAAAAAAFwAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAfbWRhdBIACgc4AAYQENBpMgoYAAAAQAX172To";
const $ = (s) => document.querySelector(s);
const vista = $("#vista");
const tessere = $("#tessere");
const pinStrato = $("#pin");
const scheda = $("#scheda");
const luoghiEl = $("#luoghi");
const elencoEl = $("#elenco");
const meteo = $("#meteo");
const segnala = $("#segnala");
const stato = $("#stato");
const cornice = $("#cornice");
const luciNotte = $("#luci-notte");
const evidenza = $("#evidenza path");
const evidenzaLinea = $("#evidenza path.linea");
const simboliSvg = $("#simboli");
const sentieriSvg = $("#sentieri");
const pisteSvg = $("#piste-svg");
const statoNeveEl = $("#stato-neve");
const etichetta = $("#etichetta");
const tracciato = $("#tracciato");
const pannelloTimbri = $("#timbri");
const avviso = $("#avviso");

const sv = {
  world: null, indice: null, fonte: "demo", formato: "avif", zoom: 4, cx: 0, cy: 0,
  luoghi: [], nascosti: [], area: null, corniceInfo: null, quote: null,
  aperto: null, giro: -1, categoria: null, meteo: null, info: null, oggi: null, caldo: null,
  regione: "subiaco", meteoLivata: null, neveSat: null, neveLive: null, impiantiLive: null, baseRegione: "", aria: null, ariaAperta: false, clima: {}, climaAperto: false, meteoDettagliAperti: false, terremotiRecenti: null, lingua: "it", meteoDati: null,
};
const gesti = creaGestorePuntatori();
let controlloLive = { disegna: () => {}, aggiornaRegione: () => {}, aggiornaLingua: () => {}, attivo: () => false, chiudiPannello: () => {} };
sv.lingua = leggiLinguaIniziale();
applicaLinguaDom(sv.lingua);

const scala = () => 2 ** (sv.zoom - ZOOM_NATIVO);
const radiceTile = baseTile();
const MARGINE_BORDO = 420;
const NOTA_DINTORNI = "Questo luogo è fuori dalla mappa dipinta di Subiaco.";
const CHIAVE_TIMBRI = "subiaco-isometrica:timbri";

function leggiTimbri() {
  try { return JSON.parse(localStorage.getItem(CHIAVE_TIMBRI) || "{}"); } catch { return {}; }
}
function salvaTimbro(id) {
  const t = leggiTimbri();
  t[id] = new Date().toISOString();
  try { localStorage.setItem(CHIAVE_TIMBRI, JSON.stringify(t)); } catch { /* memoria piena o negata */ }
}

function daHash() {
  const m = location.hash.match(/^#@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/);
  return m ? { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) } : null;
}
function scriviHash() {
  if (sv.giro >= 0) return;
  const hash = "#@" + Math.round(sv.cx) + "," + Math.round(sv.cy) + "," + sv.zoom.toFixed(2);
  if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search.replace(/[?&]at=[^&]*/, "").replace(/^&/, "?") + hash);
}
function aggiornaSegnala() {
  const z = livelloVista(sv.zoom, sv.world, window.devicePixelRatio || 1);
  const i = indiceTile(sv.cx, sv.cy, z);
  segnala.href = urlSegnalazione({ x: sv.cx, y: sv.cy, zoom: sv.zoom, tile: { z, x: i.x, y: i.y }, fonte: sv.fonte, regione: sv.regione });
}

function zoomMinimo() {
  const base = sv.world.min_zoom ?? 2;
  if (!sv.area) return base;
  return Math.max(base, zoomAdatto(sv.area.bbox, vista.clientWidth, vista.clientHeight) - 0.15);
}
function limita() {
  sv.zoom = Math.min(zoomMassimo(sv.world), Math.max(zoomMinimo(), sv.zoom));
  if (sv.area) [sv.cx, sv.cy] = limitaCentro(sv.cx, sv.cy, sv.area.bbox);
}
function dopoMossa() { scriviHash(); aggiornaSegnala(); }
function centraSu(x, y, zoom) {
  sv.cx = x; sv.cy = y;
  if (zoom != null) sv.zoom = zoom;
  limita(); disegna(); dopoMossa();
}
function vistaIntera() {
  if (!sv.area) return;
  const b = sv.area.bbox;
  centraSu((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, zoomAdatto(b, vista.clientWidth, vista.clientHeight));
}
const schermo = (x, y) => [(x - sv.cx) * scala() + vista.clientWidth / 2, (y - sv.cy) * scala() + vista.clientHeight / 2];

function disegnaTessere() {
  const z = livelloVista(sv.zoom, sv.world, window.devicePixelRatio || 1);
  const span = indiceTile(0, 0, z).span;
  const s = scala(); const w = vista.clientWidth; const h = vista.clientHeight;
  const i0 = Math.floor((sv.cx - w / 2 / s) / span) - 1;
  const j0 = Math.floor((sv.cy - h / 2 / s) / span) - 1;
  const i1 = Math.floor((sv.cx + w / 2 / s) / span) + 1;
  const j1 = Math.floor((sv.cy + h / 2 / s) / span) + 1;
  const livello = sv.indice[String(z)] || {};
  const servono = new Set();
  const lato = TILE * 2 ** (sv.zoom - z);
  for (let ty = j0; ty <= j1; ty++) {
    for (let tx = i0; tx <= i1; tx++) {
      const versione = livello[tx + "_" + ty];
      if (!versione) continue;
      const chiave = z + "/" + tx + "/" + ty;
      servono.add(chiave);
      let img = tessere.querySelector('img[data-k="' + chiave + '"]');
      if (!img) {
        img = document.createElement("img");
        img.dataset.k = chiave; img.alt = ""; img.draggable = false;
        img.src = urlRisorsa(sv.baseRegione + "/tiles/photo/" + z + "/" + tx + "/" + ty + "." + sv.formato + "?v=" + versione, radiceTile);
        img.addEventListener("error", () => {
          if (sv.formato === "avif" && !img.dataset.jpg) {
            img.dataset.jpg = "1";
            img.src = urlRisorsa(sv.baseRegione + "/tiles/photo/" + z + "/" + tx + "/" + ty + ".jpg?v=" + versione, radiceTile);
          }
        });
        tessere.appendChild(img);
      }
      const [sx, sy] = schermo(tx * span, ty * span);
      const misura = Math.ceil(lato) + 1;
      img.style.width = misura + "px"; img.style.height = misura + "px";
      img.style.transform = "translate(" + sx + "px, " + sy + "px)";
    }
  }
  for (const img of tessere.querySelectorAll("img")) if (!servono.has(img.dataset.k)) img.remove();
}

function disegnaCornice() {
  const c = sv.corniceInfo;
  if (!c) return;
  const [sx, sy] = schermo(c.x, c.y);
  const s = scala() * 8;
  for (const el of [cornice, luciNotte]) {
    el.style.width = c.larghezza / 8 + "px";
    el.style.height = c.altezza / 8 + "px";
    el.style.transform = "translate(" + sx + "px, " + sy + "px) scale(" + s + ")";
  }
}

function disegnaPin() {
  for (const pin of pinStrato.querySelectorAll(".pin")) {
    const l = [...sv.luoghi, ...sv.nascosti].find((v) => v.id === pin.dataset.id);
    const [sx, sy] = schermo(l.x, l.y);
    pin.style.transform = "translate(" + (sx - 14) + "px, " + (sy - 14) + "px)";
    if (l.fuori) {
      const [vx, vy] = schermo(l.vero.x, l.vero.y);
      pin.querySelector(".freccia").style.transform = "rotate(" + Math.atan2(vy - sy, vx - sx) + "rad)";
    }
  }
}

function disegnaGiro() {
  if (sv.giro < 0) { tracciato.innerHTML = ""; return; }
  const punti = GIRO.map((id) => sv.luoghi.find((l) => l.id === id)).filter(Boolean).map((l) => schermo(l.x, l.y));
  tracciato.innerHTML = '<path d="M' + punti.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L") + '"/>';
}

function disegna() {
  document.body.classList.toggle("lontano", sv.zoom < 5.6);
  disegnaTessere(); disegnaCornice(); disegnaPin(); disegnaGiro(); disegnaSentieri(); disegnaPiste(); disegnaSimboli(); disegnaEvidenza(); controlloLive.disegna(); disegnaGps();
}

/* Simboli statici sugli edifici e tracciati tratteggiati di sentieri e Parco: nessuna animazione. */
const NS_SVG = "http://www.w3.org/2000/svg";
function preparaSimboli() {
  simboliSvg.innerHTML = "<defs>" + defsSimboli() + "</defs>";
  for (const h of sv.info?.hotspot ?? []) {
    if (!h.icona || !h.ic || !ICONE[h.icona]) continue;
    const u = document.createElementNS(NS_SVG, "use");
    u.setAttribute("href", "#si-" + h.icona);
    u.dataset.id = h.id;
    simboliSvg.appendChild(u);
  }
}
/** Id dei simboli disegnati nell'ultimo fotogramma (dopo il filtro anti-sovrapposizione). */
let simboliVisibili = new Set();
function disegnaSimboli() {
  if (!sv.info) return;
  const l = latoSimbolo(sv.zoom);
  const w = vista.clientWidth; const hh = vista.clientHeight;
  const usi = [...simboliSvg.querySelectorAll("use")];
  const candidati = [];
  usi.forEach((u, ordine) => {
    const h = sv.perId.get(u.dataset.id);
    const [x, y] = schermo(h.ic[0], h.ic[1]);
    const zMinSim = sv.regione === "monte-livata" ? (zoomSimbolo(h.icona) - 0.7) : zoomSimbolo(h.icona);
    if (sv.zoom < zMinSim || x < -l || y < -l || x > w + l || y > hh + l) return;
    candidati.push({ id: u.dataset.id, icona: h.icona, ordine, x, y });
  });
  simboliVisibili = simboliSenzaSovrapposizioni(candidati, l);
  const per = new Map(candidati.map((c) => [c.id, c]));
  for (const u of usi) {
    const c = per.get(u.dataset.id);
    if (!c || !simboliVisibili.has(c.id)) { u.setAttribute("display", "none"); continue; }
    u.removeAttribute("display");
    u.setAttribute("x", (c.x - l / 2).toFixed(1)); u.setAttribute("y", (c.y - l / 2).toFixed(1));
    u.setAttribute("width", String(l)); u.setAttribute("height", String(l));
  }
}
const ZOOM_PISTE_LIVATA = 5.4;
function disegnaPiste() {
  if (!pisteSvg) return;
  if (sv.regione !== "monte-livata" || !sv.info || sv.zoom < ZOOM_PISTE_LIVATA) {
    pisteSvg.innerHTML = "";
    return;
  }
  const parti = [];
  for (const h of sv.info.hotspot) {
    if (h.tipo === "mtb" && h.linee) {
      parti.push('<path class="mtb-traccia" d="' + percorsoArea(h, schermo) + '"/>');
    } else if (h.tipo === "pista" && h.linea) {
      parti.push('<path class="pista-traccia" stroke="' + (h.colore || "#2d7cc6") + '" d="' + percorsoArea(h, schermo) + '"/>');
    } else if (h.tipo === "seggiovia" && h.linea) {
      parti.push('<path class="seggiovia-traccia" d="' + percorsoArea(h, schermo) + '"/>');
      const p0 = schermo(h.linea[0][0], h.linea[0][1]);
      const p1 = schermo(h.linea[h.linea.length - 1][0], h.linea[h.linea.length - 1][1]);
      parti.push('<circle class="stazione" cx="' + p0[0].toFixed(1) + '" cy="' + p0[1].toFixed(1) + '" r="4"/>');
      parti.push('<circle class="stazione" cx="' + p1[0].toFixed(1) + '" cy="' + p1[1].toFixed(1) + '" r="4"/>');
    }
  }
  pisteSvg.innerHTML = parti.join("");
}
function disegnaSentieri() {
  if (!sv.info) return;
  const soglia = sv.regione === "monte-livata" ? ZOOM_PISTE_LIVATA : ZOOM_SENTIERI;
  const vicino = sv.zoom >= soglia;
  const tracce = vicino ? sv.info.hotspot.filter((h) => h.linee && !h.parco && !h.mtb).map((h) => percorsoArea(h, schermo)).join(" ") : "";
  const parco = vicino ? sv.info.hotspot.filter((h) => h.parco).map((h) => percorsoArea(h, schermo)).join(" ") : "";
  sentieriSvg.querySelector(".tracce").setAttribute("d", tracce);
  sentieriSvg.querySelector(".parco").setAttribute("d", parco);
}
/** Simbolo sotto il puntatore (i simboli fanno parte dell'area sensibile). */
function simboloDa(ev, toccoPx) {
  if (!sv.info) return null;
  const rect = vista.getBoundingClientRect();
  const mx = ev.clientX - rect.left; const my = ev.clientY - rect.top;
  const r = latoSimbolo(sv.zoom) / 2 + toccoPx / 2;
  let migliore = null; let dMin = Infinity;
  for (const h of sv.info.hotspot) {
    if (!h.icona || !h.ic || !simboliVisibili.has(h.id)) continue;
    const [x, y] = schermo(h.ic[0], h.ic[1]);
    const d = Math.max(Math.abs(mx - x), Math.abs(my - y));
    if (d <= r && d < dMin) { dMin = d; migliore = h; }
  }
  return migliore;
}
function preparaLegenda() {
  const box = $("#legenda .voci-legenda");
  if (!box || box.childElementCount) return;
  const righe = Object.entries(ICONE).map(([k]) => "<li>" + svgSimbolo(k, 18) + "<span></span></li>");
  box.innerHTML = "<ul>" + righe.join("") +
    '<li><svg class="simbolo" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M1 10h18" stroke="#835844" stroke-width="1.6" stroke-dasharray="4 4" fill="none"/></svg><span>Sentiero o cammino</span></li>' +
    '<li><svg class="simbolo" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M1 10h18" stroke="#5d7263" stroke-width="1.8" stroke-dasharray="1 6" stroke-linecap="round" fill="none"/></svg><span>Confine del Parco dei Monti Simbruini</span></li></ul>' +
    "<p>Nella vista d'insieme la mappa è senza simboli e senza sentieri. Avvicinando compaiono prima i simboli dei luoghi e i sentieri, poi quelli dei servizi e infine quelli di fontanelle e parcheggi. Dove due simboli si toccherebbero ne resta uno solo, dando la precedenza a chiese e servizi essenziali; gli altri luoghi restano raggiungibili da questo elenco.</p>";
  const nomi = Object.values(ICONE).map((v) => v.nome);
  box.querySelectorAll("li span").forEach((s, i) => { if (i < nomi.length) s.textContent = nomi[i]; });
}

/* Informazioni sui luoghi: passaggio del mouse, tocco, scheda */
function cooArte(ev) {
  const rect = vista.getBoundingClientRect();
  return [sv.cx + (ev.clientX - rect.left - vista.clientWidth / 2) / scala(), sv.cy + (ev.clientY - rect.top - vista.clientHeight / 2) / scala()];
}
function areaDa(ev, toccoPx) {
  if (!sv.info) return null;
  const s = simboloDa(ev, toccoPx);
  if (s) return s;
  const [x, y] = cooArte(ev);
  // Sotto la soglia sentieri e confine del Parco non sono disegnati: non rispondono al passaggio del mouse né al tocco.
  const soglia = sv.regione === "monte-livata" ? ZOOM_PISTE_LIVATA : ZOOM_SENTIERI;
  const aree = sv.zoom >= soglia ? sv.info.hotspot : sv.info.hotspot.filter((h) => !h.linee && h.tipo !== "pista" && h.tipo !== "seggiovia");
  return trovaArea(aree, x, y, toccoPx / scala());
}
function disegnaEvidenza() {
  const aree = [sv.aperto, sv.caldo].filter(Boolean).map((id) => sv.info?.hotspot.find((h) => h.id === id)).filter(Boolean);
  evidenza.setAttribute("d", aree.filter((a) => !a.linee && !a.linea).map((a) => percorsoArea(a, schermo)).join(" "));
  evidenzaLinea.setAttribute("d", aree.filter((a) => a.linee || a.linea).map((a) => percorsoArea(a, schermo)).join(" "));
}
function mostraEtichetta(area, ev, tocco) {
  etichetta.replaceChildren();
  const nome = document.createElement("strong"); nome.textContent = traduciTestoScheda(area.nome, sv.lingua);
  etichetta.append(nome);
  const sottoArea = area.sotto ?? (area.categoria !== "Servizi" ? area.categoria : null);
  const dettaglio = [sottoArea ? (sv.lingua === "en" ? traduciTestoScheda(traduciCategoria(sottoArea, "en"), "en") : sottoArea) : null, tocco ? t("toccaDettagli", sv.lingua) : t("clicDettagli", sv.lingua)].filter(Boolean).join(" · ");
  const piccolo = document.createElement("small"); piccolo.textContent = dettaglio;
  etichetta.append(piccolo);
  etichetta.dataset.id = area.id;
  etichetta.hidden = false;
  const rect = vista.getBoundingClientRect();
  const w = etichetta.offsetWidth; const h = etichetta.offsetHeight;
  let x = ev.clientX - rect.left + (tocco ? -w / 2 : 14);
  let y = ev.clientY - rect.top - h - (tocco ? 22 : 10);
  if (y < 6) y = ev.clientY - rect.top + (tocco ? 26 : 18);
  x = Math.max(6, Math.min(vista.clientWidth - w - 6, x));
  etichetta.style.transform = "translate(" + x.toFixed(0) + "px, " + y.toFixed(0) + "px)";
}
function nascondiEtichetta() {
  if (sv.caldo == null && etichetta.hidden) return;
  sv.caldo = null; etichetta.hidden = true; vista.style.cursor = "";
  disegnaEvidenza();
}
function passaggio(ev) {
  if (ev.target.closest?.("#etichetta")) return;
  const a = areaDa(ev, 0);
  if (!a) { nascondiEtichetta(); return; }
  if (sv.caldo !== a.id) { sv.caldo = a.id; disegnaEvidenza(); }
  vista.style.cursor = "pointer";
  mostraEtichetta(a, ev, false);
}
function toccato(ev) {
  const tocco = ev.pointerType !== "mouse";
  const a = areaDa(ev, tocco ? 12 : 0);
  if (!a) { if (tocco) nascondiEtichetta(); return; }
  if (!tocco || sv.caldo === a.id) { nascondiEtichetta(); apriInfo(a.id); return; }
  sv.caldo = a.id; disegnaEvidenza(); mostraEtichetta(a, ev, true);
}
function apriInfo(id) {
  const l = sv.luoghi.find((x) => x.id === id);
  if (l) { apriScheda(l); return; }
  const h = sv.info?.hotspot.find((x) => x.id === id);
  const s = sv.info?.schede[id];
  const e = sv.info?.extra?.find((x) => x.id === id);
  if (e && (!h || !s)) { apriExtra(e); return; }
  if (!h || !s) return;
  apriScheda({ id, nome: h.nome, categoria: h.categoria, sottotitolo: e?.sottotitolo ?? h.sotto ?? "", racconto: e?.racconto ?? s.descrizione ?? "", osm: s.osm, senzaTimbro: true });
}
/** Scheda di una voce dell'elenco (dentro o fuori dall'area dipinta). */
function apriExtra(e) {
  const senzaNota = e.centro || ["comune", "servizi"].includes(e.sezione) || e.id.startsWith("natura-");
  const nota = senzaNota ? "" : t("notaDintorni", sv.lingua);
  if (e.scheda) {
    const s = sv.info?.schede?.[e.id];
    apriScheda({ id: e.id, nome: e.nome, categoria: e.categoria, sottotitolo: e.sottotitolo ?? "", racconto: e.racconto ?? s?.descrizione ?? "", osm: e.osm ?? s?.osm, senzaTimbro: true, nota });
  } else {
    apriScheda({ ...e, senzaTimbro: true, dati: e.dati ?? e, nota });
  }
}
function voceExtra(e) {
  const voce = document.createElement("button");
  voce.type = "button"; voce.dataset.id = e.id;
  voce.innerHTML = "<span></span><small></small>";
  voce.querySelector("span").textContent = traduciTestoScheda(e.nome, sv.lingua);
  voce.querySelector("small").textContent = traduciTestoScheda(e.sottotitolo ?? "", sv.lingua);
  voce.addEventListener("click", () => {
    mostraLuoghi(false);
    if (e.centro) { centraSu(e.centro[0], e.centro[1], Math.max(sv.zoom, e.sezione === "sentieri" || e.id === "parco-simbruini" ? 6.6 : 7)); apriInfo(e.id); }
    else apriExtra(e);
  });
  return voce;
}
const SEZIONI = [["natura", "Natura e montagna"], ["sentieri", "Sentieri e cammini"], ["servizi", "Servizi"], ["comune", "Il Comune"]];
etichetta.addEventListener("click", (ev) => { ev.stopPropagation(); const id = etichetta.dataset.id; nascondiEtichetta(); apriInfo(id); });
etichetta.addEventListener("pointerdown", (ev) => ev.stopPropagation());
vista.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse" && !gesti.attivi()) nascondiEtichetta(); });

/* Luce */
function applicaLuce() {
  const effettiva = luceEffettiva(Date.now(), undefined, undefined, soleCorrente());
  for (const nome of ["giorno", "pomeriggio", "notte"]) document.body.classList.toggle("luce-" + nome, effettiva === nome);
}

/* Luoghi, schede e giro */
function preparaLuoghi() {
  const regione = regioneVista(sv.world);
  const quota = (l) => (sv.quote && quotaDa(sv.quote, l.lat, l.lon)) ?? 420;
  const centro = LUOGHI.find((l) => l.id === "rocca-abbaziale");
  const pCentro = pixelLuogo(regione, { ...centro, quotaOrtometrica: quota(centro) });
  sv.luoghi = LUOGHI.map((l) => {
    const p = pixelLuogo(regione, { ...l, quotaOrtometrica: quota(l) });
    const ancora = sv.area ? ancoraLuogo([p.x, p.y], [pCentro.x, pCentro.y], sv.area.anello, MARGINE_BORDO, nelPoligono, distanzaAnello) : null;
    if (!ancora) return { ...l, ...p };
    // Fuori o sotto le nuvole: il pin resta sul bordo dipinto, la scheda e il timbro usano il punto vero.
    const metri = Math.round(ancora.t * distanzaMetri(l.lat, l.lon, centro.lat, centro.lon));
    return { ...l, ...p, x: ancora.x, y: ancora.y, vero: { x: p.x, y: p.y }, fuori: { metri } };
  });
  sv.nascosti = NASCOSTI.map((l) => ({ ...l, nascosto: true, categoria: "Nascosto", ...pixelLuogo(regione, { ...l, quotaOrtometrica: quota(l) }) }));
  disegnaPinTutti();
  preparaCategorie();
  preparaElenco();
}
function disegnaPinTutti() {
  const timbri = leggiTimbri();
  pinStrato.replaceChildren();
  const visibili = [...sv.luoghi, ...sv.nascosti.filter((n) => timbri[n.id])];
  for (const luogo of visibili) {
    const pin = document.createElement("button");
    pin.type = "button";
    const tappa = GIRO.indexOf(luogo.id);
    const lato = luogo.x > sv.cx + 1e9 ? "sinistra" : "destra";
    pin.className = "pin " + lato + (timbri[luogo.id] ? " timbrato" : "") + (luogo.nascosto ? " nascosto" : "") + (sv.giro >= 0 && tappa >= 0 ? " tappa" : "");
    pin.dataset.id = luogo.id;
    pin.innerHTML = '<span class="punto"></span><span class="nome"></span>';
    if (sv.giro >= 0 && tappa >= 0) pin.querySelector(".punto").textContent = String(tappa + 1);
    pin.querySelector(".nome").textContent = traduciTestoScheda(luogo.nome, sv.lingua);
    if (luogo.fuori) {
      pin.classList.add("fuori");
      const freccia = document.createElement("span");
      freccia.className = "freccia"; freccia.textContent = "➜";
      pin.querySelector(".punto").appendChild(freccia);
      pin.querySelector(".nome").textContent = traduciTestoScheda(luogo.nome, sv.lingua) + " · " + (luogo.fuori.metri >= 1000 ? (luogo.fuori.metri / 1000).toFixed(1).replace(".", ",") + " km" : luogo.fuori.metri + " m");
    }
    pin.setAttribute("aria-label", traduciTestoScheda(luogo.nome, sv.lingua));
    pin.addEventListener("click", (ev) => { ev.stopPropagation(); apriScheda(luogo); });
    pinStrato.appendChild(pin);
  }
  disegnaPin();
}
function preparaCategorie() {
  const cat = $("#categorie");
  if (!cat) return;
  cat.replaceChildren();
  const lista = sv.regione === "monte-livata"
    ? [null, ...new Set((sv.info?.hotspot ?? []).map((h) => h.categoria).filter(Boolean))]
    : [null, ...CATEGORIE];
  for (const c of lista) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = c ? traduciCategoria(c, sv.lingua) : t("tutteCategorie", sv.lingua);
    b.setAttribute("aria-pressed", String(sv.categoria === c));
    b.addEventListener("click", () => {
      sv.categoria = c;
      preparaElenco();
      for (const x of cat.children) x.setAttribute("aria-pressed", String(x === b));
    });
    cat.appendChild(b);
  }
}

function aggiornaBottoneGiro() {
  const btn = $("#apri-giro");
  if (!btn) return;
  btn.textContent = sv.giro >= 0 ? t("esciGiro", sv.lingua) : t("scopriSubiaco", sv.lingua);
}

function preparaElenco() {
  elencoEl.replaceChildren();
  if (sv.regione === "monte-livata") {
    const q = $("#cerca").value.trim().toLowerCase();
    const voci = (sv.info?.hotspot ?? []).filter((h) => {
      if (sv.categoria && h.categoria !== sv.categoria) return false;
      if (!q) return true;
      return (h.nome + " " + (h.categoria || "") + " " + (h.sotto || "")).toLowerCase().includes(q);
    });
    for (const h of voci) {
      const voce = document.createElement("button");
      voce.type = "button"; voce.dataset.id = h.id;
      voce.innerHTML = "<span></span><small></small>";
      voce.querySelector("span").textContent = traduciTestoScheda(h.nome, sv.lingua);
      voce.querySelector("small").textContent = traduciTestoScheda(h.sotto || "", sv.lingua) || traduciCategoria(h.categoria || "", sv.lingua);
      voce.addEventListener("click", () => {
        mostraLuoghi(false);
        const pt = h.punto || (h.linea ? h.linea[Math.floor(h.linea.length / 2)] : (h.linee?.[0]?.[0] || [sv.cx, sv.cy]));
        centraSu(pt[0], pt[1], Math.max(sv.zoom, 6.4));
        apriInfo(h.id);
      });
      elencoEl.appendChild(voce);
    }
    if (!voci.length) elencoEl.innerHTML = '<p style="font-size:13px;padding:6px 8px;margin:0">' + t("nessunLuogo", sv.lingua) + '</p>';
    return;
  }
  const lista = filtraLuoghi(sv.luoghi, $("#cerca").value, sv.categoria);
  for (const luogo of lista) {
    const voce = document.createElement("button");
    voce.type = "button"; voce.dataset.id = luogo.id;
    voce.innerHTML = "<span></span><small></small>";
    voce.querySelector("span").textContent = traduciTestoScheda(luogo.nome, sv.lingua);
    voce.querySelector("small").textContent = traduciTestoScheda(luogo.sottotitolo, sv.lingua);
    voce.addEventListener("click", () => {
      mostraLuoghi(false);
      centraSu(luogo.x, luogo.y, Math.max(sv.zoom, 6.5));
      apriScheda(luogo);
    });
    elencoEl.appendChild(voce);
  }
  const extra = filtraLuoghi(sv.info?.extra ?? [], $("#cerca").value, sv.categoria);
  const raggruppa = !$("#cerca").value.trim() && !sv.categoria;
  if (!raggruppa) for (const e of extra) elencoEl.appendChild(voceExtra(e));
  else {
    for (const [id, titolo] of SEZIONI) {
      const voci = extra.filter((e) => (e.sezione ?? "natura") === id);
      if (!voci.length) continue;
      const det = document.createElement("details");
      det.className = "sezione"; det.dataset.sezione = id;
      const sum = document.createElement("summary");
      sum.textContent = traduciSezione(id, titolo, sv.lingua) + " (" + voci.length + ")";
      det.appendChild(sum);
      for (const e of voci) det.appendChild(voceExtra(e));
      elencoEl.appendChild(det);
    }
  }
  if (!lista.length && !extra.length) elencoEl.innerHTML = '<p style="font-size:13px;padding:6px 8px;margin:0">' + t("nessunLuogo", sv.lingua) + '</p>';
}

let schedaCorrente = null;
function apriScheda(luogoOriginale) {
  schedaCorrente = luogoOriginale;
  const luogo = traduciLuogo(luogoOriginale, sv.lingua);
  pannelloTimbri.hidden = true;
  controlloNatura?.chiudi();
  controlloLive.chiudiPannello?.();
  sv.aperto = luogo.id;
  scheda.hidden = false;
  scheda.querySelector(".categoria").textContent = traduciCategoria(luogo.categoria, sv.lingua);
  scheda.querySelector("h2").textContent = luogo.nome;
  scheda.querySelector(".sottotitolo").textContent = luogo.sottotitolo ?? "";
  const racconto = scheda.querySelector(".racconto");
  racconto.textContent = luogo.racconto ?? luogo.indizio ?? "";
  racconto.hidden = !racconto.textContent;
  const tempo = scheda.querySelector(".tempo");
  tempo.replaceChildren();
  for (const [quando, cosa] of luogo.tempo ?? []) {
    const li = document.createElement("li");
    li.innerHTML = "<b></b><span></span>";
    li.querySelector("b").textContent = quando; li.querySelector("span").textContent = cosa;
    tempo.appendChild(li);
  }
  tempo.hidden = !(luogo.tempo ?? []).length;
  const nota = scheda.querySelector(".nota-area");
  const testoNota = luogo.fuori ? (luogo.fuori.metri < 150 ? t("notaBordo", sv.lingua) : t("notaFuoriArea", sv.lingua) + " " + t("notaDistanzaBordo", sv.lingua) + luogo.fuori.metri + " m.") : (luogo.nota ?? "");
  nota.hidden = !testoNota;
  nota.textContent = testoNota;
  const cur = scheda.querySelector(".curiosita");
  cur.hidden = !luogo.curiosita;
  cur.textContent = luogo.curiosita ? t("loSapevi", sv.lingua) + luogo.curiosita : "";
  scheda.querySelector(".timbro").hidden = Boolean(luogo.senzaTimbro);
  if (!luogo.senzaTimbro) aggiornaRiquadroTimbro(luogo);
  disegnaDatiScheda(luogoOriginale);
  disegnaProfiloSentiero(luogo.id);
  scheda.scrollTop = 0;
  const fonte = scheda.querySelector(".fonte-scheda a");
  fonte.href = luogo.fonte ?? "https://www.openstreetmap.org/";
  const osm = scheda.querySelector(".fonte-scheda .osm");
  const u = urlOsm(luogo.osm);
  osm.hidden = !u; if (u) osm.href = u;
  const tappa = GIRO.indexOf(luogo.id);
  const nav = scheda.querySelector(".giro-nav");
  nav.hidden = !(sv.giro >= 0 && tappa >= 0);
  if (!nav.hidden) {
    sv.giro = tappa;
    nav.querySelector(".tappa").textContent = t("tappa", sv.lingua) + " " + (tappa + 1) + " " + t("di", sv.lingua) + " " + GIRO.length;
    nav.querySelector(".indietro").disabled = tappa === 0;
    nav.querySelector(".avanti").textContent = tappa === GIRO.length - 1 ? t("fineGiro", sv.lingua) : t("avanti", sv.lingua);
  }
  for (const pin of pinStrato.querySelectorAll(".pin")) pin.classList.toggle("aperto", pin.dataset.id === luogo.id);
  disegnaEvidenza();
}
function disegnaDatiScheda(luogoOriginale) {
  const lang = sv.lingua;
  const dati = luogoOriginale.dati ?? sv.info?.schede?.[luogoOriginale.id];
  const oggi = sv.impiantiLive ? { ...(sv.oggi ?? {}), impianti: sv.impiantiLive } : sv.oggi;
  disegnaDati(scheda.querySelector(".dati-aperti"), traduciDatiScheda(dati, lang), {
    terremoti: traduciDatiScheda(sv.info?.terremoti, lang), terremotiRecenti: sv.terremotiRecenti, oggi: traduciDatiScheda(oggi, lang),
    meteoLivata: sv.meteoLivata, neveLive: lang === "en" && sv.neveLive ? { ...sv.neveLive, sintesi: traduciNeveSintesi(sv.neveLive.sintesi, lang) } : sv.neveLive,
    apri: (id) => apriInfo(id), lang,
  });
}
/* Sentieri e montagna: statistiche dal DEM, profilo altimetrico SVG e download GPX (offline, nessun file in più). */
let sentieriDem = null;
function caricaSentieriDem() {
  sentieriDem ??= fetch("dati/sentieri-dem.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return sentieriDem;
}
async function disegnaProfiloSentiero(id) {
  const box = scheda.querySelector(".profilo-sentiero");
  if (!/^sentiero-\d+$/.test(id ?? "")) { box.hidden = true; box.replaceChildren(); return; }
  const dati = await caricaSentieriDem();
  if (sv.aperto !== id) return;
  const s = dati?.sentieri?.[sv.regione === "monte-livata" ? "monte-livata" : "subiaco"]?.[id];
  if (!s) { box.hidden = true; box.replaceChildren(); return; }
  const lang = sv.lingua;
  const km = (x) => (lang === "en" ? x.toFixed(1) : x.toFixed(1).replace(".", ","));
  const pillole = [
    [t("sentLunghezza", lang), km(s.lunghezzaKm) + " km"],
    [t("sentDislivello", lang), "+" + s.dislivelloPosM + " m / −" + s.dislivelloNegM + " m"],
    [t("sentQuota", lang), s.quotaMinM + "–" + s.quotaMaxM + " m"],
    [t("sentTempo", lang), formatTempo(s.tempoMin, lang)],
  ];
  box.innerHTML = "<h3></h3><ul class=\"sent-pillole\"></ul>" + svgProfilo(s.profilo, { lang, quotaMin: s.quotaMinM, quotaMax: s.quotaMaxM }) + "<p class=\"sent-nota\"></p><button type=\"button\" class=\"sent-gpx\"></button>";
  box.querySelector("h3").textContent = t("sentProfilo", lang);
  const ul = box.querySelector(".sent-pillole");
  for (const [k, v] of pillole) { const li = document.createElement("li"); li.innerHTML = "<small></small><b></b>"; li.querySelector("small").textContent = k; li.querySelector("b").textContent = v; ul.appendChild(li); }
  box.querySelector(".sent-nota").textContent = t("sentNotaTempo", lang);
  const btn = box.querySelector(".sent-gpx");
  btn.textContent = "⤓ " + t("sentScaricaGpx", lang);
  btn.setAttribute("aria-label", t("sentScaricaGpxAria", lang) + ": " + s.nome);
  btn.addEventListener("click", () => {
    const gpx = creaGpx({ nome: s.nome, descrizione: dati.fonte, link: "https://www.openstreetmap.org/relation/" + id.split("-")[1], tratti: s.traccia });
    const url = URL.createObjectURL(new Blob([gpx], { type: "application/gpx+xml" }));
    const a = document.createElement("a");
    a.href = url; a.download = nomeFileGpx(s.regione, s.nome); a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  box.hidden = false;
}
function aggiornaRiquadroTimbro(luogo, testo) {
  const timbri = leggiTimbri();
  const box = scheda.querySelector(".timbro");
  box.querySelector(".icona").innerHTML = svgOggetto(luogo.oggetto, 30);
  box.classList.toggle("fatto", Boolean(timbri[luogo.id]));
  box.querySelector(".titolo-timbro").textContent = timbri[luogo.id] ? t("timbroRaccolto", sv.lingua) : t("timbroDaRaccogliere", sv.lingua);
  box.querySelector(".esito").textContent = testo ?? (timbri[luogo.id]
    ? t("timbroIl", sv.lingua) + new Date(timbri[luogo.id]).toLocaleDateString(sv.lingua === "en" ? "en-US" : "it-IT")
    : t("timbroIstruzione", sv.lingua));
  box.querySelector(".timbra").hidden = Boolean(timbri[luogo.id]);
}
function chiudiScheda() {
  sv.aperto = null; scheda.hidden = true;
  disegnaEvidenza();
  for (const pin of pinStrato.querySelectorAll(".pin")) pin.classList.remove("aperto");
}

function leggiPosizione(durataMs = 6000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    let migliore = null;
    const id = navigator.geolocation.watchPosition((p) => {
      const v = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy };
      if (!migliore || v.accuracy < migliore.accuracy) migliore = v;
      if (v.accuracy <= 10) { navigator.geolocation.clearWatch(id); resolve(migliore); }
    }, () => { navigator.geolocation.clearWatch(id); resolve(migliore); }, { enableHighAccuracy: true, maximumAge: 0, timeout: durataMs });
    setTimeout(() => { navigator.geolocation.clearWatch(id); resolve(migliore); }, durataMs);
  });
}
async function timbra(luogo) {
  aggiornaRiquadroTimbro(luogo, t("gpsLettura", sv.lingua));
  const pos = await leggiPosizione();
  if (!pos) { aggiornaRiquadroTimbro(luogo, t("gpsNonDisponibile", sv.lingua)); return; }
  const r = esitoTimbro(luogo, pos);
  if (r.esito === "ok") {
    salvaTimbro(luogo.id);
    aggiornaRiquadroTimbro(luogo);
    disegnaPinTutti(); aggiornaTimbri();
    mostraAvviso(t("timbroRaccoltoAvviso", sv.lingua) + luogo.nome);
  } else if (r.esito === "impreciso") {
    aggiornaRiquadroTimbro(luogo, t("gpsImpreciso", sv.lingua));
  } else {
    aggiornaRiquadroTimbro(luogo, t("gpsDistanzaPrefix", sv.lingua) + r.metri + t("gpsDistanzaSuffix", sv.lingua));
  }
}

/* Gioco dei timbri */
function aggiornaTimbri() {
  const timbri = leggiTimbri();
  const tutti = [...LUOGHI, ...NASCOSTI];
  const presi = tutti.filter((l) => timbri[l.id]).length;
  const g = grado(presi);
  pannelloTimbri.querySelector(".grado").innerHTML = "<strong></strong> · <span></span>";
  pannelloTimbri.querySelector(".grado strong").textContent = traduciGrado(g.nome, sv.lingua);
  pannelloTimbri.querySelector(".grado span").textContent = presi + " " + t("timbriSu", sv.lingua) + " " + tutti.length + (g.prossimo ? " · " + (g.prossimo.da - presi) + " " + t("perDiventare", sv.lingua) + " «" + traduciGrado(g.prossimo.nome, sv.lingua) + "»" : "");
  pannelloTimbri.querySelector(".barra span").style.width = Math.round((presi / tutti.length) * 100) + "%";
  const coll = pannelloTimbri.querySelector(".collezione");
  coll.replaceChildren();
  for (const l of tutti) {
    const li = document.createElement("li");
    li.className = timbri[l.id] ? "preso" : "";
    li.innerHTML = svgOggetto(l.oggetto, 26) + "<span></span>";
    li.querySelector("span").textContent = timbri[l.id] ? traduciTestoScheda(l.nome, sv.lingua) : "?";
    li.title = timbri[l.id] ? l.nome : t("timbroAncoraDaTrovare", sv.lingua);
    coll.appendChild(li);
  }
  const nas = pannelloTimbri.querySelector(".nascosti");
  nas.replaceChildren();
  for (const l of NASCOSTI) {
    const li = document.createElement("li");
    li.className = timbri[l.id] ? "preso" : "";
    li.textContent = timbri[l.id] ? "✓ " + traduciTestoScheda(l.nome, sv.lingua) : t("timbroIndizio", sv.lingua) + traduciTestoScheda(l.indizio, sv.lingua);
    if (!timbri[l.id]) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = t("timbraQui", sv.lingua); b.style.marginLeft = "auto";
      b.addEventListener("click", () => { const n = sv.nascosti.find((x) => x.id === l.id); apriScheda({ ...n, racconto: l.indizio, sottotitolo: "Luogo nascosto" }); timbra(n); });
      li.appendChild(b);
    }
    nas.appendChild(li);
  }
}
function mostraTimbri() {
  chiudiAltriPannelli("timbri");
  aggiornaTimbri(); pannelloTimbri.hidden = false;
}

/* Giro a piedi */
function avviaGiro(tappa = 0) {
  chiudiAltriPannelli("giro");
  sv.giro = tappa;
  disegnaPinTutti();
  vaiATappa(tappa);
}
function vaiATappa(i) {
  if (i >= GIRO.length) { fermaGiro(); mostraAvviso(t("giroCompletato", sv.lingua)); return; }
  sv.giro = Math.max(0, i);
  const l = sv.luoghi.find((x) => x.id === GIRO[sv.giro]);
  centraSu(l.x, l.y, Math.max(Math.min(sv.zoom, 6.6), 6.2));
  apriScheda(l);
  if (location.hash !== "#giro") history.replaceState(null, "", "#giro");
  disegnaGiro();
}
function fermaGiro() {
  sv.giro = -1; disegnaPinTutti(); disegnaGiro(); chiudiScheda(); dopoMossa();
}

/* Condivisione */
let timerAvviso = 0;
function mostraAvviso(testo, durataMs = 2200) {
  avviso.textContent = testo; avviso.hidden = false;
  clearTimeout(timerAvviso); timerAvviso = setTimeout(() => { avviso.hidden = true; }, durataMs);
}
async function condividi() {
  const url = location.href;
  const tocco = matchMedia("(pointer: coarse)").matches;
  if (tocco && navigator.share) {
    try { await navigator.share({ title: "Subiaco Isometrica", text: t("testoCondivisione", sv.lingua), url }); return; } catch { /* annullato */ }
  }
  try { await navigator.clipboard.writeText(url); mostraAvviso(t("linkCopiato", sv.lingua)); } catch { mostraAvviso(t("copiaLinkManuale", sv.lingua)); }
}


/* Multi-regione (Subiaco ↔ Monte Livata) e Neve Live */
const cacheRegioni = {};

function aggiornaStatoNeve() {
  if (sv.regione === "monte-livata" && sv.neveLive) {
    statoNeveEl.hidden = false;
    statoNeveEl.textContent = traduciNeveSintesi(sv.neveLive.sintesi, sv.lingua);
  } else {
    statoNeveEl.hidden = true;
  }
}

function testoBadgeImpianti(badge) {
  if (sv.lingua !== "en") return badge;
  return badge.replace(/^Impianti: Aperti/, "Lifts: Open").replace(/^Impianti: Chiusi/, "Lifts: Closed").replace(/^Impianti$/, "Lifts");
}

/* Riquadro meteo di Monte Livata compatto: intestazione + ora/alba/tramonto sempre visibili,
   il resto (impianti, quote, zero termico, webcam, aria, clima) dentro «Dettagli», chiuso all'avvio. */
function disegnaMeteoLivata() {
  if (sv.regione !== "monte-livata") return;
  meteo.replaceChildren();
  const titolo = document.createElement("div");
  titolo.className = "meteo-testa-livata";
  titolo.innerHTML = '<span class="dove"></span><span class="quanto"></span>';
  titolo.querySelector(".dove").textContent = "Monte Livata";
  const base = Array.isArray(sv.meteoLivata) ? sv.meteoLivata[0] : null;
  const partiTitolo = [];
  if (base?.temp != null) partiTitolo.push(base.temp.toFixed(1).replace(".", ",") + "°");
  if (base?.codice != null) partiTitolo.push(traduciMeteoTesto(testoMeteo(base.codice), sv.lingua));
  else if (sv.neveLive?.sintesi) partiTitolo.push(sv.neveLive.sintesi.replace(/^Live:\s*/, ""));
  titolo.querySelector(".quanto").textContent = partiTitolo.length ? partiTitolo.join(" · ") : (sv.neveLive?.sintesi ?? "Live");
  const imp = formattaStatoImpianti(sv.impiantiLive ?? sv.oggi?.impianti);
  const badgeTesta = document.createElement("span");
  badgeTesta.className = "badge-impianti badge-compatto " + imp.classe;
  badgeTesta.textContent = testoBadgeImpianti(imp.badge);
  const btnDet = document.createElement("button");
  btnDet.type = "button";
  btnDet.className = "meteo-apri-dettagli";
  btnDet.setAttribute("aria-controls", "meteo-dettagli");
  btnDet.setAttribute("aria-label", t("meteoDettagli", sv.lingua));
  btnDet.setAttribute("aria-expanded", String(Boolean(sv.meteoDettagliAperti)));
  const txtDet = document.createElement("span");
  txtDet.className = "meteo-dettagli-testo";
  txtDet.textContent = t("meteoDettagli", sv.lingua);
  const frecciaDet = document.createElement("span");
  frecciaDet.className = "aria-freccia";
  frecciaDet.setAttribute("aria-hidden", "true");
  btnDet.append(txtDet, frecciaDet);
  btnDet.addEventListener("click", () => {
    sv.meteoDettagliAperti = !sv.meteoDettagliAperti;
    applicaDettagliMeteo();
    aggiornaLayoutPannelli();
  });
  titolo.append(badgeTesta, btnDet);
  meteo.appendChild(titolo);
  aggiungiRigaSole();
  const dettagli = document.createElement("div");
  dettagli.className = "meteo-dettagli";
  dettagli.id = "meteo-dettagli";
  meteo.appendChild(dettagli);
  const rImp = document.createElement("p");
  rImp.className = "riga-impianti";
  const sDove = document.createElement("span");
  sDove.className = "dove";
  const badge = document.createElement("span");
  badge.className = "badge-impianti " + imp.classe;
  badge.textContent = testoBadgeImpianti(imp.badge);
  sDove.append(badge);
  const sQuanto = document.createElement("span");
  sQuanto.className = "quanto";
  if (imp.oraBreve) sQuanto.append(imp.oraBreve + " · ");
  const aImp = document.createElement("a");
  aImp.href = imp.linkUrl; aImp.target = "_blank"; aImp.rel = "noopener noreferrer";
  aImp.textContent = imp.linkTesto;
  sQuanto.append(aImp);
  rImp.append(sDove, sQuanto);
  if (Array.isArray(sv.meteoLivata)) {
    for (const p of sv.meteoLivata) {
      const riga = document.createElement("p");
      riga.innerHTML = '<span class="dove"></span><span class="quanto"></span>';
      riga.querySelector(".dove").textContent = p.nome + " (" + p.quota + " m)";
      const parti = [];
      if (p.temp != null) parti.push(p.temp.toFixed(1).replace(".", ",") + "°");
      if (p.neveCm != null) parti.push(t("neveLabel", sv.lingua) + " " + p.neveCm + " cm");
      if (p.vento != null) parti.push(p.vento + " km/h");
      riga.querySelector(".quanto").textContent = parti.join(" · ") || "–";
      dettagli.appendChild(riga);
    }
    const zt = sv.meteoLivata.find((p) => p.zeroTermico != null)?.zeroTermico;
    if (zt != null) {
      const rZt = document.createElement("p");
      rZt.innerHTML = '<span class="dove">' + t("zeroTermico", sv.lingua) + '</span><span class="quanto"></span>';
      rZt.querySelector(".quanto").textContent = zt + " m";
      dettagli.appendChild(rZt);
    }
  }
  const wcs = (sv.info?.webcam ?? []).filter((w) => w.zona === "livata");
  if (wcs.length) {
    const div = document.createElement("div");
    div.className = "webcam-veloci";
    div.append(t("webcamLive", sv.lingua));
    wcs.forEach((wc, i) => {
      if (i) div.append(" · ");
      const a = document.createElement("a");
      a.href = wc.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.textContent = wc.fornitore;
      div.append(a);
    });
    dettagli.appendChild(div);
  }
  dettagli.prepend(rImp);
  applicaDettagliMeteo();
  disegnaAria();
}

function applicaDettagliMeteo() {
  const d = meteo.querySelector(".meteo-dettagli");
  const b = meteo.querySelector(".meteo-apri-dettagli");
  const aperto = Boolean(sv.meteoDettagliAperti);
  if (d) d.hidden = !aperto;
  if (b) b.setAttribute("aria-expanded", String(aperto));
  meteo.classList.toggle("meteo-espanso", aperto && Boolean(d));
}

async function caricaMeteoLivata() {
  const [resMeteo, resNeve, resImpianti] = await Promise.allSettled([
    fetch(urlMeteoLivata(PUNTI_LIVATA), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }),
    fetch(URL_NEVE_LIVE, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }),
    fetch(URL_IMPIANTI_LIVE, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }),
  ]);
  sv.meteoLivata = resMeteo.status === "fulfilled" ? leggiMeteoLivata(resMeteo.value, PUNTI_LIVATA) : null;
  if (resNeve.status === "fulfilled" && typeof resNeve.value?.innevata === "boolean") sv.neveSat = resNeve.value;
  if (resImpianti.status === "fulfilled" && (resImpianti.value?.stato === "aperto" || resImpianti.value?.stato === "chiuso")) {
    sv.impiantiLive = resImpianti.value;
  }
  sv.neveLive = statoNeveLive(sv.meteoLivata, sv.oggi, sv.neveSat);
  aggiornaStatoNeve();
  if (sv.regione === "monte-livata") {
    const eff = stagioneEffettiva(sv.neveLive);
    const baseRegione = "/regioni/monte-livata-" + eff;
    if (sv.world && sv.baseRegione && sv.baseRegione !== baseRegione) {
      try {
        const { world, indice } = await caricaPiramideRegione(baseRegione);
        sv.world = world; sv.indice = indice; sv.baseRegione = baseRegione;
        tessere.replaceChildren();
        $("#fonte").textContent = traduciFonte("Monte Livata · " + (eff === "inverno" ? "innevata" : "senza neve") + (sv.formato === "avif" ? "" : " · JPEG"), sv.lingua);
        disegna();
      } catch { /* mantieni tile attuali */ }
    }
    disegnaMeteoLivata();
  }
  return sv.neveLive;
}

async function caricaPiramideRegione(baseRegione) {
  if (!cacheRegioni[baseRegione]) {
    const [world, indice] = await Promise.all([
      json(urlRisorsa(baseRegione + "/data/world.json", radiceTile)),
      json(urlRisorsa(baseRegione + "/data/tiles-photo.json", radiceTile)),
    ]);
    cacheRegioni[baseRegione] = { world, indice };
  }
  return cacheRegioni[baseRegione];
}

async function cambiaRegione(nuova) {
  if (nuova === sv.regione) return;
  chiudiScheda(); mostraLuoghi(false); pannelloTimbri.hidden = true;
  if (sv.giro >= 0) fermaGiro();
  sv.regione = nuova;
  sv.categoria = null;
  document.body.classList.toggle("regione-livata", nuova === "monte-livata");
  for (const b of document.querySelectorAll("#selettore-regione button")) {
    b.setAttribute("aria-selected", String(b.dataset.regione === nuova));
  }
  tessere.replaceChildren();

  if (nuova === "monte-livata") {
    vista.setAttribute("aria-label", t("mappaAriaLivata", sv.lingua));
    if (!sv.neveLive) await caricaMeteoLivata();
    const eff = stagioneEffettiva(sv.neveLive);
    const baseRegione = "/regioni/monte-livata-" + eff;
    const [pir, area, corniceInfo, quote, infoLivata] = await Promise.all([
      caricaPiramideRegione(baseRegione),
      json("dati/area-livata.json"),
      json("dati/cornice-livata.json"),
      json("dati/quote-livata.json").catch(() => null),
      json("dati/info-livata.json"),
    ]);
    Object.assign(sv, { world: pir.world, indice: pir.indice, baseRegione, area, corniceInfo, quote, info: infoLivata, luoghi: [], nascosti: [] });
    sv.perId = new Map(infoLivata.hotspot.map((h) => [h.id, h]));
    cornice.src = "cornice-livata.webp";
    pinStrato.replaceChildren();
    $("#fonte").textContent = "Monte Livata · " + (eff === "inverno" ? "innevata" : "senza neve") + (sv.formato === "avif" ? "" : " · JPEG");
    preparaCategorie();
    preparaSimboli(); preparaElenco();
    aggiornaStatoNeve();
    disegnaMeteoLivata();
    vistaIntera();
  } else {
    vista.setAttribute("aria-label", t("mappaAriaSubiaco", sv.lingua));
    const [pir, area, corniceInfo, quote, infoSub] = await Promise.all([
      caricaPiramideRegione(""),
      json("dati/area.json"),
      json("dati/cornice.json"),
      json("dati/quote.json").catch(() => null),
      json("dati/info.json"),
    ]);
    Object.assign(sv, { world: pir.world, indice: pir.indice, baseRegione: "", area, corniceInfo, quote, info: infoSub });
    sv.perId = new Map(infoSub.hotspot.map((h) => [h.id, h]));
    cornice.src = "cornice.webp";
    sv.fonte = fontePiramide(pir.world);
    $("#fonte").textContent = traduciFonte(etichettaFonte(sv.fonte) + (sv.formato === "avif" ? "" : " · JPEG"), sv.lingua);
    preparaLuoghi();
    preparaSimboli(); preparaElenco();
    aggiornaStatoNeve();
    caricaMeteo();
    disegnaAria();
    aggiornaLayoutPannelli();
    vistaIntera();
  }
  controlloLive.aggiornaRegione();
}

/* Alba e tramonto del giorno (Europe/Rome): Open-Meteo se è di oggi, altrimenti calcolo astronomico. */
function soleLiveRegione() {
  if (sv.regione === "monte-livata") {
    const p = Array.isArray(sv.meteoLivata) ? sv.meteoLivata[0] : null;
    return p ? { alba: p.alba, tramonto: p.tramonto } : null;
  }
  return Array.isArray(sv.meteoDati) ? sv.meteoDati[0] : null;
}

function soleCorrente() {
  return orariSole(Date.now(), sv.regione === "monte-livata" ? "monte-livata" : "subiaco", soleLiveRegione());
}

function aggiungiRigaSole() {
  meteo.querySelector(".riga-sole")?.remove();
  const s = soleCorrente();
  const riga = document.createElement("p");
  riga.className = "riga-sole";
  const ora = document.createElement("span");
  ora.className = "ora-locale";
  ora.textContent = oraEsattaRoma(Date.now());
  const sep0 = document.createElement("span");
  sep0.className = "sep-sole";
  sep0.setAttribute("aria-hidden", "true");
  sep0.textContent = "·";
  const a = document.createElement("span");
  a.textContent = t("alba", sv.lingua) + " " + s.alba;
  const sep = document.createElement("span");
  sep.className = "sep-sole";
  sep.setAttribute("aria-hidden", "true");
  sep.textContent = "·";
  const b = document.createElement("span");
  b.textContent = t("tramonto", sv.lingua) + " " + s.tramonto;
  riga.append(ora, sep0, a, sep, b);
  meteo.appendChild(riga);
}

function aggiornaOraEsatta() {
  const el = meteo.querySelector(".ora-locale");
  if (el) el.textContent = oraEsattaRoma(Date.now());
}

/* Meteo */
function disegnaMeteoSubiaco() {
  if (sv.regione !== "subiaco") return;
  meteo.classList.remove("meteo-espanso");
  if (!sv.meteoDati) {
    meteo.textContent = t("meteoNonDisponibile", sv.lingua);
    aggiungiRigaSole();
    disegnaAria();
    return;
  }
  meteo.replaceChildren();
  for (const voce of sv.meteoDati) {
    const riga = document.createElement("p");
    const gradi = voce.temperatura == null ? "–" : Math.round(voce.temperatura) + "°";
    riga.innerHTML = '<span class="dove"></span><span class="quanto"></span>';
    riga.querySelector(".dove").textContent = voce.nome;
    riga.querySelector(".quanto").textContent = gradi + " · " + traduciMeteoTesto(voce.testo, sv.lingua);
    meteo.appendChild(riga);
  }
  const prima = sv.meteoDati[0];
  const codice = Number(prima?.codice);
  document.body.classList.toggle("nebbia", codice === 45 || codice === 48);
  aggiungiRigaSole();
  disegnaAria();
}

async function caricaMeteo() {
  try {
    const risposta = await fetch(urlMeteo(METEO), { cache: "no-store" });
    if (!risposta.ok) throw new Error(String(risposta.status));
    sv.meteoDati = leggiMeteo(await risposta.json());
  } catch {
    sv.meteoDati = null;
  }
  if (sv.regione === "subiaco") disegnaMeteoSubiaco();
}

/* Qualità dell'aria live (Open-Meteo · CAMS) per la regione attiva: una riga compatta, dettagli a richiesta. */
function disegnaAria() {
  meteo.querySelector(".aria-live")?.remove();
  const contenitore = meteo.querySelector(".meteo-dettagli") ?? meteo;
  const id = sv.regione === "monte-livata" ? "monte-livata" : "subiaco";
  const r = riepilogoAria(sv.aria?.[id]);
  if (r) {
    if (!meteo.querySelector("p")) meteo.replaceChildren();
    const box = document.createElement("details");
    box.className = "aria-live";
    box.open = Boolean(sv.ariaAperta);
    const testa = document.createElement("summary");
    testa.className = "aria-testa";
    testa.setAttribute("aria-label", r.descrizione);
    const titolo = document.createElement("span");
    titolo.className = "aria-titolo";
    titolo.textContent = t("aria", sv.lingua);
    testa.appendChild(titolo);
    if (r.classe) {
      const pill = document.createElement("span");
      pill.className = "aria-pill aria-" + r.classe;
      const punto = document.createElement("span");
      punto.className = "aria-punto";
      punto.setAttribute("aria-hidden", "true");
      pill.append(punto, traduciAriaEtichetta(r.etichetta, sv.lingua) + " · " + r.eaqi);
      testa.appendChild(pill);
    } else {
      const nd = document.createElement("span");
      nd.className = "aria-pill aria-nd";
      nd.textContent = t("ariaDettagli", sv.lingua);
      testa.appendChild(nd);
    }
    const freccia = document.createElement("span");
    freccia.className = "aria-freccia";
    freccia.setAttribute("aria-hidden", "true");
    testa.appendChild(freccia);
    box.appendChild(testa);
    if (r.valori.length) {
      const valori = document.createElement("div");
      valori.className = "aria-valori";
      for (const [nome, testo] of r.valori) {
        const v = document.createElement("span");
        const b = document.createElement("b");
        b.textContent = nome;
        v.append(b, " " + testo);
        valori.appendChild(v);
      }
      box.appendChild(valori);
    }
    if (r.uv) {
      const rigaUv = document.createElement("div");
      rigaUv.className = "aria-extra";
      const b = document.createElement("b");
      b.textContent = sv.lingua === "en" ? "UV index" : "Indice UV";
      rigaUv.append(b, " " + (testoUv(r.uv.attuale, r.uv.max, sv.lingua)?.testo ?? r.uv.testo));
      box.appendChild(rigaUv);
    }
    if (r.pollini) {
      const rigaPol = document.createElement("div");
      rigaPol.className = "aria-extra";
      const b = document.createElement("b");
      b.textContent = t("pollini", sv.lingua);
      rigaPol.append(b, " " + riepilogoPollini(sv.aria?.[id]?.pollini, sv.lingua).testo);
      box.appendChild(rigaPol);
    }
    const fonte = document.createElement("div");
    fonte.className = "aria-fonte";
    fonte.textContent = (r.valori.length ? r.unita + " · " : "") + r.fonte;
    box.appendChild(fonte);
    box.addEventListener("toggle", () => {
      sv.ariaAperta = box.open;
      aggiornaLayoutPannelli();
    });
    contenitore.appendChild(box);
  }
  disegnaClimaMeteo(contenitore, sv, aggiornaLayoutPannelli);
  aggiornaLayoutPannelli();
}

/* Mette il riquadro meteo sotto la barra in alto sui telefoni e i pannelli di destra sotto il riquadro. */
function aggiornaLayoutPannelli() {
  const barra = $("#testata").getBoundingClientRect();
  if (barra.height > 0) document.documentElement.style.setProperty("--sotto-testata", Math.ceil(barra.bottom + 8) + "px");
  const rect = meteo.getBoundingClientRect();
  if (rect.height > 0) {
    const sottoMeteo = Math.ceil(rect.bottom + 8);
    document.documentElement.style.setProperty("--sotto-meteo", sottoMeteo + "px");
    document.documentElement.style.setProperty("--sotto-destra", sottoMeteo + "px");
  }
}
window.addEventListener("resize", aggiornaLayoutPannelli);
const vistaStretta = window.matchMedia("(max-width: 720px)");
vistaStretta.addEventListener?.("change", (e) => {
  if (e.matches && sv.meteoDettagliAperti) {
    sv.meteoDettagliAperti = false;
    applicaDettagliMeteo();
    aggiornaLayoutPannelli();
  }
});
window.addEventListener("orientationchange", aggiornaLayoutPannelli);
if (typeof ResizeObserver === "function") {
  const osservaPannelli = new ResizeObserver(() => aggiornaLayoutPannelli());
  osservaPannelli.observe($("#testata"));
  osservaPannelli.observe(meteo);
}
document.fonts?.ready?.then(() => aggiornaLayoutPannelli());

/** Deep link ?luogo=<id>: apre la scheda del luogo (Subiaco o Monte Livata) e centra la mappa. */
async function apriLuogoDaUrl() {
  const id = new URLSearchParams(location.search).get("luogo");
  if (!id || !/^[a-z0-9-]{1,80}$/i.test(id)) return;
  if (!sv.info) {
    try { sv.info = await json("dati/" + (sv.regione === "monte-livata" ? "info-livata.json" : "info.json")); } catch { return; }
  }
  const l = sv.luoghi.find((x) => x.id === id) ?? sv.nascosti.find((x) => x.id === id);
  if (l) {
    if (l.nascosto) return;
    centraSu(l.x, l.y, Math.max(sv.zoom, 6.5));
    apriScheda(l);
    return;
  }
  const h = sv.info?.hotspot?.find((x) => x.id === id);
  if (h) {
    const pt = h.punto || h.ic || (h.linea ? h.linea[Math.floor(h.linea.length / 2)] : null);
    if (pt) centraSu(pt[0], pt[1], Math.max(sv.zoom, 6.4));
    apriInfo(id);
    return;
  }
  const e = sv.info?.extra?.find((x) => x.id === id);
  if (e) apriExtra(e);
}

async function caricaTerremotiRecenti() {
  try {
    const risposta = await fetch(urlTerremotiIngv(), { cache: "no-store" });
    if (!risposta.ok) throw new Error(String(risposta.status));
    const lista = leggiTerremotiIngv(await risposta.json());
    sv.terremotiRecenti = lista.length ? lista : null;
    if (sv.aperto && sv.aperto.id === "territorio-rischi") {
      if (schedaCorrente) disegnaDatiScheda(schedaCorrente);
    }
  } catch {
    sv.terremotiRecenti = null;
  }
}

async function caricaAria() {
  try {
    const risposta = await fetch(urlAria(METEO), { cache: "no-store" });
    if (!risposta.ok) throw new Error(String(risposta.status));
    sv.aria = leggiAria(await risposta.json(), METEO);
  } catch {
    sv.aria = null;
  }
  disegnaAria();
}

/* Puntatori: un dito sposta, due dita fanno pinch (resistente a pointercancel/fantasmi su iOS Safari). */
function suPuntatore(ev) {
  if (!sv.world) return;
  if (ev.pointerType === "mouse" && ev.button !== 0) return;
  if (ev.target.closest(".pannello, a, button:not(.pin), .live-bus, .live-cielo-ogg, .live-aereo, .live-bordo")) return;
  const suPin = Boolean(ev.target.closest(".pin"));
  // Sul pin col mouse vale il clic; col tocco il dito conta per il pinch, senza cattura (il tap resta al pin).
  if (suPin && ev.pointerType === "mouse") return;
  gesti.giu({ id: ev.pointerId, x: ev.clientX, y: ev.clientY, tipo: ev.pointerType || "touch", suPin, now: performance.now() });
  if (!suPin && ev.pointerType === "mouse") {
    try { vista.setPointerCapture(ev.pointerId); } catch { /* puntatore sintetico */ }
  }
}
function muovi(ev) {
  if (!sv.world) return;
  const res = gesti.muovi(
    { id: ev.pointerId, x: ev.clientX, y: ev.clientY, now: performance.now() },
    { zoom: sv.zoom, cx: sv.cx, cy: sv.cy },
    {
      rect: vista.getBoundingClientRect(),
      w: vista.clientWidth,
      h: vista.clientHeight,
      nativo: ZOOM_NATIVO,
      limiti: { min: zoomMinimo(), max: zoomMassimo(sv.world) },
    },
  );
  if (!res.gestito) { if (ev.pointerType === "mouse") passaggio(ev); return; }
  if (res.spostatoOltre6) nascondiEtichetta();
  if (!res.cambiato) return;
  sv.zoom = res.zoom; sv.cx = res.cx; sv.cy = res.cy;
  limita(); disegna();
}
function rilascia(ev) {
  const res = gesti.su({ id: ev.pointerId, x: ev.clientX, y: ev.clientY, tipoEvento: ev.type, now: performance.now() });
  if (!res.gestito) return;
  if (res.tap) toccato(ev);
  try { vista.releasePointerCapture(ev.pointerId); } catch { /* già rilasciato */ }
  if (res.fine) dopoMossa();
}
function ruota(ev) {
  ev.preventDefault();
  nascondiEtichetta();
  const rect = vista.getBoundingClientRect();
  const mx = ev.clientX - rect.left; const my = ev.clientY - rect.top;
  const prima = scala();
  const artX = sv.cx + (mx - vista.clientWidth / 2) / prima;
  const artY = sv.cy + (my - vista.clientHeight / 2) / prima;
  const passi = ev.deltaMode === 1 ? ev.deltaY / 3 : ev.deltaY / 100;
  sv.zoom += -passi * Math.log2(sv.world.zoomPerScroll ?? 1.35);
  limita();
  const dopo = scala();
  sv.cx = artX - (mx - vista.clientWidth / 2) / dopo;
  sv.cy = artY - (my - vista.clientHeight / 2) / dopo;
  limita(); disegna(); dopoMossa();
}
function zoomDi(passi) {
  if (!sv.world) return;
  nascondiEtichetta();
  sv.zoom += passi; limita(); disegna(); dopoMossa();
}
function sposta(dx, dy) {
  if (!sv.world) return;
  nascondiEtichetta();
  sv.cx += dx / scala(); sv.cy += dy / scala(); limita(); disegna(); dopoMossa();
}
function chiudiAltriPannelli(tranne = null) {
  if (tranne !== "scheda" && tranne !== "giro") {
    if (sv.giro >= 0) fermaGiro();
    else chiudiScheda();
  }
  if (tranne !== "luoghi") mostraLuoghi(false);
  if (tranne !== "timbri") pannelloTimbri.hidden = true;
  if (tranne !== "natura") controlloNatura?.chiudi();
  if (tranne !== "live") controlloLive.chiudiPannello?.();
}
function mostraLuoghi(aperto) {
  luoghiEl.hidden = !aperto;
  document.body.classList.toggle("luoghi-aperti", aperto);
  $("#apri-luoghi").setAttribute("aria-expanded", aperto ? "true" : "false");
  if (aperto) { pannelloTimbri.hidden = true; controlloNatura?.chiudi(); controlloLive.chiudiPannello?.(); setTimeout(() => { if (!matchMedia("(pointer: coarse)").matches) $("#cerca").focus(); }, 0); }
}

$("#apri-luoghi").addEventListener("click", () => mostraLuoghi(luoghiEl.hidden));
$("#apri-giro").addEventListener("click", () => { if (sv.giro >= 0) fermaGiro(); else avviaGiro(0); aggiornaBottoneGiro(); });
$("#cambia-lingua")?.addEventListener("click", () => {
  sv.lingua = salvaLingua(sv.lingua === "en" ? "it" : "en");
  applicaLinguaDom(sv.lingua);
  statoBtnGps(false);
  aggiornaBottoneGiro();
  if (sv.regione === "monte-livata") {
    const eff = stagioneEffettiva(sv.neveLive);
    $("#fonte").textContent = traduciFonte("Monte Livata · " + (eff === "inverno" ? "innevata" : "senza neve") + (sv.formato === "avif" ? "" : " · JPEG"), sv.lingua);
  } else {
    $("#fonte").textContent = traduciFonte(etichettaFonte(sv.fonte) + (sv.formato === "avif" ? "" : " · JPEG"), sv.lingua);
  }
  vista.setAttribute("aria-label", t(sv.regione === "monte-livata" ? "mappaAriaLivata" : "mappaAriaSubiaco", sv.lingua));
  preparaCategorie();
  preparaElenco();
  aggiornaTimbri();
  aggiornaStatoNeve();
  if (sv.regione === "monte-livata") disegnaMeteoLivata();
  else disegnaMeteoSubiaco();
  controlloNatura?.aggiornaLingua(sv.lingua);
  controlloLive.aggiornaLingua?.(sv.lingua);
  if (!scheda.hidden && schedaCorrente) apriScheda(schedaCorrente);
  aggiornaLayoutPannelli();
});
aggiornaBottoneGiro();
$("#apri-timbri").addEventListener("click", () => (pannelloTimbri.hidden ? mostraTimbri() : (pannelloTimbri.hidden = true)));
$("#chiudi-timbri").addEventListener("click", () => { pannelloTimbri.hidden = true; });
const controlloNatura = inizializzaNatura({
  pannello: $("#natura"),
  bottone: $("#apri-natura"),
  linguaIniziale: sv.lingua,
  chiudiBottone: $("#chiudi-natura"),
  suApertura: () => { chiudiAltriPannelli("natura"); },
});
$("#cerca").addEventListener("input", preparaElenco);
scheda.querySelector(".timbra").addEventListener("click", () => {
  const l = [...sv.luoghi, ...sv.nascosti].find((x) => x.id === sv.aperto);
  if (l) timbra(l);
});
scheda.querySelector(".avanti").addEventListener("click", () => vaiATappa(sv.giro + 1));
scheda.querySelector(".indietro").addEventListener("click", () => vaiATappa(sv.giro - 1));
for (const b of document.querySelectorAll("#selettore-regione button")) {
  b.addEventListener("click", () => cambiaRegione(b.dataset.regione));
}
$("#condividi").addEventListener("click", condividi);
const piedeCrediti = $("#crediti");
function aggiornaAltezzaCrediti() {
  document.documentElement.style.setProperty("--altezza-crediti", Math.ceil(piedeCrediti.getBoundingClientRect().height) + "px");
}
$("#apri-crediti").addEventListener("click", () => {
  const el = $("#elenco-crediti");
  el.hidden = !el.hidden;
  $("#apri-crediti").setAttribute("aria-expanded", el.hidden ? "false" : "true");
  aggiornaAltezzaCrediti();
});
window.addEventListener("resize", aggiornaAltezzaCrediti);
aggiornaAltezzaCrediti();
$("#zoom-piu").addEventListener("click", () => zoomDi(1));
$("#zoom-meno").addEventListener("click", () => zoomDi(-1));
$("#zoom-casa").addEventListener("click", vistaIntera);
$("#gps")?.addEventListener("click", attivaGps);

/* --- GPS «La mia posizione»: punto blu pulsante ancorato alle coordinate, con anello di accuratezza. --- */
const stratoGps = $("#strato-gps");
const btnGps = $("#gps");
let gpsInCorso = false;
function disegnaGps() {
  if (!stratoGps) return;
  const g = sv.gps;
  if (!g || g.regione !== sv.regione || !sv.world) { stratoGps.replaceChildren(); return; }
  if (!stratoGps.firstChild) {
    const anello = document.createElement("div"); anello.className = "gps-anello";
    const punto = document.createElement("div"); punto.className = "gps-punto";
    stratoGps.append(anello, punto);
  }
  const quota = (sv.quote && quotaDa(sv.quote, g.lat, g.lon)) ?? 420;
  const rv = regioneVista(sv.world);
  const p = pixelLuogo(rv, { lat: g.lat, lon: g.lon, quotaOrtometrica: quota });
  const dLon = 100 / (111320 * Math.cos((g.lat * Math.PI) / 180));
  const p2 = pixelLuogo(rv, { lat: g.lat, lon: g.lon + dLon, quotaOrtometrica: quota });
  const [sx, sy] = schermo(p.x, p.y);
  const [sx2, sy2] = schermo(p2.x, p2.y);
  const pxM = Math.hypot(sx2 - sx, sy2 - sy) / 100;
  const raggio = Math.max(14, Math.min(220, (g.accuratezza ?? 30) * pxM));
  const [anello, punto] = stratoGps.children;
  anello.style.width = anello.style.height = (raggio * 2).toFixed(1) + "px";
  anello.style.left = anello.style.top = "0";
  anello.style.transform = "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px) translate(-50%,-50%)";
  punto.style.transform = "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px)";
}
function statoBtnGps(carica) {
  if (!btnGps) return;
  btnGps.classList.toggle("carica", carica);
  btnGps.setAttribute("aria-busy", String(carica));
  btnGps.setAttribute("aria-pressed", String(Boolean(sv.gps)));
  const et = t("gps", sv.lingua);
  btnGps.setAttribute("aria-label", et); btnGps.title = et;
}
async function attivaGps() {
  if (gpsInCorso) return;
  if (sv.gps) { sv.gps = null; statoBtnGps(false); disegna(); mostraAvviso(t("gpsSpento", sv.lingua)); return; }
  if (!("geolocation" in navigator)) { mostraAvviso(t("gpsNonSupp", sv.lingua), 5000); return; }
  gpsInCorso = true; statoBtnGps(true); mostraAvviso(t("gpsCarica", sv.lingua), 10000);
  let pos = null;
  try {
    pos = await new Promise((ok, ko) => navigator.geolocation.getCurrentPosition(ok, ko, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }));
  } catch (e) {
    gpsInCorso = false; statoBtnGps(false);
    mostraAvviso(t(e?.code === 1 ? "gpsNegato" : "gpsTimeout", sv.lingua), 6000);
    return;
  }
  try {
    const { latitude: lat, longitude: lon, accuracy } = pos.coords;
    const v = valutaPosizioneGps(lat, lon, sv.regione);
    if (v.esito === "mappa") {
      if (v.cambia) await cambiaRegione(v.regione);
      sv.gps = { lat, lon, accuratezza: accuracy, regione: v.regione };
      const quota = (sv.quote && quotaDa(sv.quote, lat, lon)) ?? 420;
      const p = pixelLuogo(regioneVista(sv.world), { lat, lon, quotaOrtometrica: quota });
      centraSu(p.x, p.y, Math.max(sv.zoom, 6.8));
      mostraAvviso(t("gpsTrovato", sv.lingua), 3000);
    } else if (v.esito === "fuori") {
      sv.gps = null;
      mostraAvviso(testoFuoriMappa(v.distanzaKm, v.cardinale, sv.lingua), 7000);
    } else {
      mostraAvviso(t("gpsTimeout", sv.lingua), 6000);
    }
  } catch {
    mostraAvviso(t("gpsTimeout", sv.lingua), 6000);
  } finally {
    gpsInCorso = false; statoBtnGps(false); disegna();
  }
}
statoBtnGps(false);
vista.addEventListener("pointerdown", suPuntatore);
window.addEventListener("pointermove", muovi);
window.addEventListener("pointerup", rilascia);
window.addEventListener("pointercancel", rilascia);
vista.addEventListener("lostpointercapture", rilascia);
vista.addEventListener("wheel", ruota, { passive: false });

// Blocca il pinch-zoom nativo di Safari iOS sulla sola mappa (lascia scorrere i pannelli) e azzera eventuali tocchi fantasma.
const bloccaGestoNativo = (ev) => { if (!ev.target?.closest?.(".pannello")) ev.preventDefault(); };
vista.addEventListener("gesturestart", bloccaGestoNativo, { passive: false });
vista.addEventListener("gesturechange", bloccaGestoNativo, { passive: false });
vista.addEventListener("gestureend", bloccaGestoNativo, { passive: false });
vista.addEventListener("touchmove", (ev) => {
  if (!ev.target?.closest?.(".pannello") && (ev.touches.length >= 2 || gesti.attivi() > 0)) ev.preventDefault();
}, { passive: false });
vista.addEventListener("touchstart", (ev) => {
  if (ev.touches.length === 1) gesti.sincronizzaTocchi(1);
}, { passive: true });
const syncFineTocchi = (ev) => {
  if (ev.touches.length === 0 && gesti.sincronizzaTocchi(0)) dopoMossa();
};
window.addEventListener("touchend", syncFineTocchi, { passive: true });
window.addEventListener("touchcancel", syncFineTocchi, { passive: true });
window.addEventListener("blur", () => { if (gesti.pulisci()) dopoMossa(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && gesti.pulisci()) dopoMossa(); });
$("#chiudi").addEventListener("click", () => (sv.giro >= 0 ? fermaGiro() : chiudiScheda()));
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") { chiudiAltriPannelli(); }
  if (ev.target.closest?.("input, textarea")) return;
  const passo = 120;
  if (ev.key === "+" || ev.key === "=") zoomDi(1);
  else if (ev.key === "-" || ev.key === "_") zoomDi(-1);
  else if (ev.key === "0") vistaIntera();
  else if (ev.key === "ArrowLeft") sposta(-passo, 0);
  else if (ev.key === "ArrowRight") sposta(passo, 0);
  else if (ev.key === "ArrowUp") sposta(0, -passo);
  else if (ev.key === "ArrowDown") sposta(0, passo);
  else return;
  ev.preventDefault();
});
window.addEventListener("resize", () => { if (sv.world) { limita(); disegna(); } });
let giornoMostrato = giornoRoma(Date.now());
function controllaNuovoGiorno() {
  const oggi = giornoRoma(Date.now());
  if (oggi === giornoMostrato) return;
  giornoMostrato = oggi;
  // Nuovo giorno: alba e tramonto si aggiornano subito, poi si rileggono da Open-Meteo.
  if (sv.regione === "monte-livata") disegnaMeteoLivata();
  else disegnaMeteoSubiaco();
  applicaLuce();
  caricaMeteo();
  caricaMeteoLivata();
}
setInterval(() => { aggiornaOraEsatta(); }, 1000);
setInterval(() => { controllaNuovoGiorno(); applicaLuce(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { controllaNuovoGiorno(); applicaLuce(); } });

function supportoAvif() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = AVIF_1PX;
  });
}
const json = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });

applicaLuce();

try {
  const [world, indice, avif, area, corniceInfo, quote] = await Promise.all([
    json(urlRisorsa("/data/world.json", radiceTile)),
    json(urlRisorsa("/data/tiles-photo.json", radiceTile)),
    supportoAvif(),
    json("dati/area.json"),
    json("dati/cornice.json"),
    json("dati/quote.json").catch(() => null),
  ]);
  Object.assign(sv, { world, indice, area, corniceInfo, quote });
  cornice.src = "cornice.webp";
  luciNotte.src = "luci-notte.webp";
  sv.fonte = fontePiramide(world);
  sv.formato = avif ? "avif" : "jpg";
  $("#fonte").textContent = traduciFonte(etichettaFonte(sv.fonte) + (avif ? "" : " · JPEG"), sv.lingua);
  preparaLuoghi();
  const hash = daHash();
  const at = daAt(location.search);
  if (location.hash === "#giro") { vistaIntera(); avviaGiro(0); }
  else if (at) {
    const p = pixelLuogo(regioneVista(world), { ...at, quotaOrtometrica: quotaDa(quote, at.lat, at.lon) ?? 420 });
    centraSu(p.x, p.y, 7);
  } else if (hash) centraSu(hash.x, hash.y, hash.zoom);
  else vistaIntera();
  stato.hidden = true;
  applicaLuce();
  caricaMeteo();
  caricaAria();
  caricaTerremotiRecenti();
  json("dati/info.json").then((i) => {
    sv.info = i; sv.perId = new Map(i.hotspot.map((h) => [h.id, h]));
    preparaSimboli(); preparaLegenda(); preparaElenco(); disegna();
  }).catch((e) => console.warn(e));
  json("dati/oggi.json").then((o) => { sv.oggi = o; if (sv.regione === "monte-livata") disegnaMeteoLivata(); }).catch(() => {});
  cacheRegioni[""] = { world, indice };
  window.cambiaRegione = cambiaRegione;
  if (new URLSearchParams(location.search).get("regione") === "monte-livata") {
    await cambiaRegione("monte-livata");
  }
  await apriLuogoDaUrl();
  controlloLive = creaControlloLive({ sv, vista, schermo, centraSu, aggiornaLayoutPannelli, suApertura: () => chiudiAltriPannelli("live") });
  window.vistaStato = sv;
  window.vistaPronta = true;
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
} catch (err) {
  stato.hidden = false;
  stato.textContent = radiceTile
    ? "Le tile non rispondono. Controlla TILES_PUBLIC_URL e il CORS del bucket."
    : "Nessuna piramide su questa origine. Le tile stanno accanto alla pagina; in locale npm run dev le legge da data/.";
  console.warn(err);
}

