/**
 * Test del livello «Dal vivo» (attivo all'avvio con pannello chiuso):
 * - Estrazione GTFS Cotral per Subiaco e Monte Livata + pulizia nomi e compattazione OMM CelesTrak.
 * - Classificazione bus Cotral (in mappa, sul bordo entro 15 km, corridoio Subiaco-Roma/Tivoli, bus estranei filtrati).
 * - Orientamento isometrico a 4 direzioni, calcolo rotta da GPS consecutivo e SVG illustrati (bus Cotral, ISS, satelliti).
 * - Analisi ISS (distanza, elevazione, impronta di visibilità, passaggio Italia centrale) e volta celeste.
 * - Propagazione SGP4 dei satelliti reali (web/public/dati/satelliti.json) con elevazione, azimut e rotta nel cielo.
 * Copyright (c) 2026 NVerlini
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";
import {
  dividiRigaCsv, pulisciNomeCotral, estraiCotralSubiaco, compattaSatellitiOmm,
} from "./live-dati.mjs";
import {
  distanzaKm, azimutGradi, direzioneCardinale, puntoSulBordo, proiettaVoltaCeleste,
  LUNGHEZZA_BUS_M, APERTURA_ISS_M, APERTURA_SAT_M, scalaMetriInPixel, agganciaStrada, coordVoltaCeleste, interpolaPosizione, calcolaRottaBus, classificaBusCotral, analizzaIss, preparaSatelliti, calcolaSatelliti,
} from "../../web/src/live.mjs";
import {
  orientamentoBusIsometrico, svgBusCotral, svgIss, svgSatellite,
} from "../../web/src/live-illustrazioni.mjs";

test("GTFS Cotral: estrae solo linee e fermate di Subiaco e Monte Livata e pulisce i nomi", () => {
  const stopsCsv = [
    "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station",
    's1,"SUBIACO | Piazza Falcone # s1",41.9255,13.0942,0,""',
    's2,"MONTE LIVATA | Piazzale # s2",41.9401,13.1471,0,""',
    's3,"ROMA | Ponte Mammolo # s3",41.9206,12.5653,0,""',
    's4,"VITERBO | Riello # s4",42.4290,12.1040,0,""',
  ].join("\n");
  const routesCsv = [
    "route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color",
    '"r1","Cotral","RM01A","Subiaco - Roma Ponte Mammolo # RM01A","3","003C71","FFFFFF"',
    '"r2","Cotral","LI02A","Subiaco - Monte Livata # LI02A","3","003C71","FFFFFF"',
    '"r3","Cotral","VT99A","Viterbo - Civita Castellana # VT99A","3","003C71","FFFFFF"',
  ].join("\n");
  const tripsCsv = [
    "route_id,service_id,trip_id,direction_id,shape_id,block_id,trip_headsign",
    "r1,1,t1,0,sh1,b1,ROMA",
    "r2,1,t2,0,sh2,b2,LIVATA",
    "r3,1,t3,0,sh3,b3,VITERBO",
  ].join("\n");
  const stopTimesCsv = [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    '"t1","07:00:00","07:00:00","s1","1"',
    '"t1","08:10:00","08:10:00","s3","2"',
    '"t2","09:00:00","09:00:00","s2","1"',
    '"t3","10:00:00","10:00:00","s4","1"',
  ].join("\n");

  const out = estraiCotralSubiaco({ stopsCsv, routesCsv, tripsCsv, stopTimesCsv, generato: "2026-12-19T08:00:00Z" });
  assert.equal(out.conteggioFermate, 2);
  assert.equal(out.conteggioLinee, 2);
  assert.equal(out.linee.r1.n, "Subiaco - Roma Ponte Mammolo");
  assert.equal(out.linee.r1.c, "RM01A");
  assert.equal(out.linee.r2.n, "Subiaco - Monte Livata");
  assert.equal(out.linee.r3, undefined);
  assert.equal(out.fermate.s1.n, "SUBIACO | Piazza Falcone");
  assert.equal(out.fermate.s4, undefined);
  assert.deepEqual(dividiRigaCsv('"a,b","c""d",e'), ["a,b", 'c"d', "e"]);
  assert.equal(pulisciNomeCotral("Subiaco - Tivoli # CG22A"), "Subiaco - Tivoli");
});

test("classificaBusCotral: distingue bus in mappa, sul bordo (<= 15 km), verso Roma e filtra Viterbo", () => {
  const lookup = {
    linee: {
      r1: { c: "RM01A", n: "Subiaco - Roma Ponte Mammolo" },
      r2: { c: "CG22A", n: "Subiaco - Tivoli" },
    },
    fermate: {
      s1: { n: "SUBIACO | Piazza Falcone", lat: 41.9255, lon: 13.0942 },
    },
  };
  const feed = {
    header: { timestamp: "1797667200" },
    entity: [
      {
        id: "vp_in",
        vehicle: {
          trip: { route_id: "r1", trip_id: "t1" },
          vehicle: { id: "8101", label: "8101" },
          position: { latitude: 41.9255, longitude: 13.0942, bearing: 270, speed: 28 },
          stop_id: "s1",
          timestamp: "1797667200",
        },
      },
      {
        id: "vp_bordo",
        vehicle: {
          trip: { route_id: "r2", trip_id: "t2" },
          vehicle: { id: "8102", label: "8102" },
          position: { latitude: 41.985, longitude: 13.035, bearing: 140, speed: 52 },
          timestamp: "1797667200",
        },
      },
      {
        id: "vp_roma",
        vehicle: {
          trip: { route_id: "r1", trip_id: "t3" },
          vehicle: { id: "8103", label: "8103" },
          position: { latitude: 41.9206, longitude: 12.5653, bearing: 265, speed: 68 },
          timestamp: "1797667200",
        },
      },
      {
        id: "vp_viterbo",
        vehicle: {
          trip: { route_id: "r999", trip_id: "t9" },
          vehicle: { id: "9999", label: "9999" },
          position: { latitude: 42.429, longitude: 12.104, bearing: 0, speed: 40 },
          timestamp: "1797667200",
        },
      },
    ],
  };

  const res = classificaBusCotral(feed, lookup, "subiaco");
  assert.equal(res.totaleFeed, 4);
  assert.equal(res.tutti.length, 3);
  assert.equal(res.inMappa.length, 1);
  assert.equal(res.inMappa[0].id, "8101");
  assert.equal(res.inMappa[0].velocitaKmh, 28);
  assert.equal(res.inMappa[0].fermata, "SUBIACO | Piazza Falcone");
  assert.equal(res.sulBordo.length, 1);
  assert.equal(res.sulBordo[0].id, "8102");
  assert.equal(res.sulBordo[0].cardinale, "NO");
  const roma = res.tutti.find((b) => b.id === "8103");
  assert.ok(roma && !roma.inMappa && !roma.sulBordo);
  assert.equal(roma.cardinale, "O");
});

test("orientamento bus isometrico, calcolo rotta da delta GPS e illustrazioni SVG (Cotral, ISS, satelliti)", () => {
  assert.equal(orientamentoBusIsometrico(45, 0), "ne");
  assert.equal(orientamentoBusIsometrico(135, 0), "se");
  assert.equal(orientamentoBusIsometrico(225, 0), "so");
  assert.equal(orientamentoBusIsometrico(315, 0), "no");

  // Con bearing valido usa bearing
  assert.equal(calcolaRottaBus({ lat: 41.925, lon: 13.095, rotta: 215, velocitaKmh: 35 }), 215);
  // Senza bearing usa lo spostamento rispetto alla posizione precedente (verso est ~90°)
  const rottaDelta = calcolaRottaBus(
    { lat: 41.925, lon: 13.097, rotta: null, velocitaKmh: 30 },
    { lat: 41.925, lon: 13.095, rottaCalcolata: 0 },
  );
  assert.ok(rottaDelta > 80 && rottaDelta < 100, `rotta attesa ~90°, ottenuta ${rottaDelta}`);

  // SVG bus Cotral in scala reale (4 orientamenti)
  assert.equal(orientamentoBusIsometrico(0, 0), "n");
  assert.equal(orientamentoBusIsometrico(180, 0), "s");
  for (const dir of ["n", "ne", "se", "s", "so", "no"]) {
    const svg = svgBusCotral(dir, 36);
    assert.match(svg, /^<svg[^>]*class="iso-bus-svg"/);
    assert.match(svg, /#1a5e9a|#2b72b0/);
    assert.match(svg, /width="/);
  }
  assert.match(svgBusCotral("se", 20), /width="20"/);

  // SVG ISS con pannelli dorati e scia orbitale
  const issSvg = svgIss(52, 60);
  assert.match(issSvg, /^<svg[^>]*class="iso-iss-svg"/);
  assert.match(issSvg, /#c68f48/);
  assert.match(issSvg, /rotate\(52 34 34\)/);

  // SVG satellite con ali solari blu e corpo dorato + mini
  const satSvg = svgSatellite(120, 24, false);
  assert.match(satSvg, /^<svg[^>]*class="iso-sat-svg"/);
  assert.match(satSvg, /#2c6096/);
  assert.match(satSvg, /#c89a4e/);
  assert.match(svgSatellite(0, 15, true), /iso-sat-mini/);
});

test("analizzaIss: calcola distanza, elevazione, impronta di visibilità e passaggio sopra Italia centrale", () => {
  const sopraSubiaco = analizzaIss({
    latitude: 41.926, longitude: 13.095, altitude: 421.4, velocity: 27580,
    visibility: "daylight", footprint: 4520, timestamp: 1797667200,
  }, "subiaco");
  assert.ok(sopraSubiaco);
  assert.ok(sopraSubiaco.distanzaKm < 1);
  assert.equal(sopraSubiaco.elevazione, 90);
  assert.equal(sopraSubiaco.inImpronta, true);
  assert.equal(sopraSubiaco.sopraItalia, true);
  assert.equal(sopraSubiaco.inCielo, true);
  assert.equal(sopraSubiaco.inMappa, true);
  assert.equal(sopraSubiaco.visibilita, "al sole");

  const lontana = analizzaIss({
    latitude: -36.7, longitude: -13.9, altitude: 433.2, velocity: 27536,
    visibility: "eclipsed", footprint: 4574, timestamp: 1797667200,
  }, "subiaco");
  assert.ok(lontana.distanzaKm > 8000);
  assert.equal(lontana.inImpronta, false);
  assert.equal(lontana.inCielo, false);
  assert.equal(lontana.inMappa, false);
  assert.equal(lontana.visibilita, "in ombra");
});

test("SGP4 satelliti: preparaSatelliti + calcolaSatelliti propagano il catalogo CelesTrak reale da Subiaco", () => {
  const satJson = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/satelliti.json"), "utf8"));
  assert.ok(satJson.conteggio >= 50, "catalogo CelesTrak deve avere almeno 50 oggetti");
  const sats = preparaSatelliti(satJson);
  assert.ok(sats.length >= 50);

  const comp = compattaSatellitiOmm(satJson.oggetti.slice(0, 3), satJson.oggetti.slice(0, 5), "2026-12-19T00:00:00Z");
  assert.equal(comp.conteggio, 5);

  const epoca = new Date(satJson.generato);
  const cielo = calcolaSatelliti(sats, epoca, "subiaco", { minElevazione: 0, limite: 10 });
  assert.ok(cielo.totaleOrizzonte >= 1, "almeno un satellite sopra l'orizzonte (0°)");
  for (const s of cielo.visibili) {
    assert.ok(s.elevazione >= 0 && s.elevazione <= 90);
    assert.ok(s.azimut >= 0 && s.azimut < 360);
    assert.ok(s.rottaCielo >= 0 && s.rottaCielo < 360);
    assert.ok(s.altKm > 100 && s.altKm < 50000);
    assert.ok(["N", "NE", "E", "SE", "S", "SO", "O", "NO"].includes(s.cardinale));
  }
});

test("geometria live, volta celeste e HTML: «Dal vivo» attivo all'avvio con pannello chiuso", () => {
  assert.ok(Math.abs(distanzaKm(41.926, 13.095, 41.946, 13.168) - 6.45) < 0.3);
  assert.equal(direzioneCardinale(azimutGradi(41.926, 13.095, 41.946, 13.168)), "E");

  const pt = puntoSulBordo(1280, 800, 90, 0, { sinistra: 20, destra: 20, alto: 80, basso: 80 });
  assert.ok(pt.x >= 20 && pt.x <= 1260 && pt.y >= 80 && pt.y <= 720);

  const zenit = proiettaVoltaCeleste(1280, 800, 0, 90, 0);
  assert.ok(Math.abs(zenit.x - 640) < 2);
  const basso = proiettaVoltaCeleste(1280, 800, 90, 30, 0);
  assert.ok(basso.x > 640 && basso.x <= 1232);

  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  assert.match(html, /id="apri-live"[^>]*class="live-attivo"[^>]*aria-expanded="false"/);
  assert.match(html, /id="pannello-live"[^>]*hidden/);
  assert.match(html, /id="strato-live"/);
});

test("agganciaStrada e scalaMetriInPixel: aggancia GPS alla strada reale e mantiene scala fisica 1:1", () => {
  // Strada reale da sud-ovest a nord-est (~45°)
  const tracciati = [
    [[41.9250, 13.0920], [41.9260, 13.0933]],
  ];
  // Punto GPS spostato di ~12 m a lato della carreggiata -> deve agganciarsi sulla linea
  const snap = agganciaStrada(41.9256, 13.0925, tracciati, 40, 45);
  assert.equal(snap.agganciato, true);
  assert.ok(snap.distanzaM > 2 && snap.distanzaM < 25);
  assert.ok(snap.rotta > 30 && snap.rotta < 60, `tangente attesa ~45°, ottenuta ${snap.rotta}`);

  // Se il bus viaggia nel senso opposto (~225°), la tangente viene allineata a ~225°
  const snapInv = agganciaStrada(41.9256, 13.0925, tracciati, 220, 45);
  assert.equal(snapInv.agganciato, true);
  assert.ok(snapInv.rotta > 205 && snapInv.rotta < 245);

  // Punto lontano > 45 m -> non viene spostato
  const lontano = agganciaStrada(41.9280, 13.0920, tracciati, 90, 45);
  assert.equal(lontano.agganciato, false);
  assert.equal(lontano.lat, 41.9280);

  // Scala fisica 1:1: bus 12 m piccolo da lontano (0.35 px/m), realistico su strada (3.5 px/m)
  const busLontano = scalaMetriInPixel(0.35, LUNGHEZZA_BUS_M, { fattore: 1.15, minPx: 6, maxPx: 96 });
  const busStrada = scalaMetriInPixel(3.5, LUNGHEZZA_BUS_M, { fattore: 1.15, minPx: 6, maxPx: 96 });
  assert.equal(busLontano, 6);
  assert.ok(busStrada > 45 && busStrada < 52, `bus 12m a 3.5 px/m atteso ~48 px, ottenuto ${busStrada}`);

  const issLontana = scalaMetriInPixel(0.35, APERTURA_ISS_M, { fattore: 0.78, minPx: 14, maxPx: 136 });
  const satLontano = scalaMetriInPixel(0.35, APERTURA_SAT_M, { fattore: 1.0, minPx: 7, maxPx: 54 });
  assert.ok(issLontana > satLontano && satLontano <= 8);
});

test("ancoraggio mappa: coordVoltaCeleste e interpolaPosizione mantengono satelliti e bus legati alle coordinate", () => {
  const zenit = coordVoltaCeleste("subiaco", 0, 90);
  assert.ok(Math.abs(zenit.lat - 41.926) < 1e-4 && Math.abs(zenit.lon - 13.095) < 1e-4);
  const nord = coordVoltaCeleste("subiaco", 0, 30);
  assert.ok(nord.lat > zenit.lat && nord.lat < 41.933);
  const est = coordVoltaCeleste("subiaco", 90, 30);
  assert.ok(est.lon > zenit.lon && est.lon < 13.122);

  const st = { daLat: 41.925, daLon: 13.090, aLat: 41.927, aLon: 13.094, t0: 1000, durataMs: 2000 };
  const mid = interpolaPosizione(st, 2000);
  assert.ok(Math.abs(mid.lat - 41.926) < 1e-6 && Math.abs(mid.lon - 13.092) < 1e-6);
  const fine = interpolaPosizione(st, 5000);
  assert.equal(fine.lat, 41.927);
  assert.equal(fine.lon, 13.094);
});
