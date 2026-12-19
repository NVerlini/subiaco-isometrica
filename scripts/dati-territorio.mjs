#!/usr/bin/env node
/**
 * Snapshot dei dati aperti per sentieri, natura, servizi pratici e Comune.
 * Scarica una volta (con cache) in data/raw/dintorni/ i dati grezzi, che non si versionano:
 * li legge poi scripts/dati-aperti.mjs per scrivere web/public/dati/info.json.
 *
 * Fonti: OpenStreetMap via Overpass (ODbL), iNaturalist (licenza per osservazione e per foto),
 * OpenCoesione (CC BY 4.0), Italia Domani - localizzazione progetti PNRR (CC BY 4.0),
 * ISPRA IdroGEO (CC BY 4.0), ISTAT (CC BY 4.0), Protezione Civile (classificazione sismica).
 * Se una fonte non risponde, il suo file manca e il blocco relativo non compare.
 *
 * Uso: node scripts/dati-territorio.mjs [--aggiorna]
 * Copyright (c) 2026 NVerlini
 */

import { existsSync, mkdirSync, writeFileSync, readFileSync, createWriteStream } from "node:fs";
import path from "node:path";
import { RAW } from "../pipeline/src/config.mjs";
import { interrogaOverpass, userAgent } from "../pipeline/src/overpass.mjs";

const AGGIORNA = process.argv.includes("--aggiorna");
const DIR = path.join(RAW, "dintorni");
mkdirSync(DIR, { recursive: true });
// Riquadro dei sentieri (più largo della mappa: comprende Livata, Campo dell'Osso e i paesi vicini)
const RIQ = "41.86,13.03,41.99,13.24";
// Riquadro dei punti: area dipinta più Monte Livata
const PUNTI = "41.88,13.04,41.975,13.21";
const CENTRO = { lat: 41.92609, lon: 13.09482 };

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function scarica(url, { tipo = "json", tentativi = 3, headers = {} } = {}) {
  let ultimo;
  for (let i = 0; i < tentativi; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": userAgent(), ...headers }, signal: AbortSignal.timeout(180000) });
      if (r.ok) return tipo === "json" ? r.json() : tipo === "testo" ? r.text() : Buffer.from(await r.arrayBuffer());
      ultimo = "HTTP " + r.status;
      if (![429, 500, 502, 503, 504].includes(r.status)) break;
    } catch (e) { ultimo = e.message; }
    await pausa(2000 * (i + 1));
  }
  throw new Error(url + ": " + ultimo);
}
async function passo(nome, fn) {
  const file = path.join(DIR, nome);
  if (!AGGIORNA && existsSync(file)) { console.log("  in cache", nome); return; }
  try {
    const dati = await fn();
    writeFileSync(file, typeof dati === "string" ? dati : JSON.stringify(dati));
    console.log("  scritto", nome);
  } catch (e) {
    console.error("  NON disponibile", nome + ":", e.message);
  }
}
const overpass = async (q) => (await interrogaOverpass(q, { timeoutSec: 150 })).json;

// --- OpenStreetMap ---
await passo("osm-sentieri.json", () => overpass(
  "[out:json][timeout:150];relation[type=route][route~\"^(hiking|foot|mtb)$\"](" + RIQ + ");out tags geom;"));
await passo("osm-parco.json", () => overpass("[out:json][timeout:120];relation(17278735);out body;way(r);out skel geom;"));
await passo("osm-natura.json", () => overpass("[out:json][timeout:120];(" +
  "nwr[natural=spring](" + PUNTI + ");nwr[amenity=drinking_water](" + PUNTI + ");nwr[amenity=fountain](" + PUNTI + ");nwr[man_made=water_tap](" + PUNTI + ");" +
  "nwr[tourism=viewpoint](" + PUNTI + ");nwr[natural=cave_entrance](" + PUNTI + ");" +
  "nwr[amenity=shelter](" + PUNTI + ");nwr[tourism=alpine_hut](" + PUNTI + ");nwr[tourism=wilderness_hut](" + PUNTI + ");" +
  "node[natural=peak][name](" + RIQ + ");node[natural=saddle][name](" + PUNTI + ");" +
  ");out tags center;"));
