#!/usr/bin/env node
/**
 * Informazioni sui luoghi della mappa: aree sensibili al passaggio del mouse o del dito
 * (sagome degli edifici OSM proiettate in pixel d'arte) e schede con i dati aperti utili.
 * Scarica, se mancano, gli snapshot grezzi in data/raw/dintorni/ (non versionati) e scrive
 * web/public/dati/info.json, che invece si versiona con data e fonti.
 *
 * Fonti: OpenStreetMap (ODbL) via Overpass, Regione Lazio DBGT/CTR (altezze degli edifici, CC BY 4.0),
 * Wikidata (CC0), Wikimedia Commons (licenza per file), ICCD / Catalogo generale dei beni culturali,
 * ISPRA Carta geologica 1:100.000 (CC BY 4.0), INGV DBMI15 v4.0 (CC BY 4.0),
 * Ministero della Salute (farmacie), MIM (scuole statali), MIMIT (carburanti), tutti IODL 2.0,
 * Copernicus DEM GLO-30. Comprensorio di Monte Livata: planimetria e pagine di livata.it,
 * C.E.S.A. S.r.l., Wikipedia.
 *
 * Uso: node scripts/dati-aperti.mjs [--aggiorna]
 * Copyright (c) 2026 NVerlini
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, RAW } from "../pipeline/src/config.mjs";
import sharp from "sharp";
import { creaQuadro, nelPoligono } from "../pipeline/src/geo.mjs";
import { interrogaOverpass, userAgent } from "../pipeline/src/overpass.mjs";
import pipeline from "../config/pipeline.json" with { type: "json" };
import { LUOGHI } from "../web/src/contenuti.mjs";
import { WEBCAM, PISTE_UFFICIALI, IMPIANTO, LIVATA_TESTO, ICCD } from "./dati-livata.mjs";
import { ICONA_LUOGO, iconaDaTag } from "../web/src/simboli.mjs";
import { lunghezzaM, semplifica, trattiDentro, descriviSegnavia, SCALA_CAI, tipoEsercizio, gruppoEsercizio, euro, linkEsercente, LICENZE_FOTO, URL_LICENZA } from "./territorio.mjs";

const AGGIORNA = process.argv.includes("--aggiorna");
const DIR = path.join(RAW, "dintorni");
const OUT = path.join(ROOT, "web", "public", "dati", "info.json");
const SCENA = path.join(RAW, "..", "derived", "centro-storico", "scene", "scene.json");
const BBOX = [41.88, 13.04, 41.975, 13.21];
const B = BBOX.join(",");
mkdirSync(DIR, { recursive: true });

const leggi = (nome) => JSON.parse(readFileSync(path.join(DIR, nome), "utf8"));
const scrivi = (nome, dati) => writeFileSync(path.join(DIR, nome), JSON.stringify(dati));
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": userAgent(), Accept: "application/json" }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(url + " HTTP " + r.status);
  return r.json();
}
async function cache(nome, scarica) {
  if (!AGGIORNA && existsSync(path.join(DIR, nome))) return leggi(nome);
  const dati = await scarica();
  scrivi(nome, dati);
  return dati;
}

// --- Dati grezzi ---
const osm = leggi("osm.json");
const nodi = leggi("osm-nodi.json");
const servizi = leggi("osm-servizi.json");
const tagLuoghi = leggi("osm-luoghi.json");
const uff = leggi("ufficiali.json");
const forme = await cache("osm-forme.json", async () => (await interrogaOverpass(
  "[out:json][timeout:60];(way(id:230440035,154337302,232122864,236976582);relation(id:5733172););out body geom;", { timeoutSec: 90 })).json);
const scena = JSON.parse(readFileSync(SCENA, "utf8"));
const area = JSON.parse(readFileSync(path.join(ROOT, "web", "public", "dati", "area.json"), "utf8")).anello;

// --- Proiezione, identica a quella del viewer ---
const quadro = creaQuadro(pipeline.regione);
const { apriDem } = await import("../pipeline/src/dem.mjs");
const dem = await apriDem(path.join(RAW, "dem", "Copernicus_DSM_COG_10_N41_00_E013_00_DEM.tif"));
const quota = (lat, lon) => dem.campione(lat, lon);
function proietta(lon, lat, h) {
  const [e, n] = quadro.piano(lon, lat);
  const q = Number.isFinite(h) ? h : quota(lat, lon);
  return quadro.pixel(e, n, quadro.suOrtometrico(e, n, Number.isFinite(q) ? q : 420));
}
const arr = (p) => [Math.round(p[0]), Math.round(p[1])];
const ll = (lat, lon) => [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5];

// Involucro convesso (catena monotona di Andrew).
function involucro(punti) {
  const p = [...punti].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const croce = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const basso = []; for (const x of p) { while (basso.length >= 2 && croce(basso.at(-2), basso.at(-1), x) <= 0) basso.pop(); basso.push(x); }
  const alto = []; for (const x of [...p].reverse()) { while (alto.length >= 2 && croce(alto.at(-2), alto.at(-1), x) <= 0) alto.pop(); alto.push(x); }
  return basso.slice(0, -1).concat(alto.slice(0, -1));
}
const areaPoli = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const inArea = (poly) => poly.some((p) => nelPoligono(p, area));
// Nuvole della cornice: un'area quasi tutta sotto le nuvole non è visibile, quindi non si può indicare.
const cornice = JSON.parse(readFileSync(path.join(ROOT, "web", "public", "dati", "cornice.json"), "utf8"));
const { data: rgbaCornice, info: infoCornice } = await sharp(path.join(ROOT, "web", "public", "cornice.webp")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const alfa = (x, y) => {
  const ix = Math.floor((x - cornice.x) / 8); const iy = Math.floor((y - cornice.y) / 8);
  if (ix < 0 || iy < 0 || ix >= infoCornice.width || iy >= infoCornice.height) return 255;
  return rgbaCornice[(iy * infoCornice.width + ix) * 4 + 3];
};
function copertura(poly) {
  const c = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
  const campioni = [c, ...poly.map((p) => [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2])];
  return campioni.reduce((a, p) => a + alfa(p[0], p[1]), 0) / campioni.length / 255;
}

// --- Sagome degli edifici: impronta a terra più tetto (altezza dalla scena) ---
const edifici = scena.edifici.map((e) => {
  const anello = e.anello;
  const suolo = e.suoloM ?? quota(anello[0][1], anello[0][0]);
  const h = Math.max(e.altezzaVisibileM ?? 0, e.altezzaM ?? 0, ...(e.parti ?? []).map((x) => x.altezzaM ?? 0));
  const terra = anello.map(([lon, lat]) => proietta(lon, lat, suolo));
  const tetto = anello.map(([lon, lat]) => proietta(lon, lat, suolo + h));
  return { id: e.id, nome: e.nome, anello, h, suolo, poly: involucro([...terra, ...tetto]).map(arr), terra: terra.map(arr) };
});
const perId = new Map(edifici.map((e) => [e.id, e]));
function edificioA(lat, lon, id) {
  if (id && perId.has(id)) return perId.get(id);
  const dentro = edifici.filter((e) => nelPoligono([lon, lat], e.anello)).sort((a, b) => areaPoli(a.terra) - areaPoli(b.terra));
  if (dentro[0]) return dentro[0];
  // Punto OSM fuori dall'impronta: vale l'edificio più vicino solo se è entro 6 m.
  const [pe, pn] = quadro.piano(lon, lat);
  let migliore = null; let dMin = 6;
  for (const e of edifici) {
    const q = e.anello.map(([x, y]) => quadro.piano(x, y));
    for (let i = 0; i < q.length - 1; i++) {
      const [ax, ay] = q[i]; const [bx, by] = q[i + 1];
      const dx = bx - ax; const dy = by - ay; const l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((pe - ax) * dx + (pn - ay) * dy) / l)) : 0;
      const d = Math.hypot(ax + t * dx - pe, ay + t * dy - pn);
      if (d < dMin) { dMin = d; migliore = e; }
    }
  }
  return migliore;
}
const cerchio = (lon, lat, metri) => {
  const [e, n] = quadro.piano(lon, lat);
  const q = quota(lat, lon);
  return Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return arr(quadro.pixel(e + Math.cos(a) * metri, n + Math.sin(a) * metri, quadro.suOrtometrico(e, n, q)));
  });
};

// --- Wikidata (con descrizioni), Commons, ICCD, geologia ---
const qLuoghi = Object.fromEntries((tagLuoghi.elements ?? []).filter((e) => e.tags?.wikidata).map((e) => [e.type + "/" + e.id, e.tags.wikidata]));
const wd = await cache("wikidata-desc.json", async () => {
  const q = [...new Set(Object.values(qLuoghi))];
  const out = {};
  for (let i = 0; i < q.length; i += 40) {
    const j = await getJson("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|descriptions|sitelinks&languages=it&sitefilter=itwiki&ids=" + q.slice(i, i + 40).join("|"));
    Object.assign(out, j.entities);
  }
  return out;
});
const commons = leggi("commons.json");
const unita = leggi("ispra-unita.json");
const legende = {};
for (const f of unita.features) legende[f.attributes.chiave_ulf] ??= { nome: f.attributes.nome_ulf, eta: f.attributes.eta_geol, legenda: f.attributes.LEGENDA };
function unitaIn(lat, lon) {
  for (const f of unita.features) {
    let dentro = false;
    for (const r of f.geometry.rings) if (nelPoligono([lon, lat], r)) dentro = !dentro;
    if (dentro) return legende[f.attributes.chiave_ulf];
  }
  return null;
}
const FONTE_ISPRA = { t: "ISPRA, Carta geologica d'Italia 1:100.000 (CC BY 4.0)", u: "https://sinacloud.isprambiente.it/portal/apps/sites/#/geologia" };
const geoBlocco = (lat, lon) => {
  const u = unitaIn(lat, lon);
  if (!u) return null;
  return { titolo: "Roccia sotto il luogo", righe: [["Unità", u.nome], ["Età", u.eta], ["Descrizione", u.legenda]].filter((r) => r[1]), fonte: FONTE_ISPRA };
};

const tsOsm = osm.osm3s?.timestamp_osm_base ?? "";
const OGGI = new Date().toISOString().slice(0, 10);
const FONTE_OSM = { t: "© contributori OpenStreetMap (ODbL), snapshot " + tsOsm.slice(0, 10), u: "https://www.openstreetmap.org/copyright" };
const titolo = (s) => String(s).toLowerCase().replace(/(^|[\s'"(.-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

const hotspot = [];
const schede = {};
const scartati = [];
function aggiungi(h, scheda) {
  const poly = h.poly ?? h.linea;
  const nuvole = poly ? copertura(poly) : 1;
  console.log("   copertura nuvole", h.id.padEnd(26), nuvole.toFixed(2));
  if (poly && inArea(poly) && nuvole > 0.6) { scartati.push(h.id + " (" + h.nome + "): sotto le nuvole della cornice (" + nuvole.toFixed(2) + ")"); if (h.categoria !== "Servizi") schede[h.id] = scheda; return false; }
  if (!poly || !inArea(poly)) { scartati.push(h.id + " (" + h.nome + "): fuori dall'area dipinta, resta solo la scheda"); if (h.categoria !== "Servizi") schede[h.id] = scheda; return false; }
  hotspot.push(h);
  schede[h.id] = scheda;
  return true;
}

// --- 1. I luoghi del giro ---
const fonteWd = (q) => ({ t: "Wikidata " + q + " (CC0)", u: "https://www.wikidata.org/wiki/" + q });
for (const l of LUOGHI) {
  const q = qLuoghi[l.osm] ?? null;
  const c = commons[l.id];
  const blocchi = [];
  const fonti = [FONTE_OSM];
  if (q) fonti.push(fonteWd(q));
  const descr = q ? wd[q]?.descriptions?.it?.value ?? null : null;
  const foto = (c?.file ?? []).slice(0, 4).map(({ thumb, pagina, autore, licenza, licenzaUrl }) => ({ thumb, pagina, autore, licenza, licenzaUrl }));
  if (c?.categoria) fonti.push({ t: "Wikimedia Commons, categoria " + c.categoria, u: "https://commons.wikimedia.org/wiki/Category:" + encodeURIComponent(c.categoria.replace(/ /g, "_")) });
  const iccd = ICCD[l.id];
  if (iccd) blocchi.push({ titolo: "Catalogo generale dei beni culturali", righe: [["Scheda sito ICCD", iccd.titolo]], link: { t: "Apri la scheda nel catalogo", u: iccd.uri } });
  const g = geoBlocco(l.lat, l.lon);
  if (g) blocchi.push(g);
  if (l.id === "municipio") blocchi.push({ id: "oggi-allerta" }, { id: "terremoti" });
  if (l.id === "rocca-abbaziale") blocchi.push({ titolo: "All'interno", voci: [{ testo: "Museo della Carta e della Stampa (scheda nell'elenco dei luoghi)" }] });
  if (l.id === "lungo-aniene") blocchi.push({ titolo: "Webcam sull'Aniene a Subiaco", webcam: WEBCAM.filter((w) => w.zona === "subiaco") });
  const scheda = { luogo: l.id, descrizione: descr, foto, blocchi, fonti };
  // Geometria
  let h = null;
  const e = edificioA(l.lat, l.lon, l.osm);
  if (l.id === "museo-carta") { schede[l.id] = scheda; continue; }
  const forma = forme.elements?.find((x) => x.type + "/" + x.id === l.osm);
  if (l.osm === "way/232122864" && forma) {
    const linea = forma.geometry.map((p) => arr(proietta(p.lon, p.lat)));
    h = { id: l.id, nome: l.nome, categoria: l.categoria, linea, w: 70 };
  } else if (l.id === "lungo-aniene") {
    // Parco esteso: solo dalla scheda dell'elenco, niente area sensibile (coprirebbe mezza mappa).
    continue2(l, scheda);
    continue;
  } else if (e) {
    h = { id: l.id, nome: l.nome, categoria: l.categoria, poly: e.poly };
  } else if (forma?.geometry && forma.type === "way") {
    const terra = forma.geometry.map((p) => arr(proietta(p.lon, p.lat)));
    h = { id: l.id, nome: l.nome, categoria: l.categoria, poly: involucro(terra) };
  } else {
    h = { id: l.id, nome: l.nome, categoria: l.categoria, poly: cerchio(l.lon, l.lat, 9) };
  }
  aggiungi(h, scheda);
}
function continue2(l, scheda) { schede[l.id] = scheda; }

// --- 2. Servizi essenziali ---
const TIPI = {
  hospital: "Ospedale", pharmacy: "Farmacia", post_office: "Ufficio postale", school: "Scuola", bank: "Banca", fuel: "Distributore di carburante",
  bus_station: "Capolinea autobus", bus_stop: "Fermata autobus", townhall: "Municipio", fire_station: "Vigili del fuoco", police: "Forze dell'ordine",
};
const NUMERO_UNICO = ["Numero unico di emergenza", "112"];
const salute = uff.farmacie.righe;
const mim = uff.scuole.righe;
const carb = uff.carburanti.righe;
const FONTE_SALUTE = { t: "Ministero della Salute, elenco farmacie (IODL 2.0)", u: "https://www.dati.salute.gov.it/" };
const FONTE_MIM = { t: "MIM, anagrafe scuole statali (IODL 2.0)", u: "https://dati.istruzione.it/opendata/opendata/" };
const FONTE_MIMIT = { t: "MIMIT, anagrafica impianti carburanti (IODL 2.0)", u: "https://www.mimit.gov.it/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti" };
const idLuoghi = new Set(LUOGHI.map((l) => l.osm));
for (const el of servizi.elements) {
  const t = el.tags ?? {};
  const chiave = t.amenity ?? t.highway ?? (t.emergency === "ambulance_station" ? "ambulance_station" : null);
  const tipo = TIPI[chiave];
  const c = el.center ?? el;
  if (!tipo || chiave === "townhall") continue;
  const idOsm = el.type + "/" + el.id;
  if (idLuoghi.has(idOsm)) continue;
  if (c.lat < BBOX[0] || c.lat > BBOX[2] || c.lon < BBOX[1] || c.lon > BBOX[3]) continue;
  // Edificio: stesso id, oppure quello che contiene il punto
  let e = edificioA(c.lat, c.lon, idOsm);
  if (!e && chiave === "hospital") e = edifici.find((x) => /Ospedale/i.test(x.nome ?? "")) ?? null;
  const nome = t.name ?? null;
  const id = "srv-" + el.type[0] + el.id;
  const indirizzo = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const righe = [
    ["Tipo", tipo],
    nome ? ["Nome", nome] : null,
    t.operator ? ["Gestore", t.operator] : null,
    indirizzo && t["addr:street"] ? ["Indirizzo", indirizzo] : null,
    t.phone || t["contact:phone"] ? ["Telefono", t.phone ?? t["contact:phone"]] : null,
    t.website || t["contact:website"] ? ["Sito", t.website ?? t["contact:website"]] : null,
    t.opening_hours ? ["Orari (OSM)", t.opening_hours] : null,
  ].filter(Boolean);
  const blocchi = [];
  const fonti = [FONTE_OSM];
  if (chiave === "hospital") righe.push(NUMERO_UNICO);
  if (chiave === "pharmacy") {
    blocchi.push({
      titolo: "Farmacie di Subiaco (elenco ufficiale)",
      testo: "Il punto sulla mappa viene da OpenStreetMap, senza nome. L'elenco ministeriale ha coordinate generiche e non permette di dire con certezza quale sia: ecco le farmacie ufficiali del comune.",
      voci: salute.map((r) => ({ testo: titolo(r.descrizione_farmacia) + " · " + r.indirizzo })),
      fonte: FONTE_SALUTE,
    });
    fonti.push(FONTE_SALUTE);
  }
  if (chiave === "school") {
    const via = (t["addr:street"] ?? "").toUpperCase();
    const sedi = mim.filter((r) => via && String(r.INDIRIZZOSCUOLA).toUpperCase().includes(via.replace(/^VIA /, "")));
    if (sedi.length) {
      blocchi.push({ titolo: "Scuole statali a questo indirizzo (MIM)", voci: sedi.map((r) => ({ testo: titolo(r.DENOMINAZIONESCUOLA) + " · " + titolo(r.DESCRIZIONETIPOLOGIAGRADOISTRUZIONESCUOLA) })), fonte: FONTE_MIM });
      fonti.push(FONTE_MIM);
    }
  }
  if (chiave === "fuel") {
    blocchi.push({
      titolo: "Impianti di carburante di Subiaco (elenco ufficiale)",
      testo: "Elenco ministeriale degli impianti attivi nel comune; il punto sulla mappa è quello OpenStreetMap.",
      voci: carb.map((r) => ({ testo: titolo(r.Gestore) + " (" + r.Bandiera + ") · " + titolo(r.Indirizzo) })),
      fonte: FONTE_MIMIT,
    });
    fonti.push(FONTE_MIMIT);
  }
  const h = e && e.id
    ? { id, nome: nome ?? tipo, categoria: "Servizi", sotto: tipo, poly: e.poly, icona: iconaDaTag(t) }
    : { id, nome: nome ?? tipo, categoria: "Servizi", sotto: tipo, poly: cerchio(c.lon, c.lat, chiave === "bus_stop" ? 4 : 7), icona: iconaDaTag(t) };
  if (chiave === "bus_stop" && !nome) h.nome = "Fermata autobus";
  aggiungi(h, { osm: idOsm, descrizione: null, righe, foto: [], blocchi, fonti });
}

// --- 3. Terremoti storici a Subiaco (INGV DBMI15) ---
const dbmi = leggi("dbmi-subiaco.json");
const terremoti = {
  titolo: "Terremoti storici risentiti a Subiaco (intensità MCS ≥ 5)",
  voci: dbmi.filter((r) => r.MDPplaceName === "Subiaco" && Number(r.MDPintNum) >= 5).map((r) => ({
    anno: Number(r.Year),
    testo: [r.Da, r.Mo, r.Year].filter((x) => x && x !== "None").map((x, i) => (i < 2 ? String(x).padStart(2, "0") : x)).join("/") + " · " + r.Ax + " · intensità " + r.MDPint,
  })).sort((a, b) => a.anno - b.anno).map((v) => ({ testo: v.testo })),
  fonte: { t: "INGV, Database Macrosismico Italiano DBMI15 v4.0 (CC BY 4.0)", u: "https://doi.org/10.13127/DBMI/DBMI15.4" },
  testo: "HD = danni gravi senza grado numerico.",
};

// --- 4. Monte Livata e Monna dell'Orso (fuori dall'area dipinta) ---
const peso = (g) => { let s = 0; for (let i = 1; i < g.length; i++) { const a = g[i - 1]; const b = g[i]; const dx = (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180); const dy = (b.lat - a.lat) * 110574; s += Math.hypot(dx, dy); } return s; };
const pisteOsm = osm.elements.filter((e) => e.type === "way" && e.tags?.["piste:type"] === "downhill");
const lunghezze = {};
for (const w of pisteOsm) { const k = w.tags.name; lunghezze[k] = (lunghezze[k] ?? 0) + peso(w.geometry); }
const discrepanze = [];
const mapDiff = { novice: "verde (principianti)", easy: "blu (facile)", intermediate: "rosso (media)", advanced: "nero (esperti)" };
const ufficialeDiff = { facile: "easy", media: "intermediate", esperti: "advanced" };
for (const p of PISTE_UFFICIALI) {
  for (const w of pisteOsm.filter((x) => x.tags.name === "Pista " + p.nome || x.tags.name === "Pista " + p.nome.replace(/^del |^dell'|^delle /, ""))) {
    if (w.tags["piste:difficulty"] !== ufficialeDiff[p.difficolta]) discrepanze.push("way/" + w.id + " «" + w.tags.name + "»: OSM " + mapDiff[w.tags["piste:difficulty"]] + ", planimetria ufficiale " + p.difficolta);
  }
}
const cimeOsm = nodi.elements.filter((n) => n.tags?.natural === "peak" && n.tags.name && n.tags.ele);
const vicine = cimeOsm.filter((n) => Math.hypot((n.lat - 41.93978) * 111, (n.lon - 13.14658) * 82) <= 9 && Number(n.tags.ele) >= 1500)
  .sort((a, b) => Number(b.tags.ele) - Number(a.tags.ele))
  .map((n) => ({ testo: n.tags.name + " · " + Number(n.tags.ele).toLocaleString("it-IT") + " m (OSM)" + (Math.abs(Math.round(quota(n.lat, n.lon)) - Number(n.tags.ele)) > 30 ? " · DEM " + Math.round(quota(n.lat, n.lon)) + " m" : "") }));
const geoLivata = geoBlocco(41.94735, 13.1875);
const livata = {
  id: "monte-livata", nome: "Monte Livata e Monna dell'Orso", categoria: "Natura", sezione: "natura", sottotitolo: "Comprensorio sciistico · fuori dall'area dipinta",
  racconto: LIVATA_TESTO,
  osm: "node/8220499068",
  blocchi: [
    { titolo: "Seggiovia Monna dell'Orso", righe: IMPIANTO.righe, nota: IMPIANTO.nota, fonti: IMPIANTO.fonti },
    {
      titolo: "Piste (planimetria ufficiale)",
      testo: "Colori come nella planimetria generale di livata.it: blu facile, rosso media, nero per esperti.",
      piste: PISTE_UFFICIALI.map((p) => ({ n: p.n, nome: "Pista " + p.nome + (p.nota ? " (" + p.nota + ")" : ""), difficolta: p.difficolta, colore: p.colore, metri: Math.round((lunghezze["Pista " + p.nome] ?? lunghezze["Pista " + p.nome.replace(/^del |^dell'|^delle /, "")] ?? 0) / 10) * 10 || null })),
      fonte: { t: "livata.it, planimetria generale Monna dell'Orso", u: "https://livata.it/skimap.jpg" },
    },
    { titolo: "Punti di servizio alla base (planimetria)", voci: IMPIANTO.servizi.map((s) => ({ testo: s })), fonte: { t: "livata.it, planimetria generale", u: "https://livata.it/skimap.jpg" } },
    { titolo: "Cime vicine", testo: "Quote OSM; DEM Copernicus indicato dove differisce di oltre 30 m.", voci: vicine, fonte: FONTE_OSM },
    { titolo: "Webcam", webcam: WEBCAM.filter((w) => w.zona === "livata") },
    { id: "oggi-livata" },
    ...(geoLivata ? [geoLivata] : []),
  ],
  fonti: [
    { t: "livata.it (zone e quote)", u: "https://livata.it/dove/" },
    { t: "C.E.S.A. S.r.l., impianto di risalita", u: "https://www.cesasrl.org/index.php/impianto-di-risalita/" },
    { t: "Wikipedia, Monte Livata", u: "https://it.wikipedia.org/wiki/Monte_Livata" },
    FONTE_OSM,
  ],
};

// --- 5. Servizi essenziali del comune (scheda dell'elenco: l'ospedale è sotto le nuvole della cornice) ---
const puntoOsm = (chiave) => servizi.elements.filter((e) => (e.tags?.amenity ?? e.tags?.emergency) === chiave);
const ospedale = puntoOsm("hospital")[0];
const pompieri = puntoOsm("fire_station")[0];
const indirizzoDi = (e) => [e?.tags?.["addr:street"], e?.tags?.["addr:housenumber"]].filter(Boolean).join(" ");
const serviziComune = {
  id: "servizi-subiaco", nome: "Servizi essenziali di Subiaco", categoria: "Servizi", sezione: "servizi", sottotitolo: "Emergenze, sanità, scuole · dati ufficiali e OSM",
  racconto: "Un riepilogo da fonti aperte. Dove OpenStreetMap non ha il dato lo diciamo, invece di indovinarlo.",
  blocchi: [
    { titolo: "Emergenze", righe: [
      ["Numero unico di emergenza", "112"],
      ospedale ? ["Ospedale", (ospedale.tags.name ?? "Ospedale") + " (OSM)"] : null,
      pompieri ? ["Vigili del fuoco", (pompieri.tags.name ?? "Distaccamento") + (indirizzoDi(pompieri) ? ", " + indirizzoDi(pompieri) : "") + " (OSM)"] : null,
      ["Carabinieri, polizia, guardia medica", "non risultano in OpenStreetMap nel comune: da verificare su fonti ufficiali"],
    ].filter(Boolean), fonte: FONTE_OSM },
    { titolo: "Farmacie (elenco ufficiale)", voci: salute.map((r) => ({ testo: titolo(r.descrizione_farmacia) + " · " + r.indirizzo })), fonte: FONTE_SALUTE },
    { titolo: "Scuole statali (elenco ufficiale)", voci: mim.map((r) => ({ testo: titolo(r.DENOMINAZIONESCUOLA) + " · " + titolo(r.DESCRIZIONETIPOLOGIAGRADOISTRUZIONESCUOLA) + " · " + titolo(r.INDIRIZZOSCUOLA) })), fonte: FONTE_MIM },
    { titolo: "Impianti di carburante (elenco ufficiale)", voci: carb.map((r) => ({ testo: titolo(r.Gestore) + " (" + r.Bandiera + ") · " + titolo(r.Indirizzo) })), fonte: FONTE_MIMIT },
  ],
  fonti: [FONTE_OSM, FONTE_SALUTE, FONTE_MIM, FONTE_MIMIT],
};

// --- 6. Nuovi dati aperti: sentieri e Parco, natura, servizi pratici, esercizi, Comune ---
// Ogni blocco compare solo se il suo snapshot esiste (scripts/dati-territorio.mjs); mai dati inventati.
const leggiSe = (nome) => (existsSync(path.join(DIR, nome)) ? leggi(nome) : null);
const urlOsm = (tipo, id) => "https://www.openstreetmap.org/" + tipo + "/" + id;
const numero = (n) => Number(n).toLocaleString("it-IT");
const dataIt = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");
const extraNuovi = [];
// Snapshot OSM dei nuovi punti (natura, servizi pratici, esercizi): data dal file stesso.
const tsNuovi = leggiSe("osm-esercizi.json")?.osm3s?.timestamp_osm_base ?? leggiSe("osm-natura.json")?.osm3s?.timestamp_osm_base ?? null;
const FONTE_OSM_N = tsNuovi ? { t: "© contributori OpenStreetMap (ODbL), snapshot " + dataIt(tsNuovi), u: "https://www.openstreetmap.org/copyright" } : FONTE_OSM;
const dentroVisibile = (p) => nelPoligono(p, area) && alfa(p[0], p[1]) < 160;
const visibile = (poly) => inArea(poly) && copertura(poly) <= 0.6;
const cerchioH = (lon, lat, metri, h) => {
  const [e, n] = quadro.piano(lon, lat);
  return Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    return arr(quadro.pixel(e + Math.cos(a) * metri, n + Math.sin(a) * metri, quadro.suOrtometrico(e, n, h)));
  });
};
/** Area sensibile di un punto OSM: cerchietto sul tetto dell'edificio che lo contiene, altrimenti a terra. */
function areaPunto(lat, lon, idOsm, metri = 5) {
  const e = edificioA(lat, lon, idOsm);
  const q = quota(lat, lon);
  const h = e ? (e.suolo ?? q) + e.h : q;
  return { poly: cerchioH(lon, lat, metri, h), ic: arr(proietta(lon, lat, h)) };
}
const centroLinee = (linee) => { const t = linee.flat(); return [Math.round(t.reduce((s, p) => s + p[0], 0) / t.length), Math.round(t.reduce((s, p) => s + p[1], 0) / t.length)]; };
const quotaTesto = (t, lat, lon) => (t.ele ? numero(Number(t.ele)) + " m (OSM)" : Number.isFinite(quota(lat, lon)) ? "circa " + numero(Math.round(quota(lat, lon))) + " m (DEM Copernicus)" : null);

