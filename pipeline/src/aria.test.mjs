import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";
import {
  METEO, FASCE_EAQI, FASCE_UV, FONTE_ARIA, classificaEaqi, classificaUv, urlAria, leggiAria, formattaMicrogrammi, riepilogoAria,
} from "../../web/src/vista.mjs";

test("qualità dell'aria: URL Open-Meteo Air Quality con UV e pollini sui punti di Subiaco e Monte Livata, senza chiave", () => {
  const url = urlAria();
  assert.match(url, /^https:\/\/air-quality-api\.open-meteo\.com\/v1\/air-quality\?/);
  const u = new URL(url);
  assert.equal(u.searchParams.get("latitude"), METEO.map((p) => p.lat).join(","));
  assert.equal(u.searchParams.get("longitude"), METEO.map((p) => p.lon).join(","));
  assert.equal(u.searchParams.get("latitude"), "41.92609,41.93978");
  const cur = u.searchParams.get("current").split(",");
  for (const k of ["european_aqi", "pm10", "pm2_5", "nitrogen_dioxide", "ozone", "uv_index", "alder_pollen", "birch_pollen", "grass_pollen", "mugwort_pollen", "olive_pollen", "ragweed_pollen"]) {
    assert.ok(cur.includes(k), k);
  }
  assert.equal(u.searchParams.get("hourly"), "uv_index");
  assert.equal(u.searchParams.get("timezone"), "Europe/Rome");
  assert.equal(/key=|token|apikey/i.test(url), false);
});

test("qualità dell'aria: fasce EAQI dell'Agenzia europea dell'ambiente", () => {
  assert.deepEqual(FASCE_EAQI.map((f) => f.etichetta), ["Ottima", "Buona", "Discreta", "Mediocre", "Scarsa", "Pessima"]);
  const casi = [
    [0, "Ottima"], [20, "Ottima"], [20.5, "Buona"], [24, "Buona"], [40, "Buona"], [40.1, "Discreta"],
    [60, "Discreta"], [61, "Mediocre"], [80, "Mediocre"], [95, "Scarsa"], [100, "Scarsa"], [100.1, "Pessima"], [180, "Pessima"],
  ];
  for (const [v, atteso] of casi) assert.equal(classificaEaqi(v)?.etichetta, atteso, String(v));
  for (const v of [null, undefined, "24", NaN, -1, Infinity]) assert.equal(classificaEaqi(v), null, String(v));
});

test("indice UV: scala ufficiale OMS / italiana", () => {
  assert.deepEqual(FASCE_UV.map((f) => f.etichetta), ["Basso", "Moderato", "Alto", "Molto alto", "Estremo"]);
  const casi = [[0, "Basso"], [2.9, "Basso"], [3, "Moderato"], [5.9, "Moderato"], [6, "Alto"], [7.9, "Alto"], [8, "Molto alto"], [10.9, "Molto alto"], [11, "Estremo"], [13, "Estremo"]];
  for (const [v, atteso] of casi) assert.equal(classificaUv(v)?.etichetta, atteso, String(v));
  for (const v of [null, undefined, "3", NaN, -0.5]) assert.equal(classificaUv(v), null, String(v));
});

test("qualità dell'aria: lettura della risposta con UV e pollini e nessun valore inventato", () => {
  const risposta = [
    {
      current: { time: "2026-12-18T18:00", european_aqi: 24, pm10: 11.1, pm2_5: 5.9, nitrogen_dioxide: 4, ozone: 68, uv_index: 0, grass_pollen: 0, olive_pollen: 0 },
      hourly: { uv_index: [0, 0.5, 1.7, 0.2] },
    },
    {
      current: { time: "2026-12-18T18:00", european_aqi: 26, pm10: 9, pm2_5: 5, nitrogen_dioxide: 3.2, ozone: 71, uv_index: 3.4, grass_pollen: 18, olive_pollen: 6 },
      hourly: { uv_index: [0, 4.2, 5.1] },
    },
  ];
  const letti = leggiAria(risposta);
  assert.deepEqual(letti.subiaco, {
    id: "subiaco", nome: "Subiaco", eaqi: 24, pm25: 5.9, pm10: 11.1, no2: 4, o3: 68,
    uv: 0, uvMax: 1.7, pollini: { grass_pollen: 0, olive_pollen: 0 }, ora: "2026-12-18T18:00",
  });
  assert.equal(letti["monte-livata"].eaqi, 26);
  assert.equal(letti["monte-livata"].uv, 3.4);
  assert.equal(letti["monte-livata"].uvMax, 5.1);

  const singolo = leggiAria({ current: { european_aqi: 12, pm2_5: null, pm10: "x" } });
  assert.equal(singolo.subiaco.eaqi, 12);
  assert.equal(singolo.subiaco.pm25, null);
  assert.equal(singolo.subiaco.uv, null);
  assert.equal(singolo.subiaco.pollini, null);
  assert.equal(singolo["monte-livata"], null);

  const vuoto = leggiAria([{ current: { european_aqi: null, pm10: null, pm2_5: null, nitrogen_dioxide: null, ozone: null } }, {}]);
  assert.equal(vuoto.subiaco, null);
  assert.equal(vuoto["monte-livata"], null);
  assert.deepEqual(leggiAria(null), { subiaco: null, "monte-livata": null });
});

