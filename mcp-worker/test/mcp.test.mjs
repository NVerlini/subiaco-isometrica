import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { creaServer } from "../src/index.mjs";
import worker from "../src/index.mjs";
import { sanitizzaAereo, normalizzaAerei, normalizzaOpenSky, azzeraUltimoBuono, azzeraPausaErrore, caricaAerei as caricaAereiDiretto, datiAereiCondivisi } from "../src/aerei.mjs";
import { creaCache } from "../src/upstream.mjs";
import { deflateSync } from "node:zlib";
import { decodificaPng, decodificaTiffU8, decidiInnevata, pixelMercatore, QUOTE_LIVATA, azzeraUltimoNeve } from "../src/neve.mjs";
import { intervalloUltimi12Mesi, azzeraUltimiClima } from "../src/clima.mjs";
import { azzeraUltimoBus } from "../src/bus.mjs";
import { azzeraUltimoImpianti } from "../src/impianti.mjs";

const dati = (f) => JSON.parse(readFileSync(new URL("../../web/public/dati/" + f, import.meta.url), "utf8"));
const AGENTI = dati("agenti.json"), DEM = dati("sentieri-dem.json"), COTRAL = dati("cotral-subiaco.json");
const routeId = Object.keys(COTRAL.linee)[0];
const FEED = { header: { timestamp: 1766480000 }, entity: [
  { id: "a", vehicle: { vehicle: { id: "V1" }, trip: { route_id: routeId }, position: { latitude: 41.93, longitude: 13.1, bearing: 90, speed: 30 }, timestamp: 1766480000 } },
  { id: "b", vehicle: { vehicle: { id: "V2" }, position: { latitude: 45.46, longitude: 9.19 } } },
] };
const ARIA = { current: { time: "2026-12-23T11:00", european_aqi: 22, pm10: 8, pm2_5: 5, nitrogen_dioxide: 4, ozone: 60, uv_index: 1.2, grass_pollen: 0 }, daily: { uv_index_max: [2.1] } };
const METEO = { current: { time: "2026-12-23T11:00", temperature_2m: 6, weather_code: 1, wind_speed_10m: 5 }, daily: { sunrise: ["x"], sunset: ["y"] } };

