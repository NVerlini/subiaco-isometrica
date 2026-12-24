import { SITO, SERVER_INFO, PROTOCOLLI, PROTOCOLLO_DEFAULT } from "./config.mjs";
import { TOOLS, creaTools, ErroreParametri } from "./tools.mjs";
import { creaCache, ErroreUpstream } from "./upstream.mjs";
import { rispostaAerei } from "./aerei.mjs";
import { rispostaNeve } from "./neve.mjs";
import { rispostaClima } from "./clima.mjs";
import { rispostaBus } from "./bus.mjs";
import { rispostaImpianti } from "./impianti.mjs";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};
/** Intestazioni di sicurezza applicate a ogni risposta. */
export const SICUREZZA = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "geolocation=(), camera=(), microphone=()",
  "x-frame-options": "DENY",
};
/** Limite del corpo delle richieste POST su /mcp (64 KiB). */
export const MAX_CORPO_BYTE = 64 * 1024;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...CORS } });
const errRpc = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function conSicurezza(res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(SICUREZZA)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/** Legge il corpo come testo rispettando il limite in byte; null se troppo grande. */
async function leggiCorpoLimitato(request, max) {
  const dichiarato = Number(request.headers.get("content-length"));
  if (Number.isFinite(dichiarato) && dichiarato > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const pezzi = [];
  let totale = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totale += value.byteLength;
    if (totale > max) { try { await reader.cancel(); } catch {} return null; }
    pezzi.push(value);
  }
  const buf = new Uint8Array(totale);
  let off = 0;
  for (const p of pezzi) { buf.set(p, off); off += p.byteLength; }
  return new TextDecoder().decode(buf);
}

export function metadati() {
  return {
    nome: SERVER_INFO.name, versione: SERVER_INFO.version, protocollo: "MCP Streamable HTTP",
    protocolVersion: PROTOCOLLO_DEFAULT, endpoint: "/mcp", sola_lettura: true,
    tools: TOOLS.map((t) => t.name), mappa: SITO, llms: SITO + "llms.txt", catalogo: SITO + "dati/agenti.json",
    api: {
      aerei: "/api/aerei",
      neve: "/api/neve",
      clima: "/api/clima",
      bus: "/api/bus",
      impianti: "/api/impianti",
    },
  };
}

/** Crea l'handler (iniettabile per i test). */
export function creaServer({ fetchFn = (...a) => fetch(...a), base = SITO, cache = creaCache() } = {}) {
  const tools = creaTools({ fetchFn, cache, base });

  async function gestisci(msg) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return errRpc(msg?.id, -32600, "Richiesta JSON-RPC non valida");
    }
    const notifica = !("id" in msg);
    const { id, method, params } = msg;
    if (notifica) return null;
    switch (method) {
      case "initialize": {
        const chiesto = params?.protocolVersion;
        return { jsonrpc: "2.0", id, result: {
          protocolVersion: PROTOCOLLI.includes(chiesto) ? chiesto : PROTOCOLLO_DEFAULT,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: "Server in sola lettura di Subiaco Isometrica: luoghi, sentieri con metriche DEM, meteo/aria/UV/pollini, neve satellitare e impianti di Monte Livata, clima storico ERA5, bus Cotral live, aerei in volo e biodiversità dei Monti Simbruini. Mappa: " + SITO,
        } };
      }
      case "ping": return { jsonrpc: "2.0", id, result: {} };
      case "tools/list": return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
      case "tools/call": {
        const nome = params?.name;
        if (typeof nome !== "string" || !TOOLS.some((t) => t.name === nome)) return errRpc(id, -32602, `Tool sconosciuto: ${nome}`);
        try {
          const dati = await tools.chiama(nome, params.arguments);
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(dati, null, 2) }], structuredContent: dati, isError: false } };
        } catch (e) {
          if (e instanceof ErroreParametri) return errRpc(id, -32602, "Parametri non validi: " + e.message);
          const msgE = e instanceof ErroreUpstream ? e.message + ". Fonte live temporaneamente non disponibile, riprova tra poco." : "Errore interno durante l'esecuzione del tool";
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: msgE }], isError: true } };
        }
      }
      default: return errRpc(id, -32601, `Metodo non supportato: ${method}`);
    }
  }

  async function gestisciGetApi(request, fn) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { allow: "GET, HEAD, OPTIONS", ...CORS } });
    }
    const r = await fn();
    return request.method === "HEAD" ? new Response(null, { status: r.status, headers: r.headers }) : r;
  }

  async function instrada(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json(url.pathname === "/health" ? { stato: "ok", ...metadati() } : metadati());
    }
    if (url.pathname === "/api/aerei" || url.pathname === "/api/aerei/") {
      return gestisciGetApi(request, () => rispostaAerei({ fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/neve" || url.pathname === "/api/neve/") {
      return gestisciGetApi(request, () => rispostaNeve({ fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/clima" || url.pathname === "/api/clima/") {
      const zona = url.searchParams.get("zona") || "subiaco";
      return gestisciGetApi(request, () => rispostaClima(zona, { fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/bus" || url.pathname === "/api/bus/") {
      return gestisciGetApi(request, () => rispostaBus({ fetchFn, cache, base }, CORS));
    }
    if (url.pathname === "/api/impianti" || url.pathname === "/api/impianti/") {
      return gestisciGetApi(request, () => rispostaImpianti({ fetchFn, cache, base }, CORS));
    }
    if (url.pathname === "/mcp") {
      if (request.method === "GET") return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
      if (request.method === "DELETE") return new Response(null, { status: 405, headers: CORS });
      if (request.method !== "POST") return new Response(null, { status: 405, headers: CORS });
      const testo = await leggiCorpoLimitato(request, MAX_CORPO_BYTE);
      if (testo === null) return json({ ...errRpc(null, -32600, "Richiesta troppo grande (massimo 64 KiB)"), errore: "Richiesta troppo grande" }, 413);
      let corpo;
      try { corpo = JSON.parse(testo); } catch { return json(errRpc(null, -32700, "JSON non valido"), 400); }
      if (Array.isArray(corpo)) {
        if (!corpo.length) return json(errRpc(null, -32600, "Batch vuoto"), 400);
        const ris = (await Promise.all(corpo.map(gestisci))).filter(Boolean);
        return ris.length ? json(ris) : new Response(null, { status: 202, headers: CORS });
      }
      const ris = await gestisci(corpo);
      return ris ? json(ris) : new Response(null, { status: 202, headers: CORS });
    }
    return json({ errore: "Percorso non trovato", endpoint: "/mcp" }, 404);
  }

  return async (request) => conSicurezza(await instrada(request));
}

const cacheGlobale = creaCache();
let serverPredefinito = null;

export default {
  async fetch(request, env) {
    const base = env?.DATI_BASE || SITO;
    if (!serverPredefinito || serverPredefinito.base !== base) {
      serverPredefinito = { base, handler: creaServer({ base, cache: cacheGlobale }) };
    }
    return serverPredefinito.handler(request);
  },
};
