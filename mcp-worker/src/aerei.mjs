/**
 * Aerei in volo sopra Subiaco e i Monti Simbruini (ADS-B aperto).
 * Fonte primaria: adsb.lol · riserva: adsb.fi · seconda riserva: OpenSky Network.
 * Solo telemetria pubblica, in sola lettura.
 */

export const CENTRO_AEREI = { lat: 41.926, lon: 13.096 };
export const RAGGIO_NM = 35;
export const URL_ADSB_LOL = "https://api.adsb.lol/v2/point/41.926/13.096/35";
export const URL_ADSB_FI = "https://opendata.adsb.fi/api/v2/lat/41.926/lon/13.096/dist/35";
/** Riquadro attorno a Subiaco che contiene il raggio di 35 NM (per OpenSky). */
export const URL_OPENSKY = "https://opensky-network.org/api/states/all?lamin=41.33&lamax=42.52&lomin=12.29&lomax=13.91";
export const FONTI_AEREI = [
  { id: "adsb.lol", nome: "adsb.lol (ODbL)", url: URL_ADSB_LOL },
  { id: "adsb.fi", nome: "adsb.fi (dati aperti)", url: URL_ADSB_FI },
  // Seconda riserva: le due fonti ADS-B a volte limitano o bloccano le richieste provenienti da Cloudflare Workers.
  { id: "opensky", nome: "OpenSky Network", url: URL_OPENSKY, formato: "opensky" },
];
export const RAGGIO_KM = RAGGIO_NM * 1.852;
/** Se tutte le fonti falliscono, si riusa l'ultimo dato buono se ha meno di 2 minuti. */
export const STALE_MAX_MS = 120000;
export const STALE_PREFERITO_MS = 60000;
export const TIMEOUT_AEREI_MS = 6000;
export const TIMEOUT_OPENSKY_MS = 12000;
export const TTL_AEREI_MS = 15000;
export const MAX_AEREI = 40;

const PIEDI_M = 0.3048;
const NODI_KMH = 1.852;

