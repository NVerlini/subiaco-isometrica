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
import { ICONE, ICONA_LUOGO, iconaDaTag, zoomSimbolo, latoSimbolo, defsSimboli, simboliSenzaSovrapposizioni, prioritaSimbolo, ZOOM_SENTIERI } from "../../web/src/simboli.mjs";
import { lunghezzaM, semplifica, trattiDentro, descriviSegnavia, euro } from "../../scripts/territorio.mjs";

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
    const forma = h.poly ?? h.linea ?? h.linee.flat();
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

test("simboli: mappatura dai tag OSM e dai luoghi, livelli di zoom", () => {
  assert.equal(iconaDaTag({ amenity: "place_of_worship" }), "chiesa");
  assert.equal(iconaDaTag({ amenity: "place_of_worship", name: "Monastero di Santa Scolastica" }), "monastero");
  assert.equal(iconaDaTag({ amenity: "pharmacy" }), "farmacia");
  assert.equal(iconaDaTag({ amenity: "hospital" }), "ospedale");
  assert.equal(iconaDaTag({ amenity: "school" }), "scuola");
  assert.equal(iconaDaTag({ amenity: "post_office" }), "posta");
  assert.equal(iconaDaTag({ amenity: "bank" }), "banca");
  assert.equal(iconaDaTag({ amenity: "fuel" }), "carburante");
  assert.equal(iconaDaTag({ highway: "bus_stop" }), "bus");
  assert.equal(iconaDaTag({ amenity: "parking" }), "parcheggio");
  assert.equal(iconaDaTag({ amenity: "toilets" }), "wc");
  assert.equal(iconaDaTag({ amenity: "charging_station" }), "ricarica");
  assert.equal(iconaDaTag({ emergency: "defibrillator" }), "defibrillatore");
  assert.equal(iconaDaTag({ natural: "spring" }), "fonte");
  assert.equal(iconaDaTag({ tourism: "viewpoint" }), "belvedere");
  // Gli esercenti privati non hanno simbolo.
  for (const t of [{ amenity: "restaurant" }, { amenity: "cafe" }, { shop: "bakery" }, { tourism: "guest_house" }, { tourism: "camp_site" }]) assert.equal(iconaDaTag(t), null, JSON.stringify(t));
  assert.equal(iconaDaTag({ building: "yes" }), null);
  assert.equal(ICONA_LUOGO["rocca-abbaziale"], "castello");
  assert.equal(ICONA_LUOGO["sant-andrea"], "chiesa");
  assert.equal(ICONA_LUOGO["santa-scolastica"], "monastero");
  assert.equal(ICONA_LUOGO["museo-carta"], "museo");
  // Nella vista d'insieme nessun simbolo né sentiero; avvicinando compaiono prima i luoghi, poi servizi ed esercizi, poi fontanelle e parcheggi.
  assert.ok(zoomSimbolo("chiesa") >= 6 && ZOOM_SENTIERI >= 6);
  assert.ok(zoomSimbolo("chiesa") < zoomSimbolo("farmacia") && zoomSimbolo("farmacia") < zoomSimbolo("bar"));
  assert.ok(latoSimbolo(3) >= 13 && latoSimbolo(10) <= 22 && latoSimbolo(5) < latoSimbolo(8));
  const defs = defsSimboli();
  for (const k of Object.keys(ICONE)) assert.ok(defs.includes('id="si-' + k + '"'), k);
  assert.ok(!/animate|<script/i.test(defs));
});

