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
  LUNGHEZZA_BUS_M, APERTURA_ISS_M, APERTURA_SAT_M, scalaMetriInPixel, agganciaStrada, preparaReteStradale, calcolaPercorsoStradale, interpolaLungoStrada, diffAngoloMinimo, interpolaAngolo, coordVoltaCeleste, interpolaPosizione, calcolaRottaBus, classificaBusCotral, analizzaIss, preparaSatelliti, calcolaSatelliti,
  scalaBusZoom as _scalaBusZoom, agganciaStrada as _agganciaStrada, preparaReteStradale as _preparaRete,
} from "../../web/src/live.mjs";
import {
  orientamentoBusIsometrico, svgBusCotral, svgBusIsometrico, svgIss, svgSatellite,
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
    assert.match(svg, /#[0-3][0-9a-f][4-7][0-9a-f][7-b][0-9a-f]/i);
    assert.match(svg, /width="/);
  }
  assert.match(svgBusCotral("se", 20), /width="26\.67"/);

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

test("interpolaLungoStrada: su curva a L (90°) e tornante a U il bus resta sulla strada (0 m) e non taglia sugli edifici", () => {
  // Curva a 90° (L): Nord per ~111 m poi Est per ~111 m (vertice d'angolo a 41.9260, 13.0950)
  const curvaL = [[
    [41.9250, 13.0950],
    [41.9260, 13.0950],
    [41.9260, 13.09634],
  ]];
  const reteL = preparaReteStradale(curvaL);
  const s0 = agganciaStrada(41.9250, 13.0950, reteL, 0, 20);
  const s1 = agganciaStrada(41.9260, 13.09634, reteL, 90, 20);
  assert.equal(s0.agganciato, true);
  assert.equal(s1.agganciato, true);

  const perc = calcolaPercorsoStradale(s0, s1, reteL);
  assert.equal(perc.percorso.length, 3);
  const stato = { ...perc, t0: 0, durataMs: 10000, rottaFallback: 0 };

  // A metà corsa (t = 0.5) il bus è sul vertice della curva (distanza dalla strada = 0 m!),
  // NON dentro l'isolato interno (che sarebbe a 41.9255, 13.09567, a ~55 m dalla strada!)
  const mid = interpolaLungoStrada(stato, 5000);
  const checkMid = agganciaStrada(mid.lat, mid.lon, reteL, mid.rotta, 45);
  assert.equal(checkMid.agganciato, true);
  assert.ok(checkMid.distanzaM < 0.2, `atteso 0 m dalla strada a t=0.5, ottenuto ${checkMid.distanzaM.toFixed(2)} m`);

  // Prima metà procede verso Nord (~0°), seconda metà svolta verso Est (~90°)
  const q1 = interpolaLungoStrada(stato, 2000);
  const q3 = interpolaLungoStrada(stato, 8000);
  assert.ok(q1.rotta < 5 || q1.rotta > 355, `primo tratto atteso Nord (~0°), ottenuto ${q1.rotta}`);
  assert.ok(q3.rotta > 85 && q3.rotta < 95, `secondo tratto atteso Est (~90°), ottenuto ${q3.rotta}`);

  // Tornante a U: ogni campione intermedio resta esattamente sull'asfalto
  const tornanteU = [[
    [41.9250, 13.0950],
    [41.9260, 13.0950],
    [41.9260, 13.0956],
    [41.9250, 13.0956],
  ]];
  const reteU = preparaReteStradale(tornanteU);
  const u0 = agganciaStrada(41.9250, 13.0950, reteU, 0, 20);
  const u1 = agganciaStrada(41.9250, 13.0956, reteU, 180, 20);
  const percU = calcolaPercorsoStradale(u0, u1, reteU);
  const stU = { ...percU, t0: 0, durataMs: 10000, rottaFallback: 0 };
  for (const tMs of [1500, 3500, 5000, 6500, 8500]) {
    const p = interpolaLungoStrada(stU, tMs);
    const snapP = agganciaStrada(p.lat, p.lon, reteU, p.rotta, 45);
    assert.ok(snapP.distanzaM < 0.2, `tornante t=${tMs} fuori strada di ${snapP.distanzaM} m`);
  }

  // Passaggio tra due polilinee OSM distinte unite da un incrocio
  const incrocio = [
    [[41.9250, 13.0950], [41.9260, 13.0950]],
    [[41.9260, 13.0950], [41.9260, 13.0962]],
  ];
  const reteInc = preparaReteStradale(incrocio);
  const a0 = agganciaStrada(41.9252, 13.0950, reteInc, 0, 20);
  const a1 = agganciaStrada(41.9260, 13.0960, reteInc, 90, 20);
  assert.notEqual(a0.stradaIdx, a1.stradaIdx);
  const percInc = calcolaPercorsoStradale(a0, a1, reteInc);
  const stInc = { ...percInc, t0: 0, durataMs: 10000, rottaFallback: 0 };
  const midInc = interpolaLungoStrada(stInc, 5000);
  const snapInc = agganciaStrada(midInc.lat, midInc.lon, reteInc, midInc.rotta, 45);
  assert.ok(snapInc.distanzaM < 0.2, `incrocio fuori strada di ${snapInc.distanzaM} m`);
});

test("svgBusIsometrico: proiezione 3D valida su tutti gli 8 ottanti, frontale/fari vs posteriore/fanali e rotazione fluida", () => {
  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    const svg = svgBusIsometrico((deg * Math.PI) / 180, 48);
    assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"), `SVG non valido a ${deg}°`);
    assert.ok(svg.includes('data-parte="tetto"'), `manca il tetto a ${deg}°`);
    assert.ok(svg.includes('data-parte="clima"'), `manca il clima a ${deg}°`);
  }

  // Verso la camera (135°, 180°, 225°): parabrezza, display LED e fari visibili, nessun fanale posteriore
  for (const deg of [135, 180, 225]) {
    const svg = svgBusIsometrico((deg * Math.PI) / 180, 48);
    assert.ok(svg.includes('data-parte="parabrezza"'), `manca parabrezza a ${deg}°`);
    assert.ok(svg.includes('data-parte="faro"'), `mancano fari a ${deg}°`);
    assert.ok(svg.includes('data-parte="display"'), `manca display LED a ${deg}°`);
    assert.ok(!svg.includes('data-parte="fanale"'), `fanali rossi non devono apparire sul frontale a ${deg}°`);
  }

  // In allontanamento (0°, 45°, 315°): fanali rossi posteriori visibili, nessun parabrezza/faro
  for (const deg of [0, 45, 315]) {
    const svg = svgBusIsometrico((deg * Math.PI) / 180, 48);
    assert.ok(svg.includes('data-parte="fanale"'), `mancano fanali posteriori a ${deg}°`);
    assert.ok(!svg.includes('data-parte="faro"'), `fari anteriori non devono apparire sul retro a ${deg}°`);
  }

  // Rotazione fluida lungo l'arco più breve (attraversamento 350° <-> 10°)
  assert.equal(diffAngoloMinimo(350, 10), 20);
  assert.equal(diffAngoloMinimo(10, 350), -20);
  const mezzo = interpolaAngolo(350, 10, 0.5);
  assert.ok(mezzo === 0 || Math.abs(mezzo - 360) < 1e-6, `atteso 0°, ottenuto ${mezzo}`);
});

test("scalaBusZoom: piccolo a zoom panoramico, scala reale da vicino, monotono e limitato", () => {
  const overview = _scalaBusZoom(0.04); // 12 m ≈ 0.5 px
  assert.ok(overview >= 3.9 && overview < 5, "panoramica " + overview);
  assert.ok(Math.abs(_scalaBusZoom(3) - 36) < 0.3, "da vicino in scala reale");
  assert.equal(_scalaBusZoom(50), 108);
  let prec = 0;
  for (let k = 0.01; k < 12; k *= 1.3) { const v = _scalaBusZoom(k); assert.ok(v >= prec); prec = v; }
  assert.ok(_scalaBusZoom(NaN) >= 3.9);
});

test("agganciaStrada: preferisce l'arteria principale al vicolo vicino e recupera GPS rumoroso", () => {
  const principale = [[41.9200, 13.0900], [41.9200, 13.1000]];
  const vicolo = [[41.92025, 13.0900], [41.92025, 13.1000]]; // ~28 m a nord
  const rete = _preparaRete([principale, vicolo], { principali: 1 });
  // GPS a 17 m dalla principale e 11 m dal vicolo: va sulla principale
  const s1 = _agganciaStrada(41.92015, 13.095, rete, 90, 45);
  assert.equal(s1.agganciato, true);
  assert.equal(s1.stradaIdx, 0);
  assert.ok(Math.abs(s1.lat - 41.92) < 1e-6);
  // GPS a ~80 m dalla principale (oltre 45 m): recuperato sulla principale invece di restare sugli edifici
  const s2 = _agganciaStrada(41.91928, 13.095, rete, 90, 45);
  assert.equal(s2.agganciato, true);
  assert.equal(s2.stradaIdx, 0);
  // Molto lontano (> 120 m): resta non agganciato
  const s3 = _agganciaStrada(41.9150, 13.095, rete, 90, 45);
  assert.equal(s3.agganciato, false);
});

test("risolviBersaglioLive: bus in mappa, bus fuori mappa, ISS e satelliti (mappa, volta celeste, sotto orizzonte)", async () => {
  const { risolviBersaglioLive, coordVoltaCeleste } = await import("../../web/src/live.mjs");
  const stato = {
    bus: { tutti: [
      { id: "b1", nomeLinea: "Subiaco - Roma", inMappa: true, lat: 41.92, lon: 13.09, latStrada: 41.921, lonStrada: 13.091 },
      { id: "b2", nomeLinea: "Tivoli - Subiaco", inMappa: false, distanzaKm: 8.4, cardinale: "O" },
    ] },
    iss: { inMappa: false, inCielo: true, azimut: 200, elevazione: 30, distanzaKm: 900, cardinale: "S" },
    cielo: { visibili: [
      { id: 101, nome: "SAT A", inMappa: false, azimut: 90, elevazione: 40 },
      { id: 102, nome: "SAT B", inMappa: true, lat: 41.93, lon: 13.1, azimut: 0, elevazione: 85 },
    ], inCielo: [] },
  };
  const b1 = risolviBersaglioLive({ tipo: "bus", id: "b1" }, stato);
  assert.equal(b1.esito, "mappa");
  assert.equal(b1.lat, 41.921);
  assert.equal(b1.lon, 13.091);
  assert.ok(b1.zoomMin >= 7);
  const b2 = risolviBersaglioLive({ tipo: "bus", id: "b2" }, stato);
  assert.equal(b2.esito, "fuori");
  assert.equal(b2.distanzaKm, 8.4);
  assert.equal(risolviBersaglioLive({ tipo: "bus", id: "zzz" }, stato).esito, "assente");

  const iss = risolviBersaglioLive({ tipo: "cielo", id: "iss" }, stato, "subiaco");
  assert.equal(iss.esito, "cielo");
  const atteso = coordVoltaCeleste("subiaco", 200, 30);
  assert.ok(Math.abs(iss.lat - atteso.lat) < 1e-9 && Math.abs(iss.lon - atteso.lon) < 1e-9);
  const issGiu = risolviBersaglioLive({ tipo: "cielo", id: "iss" }, { iss: { inMappa: false, inCielo: false, distanzaKm: 7000, cardinale: "NO" } });
  assert.equal(issGiu.esito, "fuori");
  assert.equal(issGiu.distanzaKm, 7000);

  const sa = risolviBersaglioLive({ tipo: "cielo", id: "sat_101" }, stato, "monte-livata");
  assert.equal(sa.esito, "cielo");
  const attesoL = coordVoltaCeleste("monte-livata", 90, 40);
  assert.ok(Math.abs(sa.lat - attesoL.lat) < 1e-9);
  const sb = risolviBersaglioLive({ tipo: "cielo", id: "sat_102" }, stato);
  assert.deepEqual([sb.esito, sb.lat, sb.lon], ["mappa", 41.93, 13.1]);
  assert.equal(risolviBersaglioLive({ tipo: "cielo", id: "sat_999" }, stato).esito, "fuori");
  assert.equal(risolviBersaglioLive(null, stato).esito, "assente");
});

test("lingua: testi «mostra sulla mappa» presenti in IT ed EN", async () => {
  const { t } = await import("../../web/src/lingua.mjs");
  for (const k of ["liveMostraMappa", "liveFuoriBusMid", "liveFuoriIss", "liveFuoriKm", "liveSatSceso"]) {
    assert.ok(t(k, "it") && t(k, "en") && t(k, "it") !== t(k, "en"), k);
  }
});

test("analizzaAerei: normalizza la risposta di /api/aerei, distanza e direzione da Subiaco, in mappa per regione", async () => {
  const { analizzaAerei, nomeAereo, testoDistanzaAereo, URL_AEREI_LIVE, nelBbox, bboxPer } = await import("../../web/src/live.mjs");
  assert.match(URL_AEREI_LIVE, /^https:\/\/subiaco-isometrica-mcp\.nicolaverlini\.workers\.dev\/api\/aerei$/);
  const dato = { fonte: "adsb.lol (ODbL)", aggiornato: "2026-12-23T22:00:00Z", conteggio: 5, aerei: [
    { icao: "4d220b", callsign: "RYR36KC", lat: 41.849, lon: 12.727, quotaM: 11278, velocitaKmh: 844, rotta: 137, tipo: "B738", distanzaKm: 31.7 },
    { icao: "AA0001", callsign: null, lat: 41.9225, lon: 13.1, quotaM: 3000, velocitaKmh: 400, rotta: 370, tipo: null },
    { icao: "bb0002", callsign: "  ", lat: "x", lon: 13.1 },
    { icao: "cc0003", callsign: "ITY1", lat: 41.9455, lon: 13.168, quotaM: null, velocitaKmh: null, rotta: null, tipo: "a320" },
    { icao: "aa0001", callsign: "DUP", lat: 41.92, lon: 13.1 },
  ] };
  const r = analizzaAerei(dato, "subiaco");
  assert.equal(r.tutti.length, 3);
  assert.equal(r.fonte, "adsb.lol (ODbL)");
  const ids = r.tutti.map((a) => a.id);
  assert.deepEqual([...ids].sort(), ["4d220b", "aa0001", "cc0003"]);
  assert.deepEqual(r.tutti.map((a) => a.distanzaKm), [...r.tutti.map((a) => a.distanzaKm)].sort((a, b) => a - b));
  const centro = r.tutti.find((a) => a.id === "aa0001");
  assert.equal(centro.nome, "AA0001", "senza nominativo si usa il codice ICAO");
  assert.equal(centro.inMappa, nelBbox(41.9225, 13.1, bboxPer("subiaco")));
  assert.equal(centro.inMappa, true);
  assert.ok(Math.abs(centro.rotta - 10) < 1e-9);
  const liv = r.tutti.find((a) => a.id === "cc0003");
  assert.equal(liv.tipo, "A320");
  assert.equal(liv.quotaM, null);
  assert.equal(liv.inMappa, false, "Monte Livata non è nella mappa di Subiaco");
  const rl = analizzaAerei(dato, "monte-livata");
  assert.equal(rl.tutti.find((a) => a.id === "cc0003").inMappa, true);
  assert.deepEqual(rl.inMappa.map((a) => a.id), ["cc0003"]);
  const lontano = r.tutti.find((a) => a.id === "4d220b");
  assert.ok(lontano.distanzaKm > 28 && lontano.distanzaKm < 34);
  assert.ok(["O", "SO"].includes(lontano.cardinale), lontano.cardinale);
  assert.equal(nomeAereo({ callsign: " RYR1 ", icao: "abcdef" }), "RYR1");
  assert.equal(nomeAereo({ callsign: null, icao: "abcdef" }), "ABCDEF");
  assert.equal(testoDistanzaAereo(lontano, "it", (c, l) => (l === "en" && c === "O" ? "W" : c)), lontano.distanzaKm.toFixed(1).replace(".", ",") + " km " + lontano.cardinale);
  assert.match(testoDistanzaAereo({ distanzaKm: 12.44, cardinale: "O" }, "en", () => "W"), /^12\.4 km W$/);
  assert.equal(analizzaAerei(null), null);
  assert.equal(analizzaAerei({ errore: "x", aerei: "no" }), null);
  assert.deepEqual(analizzaAerei({ aerei: [] }).tutti, []);
});

test("risolviBersaglioLive: aereo in mappa, fuori mappa e scomparso", async () => {
  const { risolviBersaglioLive } = await import("../../web/src/live.mjs");
  const stato = { aerei: { tutti: [
    { id: "aa0001", nome: "AA0001", inMappa: true, lat: 41.9225, lon: 13.1 },
    { id: "4d220b", nome: "RYR36KC", inMappa: false, distanzaKm: 31.7, cardinale: "O" },
  ] } };
  const dentro = risolviBersaglioLive({ tipo: "aereo", id: "aa0001" }, stato);
  assert.deepEqual([dentro.esito, dentro.lat, dentro.lon, dentro.nome], ["mappa", 41.9225, 13.1, "AA0001"]);
  const fuori = risolviBersaglioLive({ tipo: "aereo", id: "4d220b" }, stato);
  assert.deepEqual([fuori.esito, fuori.distanzaKm, fuori.cardinale, fuori.nome], ["fuori", 31.7, "O", "RYR36KC"]);
  assert.equal(risolviBersaglioLive({ tipo: "aereo", id: "zz" }, stato).esito, "assente");
  assert.equal(risolviBersaglioLive({ tipo: "aereo", id: "aa0001" }, {}).esito, "assente");
});

test("aerei: testi IT/EN, sagoma SVG ruotata e sezione nel pannello Dal vivo", async () => {
  const { t } = await import("../../web/src/lingua.mjs");
  for (const k of ["liveAereiTitolo", "liveAereiErrore", "liveAereiCaricamento", "liveAereiNessuno", "liveAereoNome", "liveAereoQuotaIgnota", "liveFuoriAereoPre", "liveFuoriAereoMid", "liveAereoSparito"]) {
    assert.ok(t(k, "it") && t(k, "en") && t(k, "it") !== t(k, "en"), k);
  }
  assert.equal(t("liveAereiTitolo", "it"), "Aerei in volo");
  assert.equal(t("liveAereiTitolo", "en"), "Live aircraft");
  assert.doesNotMatch(t("liveAereiNessuno", "en") + t("liveAereiErrore", "en"), /\b(aerei|volo|non)\b/);
  const { svgAereo } = await import("../../web/src/live-illustrazioni.mjs");
  const svg = svgAereo(135, 30);
  assert.match(svg, /^<svg/);
  assert.match(svg, /rotate\(135\.0 32 32\)/);
  assert.match(svg, /width="30\.0"/);
  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  assert.match(html, /id="live-aerei"/);
  const ui = readFileSync(path.join(ROOT, "web/src/live-ui.mjs"), "utf8");
  assert.match(ui, /URL_AEREI_LIVE/);
  assert.doesNotMatch(ui, /console\.(error|warn)/);
});