function finto({ fallisci = false, lento = false } = {}) {
  const chiamate = [];
  const fetchFn = async (url, opt) => {
    chiamate.push(url);
    if (lento) return new Promise((_, rej) => opt.signal.addEventListener("abort", () => rej(opt.signal.reason)));
    if (fallisci && !url.includes("nverlini.github.io")) return new Response("ko", { status: 503 });
    const r = (b) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
    if (url.endsWith("agenti.json")) return r(AGENTI);
    if (url.endsWith("sentieri-dem.json")) return r(DEM);
    if (url.endsWith("cotral-subiaco.json")) return r(COTRAL);
    if (url.includes("busone")) return r(FEED);
    if (url.includes("air-quality")) return r(url.includes("%2C") || url.includes(",") ? [ARIA, ARIA] : ARIA);
    if (url.includes("open-meteo")) return r(url.split("latitude=")[1].split("&")[0].includes(",") ? [METEO, METEO] : METEO);
    return new Response("nf", { status: 404 });
  };
  return { h: creaServer({ fetchFn }), chiamate };
}
const post = (h, body) => h(new Request("https://x/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const rpc = async (h, method, params, id = 1) => (await post(h, { jsonrpc: "2.0", id, method, params })).json();
const call = async (h, name, args) => (await rpc(h, "tools/call", { name, arguments: args })).result;

test("GET / e /health, OPTIONS CORS", async () => {
  const { h } = finto();
  for (const p of ["/", "/health"]) {
    const r = await h(new Request("https://x" + p));
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.nome, "subiaco-isometrica-mcp");
    assert.match(j.llms, /llms\.txt$/);
    assert.equal(j.tools.length, 9);
  }
  const o = await h(new Request("https://x/mcp", { method: "OPTIONS" }));
  assert.equal(o.status, 204);
  assert.equal(o.headers.get("access-control-allow-origin"), "*");
  assert.match(o.headers.get("access-control-allow-headers"), /mcp-session-id/);
});

test("initialize, notifica, ping, tools/list", async () => {
  const { h } = finto();
  const i = await rpc(h, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(i.result.serverInfo.name, "subiaco-isometrica-mcp");
  assert.equal(i.result.protocolVersion, "2025-03-26");
  assert.ok(i.result.capabilities.tools);
  const n = await post(h, { jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(n.status, 202);
  assert.deepEqual((await rpc(h, "ping")).result, {});
  const l = (await rpc(h, "tools/list")).result.tools;
  assert.deepEqual(l.map((t) => t.name).sort(), ["aerei_live", "biodiversita_e_area_protetta", "bus_cotral_live", "cerca_luoghi", "clima_storico", "dettaglio_luogo", "impianti_livata_live", "meteo_e_aria", "neve_livata_live"]);
  for (const t of l) {
    assert.equal(t.inputSchema.type, "object");
    assert.deepEqual(t.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  }
});

test("cerca_luoghi: accenti, zona, categoria, limite", async () => {
  const { h } = finto();
  const r = (await call(h, "cerca_luoghi", { query: "MONASTERO", zona: "subiaco", limite: 3 })).structuredContent;
  assert.ok(r.totale >= 1 && r.luoghi.length <= 3);
  assert.ok(r.luoghi.every((l) => l.regione === "subiaco"));
  const c = (await call(h, "cerca_luoghi", { categoria: "sentier", zona: "monte-livata", limite: 30 })).structuredContent;
  assert.ok(c.luoghi.length > 0 && c.luoghi.every((l) => /sentier/i.test(l.categoria)));
  const d = (await call(h, "cerca_luoghi", {})).structuredContent;
  assert.equal(d.luoghi.length, 10);
  const acc = (await call(h, "cerca_luoghi", { query: "localita" })).structuredContent;
  assert.ok(acc.totale >= 1, "ricerca senza accenti");
});

test("dettaglio_luogo con metriche DEM", async () => {
  const { h } = finto();
  const r = (await call(h, "dettaglio_luogo", { id: "sentiero-11187181" })).structuredContent;
  assert.equal(r.trovato, true);
  assert.equal(r.metricheDem.lunghezzaKm, DEM.sentieri.subiaco["sentiero-11187181"].lunghezzaKm);
  for (const k of ["dislivelloPosM", "dislivelloNegM", "quotaMinM", "quotaMaxM", "tempoMin"]) assert.equal(typeof r.metricheDem[k], "number");
  const f = (await call(h, "dettaglio_luogo", { nome: "rocca abbaziale" })).structuredContent;
  assert.equal(f.luogo.id, "rocca-abbaziale");
  assert.equal(f.metricheDem, undefined);
  assert.equal((await call(h, "dettaglio_luogo", { nome: "zzzz inesistente" })).structuredContent.trovato, false);
});

test("meteo_e_aria: meteo, EAQI, UV, pollini, cache", async () => {
  const { h, chiamate } = finto();
  const r = (await call(h, "meteo_e_aria", {})).structuredContent;
  assert.equal(r.zone.length, 2);
  const z = r.zone[0];
  assert.equal(z.meteo.temperaturaC, 6);
  assert.equal(z.aria.eaqi, 22);
  assert.equal(z.uv.massimoOggi, 2.1);
  assert.equal(z.pollini.valori[0].tipo, "Graminacee");
  const prima = chiamate.length;
  await call(h, "meteo_e_aria", {});
  assert.equal(chiamate.length, prima, "seconda chiamata servita dalla cache");
  const s = (await call(h, "meteo_e_aria", { zona: "monte-livata" })).structuredContent;
  assert.equal(s.zone.length, 1);
  assert.equal(s.zone[0].zona, "monte-livata");
});

test("bus_cotral_live: filtra area Subiaco", async () => {
  const { h } = finto();
  const r = (await call(h, "bus_cotral_live", {})).structuredContent;
  assert.equal(r.totaleFeed, 2);
  assert.equal(r.conteggio, 1);
  const b = r.bus[0];
  assert.equal(b.routeId, routeId);
  assert.equal(b.linea, COTRAL.linee[routeId].n);
  assert.ok(b.distanzaDaSubiacoKm < 2);
  assert.equal(b.direzioneGradi, 90);
  assert.ok(b.ora.startsWith("2025") || b.ora.startsWith("2026"));
});

test("biodiversita_e_area_protetta: filtri e ZERO coordinate GPS", async () => {
  const { h } = finto();
  const r = (await call(h, "biodiversita_e_area_protetta", {})).structuredContent;
  assert.ok(r.biodiversita.specie.length > 0);
  assert.equal(r.areaProtetta.habitat.codice, "9210*");
  assert.equal(r.areaProtetta.zps.codice, "IT6050008");
  assert.ok(r.areaProtetta.contatti.some((c) => c.telefono === "1515"));
  const GPS = /"(lat|lon|lng|latitude|longitude|coords|coordinates|geometry)"\s*:/i;
  assert.doesNotMatch(JSON.stringify(r.biodiversita), GPS);
  const f = (await call(h, "biodiversita_e_area_protetta", { sezione: "specie", zona: "monte-livata", gruppo: "flora" })).structuredContent;
  assert.ok(f.biodiversita.specie.every((s) => s.zona === "monte-livata" && s.gruppo.toLowerCase() === "flora"));
  assert.equal(f.areaProtetta, undefined);
  // anche se la fonte contenesse coordinate, non devono uscire
  const sporco = structuredClone(AGENTI);
  sporco.biodiversita.specie = sporco.biodiversita.specie.map((s) => ({ ...s, lat: 41.9, lon: 13.1, posizione: { latitude: 1, longitude: 2 } }));
  const h2 = creaServer({ fetchFn: async () => new Response(JSON.stringify(sporco)) });
  const r2 = (await call(h2, "biodiversita_e_area_protetta", { sezione: "specie" })).structuredContent;
  assert.doesNotMatch(JSON.stringify(r2), GPS);
  for (const s of r2.biodiversita.specie) { assert.equal(s.lat, undefined); assert.equal(s.lon, undefined); }
});

test("errori JSON-RPC: -32700, -32601, -32602, parametri", async () => {
  const { h } = finto();
  const p = await post(h, "{non json");
  assert.equal(p.status, 400);
  assert.equal((await p.json()).error.code, -32700);
  assert.equal((await rpc(h, "metodo/inesistente")).error.code, -32601);
  assert.equal((await rpc(h, "tools/call", { name: "cancella_tutto" })).error.code, -32602);
  for (const args of [{ limite: 99 }, { zona: "roma" }, { query: 5 }, { extra: 1 }]) {
    assert.equal((await rpc(h, "tools/call", { name: "cerca_luoghi", arguments: args })).error.code, -32602);
  }
  assert.equal((await rpc(h, "tools/call", { name: "dettaglio_luogo", arguments: {} })).error.code, -32602);
});

test("upstream non disponibile e timeout => isError", async () => {
  azzeraUltimoBus();
  const { h } = finto({ fallisci: true });
  const r = await call(h, "bus_cotral_live", {});
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /503/);
  const { h: hl } = finto({ lento: true });
  const t0 = Date.now();
  const m = await call(hl, "meteo_e_aria", { zona: "subiaco" });
  assert.equal(m.isError, true);
  assert.match(m.content[0].text, /Timeout/);
  assert.ok(Date.now() - t0 < 12000);
});

test("export default compatibile Workers", async () => {
  const r = await worker.fetch(new Request("https://x/health"), {});
  assert.equal(r.status, 200);
});

const LIVE = process.env.MCP_LIVE !== "0";
test("smoke live: agenti.json pubblico e Open-Meteo", { skip: !LIVE, timeout: 30000 }, async (t) => {
  const h = creaServer();
  const c = await call(h, "cerca_luoghi", { query: "abbazia" });
  if (c.isError) return t.skip("rete non disponibile: " + c.content[0].text);
  assert.ok(c.structuredContent.totale >= 0);
  const m = await call(h, "meteo_e_aria", {});
  if (m.isError) return t.skip("Open-Meteo non raggiungibile: " + m.content[0].text);
  assert.equal(m.structuredContent.zone.length, 2);
  assert.equal(typeof m.structuredContent.zone[0].meteo.temperaturaC, "number");
});

const ADSB = { ac: [
  { hex: "4D220B", flight: "RYR36KC ", t: "b738", alt_baro: 37000, gs: 455.6, track: 359.7, lat: 41.849019, lon: 12.726831, squawk: "1000", r: "9H-QCS" },
  { hex: "4ca741", flight: "", t: "B738", alt_baro: "ground", gs: 12, track: 90, lat: 41.823927, lon: 13.363207 },
  { hex: "abc123", flight: "NOPOS  ", lat: null, lon: 13.1 },
  { hex: "zzz", lat: 41.9, lon: 13.1 },
  { hex: "aa0001", alt_geom: 10000, lat: 41.93, lon: 13.1 },
], msg: "No error" };
const ADSB_FI = { aircraft: [{ hex: "bbbbbb", flight: "ITY123 ", t: "A320", alt_baro: 20000, gs: 400, track: 10, lat: 41.95, lon: 13.2 }] };

const OPENSKY = { time: 1798065104, states: [
  ["440c32", "EJU79BL ", "Austria", 1798065103, 1798065103, 12.446, 41.6379, 708.66, false, 117.31, 250.53, -0.33, null, 815.34, "1000", false, 0],
  ["4d2187", "WMT32FE ", "Malta", 1798065104, 1798065104, 12.3154, 41.8998, 10972.8, true, 215.48, 66.8, 0, null, 10995.66, "0216", false, 0],
  ["4d9999", "LONTANO ", "Italia", 1798065104, 1798065104, 12.30, 41.34, 5000, false, 200, 10, 0, null, 5000, "1000", false, 0],
] };

function fintoAerei({ lol = "ok", fi = "ok", os = "ko" } = {}) {
  azzeraUltimoBuono();
  const chiamate = [];
  const fetchFn = async (url) => {
    chiamate.push(url);
    const modo = url.includes("adsb.lol") ? lol : url.includes("adsb.fi") ? fi : url.includes("opensky") ? os : "nf";
    if (modo === "ko") return new Response("ko", { status: 503 });
    if (modo === "rete") throw new TypeError("fetch failed");
    if (modo === "ok") return new Response(JSON.stringify(url.includes("adsb.lol") ? ADSB : url.includes("opensky") ? OPENSKY : ADSB_FI), { headers: { "content-type": "application/json" } });
    return new Response("nf", { status: 404 });
  };
  return { h: creaServer({ fetchFn, cache: creaCache() }), chiamate };
}
const SIC = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "permissions-policy": "geolocation=(), camera=(), microphone=()" };
const verificaSic = (r) => { for (const [k, v] of Object.entries(SIC)) assert.equal(r.headers.get(k), v, k); };

test("intestazioni di sicurezza su ogni risposta", async () => {
  const { h } = fintoAerei();
  for (const req of [
    new Request("https://x/health"), new Request("https://x/"),
    new Request("https://x/mcp", { method: "OPTIONS" }),
    new Request("https://x/api/aerei", { method: "OPTIONS" }),
    new Request("https://x/mcp", { method: "POST", body: "{}" }),
    new Request("https://x/mcp", { method: "GET" }),
    new Request("https://x/inesistente"),
    new Request("https://x/api/aerei"),
  ]) verificaSic(await h(req));
});

test("POST /mcp: limite 64 KiB => 413", async () => {
  const { h } = fintoAerei();
  const grande = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(70 * 1024) } });
  const r = await h(new Request("https://x/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: grande }));
  assert.equal(r.status, 413);
  verificaSic(r);
  assert.equal((await r.json()).error.code, -32600);
  const ok = await h(new Request("https://x/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(60 * 1024) } }) }));
  assert.equal(ok.status, 200);
  // anche senza content-length (stream) il limite è rispettato
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(grande)); c.close(); } });
  const rs = await h(new Request("https://x/mcp", { method: "POST", body: stream, duplex: "half" }));
  assert.equal(rs.status, 413);
});