await passo("osm-pratici.json", () => overpass("[out:json][timeout:120];(" +
  "nwr[amenity=parking](" + PUNTI + ");nwr[amenity=toilets](" + PUNTI + ");nwr[amenity=charging_station](" + PUNTI + ");" +
  "nwr[emergency=defibrillator](" + PUNTI + ");nwr[amenity=atm](" + PUNTI + ");nwr[amenity=police](" + PUNTI + ");nwr[amenity=clinic](" + PUNTI + ");nwr[amenity=doctors](" + PUNTI + ");" +
  ");out tags center;"));
// Geometrie complete dei percorsi e del parco dall'API di OpenStreetMap (relation/full), una relazione per volta,
// perché Overpass con la geometria delle relazioni lunghe (es. E1) va spesso in timeout.
const DIR_REL = path.join(DIR, "osm-rel");
mkdirSync(DIR_REL, { recursive: true });
const idRel = [17278735];
try { idRel.push(...JSON.parse(readFileSync(path.join(DIR, "osm-sentieri.json"), "utf8")).elements.filter((e) => e.type === "relation").map((e) => e.id)); } catch { /* manca l'elenco */ }
let scaricate = 0;
for (const id of idRel) {
  const file = path.join(DIR_REL, id + ".json");
  if (!AGGIORNA && existsSync(file)) continue;
  try {
    const j = await scarica("https://api.openstreetmap.org/api/0.6/relation/" + id + "/full.json", { headers: { Accept: "application/json" } });
    writeFileSync(file, JSON.stringify(j));
    scaricate++;
  } catch (e) { console.error("  relazione", id, "non disponibile:", e.message); }
  await pausa(700);
}
console.log("  relazioni complete scaricate:", scaricate, "su", idRel.length);

// --- iNaturalist: osservazioni «research grade» entro 8 km dal centro ---
const INAT = "https://api.inaturalist.org/v1/";
const geo = "lat=" + CENTRO.lat + "&lng=" + CENTRO.lon + "&radius=8";
await passo("inat-specie.json", async () => {
  const j = await scarica(INAT + "observations/species_counts?" + geo + "&quality_grade=research&per_page=200&locale=it");
  return { scaricato: new Date().toISOString(), ...j };
});
await passo("inat-osservazioni.json", async () => {
  // Solo foto con licenza compatibile: CC0, CC BY, CC BY-SA
  const tutte = [];
  for (let p = 1; p <= 3; p++) {
    const j = await scarica(INAT + "observations?" + geo + "&quality_grade=research&photo_license=cc0,cc-by,cc-by-sa&per_page=200&order_by=votes&locale=it&page=" + p);
    tutte.push(...j.results.map((o) => ({
      id: o.id, uri: o.uri, osservato: o.observed_on, utente: o.user?.login, nomeUtente: o.user?.name || null,
      licenzaOss: o.license_code, taxon: o.taxon && { id: o.taxon.id, nome: o.taxon.name, comune: o.taxon.preferred_common_name ?? null, gruppo: o.taxon.iconic_taxon_name, rango: o.taxon.rank },
      foto: (o.photos ?? []).map((f) => ({ id: f.id, url: f.url, licenza: f.license_code, attribuzione: f.attribution })),
    })));
    if (j.results.length < 200) break;
    await pausa(1200);
  }
  return { scaricato: new Date().toISOString(), risultati: tutte };
});

// --- OpenCoesione: progetti localizzati nel comune ---
await passo("opencoesione-progetti.json", async () => {
  const tutti = [];
  let url = "https://opencoesione.gov.it/it/api/progetti/?territorio=subiaco-comune&page_size=500&format=json";
  for (let i = 0; i < 10 && url; i++) {
    const j = await scarica(url);
    tutti.push(...(j.results ?? []));
    url = j.next;
    await pausa(800);
  }
  return { scaricato: new Date().toISOString(), progetti: tutti };
});

// --- ISPRA IdroGEO: indicatori del comune (ISTAT 058103) ---
await passo("idrogeo-subiaco.json", () => scarica("https://idrogeo.isprambiente.it/api/pir/comuni/058103"));

