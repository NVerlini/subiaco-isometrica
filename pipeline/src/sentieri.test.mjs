/**
 * Test Sentieri e montagna: metriche DEM, tempo CAI/DAV, GPX 1.1 e profilo SVG.
 * Copyright (c) 2026 NVerlini
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { distanzaM, dislivelli, tempoCai, formatTempo, metricheTraccia, ricampionaProfilo, creaGpx, nomeFileGpx, svgProfilo, semplificaTraccia, concatenaVie } from "../../web/src/sentieri-profilo.mjs";
import { t } from "../../web/src/lingua.mjs";

test("distanza haversine: 0,01° di latitudine ≈ 1,11 km", () => {
  assert.ok(Math.abs(distanzaM([41.9, 13.1], [41.91, 13.1]) - 1112) < 3);
});

test("isteresi: il rumore del DEM sotto soglia non gonfia D+ e D-", () => {
  assert.deepEqual(dislivelli([500, 502, 499, 501, 500, 503, 498], 4), { pos: 0, neg: 0 });
  assert.deepEqual(dislivelli([500, 510, 508, 530, 520], 4), { pos: 30, neg: 10 });
  assert.deepEqual(dislivelli([], 4), { pos: 0, neg: 0 });
});

test("tempo CAI/DAV: maggiore + metà del minore, arrotondato a 5 min", () => {
  assert.equal(tempoCai(8, 0, 0), 120); // 8 km in piano a 4 km/h
  assert.equal(tempoCai(4, 600, 0), 150); // 2 h salita + metà di 1 h
  assert.equal(tempoCai(0.1, 0, 0), 5);
  assert.equal(formatTempo(105), "1 h 45 min");
  assert.equal(formatTempo(120), "2 h");
  assert.equal(formatTempo(40), "40 min");
});

test("metriche di un tracciato con salita e rumore", () => {
  const tr = []; for (let i = 0; i <= 100; i++) tr.push([41.9 + i * 0.0002, 13.1, 400 + i * 3 + (i % 2 ? 1 : -1)]);
  const m = metricheTraccia([tr], { soglia: 4, puntiProfilo: 24 });
  assert.equal(m.lunghezzaKm, 2.2);
  assert.ok(m.dislivelloPosM >= 290 && m.dislivelloPosM <= 302, "D+ " + m.dislivelloPosM);
  assert.ok(m.dislivelloNegM <= 4);
  assert.equal(m.quotaMinM, 399);
  assert.equal(m.profilo.length, 24);
  assert.equal(m.profilo[0][0], 0);
  assert.ok(m.tempoMin > 0);
});

test("profilo ricampionato: percorso di un solo punto resta valido", () => {
  assert.deepEqual(ricampionaProfilo([[0, 812]], 30), [[0, 812]]);
  assert.deepEqual(ricampionaProfilo([], 30), []);
});

test("GPX 1.1: struttura valida, nome escapato, trkpt con ele", () => {
  const gpx = creaGpx({ nome: "Sentiero <A & B> \"Livata\"", link: "https://www.openstreetmap.org/relation/1", tratti: [[[41.9, 13.1, 512.4], [41.901, 13.101, 520]], [[41.95, 13.15, null], [41.951, 13.151, 1400]]] });
  assert.match(gpx, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(gpx, /<gpx version="1.1" creator="Subiaco Isometrica" xmlns="http:\/\/www.topografix.com\/GPX\/1\/1"/);
  assert.match(gpx, /<metadata>[\s\S]*<\/metadata>/);
  assert.ok(gpx.includes("<name>Sentiero &lt;A &amp; B&gt; &quot;Livata&quot;</name>"));
  assert.equal((gpx.match(/<trkseg>/g) || []).length, 2);
  assert.ok(gpx.includes('<trkpt lat="41.900000" lon="13.100000"><ele>512</ele></trkpt>'));
  assert.ok(gpx.includes('<trkpt lat="41.950000" lon="13.150000"></trkpt>'));
  assert.ok(gpx.trim().endsWith("</gpx>"));
  assert.equal((gpx.match(/<trk>/g) || []).length, (gpx.match(/<\/trk>/g) || []).length);
});

test("nome file GPX sicuro", () => {
  assert.equal(nomeFileGpx("monte-livata", "673E · Campo dell'Osso-Fonte delle Vaglie"), "monte-livata-sentiero-673e-campo-dell-osso-fonte-delle-vaglie.gpx");
  assert.equal(nomeFileGpx("subiaco", "Sentiero 674A"), "subiaco-sentiero-674a.gpx");
  assert.equal(nomeFileGpx("subiaco", "///"), "subiaco-sentiero.gpx");
});

test("profilo SVG: valido, con quote e distanza, anche piatto o vuoto", () => {
  const svg = svgProfilo([[0, 500], [1.2, 640], [2.5, 580]], { lang: "it" });
  assert.match(svg, /^<svg class="profilo-svg" viewBox="0 0 300 120" role="img"/);
  assert.ok(svg.includes(">640 m<") && svg.includes(">500 m<") && svg.includes("2,5 km"));
  assert.ok(svg.endsWith("</svg>"));
  assert.ok(svgProfilo([[0, 1340], [0.4, 1341]], { lang: "en" }).includes("Elevation profile"));
  assert.ok(!svgProfilo([[0, 1340], [0.4, 1341]]).includes("NaN"));
  assert.ok(!svgProfilo([[0, 900]]).includes("NaN"));
  assert.equal(svgProfilo([]), "");
});

test("vie concatenate e anelli semplificati senza collassare", () => {
  const t1 = concatenaVie([[[0, 0], [0, 1]], [[0, 2], [0, 1]], [[5, 5], [5, 6]]]);
  assert.equal(t1.length, 2); assert.deepEqual(t1[0], [[0, 0], [0, 1], [0, 2]]);
  const anello = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * 2 * Math.PI; anello.push([41.9 + 0.005 * Math.sin(a), 13.1 + 0.005 * Math.cos(a), 0]); }
  assert.ok(semplificaTraccia(anello, 6).length > 10);
});

test("dati sentieri: Subiaco e Monte Livata con metriche DEM reali e file leggero", () => {
  const d = JSON.parse(readFileSync(new URL("../../web/public/dati/sentieri-dem.json", import.meta.url), "utf8"));
  const v = [...Object.values(d.sentieri.subiaco), ...Object.values(d.sentieri["monte-livata"])];
  assert.equal(v.filter((s) => s.regione === "subiaco").length, 17);
  assert.equal(v.filter((s) => s.regione === "monte-livata").length, 19);
  for (const s of v) {
    assert.ok(s.lunghezzaKm > 0 && s.quotaMinM > 150 && s.quotaMaxM < 2300 && s.quotaMinM <= s.quotaMaxM, s.nome);
    assert.ok(s.profilo.length >= 24 && s.profilo.length <= 40);
    assert.ok(s.traccia.flat().length >= 2);
  }
  const leggero = JSON.stringify(v.map(({ traccia, ...r }) => r)).length;
  assert.ok(leggero < 40 * 1024, "metriche+profili " + leggero);
  assert.ok(!new RegExp(["super", "pios"].join(""), "i").test(JSON.stringify(d)));
});

test("etichette sentieri bilingui", () => {
  for (const k of ["sentLunghezza", "sentDislivello", "sentQuota", "sentTempo", "sentScaricaGpx", "sentScaricaGpxAria", "sentProfilo", "sentNotaTempo"]) {
    assert.ok(t(k, "it") && t(k, "en") && t(k, "it") !== k && t(k, "en") !== k, k);
  }
  assert.equal(t("sentScaricaGpx", "en"), "Download GPX");
  assert.equal(t("sentScaricaGpx", "it"), "Scarica GPX");
});
