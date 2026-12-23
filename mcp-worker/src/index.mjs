import { SITO, SERVER_INFO, PROTOCOLLI, PROTOCOLLO_DEFAULT } from "./config.mjs";
import { TOOLS, creaTools, ErroreParametri } from "./tools.mjs";
import { creaCache, ErroreUpstream } from "./upstream.mjs";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...CORS } });
const errRpc = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export function metadati() {
  return {
    nome: SERVER_INFO.name, versione: SERVER_INFO.version, protocollo: "MCP Streamable HTTP",
    protocolVersion: PROTOCOLLO_DEFAULT, endpoint: "/mcp", sola_lettura: true,
    tools: TOOLS.map((t) => t.name), mappa: SITO, llms: SITO + "llms.txt", catalogo: SITO + "dati/agenti.json",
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
          instructions: "Server in sola lettura di Subiaco Isometrica: luoghi, sentieri con metriche DEM, meteo/aria/UV/pollini, bus Cotral live e biodiversità dei Monti Simbruini. Mappa: " + SITO,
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

  return async function fetchHandler(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json(url.pathname === "/health" ? { stato: "ok", ...metadati() } : metadati());
    }
    if (url.pathname === "/mcp") {
      if (request.method === "GET") return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
      if (request.method === "DELETE") return new Response(null, { status: 405, headers: CORS });
      if (request.method !== "POST") return new Response(null, { status: 405, headers: CORS });
      let corpo;
      try { corpo = JSON.parse(await request.text()); } catch { return json(errRpc(null, -32700, "JSON non valido"), 400); }
      if (Array.isArray(corpo)) {
        if (!corpo.length) return json(errRpc(null, -32600, "Batch vuoto"), 400);
        const r = (await Promise.all(corpo.map(gestisci))).filter(Boolean);
        return r.length ? json(r) : new Response(null, { status: 202, headers: CORS });
      }
      const r = await gestisci(corpo);
      return r ? json(r) : new Response(null, { status: 202, headers: CORS });
    }
    return json({ errore: "Non trovato", ...metadati() }, 404);
  };
}

let handler;
export default {
  async fetch(request, env) {
    handler ??= creaServer({ base: env?.DATI_BASE || SITO });
    return handler(request);
  },
};
