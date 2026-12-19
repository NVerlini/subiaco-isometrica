/**
 * Estrazione compatta di dati statici per il livello «Dal vivo»:
 * - Linee, fermate e tracciati stradali reali Cotral (shapes.txt) nell'area di Subiaco e Monte Livata.
 * - Effemeridi orbitali CelesTrak OMM (gruppi stations + visual) per SGP4 nel browser.
 * Copyright (c) 2026 NVerlini
 */

import { inflateRawSync } from "node:zlib";

export const URL_COTRAL_GTFS = "https://proxy.busone.app/cotral/gtfs.zip";
export const URL_CELESTRAK_STATIONS = "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json";
export const URL_CELESTRAK_VISUAL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=json";

export const HEADER_BUSONE = {
  "X-BusOne-Client": "subiaco-isometrica",
  "X-BusOne-Use": "nonprofit",
  "User-Agent": "subiaco-isometrica/0.1 (+https://github.com/NVerlini/subiaco-isometrica)",
};

/** Finestra geografica che copre tutte le fermate di Subiaco, Vignola, monasteri e Monte Livata. */
export const BBOX_FERMATE_SUBIACO = [41.902, 13.062, 41.968, 13.212];

/** Finestre per i tracciati stradali (shapes.txt) usati per agganciare i bus dentro le strade dipinte. */
export const BBOX_TRACCIATI = [
  [41.912, 13.076, 41.935, 13.124], // Subiaco centro + monasteri
  [41.934, 13.140, 41.958, 13.198], // Monte Livata
];

function nelBboxTracciati(lat, lon) {
  for (const [s, w, n, e] of BBOX_TRACCIATI) {
    if (lat >= s && lat <= n && lon >= w && lon <= e) return true;
  }
  return false;
}

