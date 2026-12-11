/**
 * Dati statici del viewer, senza pittura AI: area dipinta, cornice a nuvole,
 * anteprima social, lampioni e griglia delle quote.
 * Legge la piramide versionata (zoom 6) e, se ci sono, i dati grezzi OSM e il DEM.
 * Uso: node scripts/dati-viewer.mjs
 * Copyright (c) 2026 NVerlini
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT, RAW } from "../pipeline/src/config.mjs";
import { creaQuadro, nelPoligono } from "../pipeline/src/geo.mjs";
import pipeline from "../config/pipeline.json" with { type: "json" };

const PIRAMIDE = path.join(ROOT, "web", "tiles", "centro-storico");
const OUT = path.join(ROOT, "web", "public");
const Z = 6;
const SPAN = 512 * 2 ** (8 - Z); // pixel d'arte per tile web a zoom 6
const SCALA = SPAN / 512; // 4 pixel d'arte per pixel della composizione
const SFONDI = [[190, 183, 167], [182, 199, 215]];

function rng(seme) {
  let s = seme >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function componi() {
  const indice = JSON.parse(readFileSync(path.join(PIRAMIDE, "data", "tiles-photo.json"), "utf8"))[String(Z)];
  const chiavi = Object.keys(indice).map((k) => k.split("_").map(Number));
  const x0 = Math.min(...chiavi.map((k) => k[0]));
  const y0 = Math.min(...chiavi.map((k) => k[1]));
  const x1 = Math.max(...chiavi.map((k) => k[0]));
  const y1 = Math.max(...chiavi.map((k) => k[1]));
  const W = (x1 - x0 + 1) * 512;
  const H = (y1 - y0 + 1) * 512;
  const strati = chiavi.map(([x, y]) => ({ input: path.join(PIRAMIDE, "tiles", "photo", String(Z), String(x), y + ".jpg"), left: (x - x0) * 512, top: (y - y0) * 512 }));
  const png = await sharp({ create: { width: W, height: H, channels: 3, background: { r: 190, g: 183, b: 167 } } })
    .composite(strati).png().toBuffer();
  const buf = await sharp(png).removeAlpha().raw().toBuffer();
  return { buf, W, H, origine: [x0 * SPAN, y0 * SPAN] };
}

function minmax(m, W, H, r, max) {
  const tmp = new Uint8Array(W * H);
  const out = new Uint8Array(W * H);
  const f = max ? Math.max : Math.min;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = m[y * W + x];
    for (let d = -r; d <= r; d++) { const xx = x + d; if (xx >= 0 && xx < W) v = f(v, m[y * W + xx]); }
    tmp[y * W + x] = v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = tmp[y * W + x];
    for (let d = -r; d <= r; d++) { const yy = y + d; if (yy >= 0 && yy < H) v = f(v, tmp[yy * W + x]); }
    out[y * W + x] = v;
  }
  return out;
}

function componenteMaggiore(m, W, H) {
  const lab = new Int32Array(W * H);
  let migliore = 0; let dim = 0; let n = 0;
  const coda = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i]) continue;
    n++; let testa = 0; let fine = 0; coda[fine++] = i; lab[i] = n; let conto = 0;
    while (testa < fine) {
      const p = coda[testa++]; conto++;
      const x = p % W; const y = (p / W) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
        if (q >= 0 && m[q] && !lab[q]) { lab[q] = n; coda[fine++] = q; }
      }
    }
    if (conto > dim) { dim = conto; migliore = n; }
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = lab[i] === migliore ? 1 : 0;
  return out;
}

/** Contorno a stella dal baricentro: un raggio ogni grado, punto più lontano della terra. */
function contorno(m, W, H) {
  let sx = 0; let sy = 0; let c = 0;
  for (let i = 0; i < W * H; i++) if (m[i]) { sx += i % W; sy += (i / W) | 0; c++; }
  const cx = sx / c; const cy = sy / c;
  const punti = [];
  for (let a = 0; a < 360; a += 2) {
    const dx = Math.cos((a * Math.PI) / 180); const dy = Math.sin((a * Math.PI) / 180);
    let ultimo = 0;
    for (let r = 0; r < Math.hypot(W, H); r += 1) {
      const x = Math.round(cx + dx * r); const y = Math.round(cy + dy * r);
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      if (m[y * W + x]) ultimo = r;
    }
    punti.push([cx + dx * ultimo, cy + dy * ultimo]);
  }
  return { punti, centro: [cx, cy] };
}

