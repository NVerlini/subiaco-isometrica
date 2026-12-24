/**
 * Proxy cachato per i bus Cotral in tempo reale nell'area di Subiaco e Valle dell'Aniene (GET /api/bus).
 * Condiviso tra mappa web e tool MCP bus_cotral_live.
 * Cache 20 s (edge + memoria), fallback stale fino a 3 minuti.
 * Copyright (c) 2026 NVerlini
 */

import { SITO, ZONE, URL_COTRAL_LIVE, HEADER_BUSONE, TTL, TIMEOUT_MS } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_BUS_MS = 20_000;
export const STALE_BUS_MS = 3 * 60_000;
const CARDINALI = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

const distanzaKm = (a1, o1, a2, o2) => {
  const r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

const cardinale = (a1, o1, a2, o2) => {
  const r = Math.PI / 180;
  const y = Math.sin((o2 - o1) * r) * Math.cos(a2 * r);
  const x = Math.cos(a1 * r) * Math.sin(a2 * r) - Math.sin(a1 * r) * Math.cos(a2 * r) * Math.cos((o2 - o1) * r);
  return CARDINALI[Math.round((((Math.atan2(y, x) * 180) / Math.PI + 360) % 360) / 45) % 8];
};

export class ErroreBus extends Error {}

let ultimoBus = null;
export function azzeraUltimoBus() { ultimoBus = null; }

async function caricaLookupCotral(fetchFn, cache, base) {
  const fn = async () => {
    const r = await fetchFn(base + "dati/cotral-subiaco.json", { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return null;
    return r.json();
  };
  return cache ? cache.ottieni("cotral-lookup", TTL.statico, fn).catch(() => null) : fn().catch(() => null);
}

export async function caricaBus({ fetchFn = fetch, cache, base = SITO, timeoutMs = TIMEOUT_MS, ora = () => Date.now(), ultimoCondiviso = null } = {}) {
  const carica = async () => {
    let motivoErrore = "Feed Cotral GTFS-RT temporaneamente non disponibile";
    try {
      const [rFeed, lookup] = await Promise.all([
        fetchFn(URL_COTRAL_LIVE, { headers: { accept: "application/json", ...HEADER_BUSONE }, signal: AbortSignal.timeout(timeoutMs) }),
        caricaLookupCotral(fetchFn, cache, base),
      ]);
      if (!rFeed.ok) {
        motivoErrore = "Cotral GTFS-RT HTTP " + rFeed.status;
        throw new Error(motivoErrore);
      }
      const feed = await rFeed.json();
      const linee = lookup?.linee ?? {};
      const fermate = lookup?.fermate ?? {};
      const sub = ZONE.subiaco;
      const liv = ZONE["monte-livata"];
      const entita = Array.isArray(feed?.entity) ? feed.entity : [];

      const entityFiltrate = [];
      const bus = [];
      for (const e of entita) {
        const v = e?.vehicle;
        const pos = v?.position;
        const lat = Number(pos?.latitude), lon = Number(pos?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const rid = v?.trip?.route_id != null ? String(v.trip.route_id) : "";
        const linea = rid ? linee[rid] ?? null : null;
        const dSub = distanzaKm(sub.lat, sub.lon, lat, lon);
        const dLiv = distanzaKm(liv.lat, liv.lon, lat, lon);
        const suLinea = Boolean(linea) && dSub <= 85;
        const vicino = dSub <= 20 || dLiv <= 20;
        if (!suLinea && !vicino) continue;

        entityFiltrate.push(e);
        const ts = Number(v?.timestamp);
        const stopId = v?.stop_id != null ? String(v.stop_id) : "";
        const oraIso = Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : null;
        const bearing = pos?.bearing != null && Number.isFinite(Number(pos.bearing)) ? Math.round(Number(pos.bearing)) : null;
        bus.push({
          id: String(v?.vehicle?.id ?? v?.vehicle?.label ?? e?.id ?? ""),
          routeId: rid || null,
          linea: linea?.n ?? linea?.codice ?? (rid || null),
          destinazione: linea?.d ?? linea?.nome ?? null,
          fermata: stopId && fermate[stopId] ? (fermate[stopId].n ?? fermate[stopId].nome ?? null) : null,
          lat: +lat.toFixed(5),
          lon: +lon.toFixed(5),
          velocitaKmh: Number.isFinite(Number(pos?.speed)) && Number(pos.speed) > 0 ? Math.round(Number(pos.speed)) : null,
          direzioneGradi: bearing,
          distanzaDaSubiacoKm: +dSub.toFixed(1),
          distanzaLivataKm: +dLiv.toFixed(1),
          direzioneDaSubiaco: cardinale(sub.lat, sub.lon, lat, lon),
          ora: oraIso,
        });
      }
      bus.sort((a, b) => a.distanzaDaSubiacoKm - b.distanzaDaSubiacoKm);
      const out = {
        fonte: "Cotral GTFS-RT via BusOne",
        aggiornato: new Date(ora()).toISOString(),
        totaleFeed: entita.length,
        conteggio: bus.length,
        bus,
        entity: entityFiltrate,
      };
      ultimoBus = { dati: out, quando: ora() };
      return out;
    } catch (e) {
      const condiviso = ultimoCondiviso ? await ultimoCondiviso() : null;
      if (condiviso) return { ...condiviso, stale: true };
      if (ultimoBus && ora() - ultimoBus.quando <= STALE_BUS_MS) return { ...ultimoBus.dati, stale: true };
      throw new ErroreBus(e instanceof Error ? e.message : motivoErrore);
    }
  };
  return cache ? cache.ottieni("bus-proxy", TTL_BUS_MS, carica) : carica();
}

const CHIAVE_EDGE = EDGE_ORIGIN + "/api/bus";
const CHIAVE_EDGE_ULTIMO = EDGE_ORIGIN + "/api/bus?ultimo-buono=1";

export async function datiBusCondivisi(opts = {}) {
  const valida = (d) => d && Array.isArray(d.bus) && Array.isArray(d.entity);
  const fresco = await leggiEdge(CHIAVE_EDGE, TTL_BUS_MS, valida);
  if (fresco) return fresco;
  try {
    const d = await caricaBus({ ...opts, ultimoCondiviso: () => leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_BUS_MS, valida) });
    if (!d.stale) {
      await scriviEdge(CHIAVE_EDGE, d, TTL_BUS_MS / 1000);
      await scriviEdge(CHIAVE_EDGE_ULTIMO, d, STALE_BUS_MS / 1000);
    }
    return d;
  } catch (e) {
    const ultimo = await leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_BUS_MS, valida);
    if (ultimo) return { ...ultimo, stale: true };
    throw e;
  }
}

export async function rispostaBus(opts, intestazioni = {}) {
  try {
    const d = await datiBusCondivisi(opts);
    return new Response(JSON.stringify(d), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": d.stale ? "public, max-age=10" : "public, max-age=20", ...intestazioni },
    });
  } catch {
    return new Response(JSON.stringify({ errore: "Dati bus Cotral temporaneamente non disponibili", bus: [], entity: [] }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...intestazioni },
    });
  }
}
