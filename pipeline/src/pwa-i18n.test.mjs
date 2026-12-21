/**
 * Test per Opzione B: PWA offline (sw.js + icone PNG + manifest), bilingue IT/EN,
 * dati strutturati JSON-LD e hook analytics opzionale.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";
import { normalizzaAnalyticsUrl, htmlConAnalytics, costruisci } from "../../scripts/build-web.mjs";
import {
  LINGUE, TESTI, leggiLinguaIniziale, salvaLingua, t,
  traduciCategoria, traduciGrado, traduciAriaEtichetta, traduciGruppoNatura, traduciMeteoTesto,
} from "../../web/src/lingua.mjs";
import { renderAreaProtetta } from "../../web/src/natura.mjs";

test("PWA manifest e icone PNG esistono e sono validi e leggeri", () => {
  const manifestPath = path.join(ROOT, "web/public/manifest.webmanifest");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.name, "Subiaco Isometrica");
  assert.equal(manifest.display, "standalone");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  assert.ok(manifest.icons.some((i) => i.src === "icone/icon-192.png" && i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i) => i.src === "icone/icon-512.png" && i.sizes === "512x512"));

  let totalBytes = 0;
  for (const name of ["icon-192.png", "icon-512.png", "apple-touch-icon.png"]) {
    const p = path.join(ROOT, "web/public/icone", name);
    assert.ok(existsSync(p), `Manca icona ${name}`);
    const buf = readFileSync(p);
    // Firma PNG valida
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${name} non è un PNG valido`);
    totalBytes += statSync(p).size;
  }
  assert.ok(totalBytes < 80 * 1024, `Icone troppo pesanti: ${totalBytes} byte`);
});

test("index.html contiene apple-touch-icon e JSON-LD TouristDestination valido", () => {
  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  assert.ok(html.includes('rel="apple-touch-icon"') && html.includes('href="icone/apple-touch-icon.png"'));
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m, "Manca blocco JSON-LD in index.html");
  const ld = JSON.parse(m[1]);
  assert.equal(ld["@type"], "TouristDestination");
  assert.equal(ld.url, "https://nverlini.github.io/subiaco-isometrica/");
  assert.deepEqual(ld.inLanguage, ["it", "en"]);
  assert.ok(Array.isArray(ld.containsPlace) && ld.containsPlace.length >= 4);
  const names = ld.containsPlace.map((p) => p.name);
  assert.ok(names.includes("Rocca Abbaziale"));
  assert.ok(names.includes("Monte Livata"));
  assert.ok(names.some((n) => n.includes("Sacro Speco")));
  assert.ok(names.some((n) => n.includes("Santa Scolastica")));
});

test("build-web genera sw.js con hash concreto, copia icone e omette analytics se non configurato", async () => {
  const tmpOut = path.join(ROOT, "web/.tmp-test-pwa");
  const res = await costruisci({ out: tmpOut, env: { ...process.env, ANALYTICS_SCRIPT_URL: "" } });
  assert.match(res.buildHash, /^[0-9a-f]{8}$/);
  const swText = readFileSync(path.join(tmpOut, "sw.js"), "utf8");
  assert.ok(!swText.includes("__BUILD_HASH__"), "sw.js contiene ancora __BUILD_HASH__");
  assert.ok(swText.includes(`subiaco-${res.buildHash}`), "sw.js non contiene l'hash di build");
  assert.ok(existsSync(path.join(tmpOut, "icone/icon-192.png")));
  assert.ok(existsSync(path.join(tmpOut, "icone/icon-512.png")));
  assert.ok(existsSync(path.join(tmpOut, "icone/apple-touch-icon.png")));
  const builtHtml = readFileSync(path.join(tmpOut, "index.html"), "utf8");
  assert.ok(!builtHtml.includes("defer src="), "Analytics non deve essere iniettato se ANALYTICS_SCRIPT_URL è vuoto");

  // Verifica opt-in analytics solo con HTTPS valido
  assert.equal(normalizzaAnalyticsUrl(""), "");
  assert.equal(normalizzaAnalyticsUrl("https://stats.example.org/script.js"), "https://stats.example.org/script.js");
  assert.throws(() => normalizzaAnalyticsUrl("http://insecure.example.org/s.js"));
  const conAnalytics = htmlConAnalytics("<head></head>", "https://stats.example.org/script.js");
  assert.ok(conAnalytics.includes('script defer src="https://stats.example.org/script.js"'));

  // Pulizia directory temporanea
  const { rmSync } = await import("node:fs");
  rmSync(tmpOut, { recursive: true, force: true });
});

test("lingua.mjs copre tutte le chiavi IT/EN senza mancanze, supporta ?lang=", () => {
  assert.deepEqual(LINGUE, ["it", "en"]);
  const itKeys = Object.keys(TESTI.it).sort();
  const enKeys = Object.keys(TESTI.en).sort();
  assert.deepEqual(enKeys, itKeys, "Le chiavi IT ed EN non coincidono");
  for (const k of itKeys) {
    assert.equal(typeof TESTI.it[k], "string");
    assert.equal(typeof TESTI.en[k], "string");
  }

  // Query param override e localStorage
  const mem = new Map();
  const fakeStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(leggiLinguaIniziale({ search: "", storage: fakeStorage }), "it");
  assert.equal(leggiLinguaIniziale({ search: "?lang=en", storage: fakeStorage }), "en");
  assert.equal(leggiLinguaIniziale({ search: "", storage: fakeStorage }), "en");
  salvaLingua("it", fakeStorage);
  assert.equal(leggiLinguaIniziale({ search: "", storage: fakeStorage }), "it");

  // Traduzioni helper
  assert.equal(t("luoghi", "en"), "Places");
  assert.equal(traduciCategoria("Monasteri", "en"), "Monasteries");
  assert.equal(traduciCategoria("Borgo", "en"), "Old Town");
  assert.equal(traduciGruppoNatura("Funghi", "en"), "Fungi");
  assert.equal(traduciGrado("Sublacense DOC", "en"), "True Sublacense");
  assert.equal(traduciAriaEtichetta("Buona", "en"), "Good");
  assert.equal(traduciMeteoTesto("sereno", "en"), "clear");
  assert.equal(traduciMeteoTesto("nuvoloso", "en"), "cloudy");

  // Area Protetta 9210* renderizza correttamente in EN e IT
  const boxEn = { innerHTML: "" };
  renderAreaProtetta(boxEn, "en");
  assert.ok(boxEn.innerHTML.includes("Monti Simbruini Regional Natural Park"));
  assert.ok(boxEn.innerHTML.includes("9210*"));
  assert.ok(boxEn.innerHTML.includes("Conservation &amp; official contacts"));
  assert.ok(boxEn.innerHTML.includes("1515"));
});