// 6a. Sentieri e cammini (relazioni OSM route=hiking/foot/mtb) e Parco dei Monti Simbruini
const DIR_REL = path.join(DIR, "osm-rel");
const geometriaRel = (id) => {
  const file = path.join(DIR_REL, id + ".json");
  if (!existsSync(file)) return null;
  const full = JSON.parse(readFileSync(file, "utf8"));
  const nodiR = new Map(full.elements.filter((x) => x.type === "node").map((x) => [x.id, [x.lon, x.lat]]));
  const vie = new Map(full.elements.filter((x) => x.type === "way").map((x) => [x.id, x]));
  const rel = full.elements.find((x) => x.type === "relation" && x.id === id);
  if (!rel) return null;
  return { rel, linee: rel.members.filter((m) => m.type === "way" && vie.has(m.ref)).map((m) => vie.get(m.ref).nodes.map((n) => nodiR.get(n)).filter(Boolean)) };
};
const trattiVisibili = (linee) => {
  const out = [];
  for (const l of linee) for (const tr of trattiDentro(l.map(([lon, lat]) => proietta(lon, lat)), dentroVisibile)) out.push(semplifica(tr, 5).map(arr));
  return out.filter((t) => t.length >= 2);
};
const lunghezzaPx = (linee) => linee.reduce((s, l) => s + l.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
const RETE = { iwn: "internazionale", nwn: "nazionale", rwn: "regionale", lwn: "locale" };
const GESTORE_ENTE = /parco|cai|ente|associa|regione|comune|club|federa|sez\.|pnr|european|ramblers/i;
const FONTE_OSM_ROTTE = { t: "© contributori OpenStreetMap (ODbL), relazioni dei percorsi, snapshot " + dataIt(new Date().toISOString()), u: "https://www.openstreetmap.org/copyright" };
const elencoSentieri = leggiSe("osm-sentieri.json");
let nSentieri = 0; let nSentieriMappa = 0;
if (elencoSentieri) {
  FONTE_OSM_ROTTE.t = "© contributori OpenStreetMap (ODbL), relazioni dei percorsi, snapshot " + dataIt(elencoSentieri.osm3s?.timestamp_osm_base ?? OGGI);
  const rel = elencoSentieri.elements.filter((x) => x.type === "relation").sort((a, b) => a.id - b.id);
  const base = (t) => t.name ?? (t.ref ? (t.route === "mtb" ? "Percorso MTB " : "Sentiero ") + t.ref : "Percorso senza nome");
  const quanti = {}; for (const r of rel) quanti[base(r.tags)] = (quanti[base(r.tags)] ?? 0) + 1;
  const visti = {};
  for (const r of rel) {
    const t = r.tags;
    const g = geometriaRel(r.id);
    if (!g) { scartati.push("relation/" + r.id + ": geometria non scaricata"); continue; }
    let nome = base(t);
    if (quanti[nome] > 1) { visti[nome] = (visti[nome] ?? 0) + 1; nome += " · tratto " + visti[nome]; }
    const metri = g.linee.reduce((s, l) => s + lunghezzaM(l), 0);
    const km = metri >= 1000 ? (metri / 1000).toFixed(1).replace(".", ",") + " km" : Math.round(metri / 10) * 10 + " m";
    const tipo = t.route === "mtb" ? "Percorso in mountain bike" : "Sentiero escursionistico";
    const righe = [
      ["Tipo", tipo],
      t.ref ? ["Numero o sigla", t.ref] : null,
      t["osmc:symbol"] ? ["Segnavia", descriviSegnavia(t["osmc:symbol"])] : null,
      t.from ? ["Da", t.from] : null,
      t.to ? ["A", t.to] : null,
      t.cai_scale ? ["Difficoltà CAI", SCALA_CAI[t.cai_scale] ?? t.cai_scale] : null,
      ["Lunghezza", "circa " + km + " (calcolata dalla geometria OSM)"],
      t.distance ? ["Lunghezza dichiarata", String(t.distance).replace(".", ",") + (/[a-z]/i.test(t.distance) ? "" : " km") + " (tag OSM)"] : null,
      t.ascent ? ["Dislivello in salita", t.ascent + " m (tag OSM)"] : null,
      t.descent ? ["Dislivello in discesa", t.descent + " m (tag OSM)"] : null,
      t["duration:forward"] || t.duration ? ["Durata indicata", (t["duration:forward"] ?? t.duration) + " h (tag OSM)"] : null,
      t.network && RETE[t.network] ? ["Rete", RETE[t.network]] : null,
      t.operator && GESTORE_ENTE.test(t.operator) ? ["Gestore", t.operator] : null,
    ].filter(Boolean);
    const blocchi = [];
    if (t.description) blocchi.push({ titolo: "Descrizione (OpenStreetMap)", testo: t.description });
    blocchi.push({ titolo: "Prima di partire", testo: "Tracciato e segnavia vengono da OpenStreetMap: controlla sempre meteo, stato dei sentieri e avvisi del Parco o del CAI.", link: { t: "Apri il percorso su OpenStreetMap", u: urlOsm("relation", r.id) } });
    const fonti = [FONTE_OSM_ROTTE];
    if (t.website && /^https?:\/\//.test(t.website)) fonti.push({ t: "Sito del percorso", u: t.website });
    const id = "sentiero-" + r.id;
    schede[id] = { osm: "relation/" + r.id, descrizione: null, righe, foto: [], blocchi, fonti };
    const tratti = trattiVisibili(g.linee);
    const sullaMappa = tratti.length && lunghezzaPx(tratti) > 80;
    if (sullaMappa) { hotspot.push({ id, nome, categoria: "Sentieri", sotto: tipo + (t.ref ? " " + t.ref : ""), linee: tratti, w: 34, sentiero: true }); nSentieriMappa++; }
    extraNuovi.push({ id, nome, categoria: "Sentieri", sezione: "sentieri", sottotitolo: [t.route === "mtb" ? "MTB" : "Sentiero", t.ref, km, sullaMappa ? "sulla mappa" : null].filter(Boolean).join(" · "), scheda: true, centro: sullaMappa ? centroLinee(tratti) : null, osm: "relation/" + r.id });
    nSentieri++;
  }
}
let parcoSullaMappa = false;
const gParco = geometriaRel(17278735);
if (gParco) {
  const t = gParco.rel.tags;
  const tratti = trattiVisibili(gParco.linee);
  parcoSullaMappa = tratti.length > 0 && lunghezzaPx(tratti) > 80;
  const scheda = {
    osm: "relation/17278735", descrizione: null, foto: [],
    righe: [
      ["Nome", t.name],
      t["ref:EUAP"] ? ["Codice EUAP", t["ref:EUAP"]] : null,
      t.start_date ? ["Istituito", dataIt(t.start_date)] : null,
      t.related_law ? ["Leggi", t.related_law] : null,
      t.website ? ["Sito", t.website] : null,
    ].filter(Boolean),
    blocchi: [{ titolo: "Il confine sulla mappa", testo: "Il bordo tratteggiato è il perimetro del Parco in OpenStreetMap" + (parcoSullaMappa ? "" : " e non attraversa l'area dipinta") + ". Il perimetro ufficiale (EUAP0186) è pubblicato dalla Regione Lazio: comprende Sacro Speco, Monte Livata e Campo dell'Osso.", link: { t: "Apri il Parco su OpenStreetMap", u: urlOsm("relation", 17278735) } }],
    fonti: [FONTE_OSM, t.wikidata ? fonteWd(t.wikidata) : null, t.website ? { t: "Sito del Parco", u: t.website } : null].filter(Boolean),
  };
  schede["parco-simbruini"] = scheda;
  if (parcoSullaMappa) hotspot.push({ id: "parco-simbruini", nome: t.name, categoria: "Natura", sotto: "Confine del Parco (OSM)", linee: tratti, w: 34, sentiero: true, parco: true });
  extraNuovi.push({ id: "parco-simbruini", nome: "Parco naturale regionale dei Monti Simbruini", categoria: "Natura", sezione: "natura", sottotitolo: "Area protetta · " + (t["ref:EUAP"] ?? "") + (parcoSullaMappa ? " · confine sulla mappa" : ""), scheda: true, centro: parcoSullaMappa ? centroLinee(tratti) : null, osm: "relation/17278735" });
}

// 6b. Natura: acqua, belvedere, grotte, rifugi, cime (OSM) e specie osservate (iNaturalist)
const nat = leggiSe("osm-natura.json");
const tipoNatura = (t) => (t.natural === "spring" ? "Sorgente" : t.amenity === "drinking_water" ? "Fontanella" : t.amenity === "fountain" ? "Fontana"
  : t.man_made === "water_tap" ? "Rubinetto pubblico" : t.tourism === "viewpoint" ? "Belvedere" : t.natural === "cave_entrance" ? "Grotta"
  : t.tourism === "alpine_hut" ? "Rifugio" : t.tourism === "wilderness_hut" ? "Bivacco" : t.amenity === "shelter" ? "Riparo"
  : t.natural === "peak" ? "Cima" : t.natural === "saddle" ? "Valico" : null);
const ICONA_NATURA = { Sorgente: "fonte", Fontanella: "fonte", Fontana: "fonte", "Rubinetto pubblico": "fonte", Belvedere: "belvedere", Grotta: "grotta", Rifugio: "rifugio", Bivacco: "rifugio", Riparo: "rifugio", Cima: "cima", Valico: "cima" };
const NOTA_ACQUA = "Il punto viene da OpenStreetMap: la potabilità non è verificata, segui i cartelli sul posto.";
const acqua = []; const panorami = []; const cime = [];
let nNaturaMappa = 0;
if (nat) {
  for (const x of nat.elements) {
    const t = x.tags ?? {}; const c = x.center ?? x;
    const tipo = tipoNatura(t);
    if (!tipo || c.lat == null) continue;
    const id = "osm-" + x.type[0] + x.id;
    const nome = t.name ?? tipo;
    const qt = quotaTesto(t, c.lat, c.lon);
    if (tipo === "Cima") { if (t.ele) cime.push({ ele: Number(t.ele), testo: nome + " · " + numero(Number(t.ele)) + " m (OSM)" + (Math.abs(Math.round(quota(c.lat, c.lon)) - Number(t.ele)) > 30 && Number.isFinite(quota(c.lat, c.lon)) ? " · DEM " + numero(Math.round(quota(c.lat, c.lon))) + " m" : ""), u: urlOsm(x.type, x.id) }); continue; }
    const acquatico = ICONA_NATURA[tipo] === "fonte";
    const righe = [["Tipo", tipo], t.name ? ["Nome", t.name] : null, qt ? ["Quota", qt] : null, t.description ? ["Descrizione (OSM)", t.description] : null, t.operator ? ["Gestore", t.operator] : null].filter(Boolean);
    const scheda = { osm: x.type + "/" + x.id, descrizione: null, righe, foto: [], blocchi: acquatico ? [{ testo: NOTA_ACQUA }] : [], fonti: [FONTE_OSM_N] };
    const ap = areaPunto(c.lat, c.lon, x.type + "/" + x.id, 5);
    const sulla = visibile(ap.poly);
    if (sulla) { hotspot.push({ id, nome, categoria: "Natura", sotto: tipo, poly: ap.poly, ic: ap.ic, icona: ICONA_NATURA[tipo] }); schede[id] = scheda; nNaturaMappa++; }
    const voce = { testo: nome + (t.name ? " · " + tipo.toLowerCase() : "") + (qt ? " · " + qt : "") + (sulla ? " · sulla mappa" : ""), u: urlOsm(x.type, x.id) };
    (acquatico ? acqua : panorami).push(voce);
  }
  cime.sort((a, b) => b.ele - a.ele);
  if (cime.length) extraNuovi.push({ id: "natura-cime", nome: "Cime principali", categoria: "Natura", sezione: "natura", sottotitolo: cime.length + " cime con quota in OpenStreetMap",
    racconto: "Le cime con nome e quota in OpenStreetMap tra Subiaco, Monte Livata e Campo dell'Osso. Dove il modello del terreno Copernicus differisce di oltre 30 m lo indichiamo.",
    blocchi: [{ titolo: "Dalla più alta", voci: cime.map(({ testo, u }) => ({ testo, u })), fonte: FONTE_OSM_N }], fonti: [FONTE_OSM, { t: "Copernicus DEM GLO-30", u: "https://doi.org/10.5270/ESA-c5d3d65" }] });
  if (acqua.length) extraNuovi.push({ id: "natura-acqua", nome: "Sorgenti e fontane", categoria: "Natura", sezione: "natura", sottotitolo: acqua.length + " punti d'acqua in OpenStreetMap",
    racconto: "Sorgenti, fontane e fontanelle mappate in OpenStreetMap tra Subiaco e Monte Livata.", blocchi: [{ testo: NOTA_ACQUA, voci: acqua, fonte: FONTE_OSM_N }], fonti: [FONTE_OSM_N] });
  if (panorami.length) extraNuovi.push({ id: "natura-panorami", nome: "Belvedere, grotte e rifugi", categoria: "Natura", sezione: "natura", sottotitolo: panorami.length + " luoghi in OpenStreetMap",
    racconto: "Punti panoramici, grotte, rifugi e ripari mappati in OpenStreetMap.", blocchi: [{ voci: panorami, fonte: FONTE_OSM_N }], fonti: [FONTE_OSM_N] });
}
const specie = leggiSe("inat-specie.json");
const osserv = leggiSe("inat-osservazioni.json");
let nSpecie = 0; let nFotoInat = 0;
if (specie?.results?.length) {
  const URL_INAT = "https://www.inaturalist.org/observations?lat=41.92609&lng=13.09482&radius=8&quality_grade=research&view=species";
  const FONTE_INAT = { t: "iNaturalist, osservazioni di qualità «ricerca» entro 8 km, scaricate il " + dataIt(specie.scaricato), u: URL_INAT };
  const GRUPPI = { Plantae: "Piante", Amphibia: "Anfibi", Reptilia: "Rettili", Mammalia: "Mammiferi", Aves: "Uccelli", Insecta: "Insetti", Fungi: "Funghi", Arachnida: "Ragni e affini", Mollusca: "Molluschi", Actinopterygii: "Pesci" };
  const perGruppo = {};
  for (const r of specie.results) { const g = GRUPPI[r.taxon.iconic_taxon_name]; if (!g) continue; (perGruppo[g] ??= []).push(r); }
  const blocchi = Object.entries(perGruppo).sort((a, b) => b[1].length - a[1].length).map(([g, l]) => ({
    titolo: g, voci: l.slice(0, 8).map((r) => ({ testo: (r.taxon.preferred_common_name ? r.taxon.preferred_common_name.replace(/^./, (c) => c.toUpperCase()) + " (" + r.taxon.name + ")" : r.taxon.name) + " · " + r.count + " osservazion" + (r.count === 1 ? "e" : "i"), u: "https://www.inaturalist.org/taxa/" + r.taxon.id })),
  }));
  const foto = []; const taxaVisti = new Set();
  for (const o of osserv?.risultati ?? []) {
    const f = o.foto.find((x) => LICENZE_FOTO[x.licenza]);
    if (!f || !o.taxon || taxaVisti.has(o.taxon.id)) continue;
    taxaVisti.add(o.taxon.id);
    foto.push({ thumb: f.url.replace("/square.", "/small."), pagina: o.uri, titolo: (o.taxon.comune ?? o.taxon.nome).replace(/^./, (c) => c.toUpperCase()), autore: o.nomeUtente || o.utente, licenza: LICENZE_FOTO[f.licenza], licenzaUrl: URL_LICENZA[f.licenza] });
    if (foto.length >= 6) break;
  }
  nSpecie = specie.total_results; nFotoInat = foto.length;
  extraNuovi.push({ id: "natura-specie", nome: "Natura: specie osservate", categoria: "Natura", sezione: "natura", sottotitolo: numero(specie.total_results) + " specie su iNaturalist entro 8 km",
    racconto: "Piante e animali osservati davvero intorno a Subiaco e verificati dalla comunità di iNaturalist (qualità «ricerca»), entro 8 km dal centro. Per ogni gruppo le specie con più osservazioni.",
    dati: { foto, blocchi: [...blocchi.map((b) => ({ ...b, fonte: undefined })), { testo: "Foto solo con licenza CC0, CC BY o CC BY-SA, con autore e licenza sotto ciascuna. I conteggi cambiano nel tempo: questo è lo snapshot del " + dataIt(specie.scaricato) + ".", fonte: FONTE_INAT }], fonti: [FONTE_INAT] } });
}

// 6c. Servizi pratici: parcheggi, bagni pubblici, ricarica, defibrillatori, bancomat (OSM)
const prat = leggiSe("osm-pratici.json");
const TIPO_PRATICO = (t) => (t.emergency === "defibrillator" ? "Defibrillatore" : { parking: "Parcheggio", toilets: "Bagni pubblici", charging_station: "Colonnina di ricarica", atm: "Bancomat", police: "Forze dell'ordine", clinic: "Ambulatorio", doctors: "Studio medico" }[t.amenity] ?? null);
const sezioniPratiche = { Parcheggio: [], "Bagni pubblici": [], "Colonnina di ricarica": [], Defibrillatore: [], Bancomat: [], "Forze dell'ordine": [], Ambulatorio: [], "Studio medico": [] };
let nPraticiMappa = 0;
const idHotspot = new Set(hotspot.map((h) => h.id));
if (prat) {
  for (const x of prat.elements) {
    const t = x.tags ?? {}; const c = x.center ?? x;
    const tipo = TIPO_PRATICO(t);
    if (!tipo || c.lat == null) continue;
    if (idHotspot.has("srv-" + x.type[0] + x.id)) continue;
    const id = "osm-" + x.type[0] + x.id;
    const nome = t.name ?? tipo;
    const prese = Object.keys(t).filter((k) => /^socket:[^:]+$/.test(k)).map((k) => k.slice(7).replace(/_/g, " ") + (t[k] && t[k] !== "yes" ? " ×" + t[k] : ""));
    const righe = [
      ["Tipo", tipo], t.name ? ["Nome", t.name] : null, t.operator ? ["Gestore", t.operator] : null,
      t.access && t.access !== "yes" ? ["Accesso", { private: "privato", customers: "solo clienti", permissive: "consentito", destination: "solo a destinazione" }[t.access] ?? t.access] : null,
      t.fee ? ["A pagamento", t.fee === "yes" ? "sì" : t.fee === "no" ? "no" : t.fee] : null,
      t.capacity ? ["Posti", t.capacity] : null,
      t["capacity:disabled"] ? ["Posti per disabili", t["capacity:disabled"] === "yes" ? "sì" : t["capacity:disabled"]] : null,
      t.wheelchair ? ["Accessibile in sedia a rotelle", { yes: "sì", no: "no", limited: "in parte" }[t.wheelchair] ?? t.wheelchair] : null,
      prese.length ? ["Prese", prese.join(", ")] : null,
      t.opening_hours ? ["Orari (OSM)", t.opening_hours] : null,
    ].filter(Boolean);
    const scheda = { osm: x.type + "/" + x.id, descrizione: null, righe, foto: [], blocchi: [], fonti: [FONTE_OSM_N] };
    const ap = areaPunto(c.lat, c.lon, x.type + "/" + x.id, tipo === "Parcheggio" ? 7 : 5);
    const sulla = visibile(ap.poly);
    if (sulla) { hotspot.push({ id, nome, categoria: "Servizi", sotto: tipo, poly: ap.poly, ic: ap.ic, icona: iconaDaTag(t) }); schede[id] = scheda; nPraticiMappa++; }
    sezioniPratiche[tipo].push({ testo: nome + (t.name ? "" : "") + (t.fee === "yes" ? " · a pagamento" : t.fee === "no" ? " · gratuito" : "") + (t.capacity ? " · " + t.capacity + " posti" : "") + (sulla ? " · sulla mappa" : ""), u: urlOsm(x.type, x.id) });
  }
  const blocchiPratici = Object.entries(sezioniPratiche).filter(([, v]) => v.length).map(([k, v]) => ({ titolo: k + " (" + v.length + ")", voci: v }));
  if (!sezioniPratiche.Defibrillatore.length) blocchiPratici.push({ titolo: "Defibrillatori", testo: "Nessun defibrillatore risulta mappato in OpenStreetMap nella zona (snapshot del " + dataIt(prat.osm3s?.timestamp_osm_base ?? OGGI) + "). Se ne conosci uno, puoi aggiungerlo su OpenStreetMap.", link: { t: "Aggiungi una nota su OpenStreetMap", u: "https://www.openstreetmap.org/note/new#map=16/41.92609/13.09482" } });
  blocchiPratici.forEach((b) => { b.fonte = FONTE_OSM_N; });
  extraNuovi.push({ id: "servizi-pratici", nome: "Servizi pratici", categoria: "Servizi", sezione: "servizi", sottotitolo: "Parcheggi, bagni pubblici, ricarica · OpenStreetMap",
    racconto: "Parcheggi, bagni pubblici, colonnine di ricarica e altri servizi mappati in OpenStreetMap tra Subiaco e Monte Livata. Quelli nell'area dipinta hanno il loro simbolo sulla mappa.",
    blocchi: blocchiPratici, fonti: [FONTE_OSM_N] });
}

// 6d. Esercizi: mangiare, dormire, negozi (OSM). Solo i dati taggati, con l'invito a correggerli.
const es = leggiSe("osm-esercizi.json");
const CUCINA = { italian: "italiana", pizza: "pizza", regional: "regionale", local: "locale", burger: "hamburger", coffee_shop: "caffetteria", ice_cream: "gelato", sandwich: "panini", kebab: "kebab", grill: "griglia", seafood: "pesce", steak_house: "carne", chinese: "cinese", japanese: "giapponese", sushi: "sushi", fish: "pesce" };
const conteggioEsercizi = { totale: 0, mappa: 0, livata: 0, altrove: 0, mangiare: 0, dormire: 0, negozi: 0 };
const ZONA_LIVATA = [41.94735, 13.1875];
if (es) {
  const ordinati = es.elements.filter((x) => (x.center ?? x).lat != null).sort((a, b) => (tipoEsercizio(a.tags) + (a.tags.name ?? "")).localeCompare(tipoEsercizio(b.tags) + (b.tags.name ?? ""), "it"));
  for (const x of ordinati) {
    const t = x.tags ?? {}; const c = x.center ?? x;
    if (t.disused === "yes" || t["disused:shop"] || t["abandoned:shop"]) continue;
    const tipo = tipoEsercizio(t);
    const gruppo = gruppoEsercizio(t);
    const id = "es-" + x.type[0] + x.id;
    const nome = t.name ?? tipo;
    const indirizzo = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
    const cucina = t.cuisine ? t.cuisine.split(";").map((s) => CUCINA[s.trim()] ?? s.trim().replace(/_/g, " ")).join(", ") : null;
    const righe = [
      ["Tipo", tipo], t.name ? ["Nome", t.name] : null, cucina ? ["Cucina (OSM)", cucina] : null,
      t.stars ? ["Stelle (OSM)", t.stars] : null,
      t["addr:street"] ? ["Indirizzo", indirizzo] : null,
      t.opening_hours ? ["Orari (OSM)", t.opening_hours] : null,
      t.phone || t["contact:phone"] ? ["Telefono", t.phone ?? t["contact:phone"]] : null,
      t.website || t["contact:website"] ? ["Sito", t.website ?? t["contact:website"]] : null,
    ].filter(Boolean);
    const scheda = { osm: x.type + "/" + x.id, descrizione: null, righe, foto: [], fonti: [FONTE_OSM_N],
      blocchi: [{ titolo: "Sei un esercente?", testo: "Puoi aggiungere o correggere la tua attività su OpenStreetMap: è gratis, e la mappa si aggiorna al prossimo snapshot dei dati.", links: linkEsercente(x.type, x.id, c.lat, c.lon) }] };
    const ap = areaPunto(c.lat, c.lon, x.type + "/" + x.id, 4);
    const sulla = visibile(ap.poly);
    const livata = Math.hypot((c.lat - ZONA_LIVATA[0]) * 111, (c.lon - ZONA_LIVATA[1]) * 82.8) <= 3;
    schede[id] = scheda;
    if (sulla) { hotspot.push({ id, nome, categoria: "Esercizi", sotto: tipo, poly: ap.poly, ic: ap.ic, icona: iconaDaTag(t) ?? "negozio" }); conteggioEsercizi.mappa++; }
    else if (livata) conteggioEsercizi.livata++;
    else conteggioEsercizi.altrove++;
    conteggioEsercizi.totale++; conteggioEsercizi[gruppo]++;
    extraNuovi.push({ id, nome, categoria: "Esercizi", sezione: "esercizi", gruppo, sottotitolo: [t.name ? tipo : null, sulla ? "sulla mappa" : livata ? "Monte Livata" : "dintorni"].filter(Boolean).join(" · "), scheda: true, centro: sulla ? ap.ic : null, osm: x.type + "/" + x.id });
  }
}

// 6e. Comune: progetti finanziati (OpenCoesione, PNRR) e territorio e rischi (Protezione Civile, ISPRA IdroGEO, ISTAT)
const oc = leggiSe("opencoesione-progetti.json");
const pnrr = leggiSe("pnrr-progetti-subiaco.json");
const pnrrLoc = leggiSe("pnrr-subiaco.json");
// Solo i testi tutti maiuscoli passano in minuscolo; quelli già scritti con le maiuscole restano come sono.
const capitalizza = (s) => { const t = String(s).trim().replace(/\s+/g, " "); return t === t.toUpperCase() ? t.toLowerCase().replace(/^./, (c) => c.toUpperCase()) : t.replace(/^./, (c) => c.toUpperCase()); };
const numeroOc = (v) => Number(String(v ?? 0).replace(",", "."));
const progettiLuogo = {};
const LUOGO_PROGETTO = [
  ["teatro-narzio", /narzio/i], ["santa-maria-della-valle", /santa maria della valle/i], ["santa-scolastica", /santa scolastica/i],
  ["san-francesco", /convento di san francesco|chiesa di san francesco/i], ["rocca-abbaziale", /rocca abbaziale|rocca dei borgia/i],
];
const collega = (testo, voce) => { for (const [id, re] of LUOGO_PROGETTO) if (re.test(testo)) (progettiLuogo[id] ??= []).push(voce); };
const blocchiProgetti = [];
const FONTE_OC = oc ? { t: "OpenCoesione, progetti nel comune di Subiaco (CC BY 4.0), scaricati il " + dataIt(oc.scaricato), u: "https://opencoesione.gov.it/it/territori/comuni/subiaco-comune/" } : null;
const FONTE_PNRR = pnrr ? { t: "Italia Domani, open data PNRR: progetti e localizzazione (CC BY 4.0), estrazione del " + (pnrr.righe[0]?.["Data di Estrazione"] ?? ""), u: "https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data.html" } : null;
let nOc = 0; let nPnrr = 0;
if (oc?.progetti?.length) {
  const p = oc.progetti; nOc = p.length;
  const tot = p.reduce((s, x) => s + numeroOc(x.oc_finanz_tot_pub_netto), 0);
  const pag = p.reduce((s, x) => s + numeroOc(x.tot_pagamenti), 0);
  const stati = {}; for (const x of p) stati[x.oc_stato_progetto] = (stati[x.oc_stato_progetto] ?? 0) + 1;
  const temi = {}; for (const x of p) temi[x.oc_tema_sintetico] = (temi[x.oc_tema_sintetico] ?? 0) + 1;
  blocchiProgetti.push({ titolo: "Fondi di coesione (OpenCoesione)", righe: [
    ["Progetti", numero(p.length)], ["Finanziamento pubblico", euro(tot)], ["Pagamenti registrati", euro(pag)],
    ["Stato dichiarato", Object.entries(stati).sort((a, b) => b[1] - a[1]).map(([k, v]) => k.toLowerCase() + " " + v).join(", ")],
    ["Temi principali", Object.entries(temi).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + " " + v).join(", ")],
  ], fonte: FONTE_OC });
  const grandi = [...p].sort((a, b) => numeroOc(b.oc_finanz_tot_pub_netto) - numeroOc(a.oc_finanz_tot_pub_netto)).slice(0, 15);
  blocchiProgetti.push({ titolo: "I 15 progetti con il finanziamento più alto", voci: grandi.map((x) => {
    const voce = { testo: capitalizza(x.oc_titolo_progetto) + " · finanziato " + euro(x.oc_finanz_tot_pub_netto) + " · stato dichiarato: " + x.oc_stato_progetto.toLowerCase() + " · CUP " + x.cup, u: x.url?.replace("/api/progetti/", "/progetti/").replace("?format=json", "") };
    return voce;
  }), fonte: FONTE_OC });
  for (const x of p) collega(x.oc_titolo_progetto, { testo: capitalizza(x.oc_titolo_progetto) + " · finanziato " + euro(x.oc_finanz_tot_pub_netto) + " (OpenCoesione) · stato dichiarato: " + x.oc_stato_progetto.toLowerCase() + " · CUP " + x.cup, u: x.url?.replace("/api/progetti/", "/progetti/").replace("?format=json", "") });
}
if (pnrr?.righe?.length) {
  nPnrr = pnrr.righe.length;
  const perc = Object.fromEntries((pnrrLoc?.righe ?? []).map((r) => [r.CUP, r["Percentuale di Localizzazione"]]));
  const titoloPnrr = (r) => { const s = String(r["Sintesi Progetto"] ?? "").split("*")[0]; return capitalizza(r["Descrizione Misura"]) + (s ? " — " + capitalizza(s).slice(0, 110) : ""); };
  const voce = (r) => {
    const pc = perc[r.CUP]; const parziale = pc && pc !== "100,00";
    return { testo: titoloPnrr(r) + " · finanziato " + euro(r["Finanziamento PNRR"]) + " dal PNRR" + (r["Finanziamento Totale"] !== r["Finanziamento PNRR"] ? " (totale " + euro(r["Finanziamento Totale"]) + ")" : "") + " · stato dichiarato: " + String(r["Stato Avanzamento Progetto"]).toLowerCase() + " · attuatore: " + capitalizza(r["Soggetto Attuatore"]) + (parziale ? " · progetto su più comuni, quota di localizzazione " + pc + "%" : "") + " · CUP " + r.CUP };
  };
  const ord = [...pnrr.righe].sort((a, b) => numeroOc(b["Finanziamento PNRR"]) - numeroOc(a["Finanziamento PNRR"]));
  const lavori = ord.filter((r) => /LAVORI/i.test(r["CUP Descrizione Natura"]));
  const altri = ord.filter((r) => !/LAVORI/i.test(r["CUP Descrizione Natura"]));
  const stati = {}; for (const r of pnrr.righe) { const k = String(r["Stato Avanzamento Progetto"]).toLowerCase(); stati[k] = (stati[k] ?? 0) + 1; }
  blocchiProgetti.push({ titolo: "PNRR: progetti localizzati a Subiaco", righe: [["Progetti", numero(pnrr.righe.length)], ["Stato dichiarato", Object.entries(stati).map(([k, v]) => k + " " + v).join(", ")]],
    testo: "Alcuni progetti hanno sedi in più comuni: l'importo indicato è quello dell'intero progetto.", fonte: FONTE_PNRR });
  if (lavori.length) blocchiProgetti.push({ titolo: "PNRR: lavori pubblici (" + lavori.length + ")", voci: lavori.map(voce), fonte: FONTE_PNRR });
  if (altri.length) blocchiProgetti.push({ titolo: "PNRR: servizi, digitale e altri interventi (" + altri.length + ")", voci: altri.map(voce), fonte: FONTE_PNRR });
  for (const r of pnrr.righe) collega(r["Titolo Progetto"] + " " + r["Sintesi Progetto"], voce(r));
}
if (blocchiProgetti.length) {
  extraNuovi.push({ id: "progetti-finanziati", nome: "Progetti finanziati", categoria: "Comune", sezione: "comune", sottotitolo: [nOc ? nOc + " OpenCoesione" : null, nPnrr ? nPnrr + " PNRR" : null].filter(Boolean).join(" · ") + " · fondi pubblici",
    racconto: "Progetti finanziati con fondi pubblici e localizzati nel comune di Subiaco, come risultano dai dati aperti. Lo stato è quello dichiarato nelle fonti: «finanziato» non vuol dire che ci siano lavori in corso.",
    blocchi: blocchiProgetti, fonti: [FONTE_OC, FONTE_PNRR].filter(Boolean) });
  for (const [idL, voci] of Object.entries(progettiLuogo)) {
    if (!schede[idL]) continue;
    schede[idL].blocchi.push({ titolo: "Finanziamenti pubblici", testo: "Progetti finanziati che citano questo luogo nel titolo o nella sintesi; lo stato è quello dichiarato nelle fonti.", voci, apri: [{ t: "Tutti i progetti finanziati", id: "progetti-finanziati" }] });
    for (const f of [FONTE_OC, FONTE_PNRR]) if (f && voci.some((v) => v.testo.includes(f === FONTE_OC ? "OpenCoesione" : "PNRR"))) schede[idL].fonti.push(f);
  }
}
const sismica = leggiSe("sismica-subiaco.json");
const idrogeo = leggiSe("idrogeo-subiaco.json");
const istatXml = existsSync(path.join(DIR, "istat-popolazione.csv")) ? readFileSync(path.join(DIR, "istat-popolazione.csv"), "utf8") : null;
const popolazione = istatXml ? [...istatXml.matchAll(/TIME_PERIOD" value="(\d{4})" \/><generic:ObsValue value="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]) : [];
const blocchiRischi = [];
if (sismica?.riga?.ZONA_SISMICA) blocchiRischi.push({ titolo: "Classificazione sismica", righe: [["Zona sismica", sismica.riga.ZONA_SISMICA]],
  testo: "Zona 2: sismicità media, secondo la classificazione della Protezione Civile; nel Lazio la zona 2 è divisa nelle sottozone 2A e 2B. Dato aggiornato a maggio 2025.",
  fonte: { t: "Dipartimento della Protezione Civile, classificazione sismica dei comuni (maggio 2025)", u: "https://rischi.protezionecivile.gov.it/it/sismico/attivita/classificazione-sismica/" } });
blocchiRischi.push({ id: "terremoti" });
if (idrogeo?.ar_kmq) {
  const km2 = (v) => v.toFixed(2).replace(".", ",") + " km²";
  const pc = (v) => v.toFixed(1).replace(".", ",") + "%";
  blocchiRischi.push({ titolo: "Frane e alluvioni (indicatori ISPRA)", righe: [
    ["Superficie del comune", km2(idrogeo.ar_kmq)],
    ["Aree a pericolosità da frana elevata o molto elevata (P3+P4)", km2(idrogeo.ar_fr_p3p4) + " · " + pc(idrogeo.ar_frp3p4p) + " del territorio"],
    ["Abitanti in queste aree", numero(idrogeo.popfr_p3p4) + " · " + pc(idrogeo.popfrp3p4p)],
    ["Edifici in queste aree", numero(idrogeo.ed_fr_p3p4)],
    ["Aree a pericolosità idraulica media (P2)", km2(idrogeo.ar_id_p2) + " · " + pc(idrogeo.aridp2_p) + " del territorio"],
    ["Abitanti in aree a pericolosità idraulica media", numero(idrogeo.pop_idr_p2) + " · " + pc(idrogeo.popidp2_p)],
    ["Beni culturali in aree a pericolosità idraulica media", numero(idrogeo.bbcc_id_p2)],
  ], testo: "Indicatori statistici calcolati da ISPRA per l'intero comune (popolazione del censimento 2021): non dicono quanto sia a rischio un singolo edificio. Per il dettaglio consulta la piattaforma IdroGEO.",
  link: { t: "Apri Subiaco su IdroGEO", u: "https://idrogeo.isprambiente.it/app/pir/c/58103" },
  fonte: { t: "ISPRA, piattaforma IdroGEO, indicatori comunali (CC BY 4.0)", u: "https://idrogeo.isprambiente.it/" } });
}
if (popolazione.length) blocchiRischi.push({ titolo: "Popolazione residente al 1° gennaio", righe: popolazione.map(([a, v]) => [String(a), numero(v)]), fonte: { t: "ISTAT, popolazione residente (flusso 22_289, CC BY 4.0)", u: "https://esploradati.istat.it/databrowser/#/it/dw/categories/IT1,POP,1.0/POP_POPULATION/DCIS_POPRES1" } });
blocchiRischi.push({ id: "oggi-allerta" });
if (blocchiRischi.length > 2) extraNuovi.push({ id: "territorio-rischi", nome: "Territorio e rischi", categoria: "Comune", sezione: "comune", sottotitolo: "Zona sismica, frane e alluvioni, popolazione",
  racconto: "Numeri ufficiali sul territorio di Subiaco, ciascuno con la sua fonte e la sua data.", blocchi: blocchiRischi,
  fonti: blocchiRischi.filter((b) => b.fonte).map((b) => b.fonte) });
if (schede.municipio) schede.municipio.blocchi.unshift({ titolo: "Il Comune in numeri", apri: [
  extraNuovi.some((e) => e.id === "progetti-finanziati") ? { t: "Progetti finanziati", id: "progetti-finanziati" } : null,
  extraNuovi.some((e) => e.id === "territorio-rischi") ? { t: "Territorio e rischi", id: "territorio-rischi" } : null,
  { t: "Servizi essenziali", id: "servizi-subiaco" },
].filter(Boolean) });

// 6f. Simboli: ogni area sensibile (tranne i sentieri) ha un simbolo e un punto di ancoraggio sul tetto
for (const h of hotspot) {
  if (h.linee) continue;
  h.icona ??= ICONA_LUOGO[h.id] ?? null;
  if (!h.ic) {
    if (h.linea) { const m = Math.floor(h.linea.length / 2); const a = h.linea[Math.max(0, m - 1)]; const b = h.linea[m]; h.ic = [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2) - 30]; }
    else { const xs = h.poly.map((p) => p[0]); const ys = h.poly.map((p) => p[1]); h.ic = [Math.round((Math.min(...xs) + Math.max(...xs)) / 2), Math.round(Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.3)]; }
  }
}
console.log("Sentieri:", nSentieri, "di cui sulla mappa", nSentieriMappa, "· Parco sulla mappa:", parcoSullaMappa);
console.log("Natura sulla mappa:", nNaturaMappa, "· acqua", acqua.length, "· belvedere/grotte/rifugi", panorami.length, "· cime", cime.length, "· specie", nSpecie, "foto", nFotoInat);
console.log("Servizi pratici sulla mappa:", nPraticiMappa, Object.fromEntries(Object.entries(sezioniPratiche).map(([k, v]) => [k, v.length])));
console.log("Esercizi:", JSON.stringify(conteggioEsercizi));
console.log("Progetti: OpenCoesione", nOc, "PNRR", nPnrr, "· collegati ai luoghi:", Object.fromEntries(Object.entries(progettiLuogo).map(([k, v]) => [k, v.length])));
console.log("Territorio e rischi:", blocchiRischi.length, "blocchi; popolazione", popolazione.length, "anni");

