import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zoomMassimo } from "../../web/src/vista.mjs";
import { LUOGHI, NASCOSTI } from "../../web/src/contenuti.mjs";
import { traduciLuogo, traduciTestoScheda, traduciDatiScheda } from "../../web/src/traduzioni-schede.mjs";
import { t, traduciCategoria } from "../../web/src/lingua.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const leggi = (p) => readFileSync(path.join(ROOT, p), "utf8");
const css = leggi("web/public/stile.css");

test("Safari iOS: campo ricerca e altri campi ad almeno 16 px", () => {
  const blocchi = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];
  const regola = blocchi.find(([, sel]) => /(^|,)\s*#cerca\s*(,|$)/.test(sel) && /input/.test(sel));
  assert.ok(regola, "regola comune per input e #cerca");
  const m = regola[2].match(/font-size:\s*([\d.]+)px/);
  assert.ok(m && Number(m[1]) >= 16, "font-size >= 16px");
  const cerca = css.match(/#luoghi input \{[^}]*\}/)[0];
  assert.ok(!/font-size:\s*(?:[0-9]|1[0-5])(?:\.\d+)?px/.test(cerca) || css.lastIndexOf("font-size: 16px") > css.indexOf(cerca));
});

test("Safari iOS: schede in basso con padding per safe area e barra flottante", () => {
  assert.match(leggi("web/public/index.html"), /viewport-fit=cover/);
  assert.match(css, /height:\s*100dvh/);
  assert.match(css, /#scheda, #timbri \{[^}]*padding-bottom:\s*calc\([^)]*env\(safe-area-inset-bottom/);
  assert.match(css, /-webkit-touch-callout: none\)[\s\S]*#scheda, #timbri, #natura \{[^}]*padding-bottom:\s*calc\(6\dpx \+ env\(safe-area-inset-bottom/);
});

test("notte automatica più scura: overlay blu notte, fondo scuro, nessun selettore manuale", () => {
  const notte = css.slice(css.lastIndexOf("body.luce-notte #luce"));
  const alfa = Number(notte.match(/background:\s*rgba\(\d+, \d+, \d+, ([\d.]+)\)/)[1]);
  assert.ok(alfa >= 0.75, "overlay notturno deciso");
  const br = Number(notte.match(/#tessere img \{ filter: brightness\(([\d.]+)\)/)[1]);
  assert.ok(br <= 0.7, "tessere scurite di notte");
  assert.match(notte, /body\.luce-notte, body\.luce-notte #vista \{ background: #0[0-9a-f]{5}; \}/);
  const html = leggi("web/public/index.html");
  assert.ok(!/data-luce|selettore-luce|toggle-notte|data-neve/.test(html), "nessun selettore manuale");
});

test("zoom massimo non supera lo zoom nativo delle tessere", () => {
  for (const dir of ["web/tiles/centro-storico", "web/tiles/monte-livata-estate", "web/tiles/monte-livata-inverno"]) {
    const w = JSON.parse(leggi(dir + "/data/world.json"));
    const livelli = [2, 3, 4, 5, 6, 7, 8, 9].filter((z) => existsSync(path.join(ROOT, dir, "tiles/photo", String(z))));
    const massimo = Math.max(...livelli);
    assert.equal(massimo, w.native_zoom);
    assert.ok(zoomMassimo(w) <= massimo, dir + " zoom massimo oltre le tessere");
    assert.equal(zoomMassimo(w), w.native_zoom);
  }
});

test("touch target mobili di almeno 44 px sui controlli principali", () => {
  const mobile = css.slice(css.lastIndexOf("Aree di tocco"));
  assert.match(mobile, /#zoom button \{ width: 44px; height: 44px; \}/);
  assert.match(mobile, /#testata button \{ min-height: 44px; \}/);
});

test("robots.txt e sitemap.xml presenti e copiati nel build", () => {
  const robots = leggi("web/public/robots.txt");
  assert.match(robots, /Sitemap: https:\/\/nverlini\.github\.io\/subiaco-isometrica\/sitemap\.xml/);
  const sitemap = leggi("web/public/sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/nverlini\.github\.io\/subiaco-isometrica\/<\/loc>/);
  assert.match(leggi("scripts/build-web.mjs"), /robots\.txt.*sitemap\.xml/);
});

const ITALIANO = /\b(il|lo|gli|della|delle|degli|che|nel|nella|sono|anche|questo|questa|sottotitolo)\b/i;

test("inglese: schede dei luoghi di Subiaco tradotte (sottotitolo, racconto, cronologia, curiosità)", () => {
  for (const l of LUOGHI) {
    const e = traduciLuogo(l, "en");
    assert.notEqual(e.sottotitolo, l.sottotitolo, l.id + " sottotitolo");
    assert.notEqual(e.racconto, l.racconto, l.id + " racconto");
    for (const [q, c] of e.tempo ?? []) assert.ok(!ITALIANO.test(c), l.id + " cronologia: " + c);
    if (l.curiosita) assert.notEqual(e.curiosita, l.curiosita, l.id + " curiosità");
    assert.deepEqual(traduciLuogo(l, "it"), l);
  }
  assert.ok(!/map is oriented|oriented on purpose/i.test(traduciLuogo(LUOGHI.find((l) => l.id === "ponte-san-francesco"), "en").curiosita));
});

test("inglese: schede di Monte Livata e dati aperti tradotti", () => {
  const liv = JSON.parse(leggi("web/public/dati/info-livata.json"));
  for (const s of Object.values(liv.schede)) {
    const e = traduciDatiScheda(s, "en");
    if (s.sottotitolo) assert.ok(!ITALIANO.test(e.sottotitolo), s.id + ": " + e.sottotitolo);
    if (s.racconto) assert.ok(!ITALIANO.test(e.racconto), s.id + ": " + e.racconto);
  }
  assert.equal(traduciCategoria("Impianto di risalita", "en"), "Ski lift");
  assert.equal(traduciCategoria("Cima · 1745 m", "en"), "Peak · 1745 m");
  const info = JSON.parse(leggi("web/public/dati/info.json"));
  for (const x of info.extra) {
    if (x.sottotitolo) assert.ok(!ITALIANO.test(traduciTestoScheda(x.sottotitolo, "en")), x.id + ": " + traduciTestoScheda(x.sottotitolo, "en"));
  }
});

test("inglese: timbri e Dal vivo", () => {
  for (const n of NASCOSTI) assert.notEqual(traduciTestoScheda(n.indizio, "en"), n.indizio, n.id);
  assert.equal(t("timbroIndizio", "en"), "Clue: ");
  assert.equal(t("timbraQui", "en"), "Stamp here");
  assert.equal(t("liveCorsaCotral", "en"), "Cotral service");
  assert.equal(t("liveInOmbra", "en"), "in eclipse");
  assert.match(leggi("web/src/client.mjs"), /\?luogo=/);
  assert.match(leggi("web/src/client.mjs"), /apriLuogoDaUrl/);
});