test("qualità dell'aria: riepilogo compatto con UV e pollini (inverno vs primavera)", () => {
  assert.equal(formattaMicrogrammi(5.9), "5,9");
  assert.equal(formattaMicrogrammi(4), "4");
  assert.equal(formattaMicrogrammi(11.14), "11,1");
  assert.equal(formattaMicrogrammi(null), "–");
  const r = riepilogoAria({
    id: "subiaco", nome: "Subiaco", eaqi: 24, pm25: 5.9, pm10: 11.1, no2: 4, o3: 68,
    uv: 0, uvMax: 1.7, pollini: { alder_pollen: 0, grass_pollen: 0 },
  });
  assert.equal(r.titolo, "Qualità dell'aria");
  assert.equal(r.etichetta, "Buona");
  assert.equal(r.classe, "buona");
  assert.equal(r.eaqi, 24);
  assert.deepEqual(r.valori, [["PM2.5", "5,9"], ["PM10", "11,1"], ["NO₂", "4"], ["O₃", "68"]]);
  assert.equal(r.uv.testo, "0 · Basso (max 1,7)");
  assert.equal(r.pollini.testo, "assenti");
  assert.equal(r.unita, "µg/m³");
  assert.equal(r.fonte, "Open-Meteo · CAMS");
  assert.equal(FONTE_ARIA, "Open-Meteo · CAMS");
  assert.match(r.descrizione, /Qualità dell'aria a Subiaco: buona, indice europeo 24/);

  const primavera = riepilogoAria({
    id: "subiaco", nome: "Subiaco", eaqi: 30, pm25: 6, pm10: 12, no2: 5, o3: 70,
    uv: 5.2, uvMax: 6.4, pollini: { grass_pollen: 18.4, olive_pollen: 6, birch_pollen: 0 },
  });
  assert.equal(primavera.uv.etichetta, "Moderato");
  assert.equal(primavera.uv.testo, "5,2 · Moderato (max 6,4)");
  assert.equal(primavera.pollini.testo, "Graminacee 18,4 · Olivo 6 grani/m³");

  const senzaIndice = riepilogoAria({ nome: "Subiaco", eaqi: null, pm25: 7, pm10: null, no2: null, o3: null });
  assert.equal(senzaIndice.classe, null);
  assert.deepEqual(senzaIndice.valori, [["PM2.5", "7"]]);
  assert.equal(senzaIndice.uv, null);
  assert.equal(senzaIndice.pollini, null);
  assert.equal(riepilogoAria(null), null);
  assert.equal(riepilogoAria({ nome: "Subiaco", eaqi: null, pm25: null, pm10: null, no2: null, o3: null }), null);
});

test("qualità dell'aria: il viewer la carica e la mostra per la regione attiva", () => {
  const client = readFileSync(path.join(ROOT, "web/src/client.mjs"), "utf8");
  assert.match(client, /caricaAria\(\)/);
  assert.match(client, /fetch\(urlAria\(METEO\)\)/);
  const css = readFileSync(path.join(ROOT, "web/public/stile.css"), "utf8");
  for (const c of ["ottima", "buona", "discreta", "mediocre", "scarsa", "pessima"]) assert.ok(css.includes(".aria-" + c + " "), c);
});
