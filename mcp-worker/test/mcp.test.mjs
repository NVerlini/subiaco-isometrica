import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { creaServer } from "../src/index.mjs";
import worker from "../src/index.mjs";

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
    assert.equal(j.tools.length, 5);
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
  assert.deepEqual(l.map((t) => t.name).sort(), ["biodiversita_e_area_protetta", "bus_cotral_live", "cerca_luoghi", "dettaglio_luogo", "meteo_e_aria"]);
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