mkdirSync(path.dirname(OUT), { recursive: true });
const testo = JSON.stringify({
  generato: OGGI,
  fonte: "© contributori OpenStreetMap (ODbL), snapshot " + tsOsm.slice(0, 10) + "; altezze Regione Lazio DBGT/CTR (CC BY 4.0); Wikidata (CC0); Wikimedia Commons (licenza per file); ICCD; ISPRA; INGV; Ministero della Salute, MIM, MIMIT (IODL 2.0); livata.it; iNaturalist (licenza per foto); OpenCoesione e Italia Domani (CC BY 4.0); ISPRA IdroGEO e ISTAT (CC BY 4.0); Protezione Civile.",
  hotspot, schede, terremoti, extra: [livata, ...extraNuovi.filter((e) => e.sezione === "natura"), ...extraNuovi.filter((e) => e.sezione === "sentieri"), ...extraNuovi.filter((e) => e.sezione === "servizi"), serviziComune, ...extraNuovi.filter((e) => e.sezione === "esercizi"), ...extraNuovi.filter((e) => e.sezione === "comune")],
});
writeFileSync(OUT, testo);
console.log("info.json", (testo.length / 1024).toFixed(1), "KB;", hotspot.length, "aree sensibili");
for (const h of hotspot) console.log(" -", h.id.padEnd(24), h.nome);
console.log("Scartate:", scartati.join(" | "));
console.log("Discrepanze piste OSM/ufficiale:", discrepanze.join(" | "));