test("sanitizzaAereo / normalizzaAerei: campi pubblici, unità e scarti", () => {
  const a = sanitizzaAereo(ADSB.ac[0]);
  assert.deepEqual(a, { icao: "4d220b", callsign: "RYR36KC", lat: 41.84902, lon: 12.72683, quotaM: Math.round(37000 * 0.3048), velocitaKmh: Math.round(455.6 * 1.852), rotta: 0, tipo: "B738", distanzaKm: a.distanzaKm });
  assert.ok(a.distanzaKm > 25 && a.distanzaKm < 35);
  assert.equal(sanitizzaAereo(ADSB.ac[1]).quotaM, 0);
  assert.equal(sanitizzaAereo(ADSB.ac[1]).callsign, null);
  const g = sanitizzaAereo(ADSB.ac[4]);
  assert.equal(g.quotaM, Math.round(10000 * 0.3048));
  assert.equal(g.velocitaKmh, null);
  assert.equal(g.rotta, null);
  assert.equal(g.tipo, null);
  assert.equal(sanitizzaAereo(ADSB.ac[2]), null);
  assert.equal(sanitizzaAereo(ADSB.ac[3]), null);
  const n = normalizzaAerei(ADSB);
  assert.equal(n.length, 3);
  assert.deepEqual(n.map((x) => x.distanzaKm), [...n.map((x) => x.distanzaKm)].sort((p, q) => p - q));
  assert.equal(n[0].icao, "aa0001");
  assert.equal(normalizzaAerei(ADSB_FI)[0].tipo, "A320");
  assert.equal(normalizzaAerei({}), null);
  const tanti = { ac: Array.from({ length: 60 }, (_, i) => ({ hex: (0x100000 + i).toString(16), lat: 41.9 + i * 0.001, lon: 13.1 })) };
  assert.equal(normalizzaAerei(tanti).length, 40);
});

