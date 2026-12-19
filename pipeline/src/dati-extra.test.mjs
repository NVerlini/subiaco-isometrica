import test from "node:test";
import assert from "node:assert/strict";
import {
  urlTerremotiIngv, formattaDataOraRoma, leggiTerremotiIngv, formattaTerremotoIngv,
  estraiCarburantiMimit, formattaPrezzoEuro,
  calcolaClimaMensile, bloccoClima,
  classificaFwi, estraiFwiEffis,
} from "./dati-extra.mjs";

test("INGV terremoti recenti: URL, conversione Europe/Rome e parsing GeoJSON", () => {
  const url = urlTerremotiIngv(new Date("2026-12-19T00:00:00Z"));
  const u = new URL(url);
  assert.equal(u.hostname, "webservices.ingv.it");
  assert.equal(u.searchParams.get("maxradiuskm"), "25");
  assert.equal(u.searchParams.get("starttime"), "2025-12-19T00:00:00");
  assert.equal(u.searchParams.get("format"), "geojson");

  // 28 ottobre 2026 è ora solare (CET = UTC+1)
  assert.equal(formattaDataOraRoma("2026-10-28T17:52:45.460000"), "28/10/2026 18:52");
  // 15 luglio 2026 è ora legale (CEST = UTC+2)
  assert.equal(formattaDataOraRoma("2026-07-15T10:05:00"), "15/07/2026 12:05");
  assert.equal(formattaDataOraRoma("invalido"), null);

  const lista = leggiTerremotiIngv({
    features: [
      {
        properties: { eventId: 47801482, time: "2026-10-28T17:52:45.460000", mag: 2.34, magType: "ML", place: "5 km E Anagni (FR)" },
        geometry: { type: "Point", coordinates: [13.2197, 41.7465, 9.74] },
      },
      { properties: { mag: null, time: "2026-10-28T17:52:45" } },
    ],
  });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].id, "47801482");
  assert.equal(lista[0].magnitudo, 2.3);
  assert.equal(lista[0].profonditaKm, 9.7);
  assert.equal(lista[0].url, "https://terremoti.ingv.it/event/47801482");
  assert.equal(formattaTerremotoIngv(lista[0]), "28/10/2026 18:52 · ML 2,3 · prof. 9,7 km · 5 km E Anagni (FR)");
  assert.deepEqual(leggiTerremotiIngv(null), []);
});

test("MIMIT carburanti: estrazione impianti di Subiaco e ordinamento prezzi", () => {
  const anag = [
    "Estrazione del 2026-12-17",
    "idImpianto|Gestore|Bandiera|Tipo Impianto|Nome Impianto|Indirizzo|Comune|Provincia|Latitudine|Longitudine",
    "34085|ELIRUB SNC|Agip Eni|Stradale|eni|corso cesare battisti sn 00028|SUBIACO|RM|41.925|13.084",
    "99999|ALTRO|IP|Stradale|ip|via roma 1|TIVOLI|RM|41.96|12.79",
  ].join("\n");
  const prez = [
    "Estrazione del 2026-12-17",
    "idImpianto|descCarburante|prezzo|isSelf|dtComu",
    "34085|Gasolio|2.365|0|17/12/2026 07:05:19",
    "34085|Benzina|2.105|0|16/12/2026 15:07:02",
    "34085|Benzina|1.885|1|16/12/2026 12:34:51",
    "99999|Benzina|1.799|1|17/12/2026 08:00:00",
  ].join("\n");
  const res = estraiCarburantiMimit(anag, prez, "SUBIACO");
  assert.equal(res.estrazione, "2026-12-17");
  assert.equal(res.impianti.length, 1);
  assert.equal(res.impianti[0].bandiera, "Agip Eni");
  assert.equal(res.impianti[0].indirizzo, "Corso Cesare Battisti");
  assert.equal(res.impianti[0].aggiornato, "17/12/2026 07:05:19");
  assert.deepEqual(res.impianti[0].prezzi.map((p) => [p.carburante, p.self, p.prezzo]), [
    ["Benzina", true, 1.885],
    ["Benzina", false, 2.105],
    ["Gasolio", false, 2.365],
  ]);
  assert.equal(formattaPrezzoEuro(1.885), "1,885 €");
  assert.equal(formattaPrezzoEuro(-1), null);
  assert.equal(estraiCarburantiMimit(anag, prez, "COMUNE_INESISTENTE"), null);
});

test("Open-Meteo ERA5: calcolo medie mensili su 12 mesi", () => {
  const time = [];
  const tmin = [];
  const tmax = [];
  const prec = [];
  for (const anno of [2024, 2025]) {
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, "0");
      time.push(`${anno}-${mm}-01`, `${anno}-${mm}-15`);
      tmin.push(m, m + 2);
      tmax.push(m + 8, m + 10);
      prec.push(10, 20);
    }
  }
  const clima = calcolaClimaMensile({ daily: { time, temperature_2m_min: tmin, temperature_2m_max: tmax, precipitation_sum: prec } }, { luogo: "Subiaco", periodo: "2024–2025" });
  assert.equal(clima.mesi.length, 12);
  assert.deepEqual(clima.mesi[0], { mese: "Gen", tmin: 2, tmax: 10, pioggia: 30 });
  assert.deepEqual(clima.mesi[6], { mese: "Lug", tmin: 8, tmax: 16, pioggia: 30 });
  const blk = bloccoClima(clima);
  assert.equal(blk.clima.length, 12);
  assert.match(blk.fonte.t, /Open-Meteo/);
  assert.equal(calcolaClimaMensile({ daily: { time: ["2025-01-01"], temperature_2m_min: [1], temperature_2m_max: [5], precipitation_sum: [0] } }), null);
});

test("Copernicus EFFIS FWI: classificazione ufficiale e parsing HTML GetFeatureInfo", () => {
  const casi = [
    [0.03, "Molto basso"], [5.19, "Molto basso"], [5.2, "Basso"], [11.1, "Basso"],
    [11.2, "Moderato"], [21.2, "Moderato"], [21.3, "Alto"], [37.9, "Alto"],
    [38.0, "Molto alto"], [49.9, "Molto alto"], [50.0, "Estremo"], [75, "Estremo"],
  ];
  for (const [v, atteso] of casi) assert.equal(classificaFwi(v)?.etichetta, atteso, String(v));
  assert.equal(classificaFwi(-1), null);
  assert.equal(classificaFwi(NaN), null);

  const html = '<H2>Fire Danger</H2><table id="main"><tr><td>Fire Weather Index (FWI)</td><td>0.032785162</td></tr></table>';
  const parsed = estraiFwiEffis(html, "2026-12-19");
  assert.equal(parsed.valore, 0);
  assert.equal(parsed.etichetta, "Molto basso");
  assert.equal(parsed.classe, "molto-basso");
  assert.equal(parsed.data, "2026-12-19");
  assert.equal(estraiFwiEffis("<html><body>nessun dato</body></html>"), null);
});