async function main() {
  mkdirSync(path.join(OUT, "dati"), { recursive: true });
  const { buf, W, H, origine } = await componi();
  let terra = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = buf[i * 3]; const g = buf[i * 3 + 1]; const b = buf[i * 3 + 2];
    const sfondo = SFONDI.some(([a, bb, cc]) => Math.abs(r - a) + Math.abs(g - bb) + Math.abs(b - cc) < 22);
    terra[i] = sfondo ? 0 : 1;
  }
  // Apertura: toglie fiumi e strade disegnati fuori dal rilievo; poi chiusura e componente maggiore.
  terra = minmax(minmax(terra, W, H, 14, false), W, H, 14, true);
  terra = componenteMaggiore(terra, W, H);
  terra = minmax(minmax(terra, W, H, 8, true), W, H, 8, false);
  const { punti } = contorno(terra, W, H);
  const anello = punti.map(([x, y]) => [Math.round(origine[0] + x * SCALA), Math.round(origine[1] + y * SCALA)]);
  const xs = anello.map((p) => p[0]); const ys = anello.map((p) => p[1]);
  const area = {
    nota: "Contorno dell'area dipinta in pixel d'arte (zoom 8), ricavato dalla piramide a zoom 6 da scripts/dati-viewer.mjs.",
    bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    anello,
  };
  writeFileSync(path.join(OUT, "dati", "area.json"), JSON.stringify(area));

  // Cornice: sfondo caldo fuori dalla terra, bordo sfumato e nuvole. Scala 1/8 dei pixel d'arte.
  const CW = W / 2; const CH = H / 2;
  const piccola = new Uint8Array(CW * CH);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) piccola[y * CW + x] = terra[(y * 2) * W + x * 2] ? 255 : 0;
  // Ritira la terra di 3 px prima di sfumare: il bordo frastagliato resta sotto le nuvole.
  const ritirata = minmax(piccola, CW, CH, 3, false);
  const sfumata = await sharp(Buffer.from(ritirata), { raw: { width: CW, height: CH, channels: 1 } }).blur(5).extractChannel(0).raw().toBuffer();
  const rgba = Buffer.alloc(CW * CH * 4);
  for (let i = 0; i < CW * CH; i++) {
    rgba[i * 4] = 0xe8; rgba[i * 4 + 1] = 0xe4; rgba[i * 4 + 2] = 0xdc; rgba[i * 4 + 3] = 255 - sfumata[i];
  }
  const caso = rng(1955);
  const nuvole = [];
  const ombre = [];
  const perim = punti.map(([x, y]) => [x / 2, y / 2]);
  for (let i = 0; i < perim.length; i++) {
    const [ax, ay] = perim[i];
    const [bx, by] = perim[(i + 1) % perim.length];
    const passi = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 40));
    for (let k = 0; k < passi; k++) {
      const t = k / passi;
      const px = ax + (bx - ax) * t + (caso() - 0.5) * 16;
      const py = ay + (by - ay) * t + (caso() - 0.5) * 10;
      const pezzi = 3 + Math.floor(caso() * 4);
      for (let j = 0; j < pezzi; j++) {
        const r = 9 + caso() * 17;
        const cx = px + (j - pezzi / 2) * r * 0.7 + (caso() - 0.5) * 10;
        const cy = py + (caso() - 0.5) * r * 0.5;
        ombre.push('<circle cx="' + cx.toFixed(1) + '" cy="' + (cy + r * 0.35).toFixed(1) + '" r="' + (r * 1.05).toFixed(1) + '" fill="url(#o)"/>');
        nuvole.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="url(#n)"/>');
      }
    }
  }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + CW + '" height="' + CH + '">'
    + '<defs><radialGradient id="n"><stop offset="0" stop-color="#fdfbf7" stop-opacity="0.97"/><stop offset="0.55" stop-color="#f6f2ea" stop-opacity="0.85"/><stop offset="1" stop-color="#efe9df" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="o"><stop offset="0" stop-color="#a99f90" stop-opacity="0.28"/><stop offset="1" stop-color="#a99f90" stop-opacity="0"/></radialGradient></defs>'
    + ombre.join("") + nuvole.join("") + "</svg>";
  await sharp(rgba, { raw: { width: CW, height: CH, channels: 4 } })
    .composite([{ input: Buffer.from(svg) }])
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(path.join(OUT, "cornice.webp"));
  writeFileSync(path.join(OUT, "dati", "cornice.json"), JSON.stringify({
    nota: "cornice.webp copre questi pixel d'arte; un pixel dell'immagine vale 8 pixel d'arte.",
    x: origine[0], y: origine[1], larghezza: CW * 8, altezza: CH * 8,
  }));

  // Anteprima social 1200×630: ritaglio del centro dalla composizione a zoom 6 (nessuna AI).
  const quadro = creaQuadro(pipeline.regione);
  const [e0, n0] = quadro.piano(13.0945, 41.9245);
  const [ax, ay] = quadro.pixel(e0, n0, quadro.suOrtometrico(e0, n0, 430));
  const cxp = Math.round((ax - origine[0]) / SCALA); const cyp = Math.round((ay - origine[1]) / SCALA);
  const lw = 1500; const lh = 788;
  await sharp(buf, { raw: { width: W, height: H, channels: 3 } })
    .extract({ left: Math.max(0, Math.min(W - lw, cxp - lw / 2)), top: Math.max(0, Math.min(H - lh, cyp - lh / 2)), width: lw, height: lh })
    .resize(1200, 630).modulate({ saturation: 1.05 }).jpeg({ quality: 84, mozjpeg: true })
    .toFile(path.join(OUT, "og-image.jpg"));

  // Lampioni e quote: servono i dati grezzi (non versionati).
  const strade = path.join(RAW, "centro-storico", "roads.json");
  const demFile = path.join(RAW, "dem", "Copernicus_DSM_COG_10_N41_00_E013_00_DEM.tif");
  if (!existsSync(strade) || !existsSync(demFile)) {
    console.log("Dati grezzi assenti: lampioni.json e quote.json restano quelli versionati.");
    return;
  }
  const { apriDem } = await import("../pipeline/src/dem.mjs");
  const dem = await apriDem(demFile);
  const osm = JSON.parse(readFileSync(strade, "utf8"));
  const tipi = new Set(["primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "pedestrian", "service"]);
  const nodi = new Map();
  for (const el of osm.elements) if (el.type === "node") nodi.set(el.id, [el.lat, el.lon]);
  const lampioni = [];
  const visti = new Set();
  for (const el of osm.elements) {
    if (el.type !== "way" || !tipi.has(el.tags?.highway)) continue;
    const geo = el.geometry ? el.geometry.map((p) => [p.lat, p.lon]) : (el.nodes || []).map((id) => nodi.get(id)).filter(Boolean);
    let resto = 0;
    for (let i = 1; i < geo.length; i++) {
      const [pe, pn] = quadro.piano(geo[i - 1][1], geo[i - 1][0]);
      const [qe, qn] = quadro.piano(geo[i][1], geo[i][0]);
      const lung = Math.hypot(qe - pe, qn - pn);
      for (let d = resto; d < lung; d += 28) {
        const e = pe + ((qe - pe) * d) / lung; const n = pn + ((qn - pn) * d) / lung;
        const [lon, lat] = quadro.daPiano(e, n);
        const q = dem.campione(lat, lon);
        if (!Number.isFinite(q)) continue;
        const [x, y] = quadro.pixel(e, n, quadro.suOrtometrico(e, n, q));
        if (!nelPoligono([x, y], anello)) continue;
        const chiave = Math.round(x / 40) + "_" + Math.round(y / 40);
        if (visti.has(chiave)) continue;
        visti.add(chiave);
        lampioni.push([Math.round(x), Math.round(y)]);
      }
      resto = (resto - lung) % 28; if (resto < 0) resto += 28;
    }
  }
  writeFileSync(path.join(OUT, "dati", "lampioni.json"), JSON.stringify({
    nota: "Punti luce lungo le strade OSM dell'area dipinta, uno ogni 28 m circa, in pixel d'arte. © contributori OpenStreetMap, ODbL.",
    punti: lampioni,
  }));
  const [s, w, nn, ee] = [41.916, 13.078, 41.934, 13.118];
  const passo = 0.0005;
  const righe = [];
  for (let lat = s; lat <= nn + 1e-9; lat += passo) {
    const riga = [];
    for (let lon = w; lon <= ee + 1e-9; lon += passo) riga.push(Math.round(dem.campione(lat, lon)));
    righe.push(riga);
  }
  writeFileSync(path.join(OUT, "dati", "quote.json"), JSON.stringify({
    nota: "Quote ortometriche (m) del DSM Copernicus GLO-30, griglia di 0,0005°, per ?at=lat,lon e per la posizione GPS.",
    sud: s, ovest: w, passo, righe,
  }));
  console.log("lampioni", lampioni.length, "area", area.bbox, "cornice", CW, CH);
}

main().catch((err) => { console.error(err); process.exit(1); });
