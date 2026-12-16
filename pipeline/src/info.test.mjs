/**
 * Informazioni sui luoghi: aree sensibili, schede con fonti, nessun livello o segnaposto sulla mappa.
 * Copyright (c) 2026 NVerlini
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";
import { nelPoligono } from "./geo.mjs";
import { trovaArea, percorsoArea, distanzaSegmento } from "../../web/src/info.mjs";
import { LUOGHI } from "../../web/src/contenuti.mjs";
import { PISTE_UFFICIALI, IMPIANTO, WEBCAM } from "../../scripts/dati-livata.mjs";

const leggi = (p) => readFileSync(path.join(ROOT, p), "utf8");
const info = JSON.parse(leggi("web/public/dati/info.json"));
const area = JSON.parse(leggi("web/public/dati/area.json")).anello;

test("trovaArea: dentro, fuori, tolleranza del dito e area più piccola", () => {
  const aree = [
    { id: "grande", poly: [[0, 0], [100, 0], [100, 100], [0, 100]] },
    { id: "piccola", poly: [[40, 40], [60, 40], [60, 60], [40, 60]] },
    { id: "ponte", linea: [[200, 0], [300, 0]], w: 20 },
  ];
  assert.equal(trovaArea(aree, 50, 50).id, "piccola");
  assert.equal(trovaArea(aree, 10, 10).id, "grande");
  assert.equal(trovaArea(aree, 150, 50), null);
  assert.equal(trovaArea(aree, 105, 50, 8).id, "grande");
  assert.equal(trovaArea(aree, 250, 8).id, "ponte");
  assert.equal(trovaArea(aree, 250, 30), null);
  assert.equal(distanzaSegmento([5, 5], [0, 0], [10, 0]), 5);
  assert.match(percorsoArea(aree[1], (x, y) => [x * 2, y * 2]), /^M80\.0 80\.0 L/);
});

test("aree sensibili: tutte nell'area dipinta, con scheda e fonti", () => {
  assert.ok(info.hotspot.length >= 15);
  for (const h of info.hotspot) {
    const forma = h.poly ?? h.linea;
    assert.ok(forma.length >= 2 && forma.some((p) => nelPoligono(p, area)), h.id);
    const s = info.schede[h.id];
    assert.ok(s && s.fonti.length >= 1, h.id);
    for (const f of s.fonti) assert.match(f.u, /^https?:\/\//, h.id);
  }
  const ids = new Set(info.hotspot.map((h) => h.id));
  for (const id of ["rocca-abbaziale", "sant-andrea", "municipio", "santa-scolastica"]) assert.ok(ids.has(id), id);
  assert.ok(ids.has("srv-w154336195"), "scuola");
  assert.ok(info.extra.some((e) => e.id === "servizi-subiaco"));
});

test("luoghi con foto: autore e licenza libera dichiarati", () => {
  let n = 0;
  for (const s of Object.values(info.schede)) for (const f of s.foto ?? []) { n++; assert.ok(f.autore && f.licenza && f.pagina.startsWith("https://commons.wikimedia.org/")); }
  assert.ok(n >= 10);
  for (const l of LUOGHI) assert.ok(info.schede[l.id], l.id);
});

test("Monte Livata: solo la seggiovia, piste con i colori ufficiali, webcam senza incorporamento", () => {
  const [livata] = info.extra;
  assert.equal(livata.id, "monte-livata");
  const testo = JSON.stringify(livata) + JSON.stringify(IMPIANTO);
  assert.ok(!/platter|skilift\b(?!:)/i.test(JSON.stringify(livata.blocchi.flatMap((b) => b.voci ?? []))));
  assert.match(testo, /1\.758/);
  assert.match(testo, /1\.618/);
  const nomi = PISTE_UFFICIALI.map((p) => p.nome + ":" + p.difficolta).sort();
  assert.deepEqual(nomi, ["Nordica:esperti", "Trasversale:media", "del Sole:media", "del Topolino:facile", "delle Signore:facile", "dell'Orso:media"].sort());
  for (const p of PISTE_UFFICIALI) assert.equal(p.colore, { facile: "#1d6fd1", media: "#cf2e2e", esperti: "#1a1a1a" }[p.difficolta]);
  assert.ok(WEBCAM.length >= 3);
  for (const w of WEBCAM) assert.ok(w.url.startsWith("https://") && w.fornitore && w.incorporabile === false);
});

test("HTML: nessun pannello livelli, nessuna vista dintorni, nessuna pioggia animata", () => {
  const html = leggi("web/public/index.html");
  for (const x of ["apri-livelli", 'id="livelli"', "dintorni", "terremoti", "pioggia"]) assert.ok(!html.includes(x), x);
  const client = leggi("web/src/client.mjs");
  assert.ok(!/pioggia|Pioggia|requestAnimationFrame/.test(client));
  assert.match(html, /id="etichetta"/);
  assert.match(leggi("web/public/stile.css"), /\.pin:not\(\.tappa\) \{ display: none; \}/);
});
