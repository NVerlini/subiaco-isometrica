#!/usr/bin/env node
/**
 * Livelli di dati aperti per il viewer (tutti spenti all'apertura della mappa).
 * Scarica, se mancano, gli snapshot grezzi in data/raw/dintorni/ (non versionati),
 * li proietta in pixel d'arte con la stessa camera della FASE 2 e scrive
 * web/public/dati/livelli/*.json, che invece si versionano con data e fonte.
 *
 * Fonti: OpenStreetMap (ODbL) via Overpass, Wikidata (CC0), Wikimedia Commons (licenza per file),
 * ISPRA Carta geologica 1:100.000 (CC BY 4.0), INGV DBMI15 v4.0 (CC BY 4.0),
 * Ministero della Salute (farmacie, IODL 2.0), MIM (scuole statali, IODL 2.0),
 * MIMIT (anagrafica impianti carburante, IODL 2.0), Copernicus DEM GLO-30 per le quote.
 *
 * Uso: node scripts/dati-aperti.mjs [--aggiorna]
 * Copyright (c) 2026 NVerlini
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, RAW } from "../pipeline/src/config.mjs";
import { creaQuadro, nelPoligono } from "../pipeline/src/geo.mjs";
import { interrogaOverpass, userAgent } from "../pipeline/src/overpass.mjs";
import pipeline from "../config/pipeline.json" with { type: "json" };
import { LUOGHI } from "../web/src/contenuti.mjs";

const AGGIORNA = process.argv.includes("--aggiorna");
const DIR = path.join(RAW, "dintorni");
const OUT = path.join(ROOT, "web", "public", "dati", "livelli");
const BBOX = [41.88, 13.04, 41.975, 13.21];
const B = BBOX.join(",");
mkdirSync(DIR, { recursive: true });
mkdirSync(OUT, { recursive: true });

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

// --- Overpass ---
const osm = await cache("osm.json", async () => (await interrogaOverpass(
  '[out:json][timeout:150];(relation["route"~"^(hiking|mtb|bicycle|foot)$"](' + B + '););out body geom(' + B + ');' +
  '(relation(17278735););out body geom(' + B + ');' +
  '(way["piste:type"](' + B + ');relation["piste:type"](' + B + ');way["aerialway"](' + B + ');node["aerialway"](' + B + ');way["landuse"="winter_sports"](' + B + '););out body geom;' +
  '(relation(5733172);way(236976582);way["building"](41.914,13.105,41.921,13.122);way["waterway"="river"]["name"="Aniene"](' + B + '););out body geom(' + B + ');',
  { timeoutSec: 170 })).json);
const nodi = await cache("osm-nodi.json", async () => (await interrogaOverpass(
  '[out:json][timeout:60];(node["natural"="peak"](' + B + ');node["place"~"^(village|hamlet|neighbourhood)$"]["name"](' + B + '););out body;')).json);
const servizi = await cache("osm-servizi.json", async () => (await interrogaOverpass(
  '[out:json][timeout:90];area["boundary"="administrative"]["admin_level"="8"]["name"="Subiaco"]->.c;(' +
  'nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|police|fire_station|townhall|post_office|school|kindergarten|college|bus_station|fuel|atm|bank)$"](area.c);' +
  'nwr["healthcare"](area.c);nwr["emergency"~"^(ambulance_station|defibrillator)$"](area.c);nwr["highway"="bus_stop"](area.c);nwr["public_transport"="station"](area.c););out tags center;',
  { timeoutSec: 120 })).json);
const idLuoghi = LUOGHI.map((l) => l.osm).filter(Boolean);
const tagLuoghi = await cache("osm-luoghi.json", async () => {
  const per = { node: [], way: [], relation: [] };
  for (const id of idLuoghi) { const [t, n] = id.split("/"); per[t].push(n); }
  const q = "[out:json][timeout:60];(" + Object.entries(per).filter(([, v]) => v.length).map(([t, v]) => t + "(id:" + v.join(",") + ");").join("") + ");out tags;";
  return (await interrogaOverpass(q)).json;
});

// --- Proiezione ---
const regione = pipeline.regione;
const quadro = creaQuadro(regione);
const demFile = path.join(RAW, "dem", "Copernicus_DSM_COG_10_N41_00_E013_00_DEM.tif");
const { apriDem } = await import("../pipeline/src/dem.mjs");
const dem = await apriDem(demFile);
const quota = (lat, lon) => dem.campione(lat, lon);
function proietta(lat, lon, h = quota(lat, lon)) {
  const [e, n] = quadro.piano(lon, lat);
  return quadro.pixel(e, n, quadro.suOrtometrico(e, n, Number.isFinite(h) ? h : 420)).map(Math.round);
}
function semplifica(punti, tol) {
  if (punti.length < 3) return punti;
  const d2 = (p, a, b) => {
    const dx = b[0] - a[0]; const dy = b[1] - a[1];
    const l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    const x = a[0] + t * dx - p[0]; const y = a[1] + t * dy - p[1];
    return x * x + y * y;
  };
  const tieni = new Uint8Array(punti.length); tieni[0] = tieni[punti.length - 1] = 1;
  const pila = [[0, punti.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop(); let m = -1; let dm = tol * tol;
    for (let k = i + 1; k < j; k++) { const d = d2(punti[k], punti[i], punti[j]); if (d > dm) { dm = d; m = k; } }
    if (m > 0) { tieni[m] = 1; pila.push([i, m], [m, j]); }
  }
  return punti.filter((_, k) => tieni[k]);
}
const linea = (geom, tol = 10) => semplifica(geom.filter(Boolean).map((g) => proietta(g.lat, g.lon)), tol);
const ll = (lat, lon) => [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5];
const OGGI = new Date().toISOString().slice(0, 10);
const tsOsm = osm.osm3s?.timestamp_osm_base ?? "";
const notaOsm = "© contributori OpenStreetMap, ODbL 1.0. Snapshot Overpass " + tsOsm.slice(0, 10) + ".";
function salva(nome, dati) {
  const testo = JSON.stringify({ generato: OGGI, ...dati });
  writeFileSync(path.join(OUT, nome), testo);
  console.log(nome.padEnd(18), (testo.length / 1024).toFixed(1) + " KB");
}
const el = osm.elements;
const pezzi = (rel) => (rel.members ?? []).filter((m) => m.type === "way" && m.geometry).map((m) => m.geometry);

// --- Sentieri ---
const sentieri = el.filter((e) => e.type === "relation" && e.tags?.route && e.tags.route !== "piste").map((r) => ({
  osm: "relation/" + r.id,
  tipo: r.tags.route,
  nome: r.tags.name ?? null,
  ref: r.tags.ref ?? null,
  rete: r.tags.network ?? null,
  operatore: r.tags.operator ?? null,
  segnavia: r.tags["osmc:symbol"] ?? null,
  linee: pezzi(r).map((g) => linea(g, 10)).filter((l) => l.length > 1),
})).filter((r) => r.linee.length);
salva("sentieri.json", { fonte: notaOsm, nota: "Relazioni route=hiking/mtb/bicycle/foot nel riquadro " + B + ", geometria ritagliata al riquadro.", sentieri });

// --- Parco ---
const parcoRel = el.find((e) => e.type === "relation" && e.id === 17278735);
salva("parco.json", {
  fonte: notaOsm,
  osm: "relation/17278735",
  nome: parcoRel?.tags?.name ?? "Parco naturale regionale dei Monti Simbruini",
  sito: parcoRel?.tags?.website ?? null,
  nota: "Confine OSM del parco, ritagliato al riquadro. Non è il perimetro ufficiale dell'ente.",
  linee: parcoRel ? pezzi(parcoRel).map((g) => linea(g, 12)).filter((l) => l.length > 1) : [],
});

// --- Piste e impianti ---
const piste = el.filter((e) => e.type === "way" && e.tags?.["piste:type"]).map((w) => ({
  osm: "way/" + w.id, tipo: w.tags["piste:type"], nome: w.tags.name ?? null,
  difficolta: w.tags["piste:difficulty"] ?? null, linea: linea(w.geometry, 4),
}));
const impianti = el.filter((e) => e.type === "way" && e.tags?.aerialway).map((w) => ({
  osm: "way/" + w.id, tipo: w.tags.aerialway, nome: w.tags.name ?? null,
  posti: w.tags["aerialway:occupancy"] ?? null, linea: linea(w.geometry, 2),
}));
const stazioni = el.filter((e) => e.type === "node" && e.tags?.aerialway === "station").map((n) => ({ osm: "node/" + n.id, p: proietta(n.lat, n.lon) }));
salva("piste.json", {
  fonte: notaOsm,
  nota: "Piste piste:type e impianti aerialway di OpenStreetMap. Solo la seggiovia Monna dell'Orso è indicata come attiva nel progetto (config/areas.json); gli skilift (platter) sono riportati come mappati in OSM, senza verifica dello stato.",
  piste, impianti, stazioni,
});

// --- Cime: OSM ele, Wikidata P2044 e DEM ---
const cimeOsm = nodi.elements.filter((n) => n.tags?.natural === "peak" && n.tags.name && n.tags.ele);
const qCime = cimeOsm.map((n) => n.tags.wikidata).filter(Boolean);
const placeNodi = nodi.elements.filter((n) => n.tags?.place);

// --- Wikidata per luoghi e cime ---
const qLuoghi = Object.fromEntries((tagLuoghi.elements ?? []).filter((e) => e.tags?.wikidata).map((e) => [e.type + "/" + e.id, e.tags.wikidata]));
const tuttiQ = [...new Set([...Object.values(qLuoghi), ...qCime])];
const wd = await cache("wikidata.json", async () => {
  const out = {};
  for (let i = 0; i < tuttiQ.length; i += 40) {
    const j = await getJson("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|claims|sitelinks&languages=it&ids=" + tuttiQ.slice(i, i + 40).join("|"));
    Object.assign(out, j.entities);
  }
  return out;
});
const claim = (q, p) => wd[q]?.claims?.[p]?.map((c) => c.mainsnak?.datavalue?.value).filter((v) => v != null) ?? [];
const quantita = (v) => (v && typeof v === "object" && "amount" in v ? Number(v.amount) : null);

const cime = cimeOsm.map((n) => {
  const eleOsm = Number(n.tags.ele);
  const q = n.tags.wikidata ?? null;
  const eleWd = q ? quantita(claim(q, "P2044")[0]) : null;
  const eleDem = Math.round(quota(n.lat, n.lon));
  const scarti = [];
  if (eleWd != null && Math.abs(eleWd - eleOsm) > 10) scarti.push("Wikidata " + eleWd + " m");
  if (Number.isFinite(eleDem) && Math.abs(eleDem - eleOsm) > 30) scarti.push("DEM " + eleDem + " m");
  return { osm: "node/" + n.id, nome: n.tags.name, ele: eleOsm, eleWikidata: eleWd, eleDem, wikidata: q, scarti, ll: ll(n.lat, n.lon), p: proietta(n.lat, n.lon, eleOsm) };
}).filter((c) => c.ele >= 1400 || c.wikidata).sort((a, b) => b.ele - a.ele);
salva("cime.json", {
  fonte: notaOsm + " Quote di confronto: Wikidata P2044 (CC0) e Copernicus DEM GLO-30 (DSM a 30 m, campionato sul nodo OSM).",
  nota: "Cime natural=peak con nome e ele, scelte se ele ≥ 1400 m o se collegate a Wikidata. La quota mostrata è quella OSM; «scarti» elenca le fonti che differiscono di oltre 10 m (Wikidata) o 30 m (DEM, che a 30 m di risoluzione tende a smussare le vette).",
  cime,
});

// --- Base dei dintorni: Aniene, località, monasteri ---
const aniene = el.filter((e) => e.type === "way" && e.tags?.waterway === "river").map((w) => linea(w.geometry, 12));
const NOMI_LOCALITA = new Set(["Subiaco", "Jenne", "Affile", "Livata", "Campaegli", "Campo dell'Osso"]);
const localita = placeNodi.filter((n) => NOMI_LOCALITA.has(n.tags.name)).map((n) => ({ osm: "node/" + n.id, nome: n.tags.name, tipo: n.tags.place, quota: Math.round(quota(n.lat, n.lon)), ll: ll(n.lat, n.lon), p: proietta(n.lat, n.lon) }));
// Estensione del riquadro in pixel d'arte (griglia 24×24 alla quota del DEM).
const est = [Infinity, Infinity, -Infinity, -Infinity];
for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
  const [x, y] = proietta(BBOX[0] + ((BBOX[2] - BBOX[0]) * i) / 24, BBOX[1] + ((BBOX[3] - BBOX[1]) * j) / 24);
  est[0] = Math.min(est[0], x); est[1] = Math.min(est[1], y); est[2] = Math.max(est[2], x); est[3] = Math.max(est[3], y);
}
// Punti della neve da satellite (stessi di scripts/dati-giornalieri.mjs).
const monna = cimeOsm.find((n) => n.tags.name === "Monna dell'Orso");
const puntiNeve = [
  ...["Livata", "Campo dell'Osso"].map((nome) => localita.find((l) => l.nome === nome)).filter(Boolean).map((l) => ({ id: l.nome === "Livata" ? "livata" : "campo-dell-osso", p: l.p })),
  ...(monna ? [{ id: "monna-dell-orso", p: proietta(monna.lat, monna.lon, Number(monna.tags.ele)) }] : []),
];
const ring = (geom) => semplifica(geom.map((g) => proietta(g.lat, g.lon)), 1.5);
const monRel = el.find((e) => e.type === "relation" && e.id === 5733172);
const monWay = el.find((e) => e.type === "way" && e.id === 236976582);
const edifici = el.filter((e) => e.type === "way" && e.tags?.building && e.geometry?.length > 3).map((w) => ({ osm: "way/" + w.id, nome: w.tags.name ?? null, anello: ring(w.geometry) }));
salva("dintorni.json", {
  fonte: notaOsm + " Quote Copernicus DEM GLO-30.",
  riquadro: BBOX,
  estensione: est,
  aniene, localita, puntiNeve,
  monasteri: [
    { id: "santa-scolastica", osm: "relation/5733172", nome: monRel?.tags?.name ?? "Monastero di Santa Scolastica", contorni: monRel ? pezzi(monRel).map(ring) : [] },
    { id: "sacro-speco", osm: "way/236976582", nome: monWay?.tags?.name ?? "Monastero di San Benedetto Sacro Speco", contorni: monWay ? [ring(monWay.geometry)] : [] },
  ],
  edifici,
});

// --- Geologia ISPRA ---
const ISPRA = "https://sinacloud.isprambiente.it/arcgisgeo/rest/services/geo/SGI_ISPRA_geologia100K/MapServer";
const qIspra = (lid) => ISPRA + "/" + lid + "/query?where=1%3D1&geometry=" + [BBOX[1], BBOX[0], BBOX[3], BBOX[2]].join(",") + "&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=true&outSR=4326&geometryPrecision=5&f=json";
const unita = await cache("ispra-unita.json", () => getJson(qIspra(14)));
const sorgenti = await cache("ispra-sorgenti.json", () => getJson(qIspra(3)));
const carsismo = await cache("ispra-carsismo.json", () => getJson(qIspra(5)));
const dentroBox = ([lon, lat]) => lat >= BBOX[0] - 0.01 && lat <= BBOX[2] + 0.01 && lon >= BBOX[1] - 0.01 && lon <= BBOX[3] + 0.01;
const legende = {};
const poligoni = unita.features.map((f) => {
  const a = f.attributes;
  legende[a.chiave_ulf] ??= { nome: a.nome_ulf, eta: a.eta_geol, legenda: a.LEGENDA };
  const anelli = f.geometry.rings.map((r) => semplifica(r.filter(dentroBox).map(([lon, lat]) => proietta(lat, lon)), 14)).filter((r) => r.length > 2);
  return { chiave: a.chiave_ulf, anelli };
}).filter((p) => p.anelli.length);
const punti = (fc) => fc.features.map((f) => ({ tipo: f.attributes.Tipologia, descrizione: f.attributes.Descrizione, p: proietta(f.geometry.y, f.geometry.x) }));
// Unità geologica nei luoghi principali (punto nel poligono, in lon/lat).
function unitaIn(lat, lon) {
  for (const f of unita.features) {
    const rings = f.geometry.rings;
    let dentro = false;
    for (const r of rings) if (nelPoligono([lon, lat], r)) dentro = !dentro;
    if (dentro) return f.attributes.chiave_ulf;
  }
  return null;
}
const puntiChiave = {
  "rocca-abbaziale": [41.92608, 13.09478], "santa-scolastica": [41.91846, 13.11059], "sacro-speco": [41.91694, 13.1181],
  livata: localita.find((l) => l.nome === "Livata")?.ll, "campo-dell-osso": localita.find((l) => l.nome === "Campo dell'Osso")?.ll,
};
const unitaLuoghi = Object.fromEntries(Object.entries(puntiChiave).filter(([, v]) => v).map(([k, [lat, lon]]) => [k, unitaIn(lat, lon)]));
salva("geologia.json", {
  fonte: "ISPRA, Servizio Geologico d'Italia, Carta Geologica d'Italia 1:100.000 (servizio SGI_ISPRA_geologia100K), CC BY 4.0. Scaricato il " + OGGI + ".",
  nota: "Unità geologiche, sorgenti e forme carsiche nel riquadro. I colori sono solo di legenda, non quelli ufficiali della carta.",
  legende, poligoni, sorgenti: punti(sorgenti), carsismo: punti(carsismo), unitaLuoghi,
});

// --- Servizi: OSM + elenchi ufficiali ---
const uff = leggi("ufficiali.json");
const CATEGORIE_SERVIZI = {
  hospital: "Ospedale", clinic: "Ambulatorio", doctors: "Medico", pharmacy: "Farmacia", police: "Forze dell'ordine",
  fire_station: "Vigili del fuoco", townhall: "Municipio", post_office: "Posta", school: "Scuola", kindergarten: "Scuola",
  college: "Scuola", bus_station: "Autobus", bus_stop: "Autobus", fuel: "Carburante", atm: "Bancomat", bank: "Banca",
  ambulance_station: "Emergenza", defibrillator: "Defibrillatore",
};
const puntiServizi = servizi.elements.filter((e) => {
  const c = e.center ?? e; return c.lat > 41.8 && c.lat < 42.1 && c.lon > 12.9 && c.lon < 13.4;
}).map((e) => {
  const t = e.tags; const c = e.center ?? e;
  const chiave = t.amenity ?? t.emergency ?? t.highway ?? t.healthcare;
  return {
    osm: e.type + "/" + e.id, categoria: CATEGORIE_SERVIZI[chiave] ?? "Altro", nome: t.name ?? null, operatore: t.operator ?? null,
    indirizzo: [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ") || null,
    telefono: t.phone ?? t["contact:phone"] ?? null, ll: ll(c.lat, c.lon), p: proietta(c.lat, c.lon),
  };
});
const titolo = (s) => s.toLowerCase().replace(/(^|[\s'"(.-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
salva("servizi.json", {
  fonte: notaOsm,
  nota: "Punti OSM nel comune di Subiaco. Elenchi ufficiali a confronto: farmacie (Ministero della Salute), scuole statali (MIM), impianti carburante (MIMIT). Le coordinate ministeriali delle farmacie di via Cadorna e via Garibaldi coincidono (punto generico), per questo sulla mappa restano solo i punti OSM. In OSM al " + tsOsm.slice(0, 10) + " non risultano carabinieri, polizia né guardia medica nel comune.",
  punti: puntiServizi,
  ufficiali: {
    farmacie: { fonte: "Ministero della Salute, elenco farmacie (IODL 2.0), file " + path.basename(uff.farmacie.fonte), url: uff.farmacie.fonte,
      voci: uff.farmacie.righe.map((r) => ({ nome: titolo(r.descrizione_farmacia), indirizzo: r.indirizzo, dal: r.data_inizio_validita })) },
    scuole: { fonte: "MIM, anagrafe scuole statali 2026/27 (IODL 2.0)", url: uff.scuole.fonte,
      voci: uff.scuole.righe.map((r) => ({ codice: r.CODICESCUOLA, nome: titolo(r.DENOMINAZIONESCUOLA), tipo: titolo(r.DESCRIZIONETIPOLOGIAGRADOISTRUZIONESCUOLA), indirizzo: titolo(r.INDIRIZZOSCUOLA) })) },
    carburanti: { fonte: "MIMIT, anagrafica impianti attivi (IODL 2.0), " + uff.carburanti.estrazione.toLowerCase(), url: uff.carburanti.fonte,
      voci: uff.carburanti.righe.map((r) => ({ nome: r["Nome Impianto"], bandiera: r.Bandiera, gestore: titolo(r.Gestore), indirizzo: titolo(r.Indirizzo) })) },
  },
});

// --- Terremoti storici: INGV DBMI15 v4.0 ---
const dbmi = leggi("dbmi-subiaco.json");
const eventi = dbmi.filter((r) => r.MDPplaceName === "Subiaco" && Number(r.MDPintNum) >= 5).map((r) => ({
  data: [r.Da, r.Mo, r.Year].filter((x) => x && x !== "None").map((x, i) => (i < 2 ? String(x).padStart(2, "0") : x)).join("/"),
  anno: Number(r.Year), area: r.Ax, intensita: r.MDPint, intensitaNum: Number(r.MDPintNum), imax: r.Imax, id: r.EqID,
})).sort((a, b) => a.anno - b.anno);
salva("terremoti.json", {
  fonte: "Locati M. et al. (2022), Database Macrosismico Italiano DBMI15 v4.0, INGV, https://doi.org/10.13127/DBMI/DBMI15.4, CC BY 4.0.",
  nota: "Osservazioni macrosismiche nel comune di Subiaco (" + dbmi.length + " in tutto, comprese Abbazia di Santa Scolastica e Vignola). Qui solo quelle a Subiaco con intensità MCS ≥ 5. HD = danni gravi descritti senza grado numerico.",
  totale: dbmi.length,
  eventi,
  altre: dbmi.filter((r) => r.MDPplaceName !== "Subiaco" && Number(r.MDPintNum) >= 5).map((r) => ({ luogo: r.MDPplaceName, anno: Number(r.Year), intensita: r.MDPint, area: r.Ax })),
});

// --- Foto Commons e schede Wikidata dei luoghi ---
const LICENZE_OK = /^(cc[ -]by(-sa)?[ -]?\d|cc0|public domain|pd)/i;
async function infoFile(titoli) {
  if (!titoli.length) return [];
  const j = await getJson("https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=480&titles=" + encodeURIComponent(titoli.join("|")));
  return Object.values(j.query?.pages ?? {}).map((p) => {
    const ii = p.imageinfo?.[0]; if (!ii) return null;
    const m = ii.extmetadata ?? {};
    const pulisci = (s) => String(s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    return { titolo: p.title, mime: ii.mime, thumb: ii.thumburl, pagina: ii.descriptionurl, autore: pulisci(m.Artist?.value) || null, licenza: pulisci(m.LicenseShortName?.value) || null, licenzaUrl: m.LicenseUrl?.value ?? null };
  }).filter((f) => f && /^image\/(jpeg|png)$/.test(f.mime) && f.licenza && LICENZE_OK.test(f.licenza) && f.autore);
}
const commons = await cache("commons.json", async () => {
  const out = {};
  for (const l of LUOGHI) {
    const q = qLuoghi[l.osm];
    const titoli = [];
    if (q) {
      for (const img of claim(q, "P18")) titoli.push("File:" + img);
      const cat = claim(q, "P373")[0];
      if (cat) {
        const j = await getJson("https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmtype=file&cmlimit=12&cmtitle=" + encodeURIComponent("Category:" + cat));
        for (const m of j.query?.categorymembers ?? []) titoli.push(m.title);
      }
    }
    out[l.id] = { wikidata: q ?? null, categoria: q ? claim(q, "P373")[0] ?? null : null, file: await infoFile([...new Set(titoli)].slice(0, 20)) };
  }
  return out;
});
const schede = {};
for (const l of LUOGHI) {
  const q = qLuoghi[l.osm] ?? null;
  const c = commons[l.id];
  schede[l.id] = {
    wikidata: q,
    commons: c?.categoria ? "https://commons.wikimedia.org/wiki/Category:" + encodeURIComponent(c.categoria.replace(/ /g, "_")) : null,
    foto: (c?.file ?? []).slice(0, 4).map(({ thumb, pagina, autore, licenza, licenzaUrl }) => ({ thumb, pagina, autore, licenza, licenzaUrl })),
    geologia: unitaLuoghi[l.id] ? legende[unitaLuoghi[l.id]] : null,
  };
}
salva("schede.json", {
  fonte: "Wikidata (CC0) e Wikimedia Commons (licenza indicata su ogni foto). Unità geologica: ISPRA 1:100.000, CC BY 4.0.",
  nota: "Foto dalla proprietà P18 e dalla categoria Commons (P373) dell'elemento Wikidata collegato all'oggetto OSM del luogo. Solo file con autore e licenza libera dichiarati.",
  schede,
});
