import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { creaQuadro } from "./geo.mjs";
import { ROOT, leggiAree } from "./config.mjs";
import {
  PUNTI_LIVATA, urlMeteoLivata, leggiMeteoLivata, statoNeveLive, stagioneEffettiva, regioneVista,
} from "../../web/src/vista.mjs";
import { REGIONI_EXTRA } from "../../scripts/tile-sito.mjs";
import { WEBCAM } from "../../scripts/dati-livata.mjs";
import { estraiStatoImpianti, formattaStatoImpianti } from "./impianti-livata.mjs";

test("mpp è configurabile per regione: centro-storico resta 0.25 e monte-livata usa 0.5", () => {
  const aree = leggiAree().aree;
  const sub = aree.find((a) => a.id === "centro-storico");
  const liv = aree.find((a) => a.id === "monte-livata");
  assert.equal(sub.mpp ?? 0.25, 0.25);
  assert.equal(liv.mpp, 0.5);
  const qSub = creaQuadro({ headingDeg: 315, origine: { lat: 41.92609, lon: 13.09482 }, mpp: 0.25 });
  const qLiv = creaQuadro({ headingDeg: 315, origine: { lat: 41.92609, lon: 13.09482 }, mpp: 0.5 });
  const pSub = qSub.pixel(100, 50, 0);
  const pLiv = qLiv.pixel(100, 50, 0);
  assert.ok(Math.abs(pSub[0] - pLiv[0] * 2) < 1e-6);
  assert.ok(Math.abs(pSub[1] - pLiv[1] * 2) < 1e-6);
  assert.equal(regioneVista({ camera: { mpp: 0.5 } }).mpp, 0.5);
});

test("logica neve live: Open-Meteo snow_depth > 0 attiva innevata, 0 cm attiva senza neve, fallback NASA GIBS", () => {
  const url = urlMeteoLivata(PUNTI_LIVATA);
  assert.match(url, /snow_depth/);
  assert.match(url, /freezing_level_height/);
  assert.match(url, /elevation=1339,1547,1758/);

  const conNeve = leggiMeteoLivata([
    { current: { temperature_2m: 0.5, wind_speed_10m: 8, snow_depth: 0, snowfall: 0, weather_code: 3 }, hourly: { time: ["2026-12-18T12:00"], freezing_level_height: [1400] } },
    { current: { temperature_2m: -1.2, wind_speed_10m: 12, snow_depth: 0.18, snowfall: 0.4, weather_code: 71 }, hourly: { time: ["2026-12-18T12:00"], freezing_level_height: [1400] } },
    { current: { temperature_2m: -2.8, wind_speed_10m: 16, snow_depth: 0.35, snowfall: 0.8, weather_code: 73 }, hourly: { time: ["2026-12-18T12:00"], freezing_level_height: [1400] } },
  ]);
  const sNeve = statoNeveLive(conNeve);
  assert.equal(sNeve.neve, true);
  assert.equal(sNeve.cmMax, 35);
  assert.equal(sNeve.fonte, "Open-Meteo");
  assert.equal(stagioneEffettiva("live", sNeve), "inverno");
  assert.equal(stagioneEffettiva("estate", sNeve), "estate");

  const senzaNeve = leggiMeteoLivata([
    { current: { temperature_2m: 6.3, wind_speed_10m: 11, snow_depth: 0, snowfall: 0, weather_code: 2 } },
    { current: { temperature_2m: 5.1, wind_speed_10m: 15, snow_depth: 0, snowfall: 0, weather_code: 2 } },
    { current: { temperature_2m: 3.7, wind_speed_10m: 15, snow_depth: 0, snowfall: 0, weather_code: 2 } },
  ]);
  const sNo = statoNeveLive(senzaNeve);
  assert.equal(sNo.neve, false);
  assert.equal(sNo.cmMax, 0);
  assert.equal(stagioneEffettiva("live", sNo), "estate");
  assert.equal(stagioneEffettiva("inverno", sNo), "inverno");

  const sFallback = statoNeveLive(null, { neve: { punti: [{ nome: "Monna dell'Orso", stato: "neve" }] } });
  assert.equal(sFallback.neve, true);
  assert.equal(sFallback.fonte, "NASA GIBS");
  assert.equal(stagioneEffettiva("live", sFallback), "inverno");
});

