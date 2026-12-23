/**
 * Posizione GPS dell'utente, bussola localizzata, scala UV e riepilogo pollini (IT/EN).
 * Funzioni pure, testabili in Node.
 * Copyright (c) 2026 NVerlini
 */

import { BBOX_MAPPE, nelBbox, distanzaKm, azimutGradi, direzioneCardinale, OSSERVATORI } from "./live.mjs";

const CARDINALI_EN = { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SO: "SW", O: "W", NO: "NW" };

/** Punto cardinale italiano (N, NE, …, SO, O, NO) nella lingua richiesta. */
export function cardinaleLingua(cardinale, lang = "it") {
  if (!cardinale) return "";
  return lang === "en" ? (CARDINALI_EN[cardinale] ?? cardinale) : cardinale;
}

/**
 * Dove cade la posizione GPS: nel mondo attivo, nell'altro mondo (da attivare) o fuori mappa.
 * Ritorna { esito: "mappa", regione, cambia } oppure { esito: "fuori", distanzaKm, cardinale } o { esito: "invalido" }.
 */
export function valutaPosizioneGps(lat, lon, regioneAttiva = "subiaco") {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { esito: "invalido" };
  const attiva = BBOX_MAPPE[regioneAttiva] ? regioneAttiva : "subiaco";
  const ordine = [attiva, ...Object.keys(BBOX_MAPPE).filter((r) => r !== attiva)];
  for (const r of ordine) {
    if (nelBbox(lat, lon, BBOX_MAPPE[r])) return { esito: "mappa", regione: r, cambia: r !== attiva };
  }
  const o = OSSERVATORI.subiaco;
  return {
    esito: "fuori",
    distanzaKm: distanzaKm(o.lat, o.lon, lat, lon),
    cardinale: direzioneCardinale(azimutGradi(o.lat, o.lon, lat, lon)),
  };
}

/** Avviso «fuori mappa» localizzato. */
export function testoFuoriMappa(km, cardinale, lang = "it") {
  const n = km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
  const num = n.toLocaleString(lang === "en" ? "en-US" : "it-IT");
  const c = cardinaleLingua(cardinale, lang);
  return lang === "en"
    ? "You are " + num + " km " + c + " of Subiaco (outside map area)"
    : "Sei a " + num + " km a " + c + " di Subiaco (fuori mappa)";
}

const UV_EN = { basso: "Low", moderato: "Moderate", alto: "High", "molto-alto": "Very high", estremo: "Extreme" };
const UV_IT = { basso: "Basso", moderato: "Moderato", alto: "Alto", "molto-alto": "Molto alto", estremo: "Estremo" };

/** Scala OMS dell'indice UV: 0–2 basso, 3–5 moderato, 6–7 alto, 8–10 molto alto, 11+ estremo. */
export function scalaUv(valore, lang = "it") {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  const v = Math.round(valore);
  const classe = v <= 2 ? "basso" : v <= 5 ? "moderato" : v <= 7 ? "alto" : v <= 10 ? "molto-alto" : "estremo";
  return { classe, etichetta: (lang === "en" ? UV_EN : UV_IT)[classe] };
}

const num1 = (v, lang) => {
  const r = Math.round(v * 10) / 10;
  return lang === "en" ? String(r) : String(r).replace(".", ",");
};

/** Testo UV: «2 · Basso (max 3)». */
export function testoUv(attuale, max, lang = "it") {
  const rif = attuale ?? max;
  const s = scalaUv(rif, lang);
  if (!s) return null;
  let testo = num1(rif, lang) + " · " + s.etichetta;
  if (attuale != null && max != null && max > attuale + 0.05) testo += " (max " + num1(max, lang) + ")";
  return { testo, classe: s.classe };
}

export const POLLINI_NOMI = {
  alder_pollen: ["Ontano", "Alder"],
  birch_pollen: ["Betulla", "Birch"],
  grass_pollen: ["Graminacee", "Grass"],
  mugwort_pollen: ["Artemisia", "Mugwort"],
  olive_pollen: ["Olivo", "Olive"],
  ragweed_pollen: ["Ambrosia", "Ragweed"],
};

/** Livello pollinico indicativo (grani/m³). */
export function livelloPolline(v, lang = "it") {
  const en = lang === "en";
  if (v < 10) return en ? "low" : "basso";
  if (v < 50) return en ? "moderate" : "moderato";
  if (v < 200) return en ? "high" : "alto";
  return en ? "very high" : "molto alto";
}

/** Riepilogo pollini: «bassi / fuori stagione» se tutto è zero o nullo, altrimenti i 3 principali con livello. */
export function riepilogoPollini(pollini, lang = "it") {
  const en = lang === "en";
  const attivi = Object.entries(pollini ?? {})
    .filter(([k, v]) => POLLINI_NOMI[k] && typeof v === "number" && Number.isFinite(v) && v >= 1)
    .sort((a, b) => b[1] - a[1]);
  if (!attivi.length) return { attivi: [], testo: en ? "low / off-season" : "bassi / fuori stagione" };
  const lista = attivi.slice(0, 3).map(([k, v]) => [POLLINI_NOMI[k][en ? 1 : 0], Math.round(v), livelloPolline(v, lang)]);
  return { attivi: lista, testo: lista.map(([n, v, l]) => n + " " + v + " (" + l + ")").join(" · ") + (en ? " grains/m³" : " grani/m³") };
}
