/**
 * Stato reale degli impianti di Monte Livata (GET /api/impianti).
 * Legge il bollettino neve strutturato (schema.org SkiResort) di Skiinfo con riserva su dati/oggi.json.
 * Cache 15 minuti (edge + memoria), fallback stale fino a 6 ore.
 * Copyright (c) 2026 NVerlini
 */

import { SITO, TIMEOUT_MS } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const FONTE_IMPIANTI_URL = "https://www.skiinfo.it/lazio/monte-livata/bollettino-neve";
export const SITO_UFFICIALE_LIVATA = "https://livata.it/";
export const TTL_IMPIANTI_MS = 15 * 60_000;
export const STALE_IMPIANTI_MS = 6 * 60 * 60_000;
const UA = "subiaco-isometrica-mcp/1.0 (+https://nverlini.github.io/subiaco-isometrica/)";

function trovaSkiResort(nodo) {
  if (!nodo || typeof nodo !== "object") return null;
  if (Array.isArray(nodo)) {
    for (const item of nodo) { const t = trovaSkiResort(item); if (t) return t; }
    return null;
  }
  const tipo = nodo["@type"];
  if (tipo === "SkiResort" || (Array.isArray(tipo) && tipo.includes("SkiResort"))) return nodo;
  if (Array.isArray(nodo["@graph"])) return trovaSkiResort(nodo["@graph"]);
  return null;
}

export function estraiStatoImpianti(html, verificatoIso = new Date().toISOString()) {
  if (typeof html !== "string" || !html) return null;
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let resort = null;
  for (const m of html.matchAll(re)) {
    try {
      const parsed = JSON.parse(m[1]);
      resort = trovaSkiResort(parsed);
      if (resort) break;
    } catch { /* ignora blocchi non JSON */ }
  }
  if (!resort || !Array.isArray(resort.additionalProperty)) return null;

  const prop = (nome) => resort.additionalProperty.find((p) => p?.name === nome)?.value ?? null;
  const rawStato = prop("Resort status");
  if (typeof rawStato !== "string") return null;
  const etichetta = rawStato.trim();
  let stato = null;
  if (/^apert/i.test(etichetta)) stato = "aperto";
  else if (/^chius/i.test(etichetta)) stato = "chiuso";
  if (!stato) return null;

  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const rawData = prop("Last snow report update");
  const aggiornatoBollettino = typeof rawData === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawData.trim())
    ? rawData.trim()
    : null;

  return {
    stato,
    etichetta,
    impiantiAperti: num(prop("Open lifts")),
    neveBaseCm: num(prop("Base snow depth")),
    neveVettaCm: num(prop("Summit snow depth")),
    aggiornatoBollettino,
    verificato: verificatoIso,
    fonte: { t: "Skiinfo · Bollettino neve Monte Livata", u: FONTE_IMPIANTI_URL },
    sitoUfficiale: { t: "livata.it", u: SITO_UFFICIALE_LIVATA },
  };
}

export class ErroreImpianti extends Error {}

let ultimoImpianti = null;
export function azzeraUltimoImpianti() { ultimoImpianti = null; }

export async function caricaImpianti({ fetchFn = fetch, cache, base = SITO, timeoutMs = TIMEOUT_MS, ora = () => Date.now(), ultimoCondiviso = null } = {}) {
  const carica = async () => {
    try {
      const r = await fetchFn(FONTE_IMPIANTI_URL, { headers: { accept: "text/html", "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error("Skiinfo HTTP " + r.status);
      const html = await r.text();
      const dato = estraiStatoImpianti(html, new Date(ora()).toISOString());
      if (!dato) throw new Error("Stato impianti non trovato nel bollettino");
      ultimoImpianti = { dati: dato, quando: ora() };
      return dato;
    } catch {
      const condiviso = ultimoCondiviso ? await ultimoCondiviso() : null;
      if (condiviso) return { ...condiviso, stale: true };
      if (ultimoImpianti && ora() - ultimoImpianti.quando <= STALE_IMPIANTI_MS) return { ...ultimoImpianti.dati, stale: true };
      // Riserva statica dal bollettino della build
      try {
        const ro = await fetchFn(base + "dati/oggi.json", { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
        if (ro.ok) {
          const oj = await ro.json();
          if (oj?.impianti && (oj.impianti.stato === "aperto" || oj.impianti.stato === "chiuso")) {
            return { ...oj.impianti, stale: true };
          }
        }
      } catch { /* niente riserva statica */ }
      throw new ErroreImpianti("Stato impianti Monte Livata temporaneamente non disponibili");
    }
  };
  return cache ? cache.ottieni("impianti", TTL_IMPIANTI_MS, carica) : carica();
}

const CHIAVE_EDGE = EDGE_ORIGIN + "/api/impianti";
const CHIAVE_EDGE_ULTIMO = EDGE_ORIGIN + "/api/impianti?ultimo-buono=1";

export async function datiImpiantiCondivisi(opts = {}) {
  const valida = (d) => d && (d.stato === "aperto" || d.stato === "chiuso");
  const fresco = await leggiEdge(CHIAVE_EDGE, TTL_IMPIANTI_MS, valida);
  if (fresco) return fresco;
  try {
    const d = await caricaImpianti({ ...opts, ultimoCondiviso: () => leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_IMPIANTI_MS, valida) });
    if (!d.stale) {
      await scriviEdge(CHIAVE_EDGE, d, TTL_IMPIANTI_MS / 1000);
      await scriviEdge(CHIAVE_EDGE_ULTIMO, d, STALE_IMPIANTI_MS / 1000);
    }
    return d;
  } catch (e) {
    const ultimo = await leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_IMPIANTI_MS, valida);
    if (ultimo) return { ...ultimo, stale: true };
    throw e;
  }
}

export async function rispostaImpianti(opts, intestazioni = {}) {
  try {
    const d = await datiImpiantiCondivisi(opts);
    return new Response(JSON.stringify(d), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": d.stale ? "public, max-age=180" : "public, max-age=900", ...intestazioni },
    });
  } catch {
    return new Response(JSON.stringify({ errore: "Stato impianti temporaneamente non disponibile" }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...intestazioni },
    });
  }
}
