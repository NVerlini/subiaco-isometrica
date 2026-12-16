/**
 * Dati statici del viewer, senza pittura AI: area dipinta, cornice a nuvole,
 * anteprima social, griglia delle quote, strade illuminate OSM (lit=yes) e luci
 * notturne dal NASA Black Marble 2016 (VIIRS) via GIBS. Nessun lampione inventato.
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

/** Riempie i buchi interni: è terra tutto ciò che lo sfondo esterno non raggiunge. */
function riempiBuchi(m, W, H) {
  const fuori = new Uint8Array(W * H);
  const coda = new Int32Array(W * H);
  let testa = 0; let fine = 0;
  const metti = (p) => { if (!m[p] && !fuori[p]) { fuori[p] = 1; coda[fine++] = p; } };
  for (let x = 0; x < W; x++) { metti(x); metti((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { metti(y * W); metti(y * W + W - 1); }
  while (testa < fine) {
    const p = coda[testa++]; const x = p % W; const y = (p / W) | 0;
    if (x > 0) metti(p - 1); if (x < W - 1) metti(p + 1); if (y > 0) metti(p - W); if (y < H - 1) metti(p + W);
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = fuori[i] ? 0 : 1;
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
  terra = riempiBuchi(terra, W, H);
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

  // Quote, strade illuminate e luci notturne: servono i dati grezzi (non versionati).
  const strade = path.join(RAW, "centro-storico", "osm.json");
  const demFile = path.join(RAW, "dem", "Copernicus_DSM_COG_10_N41_00_E013_00_DEM.tif");
  if (!existsSync(strade) || !existsSync(demFile)) {
    console.log("Dati grezzi assenti: quote.json, strade-illuminate.json e luci-notte.webp restano quelli versionati.");
    return;
  }
  const { apriDem } = await import("../pipeline/src/dem.mjs");
  const dem = await apriDem(demFile);
  // Copre anche l'area dei monasteri (Santa Scolastica e Sacro Speco).
  const [s, w, nn, ee] = [41.912, 13.078, 41.934, 13.124];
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

  // Strade illuminate: solo le way OSM con lit=yes (nessun lampione inventato).
  const osm = JSON.parse(readFileSync(strade, "utf8"));
  const nodi = new Map();
  for (const el of osm.elements) if (el.type === "node") nodi.set(el.id, [el.lat, el.lon]);
  const illuminate = [];
  for (const el of osm.elements) {
    if (el.type !== "way" || el.tags?.lit !== "yes") continue;
    const geo = el.geometry ? el.geometry.map((p) => [p.lat, p.lon]) : (el.nodes || []).map((id) => nodi.get(id)).filter(Boolean);
    const linea = geo.map(([lat, lon]) => {
      const [e, n] = quadro.piano(lon, lat);
      return quadro.pixel(e, n, quadro.suOrtometrico(e, n, dem.campione(lat, lon))).map(Math.round);
    });
    if (linea.length > 1) illuminate.push({ osm: "way/" + el.id, nome: el.tags.name ?? null, linea });
  }
  writeFileSync(path.join(OUT, "dati", "strade-illuminate.json"), JSON.stringify({
    nota: "Way OpenStreetMap con lit=yes nell'area (© contributori OpenStreetMap, ODbL), in pixel d'arte. In OSM non ci sono highway=street_lamp nell'area (verifica del 12 dicembre 2026).",
    strade: illuminate,
  }));

  // Luci notturne reali: NASA Black Marble 2016 (VIIRS Day/Night Band, ~500 m) via NASA GIBS.
  const NOTTE = { sud: 41.9, nord: 41.95, ovest: 13.05, est: 13.14, larghezza: 216, altezza: 120 };
  const dirNotte = path.join(RAW, "notte");
  const fileNotte = path.join(dirNotte, "black-marble-2016.png");
  if (!existsSync(fileNotte)) {
    mkdirSync(dirNotte, { recursive: true });
    const url = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_Black_Marble&STYLES=&CRS=EPSG:4326"
      + "&BBOX=" + [NOTTE.sud, NOTTE.ovest, NOTTE.nord, NOTTE.est].join(",") + "&WIDTH=" + NOTTE.larghezza + "&HEIGHT=" + NOTTE.altezza + "&FORMAT=image/png";
    const risposta = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!risposta.ok) throw new Error("GIBS HTTP " + risposta.status);
    writeFileSync(fileNotte, Buffer.from(await risposta.arrayBuffer()));
  }
  const bm = await sharp(fileNotte).removeAlpha().raw().toBuffer();
  const NW = NOTTE.larghezza; const NH = NOTTE.altezza;
  let lum = new Float32Array(NW * NH);
  for (let i = 0; i < NW * NH; i++) lum[i] = (bm[i * 3] + bm[i * 3 + 1] + bm[i * 3 + 2]) / 3;
  // Gaussiana: interpola i pixel da ~500 m invece di mostrarli a blocchi.
  const sigma = 4; const kr = 12; const ker = [];
  for (let d = -kr; d <= kr; d++) ker.push(Math.exp(-(d * d) / (2 * sigma * sigma)));
  const somma = ker.reduce((a, b) => a + b, 0);
  const passa = (src, dx, dy) => {
    const out = new Float32Array(NW * NH);
    for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
      let v = 0;
      for (let k = -kr; k <= kr; k++) {
        const xx = Math.min(NW - 1, Math.max(0, x + k * dx)); const yy = Math.min(NH - 1, Math.max(0, y + k * dy));
        v += src[yy * NW + xx] * ker[k + kr];
      }
      out[y * NW + x] = v / somma;
    }
    return out;
  };
  lum = passa(passa(lum, 1, 0), 0, 1);
  const campLum = (lat, lon) => {
    const fx = ((lon - NOTTE.ovest) / (NOTTE.est - NOTTE.ovest)) * NW - 0.5;
    const fy = ((NOTTE.nord - lat) / (NOTTE.nord - NOTTE.sud)) * NH - 0.5;
    if (fx < 0 || fy < 0 || fx > NW - 1 || fy > NH - 1) return 0;
    const x0 = Math.floor(fx); const y0 = Math.floor(fy); const x1 = Math.min(NW - 1, x0 + 1); const y1 = Math.min(NH - 1, y0 + 1);
    const ax = fx - x0; const ay = fy - y0;
    return (lum[y0 * NW + x0] * (1 - ax) + lum[y0 * NW + x1] * ax) * (1 - ay) + (lum[y1 * NW + x0] * (1 - ax) + lum[y1 * NW + x1] * ax) * ay;
  };
  // Pixel d'arte → lat/lon: si risolve il piano (e, n) alla quota del DSM, con tre iterazioni.
  const h = (pipeline.regione.headingDeg * Math.PI) / 180; const p = Math.PI / 4;
  const r0 = Math.cos(h); const r1 = -Math.sin(h); const s0 = Math.sin(h) * Math.sin(p); const s1 = Math.cos(h) * Math.sin(p); const cp = Math.cos(p);
  const det = r0 * s1 - r1 * s0;
  const luci = Buffer.alloc(CW * CH * 4);
  let massimo = 0;
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
    const k = j * CW + i;
    if (sfumata[k] < 8) continue;
    const X = (origine[0] + i * 8) * 0.25; const Y = -(origine[1] + j * 8) * 0.25;
    let u = 420 + pipeline.regione.geoidM; let lat = 0; let lon = 0;
    for (let it = 0; it < 3; it++) {
      const b = Y - u * cp;
      const e = (X * s1 - r1 * b) / det; const n = (r0 * b - X * s0) / det;
      [lon, lat] = quadro.daPiano(e, n);
      const q = dem.campione(lat, lon);
      u = quadro.suOrtometrico(e, n, Number.isFinite(q) ? q : 420);
    }
    const I = Math.min(1, Math.max(0, (campLum(lat, lon) - 70) / 170));
    massimo = Math.max(massimo, I);
    luci[k * 4] = 255; luci[k * 4 + 1] = 196; luci[k * 4 + 2] = 120;
    luci[k * 4 + 3] = Math.round(I ** 1.4 * 120 * (sfumata[k] / 255));
  }
  await sharp(luci, { raw: { width: CW, height: CH, channels: 4 } }).webp({ quality: 80, alphaQuality: 80 }).toFile(path.join(OUT, "luci-notte.webp"));
  console.log("strade illuminate", illuminate.length, "luce massima", massimo.toFixed(2), "area", area.bbox, "cornice", CW, CH);
}

main().catch((err) => { console.error(err); process.exit(1); });
