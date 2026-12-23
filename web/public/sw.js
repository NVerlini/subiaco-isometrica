/**
 * Service Worker PWA offline per Subiaco Isometrica.
 * - Shell e dati locali JSON: network-first con fallback in cache (funziona offline in montagna).
 * - Tile della mappa (.avif, .jpg, .png, .webp): cache-first con limite massimo per proteggere lo spazio.
 * - API live esterne (Open-Meteo, Cotral/BusOne, WhereTheISS, INGV, CelesTrak): sempre solo rete.
 * Copyright (c) 2026 NVerlini
 */

const CACHE_VERSION = "subiaco-__BUILD_HASH__";
const SHELL_CACHE = CACHE_VERSION + "-shell";
const DATA_CACHE = CACHE_VERSION + "-data";
const TILES_CACHE = "subiaco-tiles-v1";
const MAX_TILES = 240;

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./stile.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icona.svg",
  "./icone/icon-192.png",
  "./icone/icon-512.png",
  "./cornice.webp",
  "./luci-notte.webp",
  "./dati/info.json",
  "./dati/biodiversita.json",
  "./dati/area.json",
  "./dati/cornice.json",
  "./dati/quote.json",
  "./dati/oggi.json",
  "./dati/sentieri-dem.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(
        SHELL_ASSETS.map((url) => cache.add(url).catch(() => null))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL_CACHE, DATA_CACHE, TILES_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith("subiaco-") && !keep.has(k))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function isTileRequest(url) {
  const p = url.pathname;
  if (p.includes("/tiles") || p.includes("/regioni/")) {
    return /\.(avif|jpe?g|png|webp)$/i.test(p);
  }
  return false;
}

function isLocalJson(url) {
  const p = url.pathname;
  return p.endsWith(".json") && (p.includes("/dati/") || p.includes("/data/"));
}

async function trimTileCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_TILES) return;
  const excess = keys.length - MAX_TILES;
  await Promise.all(keys.slice(0, excess).map((k) => cache.delete(k)));
}

async function cacheFirstTile(request) {
  const cache = await caches.open(TILES_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).then(() => trimTileCache(cache)).catch(() => {});
    }
    return response;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function networkFirst(request, cacheName, fallbackUrl = null) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const exact = await cache.match(request);
    if (exact) return exact;
    const shell = await caches.open(SHELL_CACHE);
    const ignoreSearch = await shell.match(request, { ignoreSearch: true }) || await cache.match(request, { ignoreSearch: true });
    if (ignoreSearch) return ignoreSearch;
    if (fallbackUrl) {
      const fb = await shell.match(fallbackUrl);
      if (fb) return fb;
    }
    return new Response("", { status: 503, statusText: "Offline" });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Richieste cross-origin (Open-Meteo, BusOne/Cotral, ISS, CelesTrak, iNaturalist): sempre solo rete.
  if (url.origin !== self.location.origin) return;

  if (isTileRequest(url)) {
    event.respondWith(cacheFirstTile(request));
    return;
  }

  if (isLocalJson(url)) {
    event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL_CACHE, "./index.html"));
    return;
  }

  event.respondWith(networkFirst(request, SHELL_CACHE));
});