test("GET /api/aerei: 200, cache 30 s, OPTIONS e metodi non ammessi", async () => {
  const { h, chiamate } = fintoAerei();
  const r = await h(new Request("https://x/api/aerei"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=30");
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  const j = await r.json();
  assert.match(j.fonte, /adsb\.lol/);
  assert.equal(j.conteggio, 3);
  assert.equal(j.aerei.length, 3);
  assert.ok(j.aggiornato);
  for (const a of j.aerei) assert.deepEqual(Object.keys(a).sort(), ["callsign", "distanzaKm", "icao", "lat", "lon", "quotaM", "rotta", "tipo", "velocitaKmh"]);
  await h(new Request("https://x/api/aerei"));
  assert.equal(chiamate.length, 2, "seconda richiesta servita dalla cache (prima richiesta: adsb.lol e adsb.fi in parallelo)");
  const o = await h(new Request("https://x/api/aerei", { method: "OPTIONS" }));
  assert.equal(o.status, 204);
  assert.equal(o.headers.get("access-control-allow-origin"), "*");
  const p = await h(new Request("https://x/api/aerei", { method: "POST" }));
  assert.equal(p.status, 405);
});

test("GET /api/aerei: riserva adsb.fi e 502 gentile se entrambe falliscono", async () => {
  const { h, chiamate } = fintoAerei({ lol: "ko" });
  const r = await h(new Request("https://x/api/aerei"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(j.fonte, /adsb\.fi/);
  assert.equal(j.aerei[0].callsign, "ITY123");
  assert.equal(chiamate.length, 2);
  const { h: h2 } = fintoAerei({ lol: "rete", fi: "ko" });
  const e = await h2(new Request("https://x/api/aerei"));
  assert.equal(e.status, 502);
  verificaSic(e);
  const je = await e.json();
  assert.deepEqual(je.aerei, []);
  assert.equal(typeof je.errore, "string");
  assert.doesNotMatch(JSON.stringify(je), /stack|\bat \w+/);
});

test("aerei_live: tool MCP in sola lettura con riserva e isError", async () => {
  const { h } = fintoAerei();
  const r = (await call(h, "aerei_live", { limite: 2 })).structuredContent;
  assert.equal(r.conteggio, 2);
  assert.equal(r.aerei[0].icao, "aa0001");
  assert.equal((await rpc(h, "tools/call", { name: "aerei_live", arguments: { limite: 41 } })).error.code, -32602);
  const { h: hf } = fintoAerei({ lol: "ko" });
  assert.match((await call(hf, "aerei_live", {})).structuredContent.fonte, /adsb\.fi/);
  const { h: hk } = fintoAerei({ lol: "ko", fi: "ko" });
  const e = await call(hk, "aerei_live", {});
  assert.equal(e.isError, true);
  assert.match(e.content[0].text, /non disponibile/);
});

test("seconda riserva OpenSky Network e riuso dell'ultimo dato buono", async () => {
  const os = normalizzaOpenSky(OPENSKY);
  assert.equal(os.length, 2, "l'aereo oltre 35 NM viene escluso");
  const e = os.find((a) => a.icao === "440c32");
  assert.equal(e.callsign, "EJU79BL");
  assert.equal(e.quotaM, 709);
  assert.equal(e.velocitaKmh, Math.round(117.31 * 3.6));
  assert.equal(e.rotta, 251);
  assert.equal(e.tipo, null);
  assert.equal(os.find((a) => a.icao === "4d2187").quotaM, 0);
  assert.equal(normalizzaOpenSky({}), null);

  const { h, chiamate } = fintoAerei({ lol: "ko", fi: "ko", os: "ok" });
  const r = await h(new Request("https://x/api/aerei"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(j.fonte, /OpenSky/);
  assert.equal(chiamate.length, 3);

  // tutte le fonti giù: si riusa l'ultimo dato buono recente
  const ko = creaServer({ fetchFn: async () => new Response("ko", { status: 503 }), cache: creaCache() });
  const r2 = await ko(new Request("https://x/api/aerei"));
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).conteggio, 2);

  azzeraUltimoBuono();
  const ko2 = creaServer({ fetchFn: async () => new Response("ko", { status: 503 }), cache: creaCache() });
  const r3 = await ko2(new Request("https://x/api/aerei"));
  assert.equal(r3.status, 502);
});


test("aerei: fonti ADS-B in parallelo, timeout breve e cache condivisa 30 s", async () => {
  const { TTL_AEREI_MS, TIMEOUT_AEREI_MS, TIMEOUT_OPENSKY_MS, STALE_MAX_MS } = await import("../src/aerei.mjs");
  assert.equal(TTL_AEREI_MS, 30000);
  assert.ok(TIMEOUT_AEREI_MS <= 5000);
  assert.ok(TIMEOUT_OPENSKY_MS <= 6000);
  assert.equal(STALE_MAX_MS, 600000);
  // adsb.lol lento: adsb.fi risponde subito e vince senza aspettare
  azzeraUltimoBuono(); azzeraPausaErrore();
  const chiamate = [];
  const lento = creaServer({ cache: creaCache(), fetchFn: async (url, init) => {
    chiamate.push(url);
    if (url.includes("adsb.lol")) {
      return new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(Object.assign(new Error("t"), { name: "TimeoutError" }))));
    }
    if (url.includes("adsb.fi")) return new Response(JSON.stringify(ADSB_FI));
    return new Response("ko", { status: 503 });
  } });
  const t0 = Date.now();
  const r = await lento(new Request("https://x/api/aerei"));
  assert.equal(r.status, 200);
  assert.match((await r.json()).fonte, /adsb\.fi/);
  assert.ok(Date.now() - t0 < 1000, "non attende la fonte lenta");
  assert.equal(chiamate.filter((u) => u.includes("opensky")).length, 0);

  // tutte le fonti ADS-B giù e OpenSky giù, senza dati precedenti: 502
  azzeraUltimoBuono(); azzeraPausaErrore();
  const { h: hk } = fintoAerei({ lol: "ko", fi: "ko", os: "ko" });
  assert.equal((await hk(new Request("https://x/api/aerei"))).status, 502);
  azzeraUltimoBuono(); azzeraPausaErrore();
});

test("aerei: dopo un errore si riusa l'ultimo dato buono senza richiamare subito le fonti", async () => {
  azzeraUltimoBuono(); azzeraPausaErrore();
  let modo = "ok", chiamate = 0;
  const fetchFn = async (url) => {
    chiamate++;
    if (modo === "ko") return new Response("ko", { status: 429 });
    return new Response(JSON.stringify(url.includes("adsb.fi") ? ADSB_FI : ADSB));
  };
  const h = creaServer({ fetchFn, cache: creaCache() });
  assert.equal((await h(new Request("https://x/api/aerei"))).status, 200);
  // la cache in memoria non è passata: si richiama direttamente il caricatore
  modo = "ko";
  const prima = chiamate;
  const d = await caricaAereiDiretto({ fetchFn });
  assert.ok(d.aerei.length > 0, "riusa l'ultimo dato buono");
  assert.ok(chiamate > prima);
  const d2 = await datiAereiCondivisi({ fetchFn, cache: creaCache() });
  assert.ok(d2.aerei.length > 0);
  const dopo = chiamate;
  const d3 = await datiAereiCondivisi({ fetchFn, cache: creaCache() });
  assert.equal(d3.aggiornato, d2.aggiornato);
  assert.equal((await creaServer({ fetchFn, cache: creaCache() })(new Request("https://x/api/aerei"))).status, 200);
  assert.equal(chiamate, dopo, "in pausa dopo l'errore non richiama le fonti");
  azzeraUltimoBuono(); azzeraPausaErrore();
});

/* Helper PNG palette 256x256 per testare NASA GIBS VIIRS senza file esterni */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunkPng(type, data) {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0);
  b.write(type, 4, 4, "ascii");
  data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
}
function creaPngPalette(colorePerPunto) {
  const w = 256, h = 256;
  // Palette: 0 = trasparente, 1 = senza neve (0,255,0), 2 = nuvole (0,191,255), 3 = neve (120,210,255)
  const plte = Buffer.from([0, 0, 0, 0, 255, 0, 0, 191, 255, 120, 210, 255]);
  const trns = Buffer.from([0, 255, 255, 255]);
  const raw = Buffer.alloc(h * (w + 1));
  for (const [id, idx] of Object.entries(colorePerPunto)) {
    const q = QUOTE_LIVATA.find((x) => x.id === id);
    const p = pixelMercatore(q.lat, q.lon, 8);
    raw[p.py * (w + 1) + 1 + p.px] = idx;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 3;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunkPng("IHDR", ihdr),
    chunkPng("PLTE", plte),
    chunkPng("tRNS", trns),
    chunkPng("IDAT", deflateSync(raw)),
    chunkPng("IEND", Buffer.alloc(0)),
  ]);
}
function creaTiffU8(valori) {
  // 8x4 little-endian uncompressed TIFF
  const w = 8, h = 4;
  const header = Buffer.alloc(8 + 2 + 4 * 12 + 4 + w * h);
  header.write("II", 0, "ascii");
  header.writeUInt16LE(42, 2);
  header.writeUInt32LE(8, 4);
  header.writeUInt16LE(4, 8);
  const stripOff = 8 + 2 + 4 * 12 + 4;
  const tags = [[256, 3, 1, w], [257, 3, 1, h], [259, 3, 1, 1], [273, 4, 1, stripOff]];
  tags.forEach(([tag, type, count, val], i) => {
    const o = 10 + i * 12;
    header.writeUInt16LE(tag, o); header.writeUInt16LE(type, o + 2);
    header.writeUInt32LE(count, o + 4);
    if (type === 3) header.writeUInt16LE(val, o + 8); else header.writeUInt32LE(val, o + 8);
  });
  for (let i = 0; i < w * h; i++) header[stripOff + i] = valori[i] ?? 2;
  return header;
}