test("simboli: niente sovrapposizioni, precedenza a chiese e servizi essenziali", () => {
  assert.ok(prioritaSimbolo("chiesa") < prioritaSimbolo("farmacia"));
  assert.ok(prioritaSimbolo("farmacia") < prioritaSimbolo("castello"));
  assert.ok(prioritaSimbolo("municipio") < prioritaSimbolo("parcheggio"));
  assert.ok(prioritaSimbolo("belvedere") < prioritaSimbolo("fonte"));
  const c = [
    { id: "bar", icona: "parcheggio", ordine: 0, x: 100, y: 100 },
    { id: "chiesa", icona: "chiesa", ordine: 5, x: 110, y: 104 },
    { id: "lontano", icona: "fonte", ordine: 1, x: 300, y: 300 },
    { id: "farmacia", icona: "farmacia", ordine: 2, x: 312, y: 300 },
  ];
  const v = simboliSenzaSovrapposizioni(c, 20);
  assert.deepEqual([...v].sort(), ["chiesa", "farmacia"]);
  // Nessuna coppia tenuta si tocca, anche con molti simboli vicini.
  const molti = [];
  for (let i = 0; i < 60; i++) molti.push({ id: "s" + i, icona: i % 3 ? "fonte" : "chiesa", ordine: i, x: (i * 37) % 200, y: (i * 53) % 200 });
  const t = molti.filter((m) => simboliSenzaSovrapposizioni(molti, 18).has(m.id));
  for (const a of t) for (const b of t) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 21 || Math.abs(a.y - b.y) >= 21);
  assert.ok(t.length > 0);
});

test("simboli sulla mappa: ogni area sensibile non lineare ha un simbolo valido e un ancoraggio", () => {
  const conIcona = info.hotspot.filter((h) => !h.linee);
  assert.ok(conIcona.length >= 60);
  for (const h of conIcona) {
    assert.ok(h.icona && ICONE[h.icona], h.id + " senza simbolo");
    assert.ok(Array.isArray(h.ic) && h.ic.length === 2 && h.ic.every(Number.isFinite), h.id);
  }
  const per = Object.fromEntries(info.hotspot.map((h) => [h.id, h.icona]));
  assert.equal(per["sant-andrea"], "chiesa");
  assert.equal(per["rocca-abbaziale"], "castello");
  assert.ok(Object.values(per).includes("farmacia"));
});

test("funzioni dei nuovi dati: lunghezze, linee, segnavia, etichette, importi", () => {
  assert.ok(Math.abs(lunghezzaM([[13.09, 41.92], [13.09, 41.93]]) - 1105.7) < 2);
  assert.deepEqual(semplifica([[0, 0], [5, 0.2], [10, 0]], 1), [[0, 0], [10, 0]]);
  assert.deepEqual(trattiDentro([[0, 0], [1, 0], [2, 0], [3, 0]], (p) => p[0] === 1 || p[0] === 2), [[[0, 0], [1, 0], [2, 0], [3, 0]]]);
  assert.equal(descriviSegnavia("red:red:white_stripe:661B:black"), "bianco-rosso del CAI, numero 661B");
  assert.match(descriviSegnavia("green:white:green_corner:CNP:black"), /CNP/);
  assert.equal(euro("1160761,50"), "1.160.762 €");
});

const extra = Object.fromEntries(info.extra.map((e) => [e.id, e]));
const fontiDi = (e) => (e.scheda ? info.schede[e.id].fonti : e.dati ? e.dati.fonti : e.fonti) ?? [];

test("sentieri e Parco: relazioni OSM con scheda, lunghezza, link e tratti sulla mappa", () => {
  const sentieri = info.extra.filter((e) => e.sezione === "sentieri");
  assert.ok(sentieri.length >= 50, "sentieri: " + sentieri.length);
  for (const nome of ["Cammino di San Benedetto", "CNP - 06 - Subiaco - Livata", "E1", "Sentiero Coleman"]) assert.ok(sentieri.some((s) => s.nome.includes(nome)), nome);
  for (const s of sentieri) {
    const sc = info.schede[s.id];
    assert.ok(sc && sc.osm.startsWith("relation/"), s.id);
    assert.ok(sc.righe.some(([k, v]) => k === "Lunghezza" && /km|m/.test(v)), s.id);
    assert.ok(sc.blocchi.some((b) => b.link?.u.startsWith("https://www.openstreetmap.org/relation/")), s.id);
  }
  const tratti = info.hotspot.filter((h) => h.sentiero && !h.parco);
  assert.ok(tratti.length >= 5);
  for (const t of tratti) assert.ok(t.linee.every((l) => l.length >= 2));
  assert.ok(extra["parco-simbruini"]);
  assert.match(JSON.stringify(info.schede["parco-simbruini"]), /EUAP0186/);
  assert.equal(trovaArea([{ id: "sentiero", linee: [[[0, 50], [100, 50]]], w: 30, sentiero: true }, { id: "casa", poly: [[40, 40], [60, 40], [60, 60], [40, 60]] }], 50, 50).id, "casa");
});

