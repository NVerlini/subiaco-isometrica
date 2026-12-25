/**
 * Test unitari per pinch-zoom e ciclo di vita dei puntatori tattili (iOS Safari).
 * Copyright (c) 2026 NVerlini
 */
import test from "node:test";
import assert from "node:assert/strict";
import { pinch, creaGestorePuntatori } from "../../web/src/contenuti.mjs";

const artDaSchermo = (stato, x, y, w = 390, h = 844, nativo = 8) => {
  const s = 2 ** (stato.zoom - nativo);
  return { x: stato.cx + (x - w / 2) / s, y: stato.cy + (y - h / 2) / s };
};

test("pinch: allargare le dita avvicina sempre (zoom IN), stringere allontana sempre (zoom OUT)", () => {
  const w = 390; const h = 844;
  const base = { zoom: 5, cx: 1000, cy: -500 };

  // Allargamento (d1 > d0) -> zoom strettamente maggiore
  const p0 = [{ x: 145, y: 422 }, { x: 245, y: 422 }]; // d0 = 100
  const pSpread = [{ x: 95, y: 422 }, { x: 295, y: 422 }]; // d1 = 200
  const zIn = pinch(base, p0, pSpread, w, h);
  assert.ok(zIn.zoom > base.zoom, "allargare deve aumentare lo zoom");
  assert.ok(Math.abs(zIn.zoom - 6) < 1e-9);

  // Stringimento (d1 < d0) -> zoom strettamente minore
  const pPinch = [{ x: 170, y: 422 }, { x: 220, y: 422 }]; // d1 = 50
  const zOut = pinch(base, p0, pPinch, w, h);
  assert.ok(zOut.zoom < base.zoom, "stringere deve diminuire lo zoom");
  assert.ok(Math.abs(zOut.zoom - 4) < 1e-9);
});

test("pinch: il punto medio resta ancorato sotto le dita anche fuori dal centro e con pan simultaneo", () => {
  const w = 390; const h = 844;
  const base = { zoom: 5.5, cx: 200, cy: 300 };
  const prima = [{ x: 80, y: 200 }, { x: 160, y: 260 }]; // m0 = (120, 230), d0 = 100
  // Allargamento + spostamento del punto medio verso (180, 310)
  const dopo = [{ x: 100, y: 250 }, { x: 260, y: 370 }]; // m1 = (180, 310), d1 = 200

  const puntoPrima = artDaSchermo(base, 120, 230, w, h);
  const n = pinch(base, prima, dopo, w, h);
  const puntoDopo = artDaSchermo(n, 180, 310, w, h);

  assert.ok(n.zoom > base.zoom);
  assert.ok(Math.abs(puntoPrima.x - puntoDopo.x) < 1e-9, "ancora X deve restare sotto il punto medio");
  assert.ok(Math.abs(puntoPrima.y - puntoDopo.y) < 1e-9, "ancora Y deve restare sotto il punto medio");
});

test("pinch: con limiti min/max l'ancora non salta e distanze < 8 px non esplodono log2", () => {
  const w = 390; const h = 844;
  const base = { zoom: 8.8, cx: 0, cy: 0 };
  const limiti = { min: 3, max: 9 };
  const prima = [{ x: 100, y: 300 }, { x: 200, y: 300 }]; // m0 = (150, 300)
  const dopo = [{ x: 0, y: 300 }, { x: 300, y: 300 }]; // m1 = (150, 300), d1/d0 = 3 -> supererebbe max=9

  const puntoPrima = artDaSchermo(base, 150, 300, w, h);
  const n = pinch(base, prima, dopo, w, h, 8, limiti);
  assert.equal(n.zoom, 9);
  const puntoDopo = artDaSchermo(n, 150, 300, w, h);
  assert.ok(Math.abs(puntoPrima.x - puntoDopo.x) < 1e-9, "ancora X stabile al limite massimo");
  assert.ok(Math.abs(puntoPrima.y - puntoDopo.y) < 1e-9, "ancora Y stabile al limite massimo");

  // Distanza quasi nulla (es. d1 = 0 su coordinate spurie) -> nessuno spike a -Infinity
  const zero = pinch(base, prima, [{ x: 150, y: 300 }, { x: 150, y: 300 }], w, h, 8, limiti);
  assert.equal(zero.zoom, base.zoom);
  assert.ok(Number.isFinite(zero.cx) && Number.isFinite(zero.cy));
});

