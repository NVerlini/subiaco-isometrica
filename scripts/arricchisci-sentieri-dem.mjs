/**
 * Sentieri e montagna: campiona il Copernicus DEM GLO-30 (tile N41 E013) lungo
 * i sentieri mappati di Subiaco e Monte Livata e scrive web/public/dati/sentieri-dem.json
 * con lunghezza, quote, dislivelli, tempo stimato (regola CAI/DAV), profilo e traccia per il GPX.
 *   node scripts/arricchisci-sentieri-dem.mjs
 * Copyright (c) 2026 NVerlini
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT, RAW } from "../pipeline/src/config.mjs";
import { apriDem } from "../pipeline/src/dem.mjs";
import { distanzaM, metricheTraccia, semplificaTraccia, concatenaVie } from "../web/src/sentieri-profilo.mjs";

const DATI = path.join(ROOT, "web", "public", "dati");
const leggi = (f) => JSON.parse(readFileSync(f, "utf8"));
const dem = await apriDem(path.join(RAW, "dem", "Copernicus_DSM_COG_10_N41_00_E013_00_DEM.tif"));
const PASSO_M = 20;

/** Infittisce a ~20 m e campiona il DEM: serve per metriche robuste. */
function campionaFitto(tratto) {
  const out = [];
  for (let i = 0; i < tratto.length; i++) {
    const p = tratto[i];
    if (i > 0) {
      const a = tratto[i - 1]; const d = distanzaM(a, p); const n = Math.floor(d / PASSO_M);
      for (let k = 1; k < n; k++) { const t = k / n; const la = a[0] + (p[0] - a[0]) * t; const lo = a[1] + (p[1] - a[1]) * t; out.push([la, lo, dem.campione(la, lo)]); }
    }
    out.push([p[0], p[1], dem.campione(p[0], p[1])]);
  }
  return out;
}
function elabora(vie) {
  const tratti = concatenaVie(vie).filter((t) => t.length >= 2);
  const m = metricheTraccia(tratti.map(campionaFitto));
  const traccia = tratti.map((t) => semplificaTraccia(t.map((p) => [p[0], p[1], 0]), 6)
    .map(([la, lo]) => [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5, Math.round(dem.campione(la, lo))]));
  return { ...m, traccia };
}

const out = { generato: new Date().toISOString().slice(0, 10), fonte: "Copernicus DEM GLO-30 (© DLR e Airbus, ESA) · tracciati © contributori OpenStreetMap (ODbL)", metodo: "Quote campionate ogni 20 m, dislivelli con isteresi di 4 m, tempo con la regola CAI/DAV (4 km/h in piano, 300 m/h in salita, 500 m/h in discesa).", sentieri: { subiaco: {}, "monte-livata": {} } };

// Relazioni complete in data/raw/dintorni/osm-rel (Subiaco e, dove presenti, Monte Livata)
const info = leggi(path.join(DATI, "info.json"));
function vieRelazione(id) {
  const f = path.join(RAW, "dintorni", "osm-rel", id + ".json");
  if (!existsSync(f)) return null;
  const full = leggi(f);
  const nodi = new Map(full.elements.filter((x) => x.type === "node").map((x) => [x.id, [x.lat, x.lon]]));
  const vie = new Map(full.elements.filter((x) => x.type === "way").map((x) => [x.id, x]));
  const rel = full.elements.find((x) => x.type === "relation" && x.id === id);
  if (!rel) return null;
  return rel.members.filter((m) => m.type === "way" && vie.has(m.ref)).map((m) => vie.get(m.ref).nodes.map((n) => nodi.get(n)).filter(Boolean));
}
const kmTot = (l) => l.reduce((s, v) => s + v.slice(1).reduce((a, p, i) => a + distanzaM(v[i], p), 0), 0) / 1000;
/** Cammini lunghi (es. E1, centinaia di km): si tengono solo i tratti dentro il riquadro dei dintorni. */
const RIQ_SUBIACO = { s: 41.85, n: 42.02, o: 12.98, e: 13.25 };
function ritaglia(linee, q) {
  const out = [];
  for (const l of linee) { let cur = []; for (const p of l) { if (p[0] >= q.s && p[0] <= q.n && p[1] >= q.o && p[1] <= q.e) cur.push(p); else { if (cur.length > 1) out.push(cur); cur = []; } } if (cur.length > 1) out.push(cur); }
  return out;
}
for (const h of info.hotspot.filter((x) => x.sentiero && !x.parco && /^sentiero-\d+$/.test(x.id))) {
  let linee = vieRelazione(Number(h.id.split("-")[1]));
  if (linee && kmTot(linee) > 60) linee = ritaglia(linee, RIQ_SUBIACO);
  if (!linee) { console.warn("manca", h.id); continue; }
  out.sentieri.subiaco[h.id] = { regione: "subiaco", nome: h.nome, ...elabora(linee) };
}
// Monte Livata: relazioni nel file OSM dell'area
const infoL = leggi(path.join(DATI, "info-livata.json"));
const osm = leggi(path.join(RAW, "monte-livata", "osm.json"));
const nodi = new Map(osm.elements.filter((x) => x.type === "node").map((x) => [x.id, [x.lat, x.lon]]));
const ways = new Map(osm.elements.filter((x) => x.type === "way").map((x) => [x.id, x]));
const wayCoords = (w) => (w.geometry ? w.geometry.map((p) => [p.lat, p.lon]) : (w.nodes || []).map((n) => nodi.get(n)).filter(Boolean));
for (const h of infoL.hotspot.filter((x) => x.tipo === "sentiero")) {
  const id = Number(h.id.split("-")[1]);
  // Geometria completa della relazione se scaricata, altrimenti le vie presenti nel file dell'area.
  let linee = vieRelazione(id);
  // Cammini lunghi (es. E1, centinaia di km): si tiene solo il tratto nell'area di Monte Livata.
  if (linee && kmTot(linee) > 60) linee = null;
  if (!linee) {
    const rel = osm.elements.find((x) => x.type === "relation" && x.id === id);
    if (!rel) { console.warn("manca relazione", id); continue; }
    linee = (rel.members || []).filter((m) => m.type === "way" && ways.has(m.ref)).map((m) => wayCoords(ways.get(m.ref)));
  }
  out.sentieri["monte-livata"][h.id] = { regione: "monte-livata", nome: h.nome, ...elabora(linee) };
}
const testo = JSON.stringify(out);
writeFileSync(path.join(DATI, "sentieri-dem.json"), testo);
const tutti = [...Object.values(out.sentieri.subiaco), ...Object.values(out.sentieri["monte-livata"])];
const n = tutti.length;
const senzaTraccia = JSON.stringify(tutti.map(({ traccia, ...r }) => r)).length;
console.log("sentieri:", n, "· file:", (testo.length / 1024).toFixed(1), "KB · metriche+profili:", (senzaTraccia / 1024).toFixed(1), "KB");
for (const v of tutti) console.log(v.regione, v.nome, v.lunghezzaKm + " km", "+" + v.dislivelloPosM, "-" + v.dislivelloNegM, v.quotaMinM + "-" + v.quotaMaxM, v.tempoMin + " min", "punti", v.traccia.reduce((s, t) => s + t.length, 0));
