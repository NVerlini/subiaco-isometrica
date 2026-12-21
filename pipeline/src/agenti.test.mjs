import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = ["llms.txt", "llms-full.txt", "dati/agenti.json"];
const pub = (f) => path.join(ROOT, "web/public", f);
const dati = (f) => JSON.parse(readFileSync(pub("dati/" + f), "utf8"));

test("i file per agenti esistono e non sono vuoti", () => {
  for (const f of FILE) assert.ok(existsSync(pub(f)) && statSync(pub(f)).size > 200, f);
});

test("agenti.json è valido e coerente con i dataset", () => {
  const c = dati("agenti.json");
  assert.equal(c.schemaVersion, "1.0");
  const info = dati("info.json"), liv = dati("info-livata.json"), bio = dati("biodiversita.json");
  const hot = new Set(info.hotspot.map((h) => h.id));
  const privati = info.hotspot.filter((h) => ["Distributore di carburante", "Banca"].includes(h.sotto)).length;
  const attesiSub = info.hotspot.length - privati + info.extra.filter((e) => !hot.has(e.id)).length;
  assert.equal(c.luoghi.filter((l) => l.regione === "subiaco").length, attesiSub);
  assert.equal(c.luoghi.filter((l) => l.regione === "monte-livata").length, liv.hotspot.length);
  assert.equal(new Set(c.luoghi.map((l) => l.regione + "/" + l.id)).size, c.luoghi.length);
  assert.equal(c.biodiversita.specie.length, bio.specie.length);
  assert.equal(c.biodiversita.specie.length, 29);
  for (const s of c.biodiversita.specie) {
    assert.match(s.licenza, /^cc/i, s.nomeScientifico);
    assert.ok(s.attribuzione);
  }
  const testoBio = JSON.stringify(c.biodiversita);
  assert.doesNotMatch(testoBio, /"(lat|lon|lng|latitude|longitude|coord\w*|gps\w*|geojson|location)"\s*:/i);
});

test("nessun riferimento vietato nei file generati", () => {
  for (const f of FILE) {
    const t = readFileSync(pub(f), "utf8");
    assert.ok(!/UniCredit|Distributore di carburante/.test(t), f);
  }
});

test("i file per agenti finiscono in web/dist dopo la build", { skip: !existsSync(path.join(ROOT, "web/dist/index.html")) && "build assente" }, () => {
  for (const f of FILE) assert.ok(existsSync(path.join(ROOT, "web/dist", f)), f);
  assert.match(readFileSync(path.join(ROOT, "web/dist/index.html"), "utf8"), /rel="alternate" type="text\/plain" href="[^"]*llms\.txt"/);
});
