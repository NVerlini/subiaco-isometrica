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
  return { id: e.id, nome: e.nome, anello, h, poly: involucro([...terra, ...tetto]).map(arr), terra: terra.map(arr) };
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
    ? { id, nome: nome ?? tipo, categoria: "Servizi", sotto: tipo, poly: e.poly }
    : { id, nome: nome ?? tipo, categoria: "Servizi", sotto: tipo, poly: cerchio(c.lon, c.lat, chiave === "bus_stop" ? 4 : 7) };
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
  id: "monte-livata", nome: "Monte Livata e Monna dell'Orso", categoria: "Natura", sottotitolo: "Comprensorio sciistico · fuori dall'area dipinta",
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
  id: "servizi-subiaco", nome: "Servizi essenziali di Subiaco", categoria: "Borgo", sottotitolo: "Emergenze, sanità, scuole · dati ufficiali e OSM",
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

mkdirSync(path.dirname(OUT), { recursive: true });
const testo = JSON.stringify({
  generato: OGGI,
  fonte: "© contributori OpenStreetMap (ODbL), snapshot " + tsOsm.slice(0, 10) + "; altezze Regione Lazio DBGT/CTR (CC BY 4.0); Wikidata (CC0); Wikimedia Commons (licenza per file); ICCD; ISPRA; INGV; Ministero della Salute, MIM, MIMIT (IODL 2.0); livata.it.",
  hotspot, schede, terremoti, extra: [livata, serviziComune],
});
writeFileSync(OUT, testo);
console.log("info.json", (testo.length / 1024).toFixed(1), "KB;", hotspot.length, "aree sensibili");
for (const h of hotspot) console.log(" -", h.id.padEnd(24), h.nome);
console.log("Scartate:", scartati.join(" | "));
console.log("Discrepanze piste OSM/ufficiale:", discrepanze.join(" | "));