/** Parser CSV conforme RFC 4180 per una singola riga (gestisce virgolette e virgole interne). */
export function dividiRigaCsv(riga) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < riga.length; i++) {
    const ch = riga[i];
    if (inQ) {
      if (ch === '"') {
        if (riga[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else if (ch !== "\r") {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** Pulisce il nome di una linea o fermata Cotral dal suffisso tecnico «# CODICE». */
export function pulisciNomeCotral(testo) {
  return String(testo ?? "")
    .replace(/\s*#\s*[A-Za-z0-9_-]+\s*$/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Legge un singolo file da un archivio ZIP in memoria (solo Node core, senza unzip esterno).
 */
export function estraiFileZip(buf, nomeFile) {
  const minOff = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Archivio ZIP non valido (EOCD assente)");
  const numVoci = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);

  for (let n = 0; n < numVoci; n++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) throw new Error("Central directory ZIP corrotta");
    const metodo = buf.readUInt16LE(ptr + 10);
    const dimComp = buf.readUInt32LE(ptr + 20);
    const lenNome = buf.readUInt16LE(ptr + 28);
    const lenExtra = buf.readUInt16LE(ptr + 30);
    const lenComm = buf.readUInt16LE(ptr + 32);
    const offLocale = buf.readUInt32LE(ptr + 42);
    const nome = buf.subarray(ptr + 46, ptr + 46 + lenNome).toString("utf8");
    ptr += 46 + lenNome + lenExtra + lenComm;

    if (nome === nomeFile) {
      if (buf.readUInt32LE(offLocale) !== 0x04034b50) throw new Error("Local header ZIP corrotto");
      const lNome = buf.readUInt16LE(offLocale + 26);
      const lExtra = buf.readUInt16LE(offLocale + 28);
      const inizio = offLocale + 30 + lNome + lExtra;
      const dati = buf.subarray(inizio, inizio + dimComp);
      if (metodo === 0) return dati;
      if (metodo === 8) return inflateRawSync(dati);
      throw new Error(`Metodo ZIP non supportato: ${metodo}`);
    }
  }
  throw new Error(`File non trovato nello ZIP: ${nomeFile}`);
}

/** Semplifica una polilinea [lat, lon][] mantenendo almeno 6 m tra punti consecutivi e rimuovendo duplicati. */
function semplificaPolilinea(punti, minGradi = 0.000055) {
  if (punti.length < 2) return [];
  const out = [punti[0]];
  for (let i = 1; i < punti.length; i++) {
    const prev = out[out.length - 1];
    const cur = punti[i];
    const d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    if (d >= minGradi || i === punti.length - 1) out.push(cur);
  }
  return out.length >= 2 ? out : [];
}

/** Estrae segmenti stradali unici e compatti dai tracciati GTFS (shapes.txt) dentro Subiaco e Monte Livata. */
function estraiTracciatiStradali(shapesCsv, idShapes) {
  if (!shapesCsv || !idShapes || idShapes.size === 0) return [];
  const testo = String(shapesCsv);
  const primaNl = testo.indexOf("\n");
  const idx = indicizzaColonne(primaNl >= 0 ? testo.slice(0, primaNl) : testo);
  let pos = primaNl >= 0 ? primaNl + 1 : testo.length;

  const perShape = new Map();
  while (pos < testo.length) {
    let fine = testo.indexOf("\n", pos);
    if (fine < 0) fine = testo.length;
    const r = testo.slice(pos, fine);
    pos = fine + 1;
    if (!r) continue;
    const c = dividiRigaCsv(r);
    const sid = c[idx.shape_id];
    if (!idShapes.has(sid)) continue;
    const lat = Number(c[idx.shape_pt_lat]);
    const lon = Number(c[idx.shape_pt_lon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !nelBboxTracciati(lat, lon)) continue;
    const seq = Number(c[idx.shape_pt_sequence]) || 0;
    let arr = perShape.get(sid);
    if (!arr) { arr = []; perShape.set(sid, arr); }
    arr.push([seq, Number(lat.toFixed(5)), Number(lon.toFixed(5))]);
  }

  // Deduplica i segmenti stradali (molte linee Cotral condividono le stesse strade di Subiaco)
  const segVisti = new Set();
  const tracciati = [];
  for (const pts of perShape.values()) {
    pts.sort((a, b) => a[0] - b[0]);
    // Spezza in tronchi continui (se il bus esce e rientra dal bbox)
    let blocco = [];
    const svuota = () => {
      const semp = semplificaPolilinea(blocco);
      if (semp.length >= 2) {
        // Tieni solo i tratti che aggiungono segmenti nuovi (evita 40 copie della stessa via)
        let corrente = [];
        for (let i = 0; i < semp.length - 1; i++) {
          const a = semp[i];
          const b = semp[i + 1];
          const ka = Math.round(a[0] * 12000) + "," + Math.round(a[1] * 12000);
          const kb = Math.round(b[0] * 12000) + "," + Math.round(b[1] * 12000);
          const chiave = ka < kb ? ka + "|" + kb : kb + "|" + ka;
          if (!segVisti.has(chiave)) {
            segVisti.add(chiave);
            if (corrente.length === 0) corrente.push(a, b);
            else corrente.push(b);
          } else if (corrente.length >= 2) {
            tracciati.push(corrente);
            corrente = [];
          }
        }
        if (corrente.length >= 2) tracciati.push(corrente);
      }
      blocco = [];
    };

    for (const [, lat, lon] of pts) {
      if (blocco.length > 0) {
        const prev = blocco[blocco.length - 1];
        if (Math.hypot(lat - prev[0], lon - prev[1]) > 0.004) svuota();
      }
      blocco.push([lat, lon]);
    }
    svuota();
  }
  return tracciati;
}

/**
 * Estrae solo le linee, fermate e tracciati stradali Cotral legati a Subiaco e Monte Livata.
 */
export function estraiCotralSubiaco({ stopsCsv, routesCsv, tripsCsv, stopTimesCsv, shapesCsv = "", generato = new Date().toISOString() }) {
  const [s, w, n, e] = BBOX_FERMATE_SUBIACO;

  // 1. Fermate nell'area di Subiaco e Monte Livata
  const fermate = {};
  const idFermate = new Set();
  const righeStop = String(stopsCsv).split("\n");
  const idxStop = indicizzaColonne(righeStop[0]);
  for (let i = 1; i < righeStop.length; i++) {
    const r = righeStop[i];
    if (!r) continue;
    const c = dividiRigaCsv(r);
    const id = c[idxStop.stop_id];
    const nomeRaw = c[idxStop.stop_name] ?? "";
    const lat = Number(c[idxStop.stop_lat]);
    const lon = Number(c[idxStop.stop_lon]);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const nelBbox = lat >= s && lat <= n && lon >= w && lon <= e;
    const perNome = /\b(SUBIACO|LIVATA|CAMPO DELL'OSSO)\b/i.test(nomeRaw);
    if (!nelBbox && !perNome) continue;
    idFermate.add(id);
    fermate[id] = {
      n: pulisciNomeCotral(nomeRaw),
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
    };
  }

  // 2. Corse (trip_id) che toccano almeno una fermata di Subiaco o Livata
  const corseSubiaco = new Set();
  const testoSt = String(stopTimesCsv);
  const primaNl = testoSt.indexOf("\n");
  const idxSt = indicizzaColonne(primaNl >= 0 ? testoSt.slice(0, primaNl) : testoSt);
  let pos = primaNl >= 0 ? primaNl + 1 : testoSt.length;
  while (pos < testoSt.length) {
    let fine = testoSt.indexOf("\n", pos);
    if (fine < 0) fine = testoSt.length;
    const r = testoSt.slice(pos, fine);
    pos = fine + 1;
    if (!r) continue;
    const c = dividiRigaCsv(r);
    const stopId = c[idxSt.stop_id];
    if (idFermate.has(stopId)) {
      const tripId = c[idxSt.trip_id];
      if (tripId) corseSubiaco.add(tripId);
    }
  }

  // 3. Linee (route_id) e tracciati (shape_id) associati alle corse trovate
  const idLinee = new Set();
  const idShapes = new Set();
  const righeTrips = String(tripsCsv).split("\n");
  const idxTrip = indicizzaColonne(righeTrips[0]);
  for (let i = 1; i < righeTrips.length; i++) {
    const r = righeTrips[i];
    if (!r) continue;
    const c = dividiRigaCsv(r);
    if (corseSubiaco.has(c[idxTrip.trip_id])) {
      const routeId = c[idxTrip.route_id];
      if (routeId) idLinee.add(routeId);
      const shapeId = c[idxTrip.shape_id];
      if (shapeId) idShapes.add(shapeId);
    }
  }

  // 4. Metadati delle linee trovate
  const linee = {};
  const righeRoutes = String(routesCsv).split("\n");
  const idxRoute = indicizzaColonne(righeRoutes[0]);
  for (let i = 1; i < righeRoutes.length; i++) {
    const r = righeRoutes[i];
    if (!r) continue;
    const c = dividiRigaCsv(r);
    const routeId = c[idxRoute.route_id];
    if (!idLinee.has(routeId)) continue;
    linee[routeId] = {
      c: (c[idxRoute.route_short_name] ?? "").trim(),
      n: pulisciNomeCotral(c[idxRoute.route_long_name] ?? c[idxRoute.route_short_name] ?? routeId),
    };
  }

  // 5. Tracciati stradali reali Cotral dentro le mappe dipinte
  const tracciati = estraiTracciatiStradali(shapesCsv, idShapes);

  return {
    generato,
    fonte: "Cotral S.p.A. (dati GTFS tramite BusOne, uso non commerciale)",
    conteggioLinee: Object.keys(linee).length,
    conteggioFermate: Object.keys(fermate).length,
    conteggioTracciati: tracciati.length,
    linee,
    fermate,
    tracciati,
  };
}

function indicizzaColonne(intestazione) {
  const cols = dividiRigaCsv(String(intestazione ?? "").replace(/^\uFEFF/, ""));
  const out = {};
  cols.forEach((nome, i) => { out[nome.trim()] = i; });
  return out;
}

const CAMPI_OMM = [
  "OBJECT_NAME", "OBJECT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY",
  "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY",
  "EPHEMERIS_TYPE", "CLASSIFICATION_TYPE", "NORAD_CAT_ID", "ELEMENT_SET_NO",
  "REV_AT_EPOCH", "BSTAR", "MEAN_MOTION_DOT", "MEAN_MOTION_DDOT",
];

export function compattaSatellitiOmm(stazioni = [], visibili = [], generato = new Date().toISOString()) {
  const perId = new Map();
  const aggiungi = (lista, gruppo) => {
    for (const voce of Array.isArray(lista) ? lista : []) {
      const id = Number(voce?.NORAD_CAT_ID);
      if (!Number.isFinite(id) || !voce?.EPOCH || !voce?.OBJECT_NAME) continue;
      if (perId.has(id)) continue;
      const compatto = { g: gruppo };
      for (const k of CAMPI_OMM) {
        if (voce[k] !== undefined) compatto[k] = voce[k];
      }
      perId.set(id, compatto);
    }
  };
  aggiungi(stazioni, "s");
  aggiungi(visibili, "v");

  const oggetti = [...perId.values()];
  return {
    generato,
    fonte: "CelesTrak (elementi orbitali GP/OMM)",
    conteggio: oggetti.length,
    oggetti,
  };
}
