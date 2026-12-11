/**
 * FASE 6 del viewer: luoghi, timbri, luce, pinch, limiti, dati statici.
 * Copyright (c) 2026 NVerlini
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { ROOT } from "./config.mjs";
import { creaQuadro, distanzaAnello, nelPoligono } from "./geo.mjs";
import pipeline from "../../config/pipeline.json" with { type: "json" };
import aree from "../../config/areas.json" with { type: "json" };
import {
  CATEGORIE, GIRO, GRADI, LUOGHI, NASCOSTI, IN_ARRIVO, altezzaSole, daAt, distanzaMetri, esitoTimbro,
  filtraLuoghi, grado, ancoraLuogo, NOTA_FUORI_AREA, limitaCentro, luceEffettiva, pinch, quotaDa, svgOggetto, zoomAdatto,
} from "../../web/src/contenuti.mjs";

const leggi = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
const area = leggi("web/public/dati/area.json");
const quote = leggi("web/public/dati/quote.json");
const quadro = creaQuadro(pipeline.regione);
const pixel = (l) => {
  const [e, n] = quadro.piano(l.lon, l.lat);
  return quadro.pixel(e, n, quadro.suOrtometrico(e, n, quotaDa(quote, l.lat, l.lon)));
};

test("ogni luogo del borgo e ogni timbro nascosto cade dentro l'area dipinta", () => {
  assert.ok(LUOGHI.length >= 10 && LUOGHI.length <= 14);
  assert.ok(NASCOSTI.length >= 4 && NASCOSTI.length <= 5);
  for (const l of [...LUOGHI.filter((x) => !x.monastero), ...NASCOSTI]) assert.ok(nelPoligono(pixel(l), area.anello), l.id);
});

test("i due monasteri hanno scheda, timbro sul punto vero e un pin d'appoggio dentro la mappa", () => {
  const mon = LUOGHI.filter((l) => l.monastero);
  assert.deepEqual(mon.map((l) => l.id).sort(), ["sacro-speco", "santa-scolastica"]);
  const rocca = pixel(LUOGHI.find((l) => l.id === "rocca-abbaziale"));
  for (const l of mon) {
    assert.ok(l.tempo.length >= 2 && l.racconto && l.curiosita && l.fonte.includes("wikipedia"), l.id);
    const p = pixel(l);
    const a = ancoraLuogo(p, rocca, area.anello, 420, nelPoligono, distanzaAnello);
    assert.ok(a, l.id + " è al bordo o fuori: serve l'appoggio");
    assert.ok(nelPoligono([a.x, a.y], area.anello) && distanzaAnello([a.x, a.y], area.anello) >= 420, l.id);
    assert.ok(a.t > 0 && a.t < 0.5, l.id);
    // Il timbro resta sulle coordinate vere del monastero.
    assert.equal(esitoTimbro(l, { lat: l.lat, lon: l.lon, accuracy: 8 }).esito, "ok");
  }
  assert.equal(nelPoligono(pixel(mon.find((l) => l.id === "sacro-speco")), area.anello), false);
  assert.match(NOTA_FUORI_AREA, /prossima fase/);
  for (const l of LUOGHI.filter((x) => !x.monastero)) assert.equal(ancoraLuogo(pixel(l), rocca, area.anello, 420, nelPoligono, distanzaAnello), null, l.id);
});

test("i luoghi non ancora dipinti non sono tra quelli visibili", () => {
  const id = new Set(LUOGHI.map((l) => l.id));
  for (const nascosto of IN_ARRIVO) assert.ok(!id.has(nascosto), nascosto);
  assert.deepEqual(IN_ARRIVO, ["seggiovia-monna-dell-orso", "sci-fondo-campo-dell-osso"]);
  const livata = [aree.monteLivata.impiantoAttivo, aree.monteLivata.pistaPrioritaria];
  for (const lm of livata) assert.equal(lm.stato, "in-arrivo");
});

test("le schede hanno testi per il visitatore, senza note tecniche", () => {
  for (const l of LUOGHI) {
    assert.ok(CATEGORIE.includes(l.categoria), l.id);
    assert.ok(l.sottotitolo && l.racconto && l.curiosita && l.fonte && l.oggetto, l.id);
    assert.doesNotMatch(l.racconto + l.curiosita, /pixel|proiezione|origine della|OpenStreetMap il nome/);
    assert.match(svgOggetto(l.oggetto), /^<svg/);
  }
});

test("il giro a piedi ha 6-8 tappe esistenti e vicine", () => {
  assert.ok(GIRO.length >= 6 && GIRO.length <= 8);
  const per = Object.fromEntries(LUOGHI.map((l) => [l.id, l]));
  for (let i = 1; i < GIRO.length; i++) {
    const a = per[GIRO[i - 1]]; const b = per[GIRO[i]];
    assert.ok(a && b);
    assert.ok(distanzaMetri(a.lat, a.lon, b.lat, b.lon) < 700, GIRO[i]);
  }
});

test("ricerca e categorie filtrano l'elenco dei luoghi", () => {
  assert.equal(filtraLuoghi(LUOGHI, "rocca")[0].id, "rocca-abbaziale");
  assert.ok(filtraLuoghi(LUOGHI, "sant'andrea").some((l) => l.id === "sant-andrea"));
  assert.ok(filtraLuoghi(LUOGHI, "", "Chiese").every((l) => l.categoria === "Chiese"));
  assert.equal(filtraLuoghi(LUOGHI, "xyz").length, 0);
});

test("distanza e esito del timbro", () => {
  const r = LUOGHI[0];
  assert.ok(Math.abs(distanzaMetri(41.9, 13.09, 41.901, 13.09) - 111.2) < 0.5);
  assert.equal(esitoTimbro(r, { lat: r.lat, lon: r.lon, accuracy: 8 }).esito, "ok");
  assert.equal(esitoTimbro(r, { lat: r.lat + 0.0003, lon: r.lon, accuracy: 5 }).esito, "ok");
  const lontano = esitoTimbro(r, { lat: r.lat + 0.002, lon: r.lon, accuracy: 6 });
  assert.equal(lontano.esito, "lontano");
  assert.ok(lontano.metri > 200 && lontano.metri < 240);
  assert.equal(esitoTimbro(r, { lat: r.lat + 0.002, lon: r.lon, accuracy: 45 }).esito, "impreciso");
  assert.equal(esitoTimbro(r, { lat: r.lat, lon: r.lon, accuracy: 120 }).esito, "impreciso");
  assert.equal(esitoTimbro(r, null).esito, "impreciso");
});

test("i gradi salgono con i timbri", () => {
  assert.equal(grado(0).nome, "Di passaggio");
  assert.equal(grado(2).nome, "Visitatore");
  assert.equal(grado(9).nome, "Sublacense");
  assert.equal(grado(99).nome, "Sublacense DOC");
  assert.equal(grado(99).prossimo, null);
  assert.ok(GRADI.at(-1).da <= LUOGHI.length + NASCOSTI.length);
});

test("la luce Adesso segue il sole di Subiaco", () => {
  const mezzogiorno = Date.UTC(2026, 5, 21, 10, 30);
  const mezzanotte = Date.UTC(2026, 5, 21, 22, 0);
  assert.ok(altezzaSole(mezzogiorno, 41.926, 13.095) > 60);
  assert.ok(altezzaSole(mezzanotte, 41.926, 13.095) < -10);
  assert.equal(luceEffettiva("adesso", mezzogiorno), "giorno");
  assert.equal(luceEffettiva("adesso", mezzanotte), "notte");
  assert.equal(luceEffettiva("adesso", Date.UTC(2026, 5, 21, 17, 45)), "pomeriggio");
  assert.equal(luceEffettiva("notte", mezzogiorno), "notte");
});

test("il pinch tiene fermo il punto medio e raddoppia la scala", () => {
  const prima = [{ x: 100, y: 200 }, { x: 200, y: 200 }];
  const dopo = [{ x: 50, y: 200 }, { x: 250, y: 200 }];
  const n = pinch({ zoom: 6, cx: 0, cy: 0 }, prima, dopo, 400, 400);
  assert.equal(n.zoom, 7);
  const art = (z, cx, x) => cx + (x - 200) / 2 ** (z - 8);
  assert.ok(Math.abs(art(6, 0, 150) - art(n.zoom, n.cx, 150)) < 1e-9);
});

test("limiti della camera sull'area dipinta", () => {
  const z = zoomAdatto(area.bbox, 1440, 900);
  assert.ok(z > 2 && z < 6);
  assert.deepEqual(limitaCentro(1e6, -1e6, area.bbox), [area.bbox[2], area.bbox[1]]);
});

test("?at=lat,lon e dati statici del viewer", () => {
  assert.deepEqual(daAt("?at=41.926,13.0948"), { lat: 41.926, lon: 13.0948 });
  assert.equal(daAt("?at=abc"), null);
  const q = quotaDa(quote, 41.92609, 13.09482);
  assert.ok(q > 450 && q < 540);
  // Nessun lampione sintetico: solo way OSM lit=yes e luci notturne VIIRS.
  assert.equal(existsSync(path.join(ROOT, "web/public/dati/lampioni.json")), false);
  const illuminate = leggi("web/public/dati/strade-illuminate.json").strade;
  assert.ok(illuminate.length >= 1 && illuminate.every((s) => /^way\/\d+$/.test(s.osm) && s.linea.length > 1));
  for (const f of ["cornice.webp", "luci-notte.webp", "og-image.jpg", "manifest.webmanifest", "icona.svg"]) assert.ok(existsSync(path.join(ROOT, "web/public", f)), f);
  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  for (const m of ['property="og:image"', 'name="twitter:card"', 'rel="canonical"', 'name="description"', 'rel="manifest"']) assert.ok(html.includes(m), m);
  const css = readFileSync(path.join(ROOT, "web/public/stile.css"), "utf8");
  assert.ok(!css.includes("#b7c9d6"));
});
