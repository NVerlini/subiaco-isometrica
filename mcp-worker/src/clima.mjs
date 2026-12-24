/**
 * Clima storico ERA5 degli ultimi 12 mesi completi per Subiaco e Monte Livata (GET /api/clima).
 * Fonte: Open-Meteo Archive / ERA5 (CC BY 4.0). Cache 24 ore (edge + memoria), stale 7 giorni.
 * Copyright (c) 2026 NVerlini
 */

import { ZONE, TIMEOUT_MS } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_CLIMA_MS = 24 * 60 * 60_000;
export const STALE_CLIMA_MS = 7 * 24 * 60 * 60_000;
export const MESI_BREVI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
const UA = "subiaco-isometrica-mcp/1.0 (+https://nverlini.github.io/subiaco-isometrica/)";

export class ErroreClima extends Error {}

/** Calcola l'intervallo [startDate, endDate] degli ultimi 12 mesi di calendario completi prima del mese corrente. */
export function intervalloUltimi12Mesi(oraMs = Date.now()) {
  const oggi = new Date(oraMs);
  const fine = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth(), 0)); // ultimo giorno del mese precedente
  const inizio = new Date(Date.UTC(fine.getUTCFullYear(), fine.getUTCMonth() - 11, 1));
  return {
    inizio: inizio.toISOString().slice(0, 10),
    fine: fine.toISOString().slice(0, 10),
  };
}

export function aggregaClima12Mesi(archivio, zonaObj, intervallo, oraMs = Date.now()) {
  const d = archivio?.daily;
  if (!d || !Array.isArray(d.time) || !Array.isArray(d.temperature_2m_min) || !Array.isArray(d.temperature_2m_max) || !Array.isArray(d.precipitation_sum)) {
    return null;
  }
  const perMese = new Map();
  for (let i = 0; i < d.time.length; i++) {
    const t = String(d.time[i] ?? "");
    const m = t.match(/^(\d{4})-(\d{2})-/);
    if (!m) continue;
    const chiave = m[1] + "-" + m[2];
    const meseNum = Number(m[2]);
    if (meseNum < 1 || meseNum > 12) continue;
    if (!perMese.has(chiave)) {
      perMese.set(chiave, { annoMese: chiave, meseNum, tmeanS: 0, tmeanN: 0, tminS: 0, tminN: 0, tmaxS: 0, tmaxN: 0, pioggia: 0, pioggiaN: 0 });
    }
    const b = perMese.get(chiave);
    const tm = d.temperature_2m_mean?.[i];
    const tmin = d.temperature_2m_min[i];
    const tmax = d.temperature_2m_max[i];
    const pr = d.precipitation_sum[i];
    if (typeof tm === "number" && Number.isFinite(tm)) { b.tmeanS += tm; b.tmeanN++; }
    if (typeof tmin === "number" && Number.isFinite(tmin)) { b.tminS += tmin; b.tminN++; }
    if (typeof tmax === "number" && Number.isFinite(tmax)) { b.tmaxS += tmax; b.tmaxN++; }
    if (typeof pr === "number" && Number.isFinite(pr) && pr >= 0) { b.pioggia += pr; b.pioggiaN++; }
  }
  const arr = [...perMese.values()].sort((a, b) => a.annoMese.localeCompare(b.annoMese));
  const mesi = arr.map((b) => {
    const tempMinC = b.tminN ? +(b.tminS / b.tminN).toFixed(1) : null;
    const tempMaxC = b.tmaxN ? +(b.tmaxS / b.tmaxN).toFixed(1) : null;
    const tempMediaC = b.tmeanN
      ? +(b.tmeanS / b.tmeanN).toFixed(1)
      : (tempMinC != null && tempMaxC != null ? +((tempMinC + tempMaxC) / 2).toFixed(1) : null);
    return {
      annoMese: b.annoMese,
      mese: MESI_BREVI[b.meseNum - 1],
      meseNum: b.meseNum,
      tempMediaC,
      tempMinC,
      tempMaxC,
      pioggiaMm: b.pioggiaN ? Math.round(b.pioggia) : null,
    };
  }).filter((m) => m.tempMinC != null && m.tempMaxC != null);
  if (!mesi.length) return null;

  const media = (k) => +(mesi.reduce((s, m) => s + m[k], 0) / mesi.length).toFixed(1);
  const pioggiaTotaleMm = mesi.reduce((s, m) => s + (m.pioggiaMm ?? 0), 0);
  const caldo = [...mesi].sort((a, b) => b.tempMaxC - a.tempMaxC)[0];
  const freddo = [...mesi].sort((a, b) => a.tempMinC - b.tempMinC)[0];
  const piovoso = [...mesi].sort((a, b) => (b.pioggiaMm ?? 0) - (a.pioggiaMm ?? 0))[0];

  return {
    zona: zonaObj.id,
    nome: zonaObj.nome,
    quotaM: zonaObj.quotaM,
    periodo: { inizio: intervallo.inizio, fine: intervallo.fine },
    fonte: "Open-Meteo · ERA5",
    licenza: "CC BY 4.0",
    aggiornato: new Date(oraMs).toISOString(),
    riepilogoAnnuale: {
      tempMediaC: media("tempMediaC"),
      tempMinC: media("tempMinC"),
      tempMaxC: media("tempMaxC"),
      pioggiaTotaleMm: Math.round(pioggiaTotaleMm),
      mesePiuCaldo: caldo.annoMese,
      mesePiuFreddo: freddo.annoMese,
      mesePiuPiovoso: piovoso.annoMese,
    },
    mesi,
  };
}

