/**
 * Livelli di dati aperti del viewer: file presenti, con data e fonte, nessun livello acceso di default.
 * Copyright (c) 2026 NVerlini
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";
import { LIVELLI } from "../../web/src/livelli.mjs";

const leggi = (nome) => JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/livelli", nome + ".json"), "utf8"));

test("ogni livello con file ha data e fonte", () => {
  for (const nome of ["sentieri", "parco", "dintorni", "piste", "cime", "servizi", "geologia", "terremoti", "schede"]) {
    const j = leggi(nome);
    assert.match(j.generato, /^\d{4}-\d{2}-\d{2}$/, nome);
    assert.ok(typeof j.fonte === "string" && j.fonte.length > 10, nome);
  }
  for (const l of LIVELLI) assert.ok(l.nome && l.fonte, l.id);
});

test("l'HTML non accende livelli e non ha caselle già spuntate", () => {
  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  assert.ok(!/checked/.test(html));
  assert.match(html, /id="apri-livelli"/);
  assert.match(html, /id="livelli"[^>]*hidden/);
});

test("cime: quota OSM con confronto, servizi senza telefoni inventati", () => {
  const { cime } = leggi("cime");
  assert.ok(cime.length > 5);
  for (const c of cime) {
    assert.ok(Number.isFinite(c.ele) && c.osm.startsWith("node/"));
    if (c.eleWikidata != null && Math.abs(c.eleWikidata - c.ele) > 10) assert.ok(c.scarti.some((s) => s.startsWith("Wikidata")));
  }
  for (const p of leggi("servizi").punti) assert.ok(p.telefono === null || typeof p.telefono === "string");
});

test("foto Commons con autore e licenza", () => {
  for (const s of Object.values(leggi("schede").schede)) {
    for (const f of s.foto) assert.ok(f.autore && f.licenza && f.pagina.startsWith("https://commons.wikimedia.org/"));
  }
});
