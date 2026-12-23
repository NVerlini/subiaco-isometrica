/**
 * Test GPS «La mia posizione», bussola IT/EN, scala UV OMS e riepilogo pollini.
 * Copyright (c) 2026 NVerlini
 */
import test from "node:test";
import assert from "node:assert/strict";
import { cardinaleLingua, valutaPosizioneGps, testoFuoriMappa, scalaUv, testoUv, riepilogoPollini } from "../../web/src/gps.mjs";
import { urlAria, leggiAria } from "../../web/src/vista.mjs";

test("bussola localizzata: O/SO/NO diventano W/SW/NW in inglese", () => {
  assert.equal(cardinaleLingua("O", "en"), "W");
  assert.equal(cardinaleLingua("SO", "en"), "SW");
  assert.equal(cardinaleLingua("NO", "en"), "NW");
  assert.equal(cardinaleLingua("NE", "en"), "NE");
  assert.equal(cardinaleLingua("SO", "it"), "SO");
  assert.equal(cardinaleLingua("", "en"), "");
});

test("GPS dentro Subiaco resta nel mondo attivo", () => {
  assert.deepEqual(valutaPosizioneGps(41.9265, 13.0955, "subiaco"), { esito: "mappa", regione: "subiaco", cambia: false });
});

test("GPS a Monte Livata dal mondo Subiaco cambia mondo", () => {
  assert.deepEqual(valutaPosizioneGps(41.945, 13.17, "subiaco"), { esito: "mappa", regione: "monte-livata", cambia: true });
  assert.deepEqual(valutaPosizioneGps(41.9265, 13.0955, "monte-livata"), { esito: "mappa", regione: "subiaco", cambia: true });
});

test("GPS a Roma: fuori mappa, circa 50 km a ovest", () => {
  const v = valutaPosizioneGps(41.9028, 12.4964, "subiaco");
  assert.equal(v.esito, "fuori");
  assert.equal(v.cardinale, "O");
  assert.ok(v.distanzaKm > 45 && v.distanzaKm < 55);
  assert.match(testoFuoriMappa(v.distanzaKm, v.cardinale, "it"), /^Sei a \d+ km a O di Subiaco \(fuori mappa\)$/);
  assert.match(testoFuoriMappa(v.distanzaKm, v.cardinale, "en"), /^You are \d+ km W of Subiaco \(outside map area\)$/);
  assert.equal(valutaPosizioneGps(NaN, 1).esito, "invalido");
});

test("scala UV OMS in IT e EN", () => {
  const casi = [[0, "Basso", "Low"], [2.4, "Basso", "Low"], [3, "Moderato", "Moderate"], [5, "Moderato", "Moderate"], [6, "Alto", "High"], [7.4, "Alto", "High"], [8, "Molto alto", "Very high"], [10, "Molto alto", "Very high"], [11, "Estremo", "Extreme"]];
  for (const [v, it, en] of casi) {
    assert.equal(scalaUv(v, "it").etichetta, it);
    assert.equal(scalaUv(v, "en").etichetta, en);
  }
  assert.equal(scalaUv(null), null);
  assert.equal(testoUv(0.4, 1.8, "it").testo, "0,4 · Basso (max 1,8)");
  assert.equal(testoUv(6.2, 6.2, "en").testo, "6.2 · High");
});

test("pollini: inverno zero/null e primavera attiva, IT ed EN", () => {
  const inverno = { alder_pollen: 0, birch_pollen: null, grass_pollen: 0 };
  assert.equal(riepilogoPollini(inverno, "it").testo, "bassi / fuori stagione");
  assert.equal(riepilogoPollini(null, "en").testo, "low / off-season");
  const primavera = { grass_pollen: 64, olive_pollen: 22, birch_pollen: 4, alder_pollen: 0, ragweed_pollen: 2 };
  assert.equal(riepilogoPollini(primavera, "it").testo, "Graminacee 64 (alto) · Olivo 22 (moderato) · Betulla 4 (basso) grani/m³");
  assert.equal(riepilogoPollini(primavera, "en").testo, "Grass 64 (high) · Olive 22 (moderate) · Birch 4 (low) grains/m³");
});

test("aria: richiesta con uv_index_max giornaliero e lettura del massimo", () => {
  assert.equal(new URL(urlAria()).searchParams.get("daily"), "uv_index_max");
  const out = leggiAria([{ current: { uv_index: 1 }, hourly: { uv_index: [0, 2] }, daily: { uv_index_max: [2.6] } }], [{ id: "a", nome: "A", lat: 0, lon: 0 }]);
  assert.equal(out.a.uvMax, 2.6);
});