test("GET /api/neve e tool neve_livata_live: VIIRS, regola 2 su 3, riserve IMS e Open-Meteo", async () => {
  azzeraUltimoNeve();
  // Caso 1: solo Monna dell'Orso con neve (1 su 3) -> innevata: false
  const png1 = creaPngPalette({ livata: 1, "campo-osso": 1, "monna-orso": 3 });
  const dec = await decodificaPng(png1);
  assert.equal(dec.width, 256);
  const h1 = creaServer({
    fetchFn: async (url) => url.includes("gibs.earthdata.nasa.gov") ? new Response(png1, { status: 200 }) : new Response("nf", { status: 404 }),
    cache: creaCache(),
  });
  const r1 = await h1(new Request("https://x/api/neve"));
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get("cache-control"), "public, max-age=10800");
  const j1 = await r1.json();
  assert.equal(j1.innevata, false);
  assert.equal(j1.satellite, "NOAA-20");
  assert.equal(j1.quote.find((q) => q.id === "monna-orso").stato, "neve");
  assert.equal(j1.quote.find((q) => q.id === "livata").stato, "senza-neve");

  // Caso 2: almeno 2 quote su 3 con neve -> innevata: true + MCP tool
  azzeraUltimoNeve();
  const png2 = creaPngPalette({ livata: 1, "campo-osso": 3, "monna-orso": 3 });
  const h2 = creaServer({
    fetchFn: async (url) => url.includes("gibs.earthdata.nasa.gov") ? new Response(png2, { status: 200 }) : new Response("nf", { status: 404 }),
    cache: creaCache(),
  });
  const toolRes = (await call(h2, "neve_livata_live", {})).structuredContent;
  assert.equal(toolRes.innevata, true);
  assert.equal(decidiInnevata(toolRes.quote), true);

  // Caso 3: VIIRS nuvoloso/ko -> riserva NOAA IMS 1 km TIFF
  azzeraUltimoNeve();
  const tiff = creaTiffU8(Array(32).fill(4));
  assert.equal(decodificaTiffU8(tiff).data[0], 4);
  const h3 = creaServer({
    fetchFn: async (url) => {
      if (url.includes("mapservices.weather.noaa.gov")) return new Response(tiff, { status: 200 });
      return new Response("ko", { status: 503 });
    },
    cache: creaCache(),
  });
  const r3 = await h3(new Request("https://x/api/neve"));
  assert.equal(r3.status, 200);
  const j3 = await r3.json();
  assert.equal(j3.satellite, "IMS");
  assert.equal(j3.innevata, true);

  // Caso 4: VIIRS + IMS ko -> riserva Open-Meteo
  azzeraUltimoNeve();
  const h4 = creaServer({
    fetchFn: async (url) => {
      if (url.includes("api.open-meteo.com")) {
        return new Response(JSON.stringify([{ current: { snow_depth: 0 } }, { current: { snow_depth: 0.2 } }, { current: { snow_depth: 0.4 } }]), { headers: { "content-type": "application/json" } });
      }
      return new Response("ko", { status: 503 });
    },
    cache: creaCache(),
  });
  const r4 = await h4(new Request("https://x/api/neve"));
  assert.equal(r4.status, 200);
  const j4 = await r4.json();
  assert.match(j4.fonte, /Open-Meteo/);
  assert.equal(j4.innevata, true);
  assert.equal((await h4(new Request("https://x/api/neve", { method: "POST" }))).status, 405);
});