// --- ISTAT: popolazione residente al 1° gennaio (flusso 22_289), dal 2019 ---
await passo("istat-popolazione.csv", () => scarica("https://esploradati.istat.it/SDMXWS/rest/data/22_289/A.058103.JAN.9.TOTAL.99?startPeriod=2019&format=csvdata", { tipo: "testo" }));

// --- Protezione Civile: classificazione sismica (maggio 2025), solo la riga di Subiaco ---
await passo("sismica-subiaco.json", async () => {
  const csv = await scarica("https://rischi.protezionecivile.gov.it/static/4717c6a369cdc298b69730c9d740e39a/classificazione-sismica-aggiornata-maggio-2025.csv", { tipo: "testo" });
  const righe = csv.split(/\r?\n/);
  const sep = righe[0].includes(";") ? ";" : ",";
  const testa = righe[0].split(sep).map((s) => s.replace(/^"|"$/g, "").trim());
  const r = righe.find((x) => /(^|[;,"])0?58103([;,"]|$)/.test(x) || /[;,"]Subiaco[;,"]/i.test(x));
  if (!r) throw new Error("Subiaco non trovato nel CSV");
  const val = r.split(sep).map((s) => s.replace(/^"|"$/g, "").trim());
  return { scaricato: new Date().toISOString(), riga: Object.fromEntries(testa.map((k, i) => [k, val[i]])) };
});

// --- Italia Domani: localizzazione dei progetti PNRR (CSV nazionale, si tengono solo le righe di Subiaco) ---
await passo("pnrr-subiaco.json", async () => {
  const buf = await scarica("https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/PNRR_Localizzazione.csv", { tipo: "bytes" });
  const testo = buf.toString("utf8").replace(/^\uFEFF/, "");
  const righe = testo.split(/\r?\n/);
  const sep = (righe[0].match(/;/g) ?? []).length > (righe[0].match(/,/g) ?? []).length ? ";" : ",";
  const dividi = (s) => { const out = []; let cur = ""; let q = false; for (const ch of s) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  const testa = dividi(righe[0]);
  const scelte = righe.slice(1).filter((x) => /subiaco/i.test(x)).map((x) => Object.fromEntries(dividi(x).map((v, i) => [testa[i], v])));
  return { scaricato: new Date().toISOString(), colonne: testa, righe: scelte };
});

// --- Italia Domani: anagrafica dei progetti PNRR (titolo, importi), solo i CUP localizzati a Subiaco ---
await passo("pnrr-progetti-subiaco.json", async () => {
  const loc = JSON.parse(readFileSync(path.join(DIR, "pnrr-subiaco.json"), "utf8"));
  const cup = new Set(loc.righe.map((r) => r.CUP));
  const testo = (await scarica("https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/PNRR_Progetti.csv", { tipo: "bytes" })).toString("utf8").replace(/^\uFEFF/, "");
  const righe = testo.split(/\r?\n/);
  const sep = (righe[0].match(/;/g) ?? []).length > (righe[0].match(/,/g) ?? []).length ? ";" : ",";
  const dividi = (s) => { const out = []; let cur = ""; let q = false; for (const ch of s) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  const testa = dividi(righe[0]);
  const iCup = testa.indexOf("CUP");
  const scelte = [];
  for (const x of righe.slice(1)) {
    if (![...cup].some((c) => x.includes(c))) continue;
    const v = dividi(x);
    if (cup.has(v[iCup])) scelte.push(Object.fromEntries(v.map((y, i) => [testa[i], y])));
  }
  return { scaricato: new Date().toISOString(), colonne: testa, righe: scelte };
});


// --- Open-Meteo Historical ERA5 (2016–2025): medie mensili di Subiaco e Monte Livata ---
await passo("clima-subiaco.json", () => scarica(
  "https://archive-api.open-meteo.com/v1/archive?latitude=41.926&longitude=13.095&start_date=2016-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Europe%2FRome"
));
await passo("clima-livata.json", () => scarica(
  "https://archive-api.open-meteo.com/v1/archive?latitude=41.946&longitude=13.153&elevation=1400&start_date=2016-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Europe%2FRome"
));

console.log("Fatto.");