test("Monte Livata: doppia piramide versionata, info-livata con seggiovia/piste/sentieri/cime, zero esercenti privati e webcam verificate", () => {
  for (const id of REGIONI_EXTRA) {
    assert.ok(existsSync(path.join(ROOT, "web", "tiles", id, "data", "world.json")), "Manca " + id);
  }
  const info = JSON.parse(readFileSync(path.join(ROOT, "web", "public", "dati", "info-livata.json"), "utf8"));
  assert.equal(info.mpp, 0.5);
  assert.equal(info.hotspot.filter((h) => h.tipo === "seggiovia").length, 1);
  assert.equal(info.hotspot.filter((h) => h.tipo === "pista").length, 8);
  assert.equal(info.hotspot.filter((h) => h.tipo === "cima").length, 4);
  assert.ok(info.hotspot.filter((h) => h.tipo === "sentiero").length >= 18);
  assert.equal(info.hotspot.filter((h) => h.tipo === "mtb").length, 4);
  assert.ok(info.hotspot.some((h) => h.id === "campo-dell-osso-fondo"));

  // Zero vecchi skilift Bandita e zero esercenti privati
  const dump = JSON.stringify(info).toLowerCase();
  assert.ok(!dump.includes("681313709") && !dump.includes("681313710") && !dump.includes("903843778"));
  for (const vietato of ["ristorante", "hotel", "albergo", "campeggio", "trattoria", "pizzeria"]) {
    assert.ok(!dump.includes(vietato), "Trovato esercente privato non ammesso: " + vietato);
  }

  // Webcam verificate con Meteo Lazio RM-175 e senza embed
  assert.ok(WEBCAM.some((w) => w.url.includes("RM-175")));
  assert.ok(WEBCAM.every((w) => w.incorporabile === false));
});

test("stato impianti live: estrae Aperto/Chiuso reale da JSON-LD SkiResort e non inventa mai se assente", () => {
  const htmlChiuso = '<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"SkiResort","name":"Monte Livata","additionalProperty":[{"@type":"PropertyValue","name":"Resort status","value":"Chiuso"},{"@type":"PropertyValue","name":"Last snow report update","value":"2026-02-21"},{"@type":"PropertyValue","name":"Base snow depth","value":0}]}</script></head></html>';
  const c = estraiStatoImpianti(htmlChiuso, "2026-12-18T13:45:00.000Z");
  assert.equal(c.stato, "chiuso");
  assert.equal(c.etichetta, "Chiuso");
  assert.equal(c.aggiornatoBollettino, "2026-02-21");
  const fc = formattaStatoImpianti(c);
  assert.equal(fc.disponibile, true);
  assert.equal(fc.badge, "Impianti: Chiusi");
  assert.equal(fc.classe, "badge-chiuso");
  assert.match(fc.oraBreve, /^18\/12 14:45$/);

  const htmlAperto = '<html><head><script type="application/ld+json">{"@type":"SkiResort","name":"Monte Livata","additionalProperty":[{"name":"Resort status","value":"Aperto"},{"name":"Open lifts","value":1},{"name":"Last snow report update","value":"2026-12-20"}]}</script></head></html>';
  const a = estraiStatoImpianti(htmlAperto, "2026-12-20T08:00:00.000Z");
  assert.equal(a.stato, "aperto");
  assert.equal(a.impiantiAperti, 1);
  const fa = formattaStatoImpianti(a);
  assert.equal(fa.badge, "Impianti: Aperti (1)");
  assert.equal(fa.classe, "badge-aperto");

  // Nessuno stato esplicito -> null, mai inventato
  assert.equal(estraiStatoImpianti("<html><body>Nessun dato</body></html>"), null);
  assert.equal(estraiStatoImpianti('<html><script type="application/ld+json">{"@type":"SkiResort","additionalProperty":[{"name":"Resort status","value":"Sconosciuto"}]}</script></html>'), null);
  const fNull = formattaStatoImpianti(null);
  assert.equal(fNull.disponibile, false);
  assert.equal(fNull.linkTesto, "Verifica su livata.it ↗");
});