test("creaGestorePuntatori: transizione pulita 0 -> 1 -> 2 -> 1 -> 0 senza salti al rilascio di un dito", () => {
  const g = creaGestorePuntatori({ pausaDopoPinchMs: 120 });
  const cfg = { w: 390, h: 844, nativo: 8, limiti: { min: 2, max: 9.32 } };
  let st = { zoom: 5, cx: 0, cy: 0 };

  // 0 -> 1 dito (pan)
  g.giu({ id: 1, x: 150, y: 400, now: 100 });
  let r = g.muovi({ id: 1, x: 170, y: 400, now: 120 }, st, cfg);
  assert.equal(r.gesto, "pan");
  assert.equal(r.zoom, 5);
  st = { zoom: r.zoom, cx: r.cx, cy: r.cy };

  // 1 -> 2 dita (pinch IN)
  g.giu({ id: 2, x: 250, y: 400, now: 140 });
  r = g.muovi({ id: 2, x: 330, y: 400, now: 160 }, st, cfg);
  assert.equal(r.gesto, "pinch");
  assert.ok(r.zoom > st.zoom, "allargare il secondo dito aumenta lo zoom");
  st = { zoom: r.zoom, cx: r.cx, cy: r.cy };

  // 2 -> 1 dito (rilascio dito 2): breve pausa anti-salto
  const up2 = g.su({ id: 2, x: 330, y: 400, now: 180 });
  assert.equal(up2.tap, false);
  assert.equal(up2.fine, false);

  // Jitter immediato del dito 1 durante il rilascio (t = 210 < 180 + 120): assorbito senza saltare la mappa
  const jitter = g.muovi({ id: 1, x: 195, y: 415, now: 210 }, st, cfg);
  assert.equal(jitter.cambiato, false);

  // Dopo la pausa (t = 320): il pan riparte dalla posizione aggiornata (195, 415) senza salto
  const panDopo = g.muovi({ id: 1, x: 205, y: 415, now: 320 }, st, cfg);
  assert.equal(panDopo.cambiato, true);
  assert.equal(panDopo.zoom, st.zoom);
  const deltaAtteso = -10 / 2 ** (st.zoom - 8);
  assert.ok(Math.abs((panDopo.cx - st.cx) - deltaAtteso) < 1e-9);

  // 1 -> 0 dita: nessuno tap spurio dopo pinch
  const up1 = g.su({ id: 1, x: 205, y: 415, now: 340 });
  assert.equal(up1.tap, false);
  assert.equal(up1.fine, true);
  assert.equal(g.attivi(), 0);
});

test("creaGestorePuntatori: pointercancel e pulizia puntatori fantasma impediscono zoom al contrario", () => {
  const g = creaGestorePuntatori({ scadenzaMs: 5000 });
  const cfg = { w: 390, h: 844, nativo: 8, limiti: { min: 2, max: 9.32 } };
  const st = { zoom: 5, cx: 0, cy: 0 };

  // Simula un dito 1 che sparisce senza pointerup (fantasma su iOS Safari)
  g.giu({ id: 1, x: 50, y: 50, tipo: "touch", now: 100 });
  assert.equal(g.attivi(), 1);

  // touchend con 0 tocchi attivi ripulisce il fantasma
  assert.equal(g.sincronizzaTocchi(0), true);
  assert.equal(g.attivi(), 0);

  // Nuovo dito 2: deve fare pan (non pinch col fantasma!)
  g.giu({ id: 2, x: 200, y: 400, tipo: "touch", now: 200 });
  const r1 = g.muovi({ id: 2, x: 150, y: 350, now: 220 }, st, cfg);
  assert.equal(r1.gesto, "pan");
  assert.equal(r1.zoom, st.zoom);

  // Anche con sincronizzaTocchi(1) su touchstart con 1 solo dito, eventuali fantasmi vecchi vengono eliminati
  g.giu({ id: 3, x: 300, y: 700, tipo: "touch", now: 300 });
  assert.equal(g.attivi(), 2);
  assert.equal(g.sincronizzaTocchi(1), true);
  assert.equal(g.attivi(), 1);

  // pointercancel rimuove il puntatore attivo
  const cancel = g.su({ id: 3, x: 300, y: 700, tipoEvento: "pointercancel", now: 350 });
  assert.equal(cancel.gestito, true);
  assert.equal(cancel.tap, false);
  assert.equal(cancel.fine, true);
  assert.equal(g.attivi(), 0);

  // Puntatore scaduto (> scadenzaMs) viene eliminato al nuovo tocco
  g.giu({ id: 4, x: 10, y: 10, tipo: "touch", now: 1000 });
  g.giu({ id: 5, x: 200, y: 400, tipo: "touch", now: 7000 });
  assert.equal(g.attivi(), 1);
  const r2 = g.muovi({ id: 5, x: 180, y: 380, now: 7020 }, st, cfg);
  assert.equal(r2.gesto, "pan");
  assert.equal(r2.zoom, st.zoom);
});
