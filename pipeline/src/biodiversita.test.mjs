import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";
import { CONTATTI_TUTELA, filtraSpecie, formattaLicenza } from "../../web/src/natura.mjs";

const BIO_PATH = path.join(ROOT, "web/public/dati/biodiversita.json");
const raw = readFileSync(BIO_PATH, "utf8");
const bio = JSON.parse(raw);

function raccogliChiavi(obj, out = []) {
  if (Array.isArray(obj)) {
    for (const v of obj) raccogliChiavi(v, out);
  } else if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      out.push(k);
      raccogliChiavi(v, out);
    }
  }
  return out;
}

test("biodiversita.json: peso leggero (< 30 KB) e metadati completi", () => {
  const bytes = statSync(BIO_PATH).size;
  assert.ok(bytes > 500 && bytes < 30 * 1024, `dimensione attesa < 30 KB, trovati ${bytes} byte`);
  assert.match(bio.aggiornatoIl, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(bio.osservazioniTotali > 100);
  assert.ok(bio.specieTotali > 50);
  assert.ok(bio.zone?.subiaco?.osservazioniTotali > 0);
  assert.ok(bio.zone?.livata?.osservazioniTotali > 0);
});

test("biodiversita.json: specie reali con licenza Creative Commons esplicita e link validi", () => {
  assert.ok(Array.isArray(bio.specie) && bio.specie.length >= 20, `attese >= 20 specie, trovate ${bio.specie?.length}`);
  const zone = new Set(bio.specie.map((s) => s.zona));
  const gruppi = new Set(bio.specie.map((s) => s.gruppo));
  assert.deepEqual([...zone].sort(), ["livata", "subiaco"]);
  assert.ok(gruppi.has("Flora") && gruppi.has("Fauna") && gruppi.has("Funghi"));

  const licRe = /^(cc0|cc-by(?:-[a-z-]+)?)$/i;
  for (const s of bio.specie) {
    assert.equal(typeof s.id, "number");
    assert.ok(s.nomeComune && s.nomeComune.length > 1);
    assert.ok(s.nomeScientifico && s.nomeScientifico.includes(" "));
    assert.ok(["Flora", "Fauna", "Funghi"].includes(s.gruppo));
    assert.ok(["subiaco", "livata"].includes(s.zona));
    assert.ok(Number.isInteger(s.osservazioni) && s.osservazioni > 0);
    assert.match(s.fotoUrl, /^https:\/\//);
    assert.ok(s.attribuzione && s.attribuzione.length > 2);
    assert.match(s.licenza, licRe, `licenza non CC per ${s.nomeScientifico}: ${s.licenza}`);
    assert.equal(s.link, `https://www.inaturalist.org/taxa/${s.id}`);
  }
});

test("biodiversita.json: zero coordinate GPS e zero riferimenti non ammessi", () => {
  const chiavi = raccogliChiavi(bio);
  const vietate = chiavi.filter((k) => /^(lat|lon|lng|latitude|longitude|coord|coordinates|bbox|swlat|swlng|nelat|nelng|geojson)$/i.test(k));
  assert.deepEqual(vietate, [], `trovate chiavi coordinate: ${vietate.join(", ")}`);
  assert.equal(new RegExp(["super", "pios"].join(""), "i").test(raw), false);
});

test("natura.mjs: filtri per zona/gruppo, formattazione licenza e contatti ufficiali", () => {
  assert.equal(formattaLicenza("cc-by-nc-sa"), "CC BY NC SA");
  assert.equal(formattaLicenza("cc0"), "CC0");

  const soloLivata = filtraSpecie(bio.specie, { zona: "livata", gruppo: "Tutti" });
  assert.ok(soloLivata.length > 0 && soloLivata.every((s) => s.zona === "livata"));

  const soloFaunaSubiaco = filtraSpecie(bio.specie, { zona: "subiaco", gruppo: "Fauna" });
  assert.ok(soloFaunaSubiaco.length > 0 && soloFaunaSubiaco.every((s) => s.zona === "subiaco" && s.gruppo === "Fauna"));

  assert.equal(CONTATTI_TUTELA.length, 4);
  for (const c of CONTATTI_TUTELA) {
    assert.ok(c.ente && c.ruolo);
    if (c.link) assert.match(c.link, /^https:\/\//);
    if (c.secondoLink) assert.match(c.secondoLink, /^https:\/\//);
    if (c.telefonoHref) assert.match(c.telefonoHref, /^tel:/);
  }
});
