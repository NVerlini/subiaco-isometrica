/**
 * Alba e tramonto giornalieri (Europe/Rome) per Subiaco e Monte Livata,
 * calcolo astronomico di riserva, lettura Open-Meteo e luce automatica.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import path from "node:path";
import { ROOT } from "./config.mjs";
import { albaTramonto, giornoRoma, oraDaMinuti, oraRoma, oraEsattaRoma, orariSole } from "../../web/src/sole.mjs";
import { luceEffettiva } from "../../web/src/contenuti.mjs";
import { leggiMeteo, leggiMeteoLivata, urlMeteo, urlMeteoLivata } from "../../web/src/vista.mjs";
import { t } from "../../web/src/lingua.mjs";

const minuti = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const vicino = (ottenuto, atteso, tolleranza = 2) => assert.ok(Math.abs(Math.round(ottenuto) - minuti(atteso)) <= tolleranza, `${oraDaMinuti(ottenuto)} invece di ${atteso}`);

test("il calcolo astronomico dà alba e tramonto di Subiaco ai solstizi", () => {
  // Riferimento Open-Meteo per Subiaco (41.9261, 13.0948), Europe/Rome.
  const inverno = albaTramonto(Date.parse("2026-12-24T11:00:00Z"), 41.9261, 13.0948);
  vicino(inverno.alba, "07:33");
  vicino(inverno.tramonto, "16:41");
  const solstizio = albaTramonto(Date.parse("2026-12-21T11:00:00Z"), 41.9261, 13.0948);
  vicino(solstizio.alba, "07:32");
  vicino(solstizio.tramonto, "16:39");
  const estate = albaTramonto(Date.parse("2026-06-21T10:00:00Z"), 41.9261, 13.0948);
  vicino(estate.alba, "05:32");
  vicino(estate.tramonto, "20:46");
});

test("il calcolo astronomico vale anche per Roma e per Monte Livata", () => {
  const roma = albaTramonto(Date.parse("2026-12-24T11:00:00Z"), 41.8919, 12.5113);
  vicino(roma.alba, "07:36");
  vicino(roma.tramonto, "16:43");
  const livata = orariSole(Date.parse("2026-06-21T10:00:00Z"), "monte-livata");
  assert.equal(livata.alba, "05:32");
  assert.equal(livata.tramonto, "20:46");
});

test("il giorno e l'ora seguono il fuso Europe/Rome, anche con ora legale", () => {
  assert.equal(giornoRoma(Date.parse("2026-12-24T23:30:00Z")), "2026-12-25");
  assert.equal(oraRoma(Date.parse("2026-12-24T23:30:00Z")), "00:30");
  assert.equal(oraRoma(Date.parse("2026-06-21T10:00:00Z")), "12:00");
  assert.equal(oraEsattaRoma(Date.parse("2026-12-24T23:30:45Z")), "00:30:45");
  assert.equal(oraEsattaRoma(Date.parse("2026-06-21T10:05:09Z")), "12:05:09");
  // Passaggi all'ora legale e solare: gli orari restano quelli locali.
  const marzo = orariSole(Date.parse("2026-03-29T10:00:00Z"));
  assert.equal(marzo.alba, "06:56");
  const ottobre = orariSole(Date.parse("2026-10-25T11:00:00Z"));
  assert.equal(ottobre.tramonto, "17:11");
  // Dopo mezzanotte vale il giorno nuovo.
  assert.equal(orariSole(Date.parse("2026-12-24T23:30:00Z")).giorno, "2026-12-25");
});

test("Open-Meteo fornisce alba e tramonto per Subiaco e Monte Livata", () => {
  for (const url of [urlMeteo(), urlMeteoLivata()]) {
    assert.match(url, /daily=sunrise,sunset/);
    assert.match(url, /timezone=Europe%2FRome/);
    assert.match(url, /forecast_days=1/);
  }
  const subiaco = leggiMeteo([{ current: { temperature_2m: 5, weather_code: 1 }, daily: { sunrise: ["2026-12-24T07:33"], sunset: ["2026-12-24T16:41"] }, utc_offset_seconds: 3600 }]);
  assert.equal(subiaco[0].alba, "2026-12-24T07:33");
  assert.equal(subiaco[0].tramonto, "2026-12-24T16:41");
  const livata = leggiMeteoLivata([{ current: { temperature_2m: 1 }, daily: { sunrise: ["2026-12-24T07:33"], sunset: ["2026-12-24T16:41"] } }]);
  assert.equal(livata[0].alba, "2026-12-24T07:33");
  assert.equal(livata[0].tramonto, "2026-12-24T16:41");
});

test("gli orari live valgono solo se sono del giorno di oggi, altrimenti vale il calcolo", () => {
  const oggi = Date.parse("2026-12-24T11:00:00Z");
  const live = orariSole(oggi, "subiaco", { alba: "2026-12-24T07:34", tramonto: "2026-12-24T16:42" });
  assert.deepEqual([live.alba, live.tramonto, live.fonte], ["07:34", "16:42", "open-meteo"]);
  const ieri = orariSole(oggi, "subiaco", { alba: "2026-12-23T07:33", tramonto: "2026-12-23T16:41" });
  assert.equal(ieri.fonte, "calcolo");
  assert.equal(ieri.alba, "07:33");
  const vuoto = orariSole(oggi, "monte-livata", { alba: null, tramonto: null });
  assert.equal(vuoto.fonte, "calcolo");
  assert.match(vuoto.tramonto, /^\d\d:\d\d$/);
});

test("le etichette di alba e tramonto sono corrette in italiano e in inglese", () => {
  assert.equal(t("alba", "it"), "Alba");
  assert.equal(t("tramonto", "it"), "Tramonto");
  assert.equal(t("alba", "en"), "Sunrise");
  assert.equal(t("tramonto", "en"), "Sunset");
});

test("la luce automatica passa alla notte prima dell'alba e dal tramonto", () => {
  // 24 dicembre 2026, Subiaco: alba 07:33, tramonto 16:41 (ora di Roma, UTC+1).
  assert.equal(luceEffettiva(Date.parse("2026-12-24T06:32:00Z")), "notte");
  assert.equal(luceEffettiva(Date.parse("2026-12-24T06:34:00Z")), "pomeriggio");
  assert.equal(luceEffettiva(Date.parse("2026-12-24T11:00:00Z")), "giorno");
  assert.equal(luceEffettiva(Date.parse("2026-12-24T15:40:00Z")), "pomeriggio");
  assert.equal(luceEffettiva(Date.parse("2026-12-24T15:41:00Z")), "notte");
  // Con gli orari live di Open-Meteo.
  assert.equal(luceEffettiva(Date.parse("2026-12-24T15:41:00Z"), undefined, undefined, { alba: "07:33", tramonto: "16:45" }), "pomeriggio");
});

test("la barra manuale della luce e il vecchio riquadro degli orari non ci sono più", () => {
  for (const f of ["web/public/index.html", "web/public/stile.css", "web/src/client.mjs", "web/src/lingua.mjs"]) {
    const testo = readFileSync(path.join(ROOT, f), "utf8");
    assert.doesNotMatch(testo, /selettore-luce|id="fase"|#fase/, f);
  }
  const client = readFileSync(path.join(ROOT, "web/src/client.mjs"), "utf8");
  assert.match(client, /riga-sole/);
});