test("natura: punti d'acqua senza promesse di potabilità, cime con quota, specie e foto con licenza compatibile", () => {
  assert.ok(extra["natura-acqua"] && extra["natura-cime"] && extra["natura-specie"]);
  const acqua = JSON.stringify(extra["natura-acqua"]);
  assert.match(acqua, /potabilità non è verificata/);
  assert.ok(!/acqua potabile|è potabile/i.test(acqua));
  for (const v of extra["natura-cime"].blocchi[0].voci) assert.match(v.testo, / m \(OSM\)/);
  const sp = extra["natura-specie"].dati;
  assert.ok(sp.blocchi.length >= 3);
  assert.ok(sp.foto.length >= 1);
  for (const f of sp.foto) {
    assert.ok(["CC0", "CC BY 4.0", "CC BY-SA 4.0"].includes(f.licenza), f.licenza);
    assert.ok(f.autore && f.pagina.startsWith("https://www.inaturalist.org/observations/"));
  }
  assert.ok(!/NC|ND/.test(sp.foto.map((f) => f.licenza).join()));
});

test("servizi pratici presenti, esercenti privati assenti da mappa, elenchi e schede", () => {
  assert.ok(extra["servizi-pratici"]);
  assert.match(JSON.stringify(extra["servizi-pratici"]), /Parcheggio/);
  assert.equal(info.extra.filter((e) => e.sezione === "esercizi" || e.categoria === "Esercizi").length, 0);
  assert.equal(info.hotspot.filter((h) => h.categoria === "Esercizi" || String(h.id).startsWith("es-")).length, 0);
  assert.equal(Object.keys(info.schede).filter((k) => k.startsWith("es-")).length, 0);
  assert.ok(!/Sei un esercente/.test(JSON.stringify(info)));
  for (const ic of ["ristorante", "bar", "negozio", "alloggio", "campeggio"]) assert.ok(!(ic in ICONE), ic);
  for (const h of info.hotspot) if (h.icona) assert.ok(h.icona in ICONE, h.id + " " + h.icona);
});

test("Comune: progetti «finanziati» con CUP e territorio e rischi con fonti datate", () => {
  const p = extra["progetti-finanziati"];
  assert.ok(p);
  const testo = JSON.stringify(p);
  assert.match(testo, /297/);
  assert.match(testo, /CUP [A-Z0-9]{15}/);
  assert.match(testo, /finanziato/);
  assert.ok(!/cantiere/i.test(testo + JSON.stringify(info.schede)));
  const r = extra["territorio-rischi"];
  assert.ok(r);
  const rt = JSON.stringify(r);
  assert.match(rt, /2B/);
  assert.match(rt, /IdroGEO/);
  assert.match(rt, /2019/);
  assert.match(rt, /2025/);
  const muni = info.schede.municipio.blocchi.find((b) => b.apri);
  assert.deepEqual(muni.apri.map((a) => a.id).slice(0, 2), ["progetti-finanziati", "territorio-rischi"]);
  for (const e of info.extra) for (const f of fontiDi(e)) assert.match(f.u, /^https?:\/\//, e.id);
});


test("etichette di nome fisse: Sacro Speco, Santa Scolastica e Monte Livata, a ogni zoom", () => {
  const html = leggi("web/public/index.html");
  assert.match(html, /id="nomi-fissi"/);
  const client = leggi("web/src/client.mjs");
  for (const t of ["Sacro Speco", "Santa Scolastica", "Monte Livata"]) assert.ok(client.includes('testo: "' + t + '"'), t);
  assert.match(client, /disegnaNomiFissi\(\)/);
  const css = leggi("web/public/stile.css");
  assert.match(css, /#nomi-fissi \{[^}]*pointer-events: none/);
  assert.ok(!/#nomi-fissi[^}]*animation/.test(css));
});