const ultimiClima = new Map();
export function azzeraUltimiClima() { ultimiClima.clear(); }

export async function caricaClima(zona = "subiaco", { fetchFn = fetch, cache, timeoutMs = TIMEOUT_MS, ora = () => Date.now(), ultimoCondiviso = null } = {}) {
  const z = ZONE[zona];
  if (!z) throw new ErroreClima("Zona non valida");
  const carica = async () => {
    const intervallo = intervalloUltimi12Mesi(ora());
    const url = "https://archive-api.open-meteo.com/v1/archive?latitude=" + z.lat + "&longitude=" + z.lon +
      "&start_date=" + intervallo.inizio + "&end_date=" + intervallo.fine +
      "&daily=temperature_2m_mean,temperature_2m_min,temperature_2m_max,precipitation_sum&timezone=Europe%2FRome";
    try {
      const r = await fetchFn(url, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error("ERA5 HTTP " + r.status);
      const j = await r.json();
      const out = aggregaClima12Mesi(j, z, intervallo, ora());
      if (!out) throw new Error("Formato ERA5 non valido");
      ultimiClima.set(z.id, { dati: out, quando: ora() });
      return out;
    } catch {
      const condiviso = ultimoCondiviso ? await ultimoCondiviso() : null;
      if (condiviso) return { ...condiviso, stale: true };
      const loc = ultimiClima.get(z.id);
      if (loc && ora() - loc.quando <= STALE_CLIMA_MS) return { ...loc.dati, stale: true };
      throw new ErroreClima("Dati climatici ERA5 temporaneamente non disponibili");
    }
  };
  return cache ? cache.ottieni("clima:" + z.id, TTL_CLIMA_MS, carica) : carica();
}

export async function datiClimaCondivisi(zona = "subiaco", opts = {}) {
  const z = ZONE[zona];
  if (!z) throw new ErroreClima("Zona non valida");
  const chiave = EDGE_ORIGIN + "/api/clima?zona=" + z.id;
  const chiaveUltimo = EDGE_ORIGIN + "/api/clima?zona=" + z.id + "&ultimo-buono=1";
  const valida = (d) => d && d.zona === z.id && Array.isArray(d.mesi) && d.mesi.length > 0;
  const fresco = await leggiEdge(chiave, TTL_CLIMA_MS, valida);
  if (fresco) return fresco;
  try {
    const d = await caricaClima(z.id, { ...opts, ultimoCondiviso: () => leggiEdge(chiaveUltimo, STALE_CLIMA_MS, valida) });
    if (!d.stale) {
      await scriviEdge(chiave, d, TTL_CLIMA_MS / 1000);
      await scriviEdge(chiaveUltimo, d, STALE_CLIMA_MS / 1000);
    }
    return d;
  } catch (e) {
    const ultimo = await leggiEdge(chiaveUltimo, STALE_CLIMA_MS, valida);
    if (ultimo) return { ...ultimo, stale: true };
    throw e;
  }
}

export async function rispostaClima(zona, opts, intestazioni = {}) {
  const z = zona || "subiaco";
  if (!ZONE[z]) {
    return new Response(JSON.stringify({ errore: "Parametro zona non valido (usa subiaco o monte-livata)" }), {
      status: 400,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...intestazioni },
    });
  }
  try {
    const d = await datiClimaCondivisi(z, opts);
    return new Response(JSON.stringify(d), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": d.stale ? "public, max-age=600" : "public, max-age=86400", ...intestazioni },
    });
  } catch {
    return new Response(JSON.stringify({ errore: "Dati climatici temporaneamente non disponibili" }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...intestazioni },
    });
  }
}
