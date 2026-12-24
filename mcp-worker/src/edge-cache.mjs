/**
 * Cache condivisa su Cloudflare Edge (caches.default) con fallback stale.
 * In Node.js (test) caches.default non esiste e le funzioni degradano silenziosamente.
 * Copyright (c) 2026 NVerlini
 */

export const EDGE_ORIGIN = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev";

function cacheEdge() {
  try { return typeof caches !== "undefined" && caches?.default ? caches.default : null; } catch { return null; }
}

export async function leggiEdge(chiave, maxEtaMs, valida = null) {
  const c = cacheEdge();
  if (!c) return null;
  try {
    const r = await c.match(new Request(chiave));
    if (!r) return null;
    const d = await r.json();
    const t = Date.parse(d?.salvatoIl ?? "");
    if (!Number.isFinite(t) || Date.now() - t > maxEtaMs) return null;
    if (valida && !valida(d?.dati)) return null;
    return d.dati;
  } catch { return null; }
}

export async function scriviEdge(chiave, dati, ttlS) {
  const c = cacheEdge();
  if (!c) return;
  try {
    await c.put(new Request(chiave), new Response(JSON.stringify({ salvatoIl: new Date().toISOString(), dati }), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=" + Math.max(1, Math.round(ttlS)) },
    }));
  } catch { /* cache edge non disponibile */ }
}
