#!/usr/bin/env node
/**
 * Dati del giorno, letti al momento della build di GitHub Pages (nessun segreto):
 * - allerta meteo-idrogeologica della zona «Aniene» dal repository ufficiale dei bollettini
 *   del Dipartimento della Protezione Civile (CC BY 4.0);
 * - neve osservata dal satellite a Monte Livata, layer NASA GIBS VIIRS_NOAA20_NDSI_Snow_Cover;
 * - stato impianti Monte Livata;
 * - linee e fermate Cotral dell'area di Subiaco e Monte Livata (GTFS via BusOne, uso non commerciale);
 * - effemeridi orbitali CelesTrak (stazioni spaziali + satelliti luminosi) per SGP4 nel browser.
 * Se una fonte non risponde, il file riporta solo ciò che è stato letto: niente valori inventati.
 * Copyright (c) 2026 NVerlini
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT } from "../pipeline/src/config.mjs";
import { FONTE_IMPIANTI_URL, estraiStatoImpianti } from "../pipeline/src/impianti-livata.mjs";
import { URL_FWI_EFFIS, estraiCarburantiMimit, estraiFwiEffis } from "../pipeline/src/dati-extra.mjs";
import {
  URL_COTRAL_GTFS, URL_CELESTRAK_STATIONS, URL_CELESTRAK_VISUAL, HEADER_BUSONE,
  estraiFileZip, estraiCotralSubiaco, compattaSatellitiOmm,
} from "../pipeline/src/live-dati.mjs";

const UA = "subiaco-isometrica/0.1 (https://github.com/NVerlini/subiaco-isometrica)";
const REPO = "pcm-dpc/DPC-Bollettini-Criticita-Idrogeologica-Idraulica";
const DIR_DATI = path.join(ROOT, "web", "public", "dati");
const OUT = path.join(DIR_DATI, "oggi.json");
const OUT_COTRAL = path.join(DIR_DATI, "cotral-subiaco.json");
const OUT_SATELLITI = path.join(DIR_DATI, "satelliti.json");

async function get(url, tipo = "json", extraHeaders = {}) {
  const headers = { "User-Agent": UA, ...extraHeaders };
  if (url.startsWith("https://api.github.com/") && process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(url + " HTTP " + r.status);
  return tipo === "json" ? r.json() : tipo === "text" ? r.text() : Buffer.from(await r.arrayBuffer());
}

async function allerta() {
  const commits = await get("https://api.github.com/repos/" + REPO + "/commits?path=files/geojson&per_page=8");
  const nomi = [];
  for (const c of commits) {
    const dettaglio = await get("https://api.github.com/repos/" + REPO + "/commits/" + c.sha);
    nomi.push(...dettaglio.files.map((f) => f.filename).filter((f) => /files\/geojson\/\d{8}_\d{4}_(today|tomorrow)\.json$/.test(f)));
    if (nomi.some((n) => n.endsWith("_today.json")) && nomi.some((n) => n.endsWith("_tomorrow.json"))) break;
  }
  nomi.sort();
  if (!nomi.length) throw new Error("nessun GeoJSON nell'ultimo commit");
  const zona = async (file) => {
    const j = await get("https://raw.githubusercontent.com/" + REPO + "/master/" + file);
    const f = j.features.find((x) => x.properties?.["Nome zona"] === "Aniene" && (x.properties.Comuni ?? []).includes("Subiaco"));
    if (!f) return null;
    const p = f.properties;
    return {
      sintesi: p["Rappresentata nella mappa"] ?? null,
      idraulico: p["Per rischio idraulico"] ?? null,
      temporali: p["Per rischio temporali"] ?? null,
      idrogeologico: p["Per rischio idrogeologico"] ?? null,
      file: "https://github.com/" + REPO + "/blob/master/" + file,
    };
  };
  const oggiF = nomi.filter((n) => n.endsWith("_today.json")).at(-1);
  const domaniF = nomi.filter((n) => n.endsWith("_tomorrow.json")).at(-1);
  const m = (oggiF ?? domaniF).match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})/);
  const giorno = (file, piu) => { const d = new Date(Date.UTC(+file.match(/(\d{4})(\d{2})(\d{2})_/)[1], +file.match(/(\d{4})(\d{2})(\d{2})_/)[2] - 1, +file.match(/(\d{4})(\d{2})(\d{2})_/)[3] + piu)); return d.toISOString().slice(0, 10); };
  return {
    fonte: "Dipartimento della Protezione Civile, bollettini di criticità idrogeologica e idraulica (CC BY 4.0)",
    zona: "Aniene",
    emesso: m[3] + "/" + m[2] + "/" + m[1] + " ore " + m[4] + ":" + m[5],
    oggi: oggiF ? { giorno: giorno(oggiF, 0), ...(await zona(oggiF)) } : null,
    domani: domaniF ? { giorno: giorno(domaniF, 1), ...(await zona(domaniF)) } : null,
  };
}

/* Colori della legenda GIBS (colormap VIIRS_NDSI_Snow_Cover): classi fisse, il resto è neve (NDSI 1–100). */
const CLASSI = {
  "0,255,0": "nessuna neve", "0,191,255": "nuvole", "189,0,189": "notte", "255,200,255": "dato mancante",
  "200,200,200": "non classificato", "0,0,255": "acqua", "35,35,117": "mare", "170,0,0": "sensore saturo", "255,255,255": null,
};
/* Coordinate dei nodi OSM: place=hamlet Livata, place=neighbourhood Campo dell'Osso, natural=peak Monna dell'Orso (node/8220499068). */
const PUNTI = [
  { id: "livata", nome: "Livata", lat: 41.93978, lon: 13.14658 },
  { id: "campo-dell-osso", nome: "Campo dell'Osso", lat: 41.94813, lon: 13.16653 },
  { id: "monna-dell-orso", nome: "Monna dell'Orso", lat: 41.94735, lon: 13.1875 },
];
function pixel(lat, lon, z = 8) {
  const n = 2 ** z * 256;
  const x = ((lon + 180) / 360) * n;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return { tx: Math.floor(x / 256), ty: Math.floor(y / 256), px: Math.floor(x % 256), py: Math.floor(y % 256) };
}
async function neve() {
  const t = pixel(PUNTI[0].lat, PUNTI[0].lon);
  for (let giorni = 0; giorni < 8; giorni++) {
    const data = new Date(Date.now() - giorni * 86400000).toISOString().slice(0, 10);
    let png;
    try {
      png = await get("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_NDSI_Snow_Cover/default/" + data + "/GoogleMapsCompatible_Level8/8/" + t.ty + "/" + t.tx + ".png", "buffer");
    } catch { continue; }
    const { data: raw, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const punti = PUNTI.map((p) => {
      const q = pixel(p.lat, p.lon);
      if (q.tx !== t.tx || q.ty !== t.ty) return { ...p, stato: null };
      const k = (q.py * info.width + q.px) * info.channels;
      const rgb = raw[k] + "," + raw[k + 1] + "," + raw[k + 2];
      const stato = rgb in CLASSI ? CLASSI[rgb] : "neve";
      return { id: p.id, nome: p.nome, stato };
    });
    if (punti.every((p) => p.stato == null || p.stato === "dato mancante")) continue;
    return {
      fonte: "NASA GIBS, VIIRS NOAA-20 NDSI Snow Cover (circa 375 m). We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).",
      data, punti,
    };
  }
  throw new Error("nessuna tessera utile negli ultimi 8 giorni");
}

async function impianti() {
  const html = await get(FONTE_IMPIANTI_URL, "text");
  const dato = estraiStatoImpianti(html, new Date().toISOString());
  if (!dato) throw new Error("stato impianti non presente nel bollettino");
  return dato;
}

async function carburanti() {
  const [anag, prez] = await Promise.all([
    get("https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv", "text"),
    get("https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv", "text"),
  ]);
  const dato = estraiCarburantiMimit(anag, prez, "SUBIACO");
  if (!dato) throw new Error("nessun impianto con prezzi trovato per Subiaco");
  return dato;
}

async function incendi() {
  const html = await get(URL_FWI_EFFIS, "text");
  const dato = estraiFwiEffis(html, new Date().toISOString().slice(0, 10));
  if (!dato) throw new Error("valore FWI non presente nella risposta EFFIS");
  return dato;
}
async function cotralSubiaco() {
  const zip = await get(URL_COTRAL_GTFS, "buffer", HEADER_BUSONE);
  const stopsCsv = estraiFileZip(zip, "stops.txt").toString("utf8");
  const routesCsv = estraiFileZip(zip, "routes.txt").toString("utf8");
  const tripsCsv = estraiFileZip(zip, "trips.txt").toString("utf8");
  const stopTimesCsv = estraiFileZip(zip, "stop_times.txt").toString("utf8");
  const shapesCsv = estraiFileZip(zip, "shapes.txt").toString("utf8");
  return estraiCotralSubiaco({ stopsCsv, routesCsv, tripsCsv, stopTimesCsv, shapesCsv, generato: new Date().toISOString() });
}

async function satelliti() {
  const [stazioni, visibili] = await Promise.all([
    get(URL_CELESTRAK_STATIONS, "json"),
    get(URL_CELESTRAK_VISUAL, "json"),
  ]);
  return compattaSatellitiOmm(stazioni, visibili, new Date().toISOString());
}

mkdirSync(DIR_DATI, { recursive: true });

const esito = { generato: new Date().toISOString() };
for (const [nome, fn] of [["allerta", allerta], ["neve", neve], ["impianti", impianti], ["carburanti", carburanti], ["incendi", incendi]]) {
  try { esito[nome] = await fn(); console.log(nome, "ok"); }
  catch (err) { esito[nome] = null; console.warn(nome, "non disponibile:", err.message); }
}
writeFileSync(OUT, JSON.stringify(esito));
console.log(JSON.stringify(esito).slice(0, 900));

try {
  const datiCotral = await cotralSubiaco();
  writeFileSync(OUT_COTRAL, JSON.stringify(datiCotral));
  console.log(`cotral-subiaco ok: ${datiCotral.conteggioLinee} linee, ${datiCotral.conteggioFermate} fermate`);
} catch (err) {
  console.warn("cotral-subiaco non disponibile:", err.message);
}

try {
  const datiSat = await satelliti();
  writeFileSync(OUT_SATELLITI, JSON.stringify(datiSat));
  console.log(`satelliti ok: ${datiSat.conteggio} oggetti orbitali`);
} catch (err) {
  console.warn("satelliti non disponibili:", err.message);
}
