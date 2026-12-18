/**
 * Genera i dati statici e interattivi per la regione Monte Livata (0,5 m/px):
 * - web/public/cornice-livata.webp + dati/cornice-livata.json + dati/area-livata.json
 * - web/public/dati/quote-livata.json (griglia DEM Copernicus GLO-30)
 * - web/public/dati/info-livata.json (seggiovia attiva, 7 piste + 1 collegamento,
 *   sentieri escursionistici e MTB OSM, cime con quote, servizi pubblici senza
 *   esercenti privati, scheda Campo dell'Osso sci di fondo, webcam verificate).
 * Copyright (c) 2026 NVerlini
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT, RAW, DERIVED, leggiAree, leggiPipeline } from "../pipeline/src/config.mjs";
import { creaQuadro } from "../pipeline/src/geo.mjs";
import { apriDem } from "../pipeline/src/dem.mjs";
import { WEBCAM } from "./dati-livata.mjs";
const PISTE_COLORI = { novice: { nome: "blu (facile)", hex: "#2d7cc6" }, easy: { nome: "blu (facile)", hex: "#2d7cc6" }, intermediate: { nome: "rossa (media)", hex: "#c93e38" }, advanced: { nome: "nera (difficile)", hex: "#25272b" } };

const PIRAMIDE = path.join(ROOT, "web", "tiles", "monte-livata-estate");
const OUT = path.join(ROOT, "web", "public");
const Z = 6;
const SPAN = 512 * 2 ** (8 - Z); // 2048 px d'arte per tile a zoom 6
const SCALA = SPAN / 512; // 4 px d'arte per px composizione
const SFONDI = [[232, 228, 220], [183, 201, 214]]; // #e8e4dc e CIELO #b7c9d6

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
  const strati = chiavi.map(([x, y]) => ({
    input: path.join(PIRAMIDE, "tiles", "photo", String(Z), String(x), y + ".jpg"),
    left: (x - x0) * 512,
    top: (y - y0) * 512,
  }));
  const png = await sharp({ create: { width: W, height: H, channels: 3, background: { r: 232, g: 228, b: 220 } } })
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
  const liscio = punti.map((_, i) => {
    let x = 0; let y = 0;
    for (let d = -2; d <= 2; d++) { const p = punti[(i + d + punti.length) % punti.length]; x += p[0]; y += p[1]; }
    return [x / 5, y / 5];
  });
  return liscio;
}

function distanzaBordo(m, W, H) {
  const inf = 1e6;
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = m[i] ? inf : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (d[i] === 0) continue;
    let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) v = Math.min(v, d[i - W] + 1);
    if (x > 0 && y > 0) v = Math.min(v, d[i - W - 1] + 1.414);
    if (x < W - 1 && y > 0) v = Math.min(v, d[i - W + 1] + 1.414);
    d[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (d[i] === 0) continue;
    let v = d[i];
    if (x < W - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < H - 1) v = Math.min(v, d[i + W] + 1);
    if (x < W - 1 && y < H - 1) v = Math.min(v, d[i + W + 1] + 1.414);
    if (x > 0 && y < H - 1) v = Math.min(v, d[i + W - 1] + 1.414);
    d[i] = v;
  }
  return d;
}

async function generaCorniceEArea() {
  const { buf, W, H, origine } = await componi();
  const grezza = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = buf[i * 3], g = buf[i * 3 + 1], b = buf[i * 3 + 2];
    const isBg = SFONDI.some((sf) => Math.abs(r - sf[0]) + Math.abs(g - sf[1]) + Math.abs(b - sf[2]) <= 26);
    grezza[i] = isBg ? 0 : 1;
  }
  let m = minmax(minmax(grezza, W, H, 5, false), W, H, 5, true);
  m = riempiBuchi(componenteMaggiore(m, W, H), W, H);

  const poliComp = contorno(m, W, H);
  const poliArte = poliComp.map(([x, y]) => [Math.round(origine[0] + x * SCALA), Math.round(origine[1] + y * SCALA)]);
  const xs = poliArte.map((p) => p[0]);
  const ys = poliArte.map((p) => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  mkdirSync(path.join(OUT, "dati"), { recursive: true });
  writeFileSync(path.join(OUT, "dati", "area-livata.json"), JSON.stringify({ bbox, poligono: poliArte }));

  // Cornice a nuvole morbida (scala 1/2 della composizione => 1 px = 8 px d'arte, identico a cornice.webp di Subiaco!)
  const w2 = W >> 1; const h2 = H >> 1;
  const m2 = new Uint8Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) m2[y * w2 + x] = m[(y * 2) * W + (x * 2)];
  const dist = distanzaBordo(m2, w2, h2);
  const rand = rng(41947);
  const nuvole = [];
  for (let i = 0; i < poliComp.length; i++) {
    const [px, py] = poliComp[i];
    const x = px / 2; const y = py / 2;
    for (let k = 0; k < 2; k++) {
      nuvole.push([x + (rand() - 0.5) * 24, y + (rand() - 0.5) * 24, 16 + rand() * 22]);
    }
  }
  const rgba = Buffer.alloc(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const i = y * w2 + x;
      const d = dist[i];
      let a = 0;
      if (d === 0) a = 1;
      else if (d < 22) a = Math.pow(1 - d / 22, 1.8);
      if (d > 0 && d < 46) {
        for (let k = 0; k < nuvole.length; k++) {
          const [nx, ny, nr] = nuvole[k];
          const dd = Math.hypot(x - nx, y - ny);
          if (dd < nr) {
            const p = Math.pow(1 - dd / nr, 1.6) * 0.55;
            if (p > a) a = p;
          }
        }
      }
      const o = i * 4;
      rgba[o] = 232; rgba[o + 1] = 228; rgba[o + 2] = 220;
      rgba[o + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  await sharp(rgba, { raw: { width: w2, height: h2, channels: 4 } })
    .blur(4)
    .webp({ quality: 82 })
    .toFile(path.join(OUT, "cornice-livata.webp"));
  writeFileSync(path.join(OUT, "dati", "cornice-livata.json"), JSON.stringify({
    x: origine[0], y: origine[1], larghezza: W * SCALA, altezza: H * SCALA,
  }));
  console.log("Generati area-livata.json, cornice-livata.webp, cornice-livata.json (bbox:", bbox, ")");
}

function lunghezzaMetri(coords) {
  let tot = 0;
  for (let i = 1; i < coords.length; i++) {
    const [la1, lo1] = coords[i - 1]; const [la2, lo2] = coords[i];
    const dy = (la2 - la1) * 111320;
    const dx = (lo2 - lo1) * 111320 * Math.cos(((la1 + la2) / 2) * Math.PI / 180);
    tot += Math.hypot(dx, dy);
  }
  return Math.round(tot);
}

async function generaQuoteEInfo() {
  const area = leggiAree().aree.find((a) => a.id === "monte-livata");
  const pipeline = leggiPipeline();
  const regione = { ...pipeline.regione, mpp: area.mpp };
  const quadro = creaQuadro(regione);
  const dem = await apriDem(path.join(RAW, "dem", "Copernicus_DSM_COG_10_N41_00_E013_00_DEM.tif"));
  const [s, w, nn, ee] = area.bbox;

  // 1. Griglia quote Copernicus DEM
  const passo = 0.0005;
  const righe = [];
  for (let lat = s; lat <= nn + 1e-9; lat += passo) {
    const riga = [];
    for (let lon = w; lon <= ee + 1e-9; lon += passo) riga.push(Math.round(dem.campione(lat, lon)));
    righe.push(riga);
  }
  writeFileSync(path.join(OUT, "dati", "quote-livata.json"), JSON.stringify({
    nota: "Quote ortometriche (m) del DSM Copernicus GLO-30 per Monte Livata, griglia di 0,0005°.",
    sud: s, ovest: w, passo, righe,
  }));

  const proj = (lat, lon) => {
    const [e, n] = quadro.piano(lon, lat);
    const u = quadro.suOrtometrico(e, n, dem.campione(lat, lon));
    return quadro.pixel(e, n, u).map(Math.round);
  };
  const nelBbox = (lat, lon) => lat >= s - 0.0002 && lat <= nn + 0.0002 && lon >= w - 0.0002 && lon <= ee + 0.0002;
  const cerchioPoly = (cx, cy, r = 64) => {
    const pts = [];
    for (let a = 0; a < 360; a += 45) pts.push([Math.round(cx + Math.cos(a * Math.PI / 180) * r), Math.round(cy + Math.sin(a * Math.PI / 180) * r)]);
    return pts;
  };

  const osmFiles = ["osm.json", "roads.json", "ground.json"]
    .map((f) => path.join(RAW, "monte-livata", f))
    .filter((p) => existsSync(p))
    .map((p) => JSON.parse(readFileSync(p, "utf8")));
  const osm = { elements: osmFiles.flatMap((o) => o.elements || []) };
  const nodi = new Map();
  const ways = new Map();
  for (const el of osm.elements) {
    if (el.type === "node") nodi.set(el.id, [el.lat, el.lon]);
    else if (el.type === "way") ways.set(el.id, el);
  }
  const wayCoords = (way) => (way.geometry ? way.geometry.map((p) => [p.lat, p.lon]) : (way.nodes || []).map((id) => nodi.get(id)).filter(Boolean));
  const clipLinee = (coords) => {
    const segs = [];
    let cur = [];
    for (const pt of coords) {
      if (nelBbox(pt[0], pt[1])) cur.push(pt);
      else if (cur.length) { if (cur.length > 1) segs.push(cur); cur = []; }
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  };

  const hotspot = [];
  const schede = {};
  const webcamLivata = WEBCAM.filter((wc) => wc.zona === "livata");
  const bloccoWebcam = {
    titolo: "Webcam live di Monte Livata",
    righe: webcamLivata.map((wc) => [wc.fornitore, wc.nome]),
    link: webcamLivata.map((wc) => ({ t: wc.nome, u: wc.url })),
    fonte: { t: "Link diretti verificati (nessun embed di terzi)", u: "https://ramsat.it/webcam-montelivata/" },
  };
  const fonteOsm = (osmId) => ({ t: "OpenStreetMap (" + osmId + ", ODbL)", u: "https://www.openstreetmap.org/" + osmId });

  // A. Seggiovia attiva Monna dell'Orso (ESCLUSI i 3 skilift dismessi Bandita!)
  const seggWay = ways.get(131304704);
  if (seggWay) {
    const coords = wayCoords(seggWay);
    const linea = coords.map(([la, lo]) => proj(la, lo));
    const mid = linea[Math.floor(linea.length / 2)];
    const q1 = Math.round(dem.campione(coords[0][0], coords[0][1]));
    const q2 = Math.round(dem.campione(coords[coords.length - 1][0], coords[coords.length - 1][1]));
    const id = "seggiovia-monna-dell-orso";
    hotspot.push({
      id, nome: "Seggiovia Monna dell'Orso", tipo: "seggiovia", simbolo: "seggiovia",
      linea, w: 34, punto: mid, colore: "#b45309",
    });
    schede[id] = {
      id, nome: "Seggiovia Monna dell'Orso", categoria: "Impianto attivo",
      sottotitolo: "Unico impianto di risalita attivo · " + Math.min(q1, q2) + "–" + Math.max(q1, q2) + " m",
      racconto: "La seggiovia quadriposto di Monna dell'Orso serve le sette piste da discesa del comprensorio di Monte Livata. I vecchi skilift della zona Bandita sono dismessi e non sono rappresentati.",
      righe: [
        ["Stato", "Attivo (unico impianto operativo)"],
        ["Lunghezza", lunghezzaMetri(coords) + " m"],
        ["Quota stazioni", Math.min(q1, q2) + " m → " + Math.max(q1, q2) + " m (dislivello " + Math.abs(q2 - q1) + " m)"],
      ],
      blocchi: [{ id: "live-neve" }, bloccoWebcam],
      fonti: [fonteOsm("way/131304704")],
    };
  }

  // B. 7 piste da discesa + 1 collegamento
  const pisteIds = [131304583, 131304584, 131304585, 131304586, 131304587, 131304588, 131304589, 131304590];
  let idxNordica = 0;
  for (const wid of pisteIds) {
    const wEl = ways.get(wid);
    if (!wEl) continue;
    const t = wEl.tags || {};
    const coords = wayCoords(wEl);
    if (coords.length < 2) continue;
    const linea = coords.map(([la, lo]) => proj(la, lo));
    const mid = linea[Math.floor(linea.length / 2)];
    const diff = t["piste:difficulty"] || "intermediate";
    const col = PISTE_COLORI[diff] || PISTE_COLORI.intermediate;
    const isConn = t["piste:type"] === "connection";
    let nome = t.name || (isConn ? "Collegamento piste" : "Pista " + wid);
    if (nome === "Pista Nordica") {
      idxNordica++;
      nome = idxNordica === 1 ? "Pista Nordica (variante nera)" : "Pista Nordica (rossa)";
    }
    const q1 = Math.round(dem.campione(coords[0][0], coords[0][1]));
    const q2 = Math.round(dem.campione(coords[coords.length - 1][0], coords[coords.length - 1][1]));
    const id = "pista-" + wid;
    hotspot.push({
      id, nome, tipo: "pista", simbolo: "pista",
      linea, w: 30, punto: mid, colore: col.hex, difficolta: col.nome,
    });
    schede[id] = {
      id, nome, categoria: isConn ? "Collegamento sci" : "Pista da discesa · " + col.nome,
      sottotitolo: "Monna dell'Orso · difficoltà " + col.nome + " (" + lunghezzaMetri(coords) + " m)",
      racconto: isConn
        ? "Tratto di collegamento tra le piste del versante di Monna dell'Orso, tracciato secondo la geometria OpenStreetMap."
        : "Pista da discesa servita dalla seggiovia Monna dell'Orso. Tracciato e difficoltà da OpenStreetMap.",
      righe: [
        ["Difficoltà", col.nome.charAt(0).toUpperCase() + col.nome.slice(1)],
        ["Lunghezza", lunghezzaMetri(coords) + " m"],
        ["Quote DEM", Math.max(q1, q2) + " m → " + Math.min(q1, q2) + " m (dislivello " + Math.abs(q2 - q1) + " m)"],
      ],
      blocchi: [{ id: "live-neve" }],
      fonti: [fonteOsm("way/" + wid)],
    };
  }

  // C. Campo dell'Osso — Pista di sci di fondo (luogo verificato, senza inventare tracciato)
  {
    const lat = 41.94785, lon = 13.1656;
    const pt = proj(lat, lon);
    const id = "campo-dell-osso-fondo";
    hotspot.push({
      id, nome: "Campo dell'Osso · Sci di fondo", tipo: "fondo", simbolo: "fondo",
      poly: cerchioPoly(pt[0], pt[1], 110), punto: pt, lat, lon, quota: Math.round(dem.campione(lat, lon)),
    });
    schede[id] = {
      id, nome: "Pista di sci di fondo · Campo dell'Osso", categoria: "Sci di fondo",
      sottotitolo: "Altopiano di Campo dell'Osso · 1.547 m",
      racconto: "L'ampio pianoro carsico di Campo dell'Osso ospita lo storico anello di sci di fondo di Monte Livata. In OpenStreetMap non è presente un tracciato piste:type=nordic rilevato: per fedeltà ai dati aperti mostriamo la scheda sul pianoro reale senza inventare la linea della pista.",
      righe: [
        ["Quota", Math.round(dem.campione(lat, lon)) + " m s.l.m. (Copernicus DEM)"],
        ["Stato tracciato OSM", "Non mappato come piste:type=nordic (nessuna linea inventata)"],
      ],
      blocchi: [{ id: "live-neve" }, bloccoWebcam],
      fonti: [
        { t: "OpenStreetMap · Campo dell'Osso (ODbL)", u: "https://www.openstreetmap.org/#map=16/41.9478/13.1656" },
      ],
    };
  }

  // D. Abitato di Livata (luogo principale)
  {
    const lat = 41.9397759, lon = 13.146578;
    const pt = proj(lat, lon);
    const id = "abitato-livata";
    hotspot.push({
      id, nome: "Monte Livata", tipo: "luogo", simbolo: "luogo",
      poly: cerchioPoly(pt[0], pt[1], 105), punto: pt, lat, lon, quota: Math.round(dem.campione(lat, lon)),
    });
    schede[id] = {
      id, nome: "Monte Livata", categoria: "Località montana",
      sottotitolo: "Frazione di Subiaco · Parco dei Monti Simbruini · 1.339 m",
      racconto: "La «montagna della capitale», immersa nelle faggete dei Monti Simbruini sopra Subiaco. Punto di partenza per i sentieri escursionistici, Campo dell'Osso e la seggiovia di Monna dell'Orso.",
      righe: [
        ["Quota centro", Math.round(dem.campione(lat, lon)) + " m s.l.m."],
        ["Area protetta", "Parco Naturale Regionale dei Monti Simbruini"],
      ],
      blocchi: [{ id: "live-neve" }, bloccoWebcam],
      fonti: [fonteOsm("node/518570019")],
    };
  }

  // E. 4 Cime con quote (OSM natural=peak con nome)
  const cimeSpec = [
    { osmId: "node/8220499068", id: "cima-monna-dell-orso", nome: "Monna dell'Orso", ele: 1745, lat: 41.9473542, lon: 13.187499, desc: "Vetta principale del comprensorio sciistico di Monte Livata, sul crinale dei Monti Simbruini." },
    { osmId: "node/9818004772", id: "cima-la-morra", nome: "La Morra", ele: 1606, lat: 41.9510526, lon: 13.1540385, desc: "Rilievo boscoso a nord-ovest di Campo dell'Osso, attraversato dai sentieri dei Simbruini." },
    { osmId: "node/8296824186", id: "cima-colle-cesone", nome: "Colle Cesone", ele: 1554, lat: 41.9439773, lon: 13.1581316, desc: "Colle ammantato di faggi tra l'abitato di Livata e l'altopiano di Campo dell'Osso." },
    { osmId: "node/8249752096", id: "cima-morra-rossa", nome: "Morra Rossa", ele: 1438, lat: 41.9369, lon: 13.1924987, desc: "Cima sul margine sud-orientale dell'area, affacciata sulle valli dei Monti Simbruini." },
  ];
  for (const c of cimeSpec) {
    const pt = proj(c.lat, c.lon);
    hotspot.push({
      id: c.id, nome: c.nome + " (" + c.ele + " m)", tipo: "cima", simbolo: "cima",
      poly: cerchioPoly(pt[0], pt[1], 72), punto: pt, lat: c.lat, lon: c.lon, quota: c.ele,
    });
    schede[c.id] = {
      id: c.id, nome: c.nome, categoria: "Cima · " + c.ele + " m",
      sottotitolo: "Quota " + c.ele + " m s.l.m. · Monti Simbruini",
      racconto: c.desc,
      righe: [["Quota OSM", c.ele + " m s.l.m."], ["Quota DEM", Math.round(dem.campione(c.lat, c.lon)) + " m"]],
      blocchi: c.id === "cima-monna-dell-orso" ? [{ id: "live-neve" }, bloccoWebcam] : [],
      fonti: [fonteOsm(c.osmId)],
    };
  }

  // F. Servizi pubblici ONLY (zero esercenti privati!)
  const serviziSpec = [
    { id: "centro-visite-livata", osmId: "node/2334260571", nome: "Centro visite Parco Simbruini", cat: "Servizio pubblico", simbolo: "info", lat: 41.9388966, lon: 13.1486523, desc: "Punto informativo del Parco Naturale Regionale dei Monti Simbruini nell'abitato di Livata." },
    { id: "farmacia-livata", osmId: "node/1330864554", nome: "Farmacia di Monte Livata", cat: "Salute", simbolo: "farmacia", lat: 41.9381847, lon: 13.1510027, desc: "Presidio farmaceutico di Monte Livata." },
    { id: "fonte-acquaviva", osmId: "node/1970310708", nome: "Fonte Acquaviva (1.485 m)", cat: "Sorgente", simbolo: "fonte", lat: 41.9469769, lon: 13.1595303, desc: "Sorgente naturale di montagna lungo la strada verso Campo dell'Osso." },
    { id: "belvedere-monna-orso", osmId: "node/12650079076", nome: "Belvedere di Monna dell'Orso", cat: "Panorama", simbolo: "belvedere", lat: 41.9473886, lon: 13.1922432, desc: "Punto panoramico sul crinale di Monna dell'Orso." },
    { id: "area-giochi-anello", osmId: "node/2192656006", nome: "Anello · Area giochi", cat: "Area pubblica", simbolo: "parco", lat: 41.9397559, lon: 13.1485309, desc: "Area giochi pubblica nel cuore dell'Anello di Monte Livata." },
    { id: "picnic-campo-osso", osmId: "node/3084311518", nome: "Area picnic Campo dell'Osso", cat: "Area pubblica", simbolo: "parco", lat: 41.9476963, lon: 13.167772, desc: "Area picnic attrezzata sul margine del pianoro di Campo dell'Osso." },
    { id: "picnic-monna-orso", osmId: "node/1330030256", nome: "Area picnic e giochi Monna dell'Orso", cat: "Area pubblica", simbolo: "parco", lat: 41.9540243, lon: 13.1886049, desc: "Area picnic e spazio giochi nei pressi della partenza della seggiovia." },
    { id: "parcheggio-monna-orso", osmId: "node/14051943301", nome: "Parcheggio Monna dell'Orso", cat: "Parcheggio pubblico", simbolo: "parcheggio", lat: 41.9525057, lon: 13.1844015, desc: "Area di sosta pubblica a servizio degli impianti di Monna dell'Orso." },
  ];
  for (const sv of serviziSpec) {
    const pt = proj(sv.lat, sv.lon);
    hotspot.push({
      id: sv.id, nome: sv.nome, tipo: "servizio", simbolo: sv.simbolo,
      poly: cerchioPoly(pt[0], pt[1], 56), punto: pt, lat: sv.lat, lon: sv.lon,
    });
    schede[sv.id] = {
      id: sv.id, nome: sv.nome, categoria: sv.cat,
      sottotitolo: "Quota " + Math.round(dem.campione(sv.lat, sv.lon)) + " m s.l.m.",
      racconto: sv.desc,
      righe: [["Quota DEM", Math.round(dem.campione(sv.lat, sv.lon)) + " m"]],
      blocchi: sv.id === "centro-visite-livata" ? [bloccoWebcam] : [],
      fonti: [fonteOsm(sv.osmId)],
    };
  }

  // G. Sentieri escursionistici (18+ relazioni) e MTB (4 relazioni) nel bbox
  const sentieri = [];
  const seenRel = new Set();
  for (const el of osm.elements) {
    if (el.type !== "relation" || seenRel.has(el.id)) continue;
    seenRel.add(el.id);
    const t = el.tags || {};
    if (t.type !== "route" || (t.route !== "hiking" && t.route !== "mtb")) continue;
    const linee = [];
    for (const m of el.members || []) {
      if (m.type !== "way") continue;
      const wEl = ways.get(m.ref);
      if (!wEl) continue;
      for (const seg of clipLinee(wayCoords(wEl))) {
        linee.push(seg.map(([la, lo]) => proj(la, lo)));
      }
    }
    if (!linee.length) continue;
    const isMtb = t.route === "mtb";
    const ref = t.ref || "";
    const nome = t.name ? (ref && !t.name.includes(ref) ? ref + " · " + t.name : t.name) : (isMtb ? "Percorso MTB " + ref : "Sentiero " + (ref || el.id));
    const id = (isMtb ? "mtb-" : "sentiero-") + el.id;
    sentieri.push({ id, nome, route: t.route, ref, osmId: "relation/" + el.id, linee });
    hotspot.push({
      id, nome, tipo: isMtb ? "mtb" : "sentiero",
      linee, w: 20, mtb: isMtb,
    });
    schede[id] = {
      id, nome, categoria: isMtb ? "Percorso MTB" : "Sentiero escursionistico",
      sottotitolo: ref ? "Sigla " + ref + " · Monti Simbruini" : "Rete sentieristica dei Monti Simbruini",
      racconto: isMtb
        ? "Percorso ciclabile / mountain bike rilevato in OpenStreetMap nell'area di Monte Livata."
        : "Sentiero escursionistico della rete dei Monti Simbruini rilevato in OpenStreetMap nell'area di Monte Livata.",
      righe: [
        ["Tipo", isMtb ? "Mountain bike (route=mtb)" : "Escursionismo (route=hiking)"],
        ...(ref ? [["Sigla", ref]] : []),
        ["Tratti nell'area", String(linee.length)],
      ],
      blocchi: [],
      fonti: [fonteOsm("relation/" + el.id)],
    };
  }

  // Normalizza hotspot e schede al formato del viewer (icona, ic, categoria, sotto, descrizione, osm)
  for (const h of hotspot) {
    const sc = schede[h.id];
    if (h.simbolo && h.punto && h.tipo !== "pista") {
      h.icona = h.simbolo;
      h.ic = h.punto;
    }
    if (sc) {
      h.categoria = sc.categoria;
      h.sotto = sc.sottotitolo;
      sc.descrizione = sc.racconto;
      const osmF = sc.fonti?.find((f) => /openstreetmap\.org\/(node|way|relation)\/\d+/.test(f.u));
      if (osmF) {
        const m = osmF.u.match(/(node|way|relation)\/\d+/);
        if (m) sc.osm = m[0];
      }
    }
  }
  const out = {
    generato: new Date().toISOString().slice(0, 10),
    regione: "monte-livata",
    mpp: area.mpp,
    fonte: "OpenStreetMap (ODbL), Copernicus DEM GLO-30, Open-Meteo (CC BY 4.0)",
    webcam: WEBCAM,
    puntiMeteo: [
      { id: "livata", nome: "Livata", quota: 1339, lat: 41.93978, lon: 13.14658 },
      { id: "campo-osso", nome: "Campo dell'Osso", quota: 1547, lat: 41.94785, lon: 13.16560 },
      { id: "monna-orso", nome: "Monna dell'Orso", quota: 1758, lat: 41.94735, lon: 13.18750 },
    ],
    hotspot,
    schede,
  };
  writeFileSync(path.join(OUT, "dati", "info-livata.json"), JSON.stringify(out));
  const counts = {};
  for (const h of hotspot) counts[h.tipo] = (counts[h.tipo] || 0) + 1;
  console.log("Generato info-livata.json:", JSON.stringify(counts), "sentieri/mtb:", sentieri.length);
}

await generaCorniceEArea();
await generaQuoteEInfo();