const distanzaKm = (a1, o1, a2, o2) => {
  const r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

const testo = (v) => (typeof v === "string" ? v.trim() : "");
const numero = (v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

function quotaMetri(a) {
  for (const v of [a?.alt_baro, a?.alt_geom]) {
    if (v === "ground") return 0;
    const n = numero(v);
    if (Number.isFinite(n)) return Math.round(n * PIEDI_M);
  }
  return null;
}

/** Normalizza un aeromobile ADS-B nei soli campi pubblici; null se manca una posizione valida. */
export function sanitizzaAereo(a) {
  if (!a || typeof a !== "object") return null;
  const lat = numero(a.lat), lon = numero(a.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const icao = testo(a.hex).replace(/^~/, "").toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(icao)) return null;
  const gs = numero(a.gs);
  const track = numero(a.track ?? a.true_heading ?? a.mag_heading);
  const tipo = testo(a.t).toUpperCase();
  return {
    icao,
    callsign: testo(a.flight) || null,
    lat: +lat.toFixed(5),
    lon: +lon.toFixed(5),
    quotaM: quotaMetri(a),
    velocitaKmh: Number.isFinite(gs) && gs >= 0 ? Math.round(gs * NODI_KMH) : null,
    rotta: Number.isFinite(track) ? ((Math.round(track) % 360) + 360) % 360 : null,
    tipo: /^[A-Z0-9-]{2,8}$/.test(tipo) ? tipo : null,
    distanzaKm: +distanzaKm(CENTRO_AEREI.lat, CENTRO_AEREI.lon, lat, lon).toFixed(1),
  };
}

/** Estrae, sanifica, ordina per distanza e limita la lista degli aeromobili. */
export function normalizzaAerei(dati, limite = MAX_AEREI) {
  const lista = Array.isArray(dati?.ac) ? dati.ac : Array.isArray(dati?.aircraft) ? dati.aircraft : null;
  if (!lista) return null;
  const visti = new Set(), out = [];
  for (const a of lista) {
    const s = sanitizzaAereo(a);
    if (!s || visti.has(s.icao)) continue;
    visti.add(s.icao);
    out.push(s);
  }
  out.sort((x, y) => x.distanzaKm - y.distanzaKm);
  return out.slice(0, Math.max(0, limite));
}

const MS_KMH = 3.6;

/** Converte un vettore di stato OpenSky nel formato ADS-B usato da sanitizzaAereo. */
export function daOpenSky(sv) {
  if (!Array.isArray(sv)) return null;
  const quota = typeof sv[7] === "number" ? sv[7] : typeof sv[13] === "number" ? sv[13] : null;
  return {
    hex: sv[0], flight: sv[1], lon: sv[5], lat: sv[6],
    alt_baro: sv[8] === true ? "ground" : quota === null ? null : quota / PIEDI_M,
    gs: typeof sv[9] === "number" ? (sv[9] * MS_KMH) / NODI_KMH : null,
    track: sv[10],
  };
}

export function normalizzaOpenSky(dati, limite = MAX_AEREI) {
  if (!Array.isArray(dati?.states)) return null;
  const lista = normalizzaAerei({ ac: dati.states.map(daOpenSky).filter(Boolean) }, Number.MAX_SAFE_INTEGER);
  return lista.filter((a) => a.distanzaKm <= RAGGIO_KM).slice(0, Math.max(0, limite));
}

async function leggiFonte(fetchFn, fonte, timeoutMs) {
  if (fonte.formato === "opensky") timeoutMs = Math.max(timeoutMs, TIMEOUT_OPENSKY_MS);
  let r;
  try {
    r = await fetchFn(fonte.url, {
      headers: { accept: "application/json", "user-agent": "subiaco-isometrica-mcp/1.0 (+https://nverlini.github.io/subiaco-isometrica/)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error(fonte.id + " non raggiungibile");
  }
  if (!r.ok) throw new Error(fonte.id + " HTTP " + r.status);
  let dati;
  try { dati = await r.json(); } catch { throw new Error(fonte.id + " risposta non JSON"); }
  const aerei = fonte.formato === "opensky" ? normalizzaOpenSky(dati, Number.MAX_SAFE_INTEGER) : normalizzaAerei(dati, Number.MAX_SAFE_INTEGER);
  if (!aerei) throw new Error(fonte.id + " formato inatteso");
  return { fonte: fonte.nome, aggiornato: new Date().toISOString(), aerei };
}

export class ErroreAerei extends Error {}

/** Carica gli aerei con riserva automatica e cache di 15 s. Lancia ErroreAerei se entrambe le fonti falliscono. */
let ultimoBuono = null;

/** Solo per i test: dimentica l'ultimo dato buono conservato. */
export function azzeraUltimoBuono() { ultimoBuono = null; }

async function tentaFonti(fetchFn, fonti, timeoutMs, ora, errori) {
  for (const fonte of fonti) {
    try {
      const d = await leggiFonte(fetchFn, fonte, timeoutMs);
      ultimoBuono = { dati: d, quando: ora() };
      return d;
    } catch (e) { errori.push(e.message); }
  }
  return null;
}

export async function caricaAerei({ fetchFn = fetch, cache, timeoutMs = TIMEOUT_AEREI_MS, ora = () => Date.now(), ultimoCondiviso = null } = {}) {
  const carica = async () => {
    const errori = [];
    const ads = FONTI_AEREI.filter((f) => f.formato !== "opensky");
    const riserva = FONTI_AEREI.filter((f) => f.formato === "opensky");
    let d = await tentaFonti(fetchFn, ads, timeoutMs, ora, errori);
    if (d) return d;
    // Prima di attendere la riserva lenta, riusa un dato recente (meno di 60 s) se disponibile.
    if (ultimoBuono && ora() - ultimoBuono.quando <= STALE_PREFERITO_MS) return ultimoBuono.dati;
    const condiviso = ultimoCondiviso ? await ultimoCondiviso() : null;
    if (condiviso && Date.now() - Date.parse(condiviso.aggiornato ?? "") <= STALE_PREFERITO_MS) return condiviso;
    d = await tentaFonti(fetchFn, riserva, timeoutMs, ora, errori);
    if (d) return d;
    if (condiviso) return condiviso;
    if (ultimoBuono && ora() - ultimoBuono.quando <= STALE_MAX_MS) return ultimoBuono.dati;
    throw new ErroreAerei("Dati ADS-B temporaneamente non disponibili (" + errori.join("; ") + ")");
  };
  return cache ? cache.ottieni("aerei", TTL_AEREI_MS, carica) : carica();
}

const CHIAVE_EDGE = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/aerei";
const CHIAVE_EDGE_ULTIMO = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/aerei?ultimo-buono=1";

function cacheEdge() {
  try { return typeof caches !== "undefined" && caches?.default ? caches.default : null; } catch { return null; }
}

async function leggiEdge(chiave, maxEtaMs) {
  const c = cacheEdge();
  if (!c) return null;
  try {
    const r = await c.match(new Request(chiave));
    if (!r) return null;
    const d = await r.json();
    const t = Date.parse(d?.salvatoIl ?? "");
    if (!Number.isFinite(t) || Date.now() - t > maxEtaMs || !Array.isArray(d?.dati?.aerei)) return null;
    return d.dati;
  } catch { return null; }
}

async function scriviEdge(chiave, dati, ttlS) {
  const c = cacheEdge();
  if (!c) return;
  try {
    await c.put(new Request(chiave), new Response(JSON.stringify({ salvatoIl: new Date().toISOString(), dati }), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=" + ttlS },
    }));
  } catch { /* cache edge non disponibile */ }
}

/**
 * Dati aerei condivisi tra le richieste dello stesso nodo Cloudflare:
 * cache edge di 15 s; se tutte le fonti falliscono, ultimo dato buono entro 2 minuti.
 */
export async function datiAereiCondivisi(opts = {}) {
  const fresco = await leggiEdge(CHIAVE_EDGE, TTL_AEREI_MS);
  if (fresco) return fresco;
  try {
    const d = await caricaAerei({ ...opts, ultimoCondiviso: () => leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_MAX_MS) });
    await scriviEdge(CHIAVE_EDGE, d, 15);
    await scriviEdge(CHIAVE_EDGE_ULTIMO, d, STALE_MAX_MS / 1000);
    return d;
  } catch (e) {
    const ultimo = await leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_MAX_MS);
    if (ultimo) return ultimo;
    throw e;
  }
}

/** Risposta JSON per GET /api/aerei (200) o errore gentile (502). */
export async function rispostaAerei(opts, intestazioni = {}) {
  try {
    const d = await datiAereiCondivisi(opts);
    return new Response(JSON.stringify({ fonte: d.fonte, aggiornato: d.aggiornato, conteggio: d.aerei.length, aerei: d.aerei.slice(0, MAX_AEREI) }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=15", ...intestazioni },
    });
  } catch {
    return new Response(JSON.stringify({ errore: "Dati degli aerei temporaneamente non disponibili", aerei: [] }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...intestazioni },
    });
  }
}