test("GET /api/clima e tool clima_storico: 12 mesi ERA5, validazione zona e 400", async () => {
  azzeraUltimiClima();
  const iv = intervalloUltimi12Mesi(Date.UTC(2026, 11, 24));
  assert.equal(iv.inizio, "2025-12-01");
  assert.equal(iv.fine, "2026-11-30");
  const fakeDaily = {
    time: ["2025-12-01", "2025-12-15", "2026-01-10", "2026-07-15"],
    temperature_2m_mean: [5, 7, 4, 24],
    temperature_2m_min: [1, 3, 0, 17],
    temperature_2m_max: [9, 11, 8, 31],
    precipitation_sum: [12, 8, 25, 4],
  };
  const h = creaServer({
    fetchFn: async (url) => url.includes("archive-api.open-meteo.com")
      ? new Response(JSON.stringify({ daily: fakeDaily }), { headers: { "content-type": "application/json" } })
      : new Response("nf", { status: 404 }),
    cache: creaCache(),
  });
  const r = await h(new Request("https://x/api/clima?zona=monte-livata"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=86400");
  const j = await r.json();
  assert.equal(j.zona, "monte-livata");
  assert.equal(j.fonte, "Open-Meteo · ERA5");
  assert.equal(j.mesi.length, 3);
  assert.equal(j.mesi[0].annoMese, "2025-12");
  assert.equal(j.mesi[0].pioggiaMm, 20);
  assert.equal(j.riepilogoAnnuale.pioggiaTotaleMm, 49);
  assert.equal((await h(new Request("https://x/api/clima?zona=roma"))).status, 400);
  const toolC = (await call(h, "clima_storico", { zona: "subiaco" })).structuredContent;
  assert.equal(toolC.zona, "subiaco");
  assert.equal(toolC.mesi.length, 3);
});

test("GET /api/bus: proxy cachato Cotral con entity filtrate e cache 20 s", async () => {
  azzeraUltimoBus();
  const { h } = finto();
  const r = await h(new Request("https://x/api/bus"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=20");
  const j = await r.json();
  assert.equal(j.conteggio, 1);
  assert.equal(j.entity.length, 1);
  assert.equal(j.bus[0].id, "V1");
  assert.equal((await h(new Request("https://x/api/bus", { method: "POST" }))).status, 405);
});

test("GET /api/impianti e tool impianti_livata_live: Skiinfo JSON-LD e cache 15 min", async () => {
  azzeraUltimoImpianti();
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@type": "SkiResort",
    additionalProperty: [
      { name: "Resort status", value: "Chiuso" },
      { name: "Open lifts", value: 0 },
      { name: "Base snow depth", value: 0 },
      { name: "Summit snow depth", value: 5 },
      { name: "Last snow report update", value: "2026-12-23" },
    ],
  })}</script></head></html>`;
  const h = creaServer({
    fetchFn: async (url) => url.includes("skiinfo.it")
      ? new Response(html, { headers: { "content-type": "text/html" } })
      : new Response("nf", { status: 404 }),
    cache: creaCache(),
  });
  const r = await h(new Request("https://x/api/impianti"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=900");
  const j = await r.json();
  assert.equal(j.stato, "chiuso");
  assert.equal(j.impiantiAperti, 0);
  assert.equal(j.aggiornatoBollettino, "2026-12-23");
  const tm = (await call(h, "impianti_livata_live", {})).structuredContent;
  assert.equal(tm.stato, "chiuso");
});

test("cerca_luoghi e dettaglio_luogo: deep link al singolo luogo (?luogo=)", async () => {
  const { h } = finto();
  const r = (await call(h, "cerca_luoghi", { query: "rocca abbaziale", zona: "subiaco" })).structuredContent;
  const rocca = r.luoghi.find((l) => l.id === "rocca-abbaziale");
  assert.ok(rocca, "Rocca Abbaziale nei risultati");
  assert.equal(rocca.deepLink, "https://nverlini.github.io/subiaco-isometrica/?luogo=rocca-abbaziale");
  const liv = (await call(h, "cerca_luoghi", { zona: "monte-livata", limite: 30 })).structuredContent;
  assert.ok(liv.luoghi.length > 0);
  for (const l of liv.luoghi) assert.equal(l.deepLink, "https://nverlini.github.io/subiaco-isometrica/?regione=monte-livata&luogo=" + encodeURIComponent(l.id));
  const tutti = (await call(h, "cerca_luoghi", { limite: 30 })).structuredContent;
  for (const l of tutti.luoghi) assert.match(l.deepLink, /[?&]luogo=/);
  const d = (await call(h, "dettaglio_luogo", { id: "rocca-abbaziale" })).structuredContent;
  assert.match(d.luogo.deepLink, /\?luogo=rocca-abbaziale$/);
});
