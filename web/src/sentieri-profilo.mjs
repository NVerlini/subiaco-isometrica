/**
 * Sentieri e montagna: metriche altimetriche, profilo SVG e GPX 1.1.
 * Modulo puro, usato sia dallo script che campiona il DEM sia dal client.
 * Copyright (c) 2026 NVerlini
 */

const R = 6371008.8;
const rad = (g) => (g * Math.PI) / 180;

/** Distanza orizzontale (haversine) in metri tra due punti [lat, lon]. */
export function distanzaM(a, b) {
  const dLat = rad(b[0] - a[0]); const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Dislivello cumulato con isteresi: un cambio di quota conta solo quando supera
 * la soglia rispetto all'ultimo punto di riferimento, così il rumore del DEM
 * (pochi metri) non gonfia D+ e D-.
 */
export function dislivelli(quote, soglia = 4) {
  let pos = 0; let neg = 0;
  const q = quote.filter((x) => Number.isFinite(x));
  if (!q.length) return { pos: 0, neg: 0 };
  let rif = q[0];
  for (const x of q) {
    const d = x - rif;
    if (d >= soglia) { pos += d; rif = x; } else if (d <= -soglia) { neg -= d; rif = x; }
  }
  return { pos: Math.round(pos), neg: Math.round(neg) };
}

/**
 * Tempo di percorrenza (regola CAI/DAV usata nella segnaletica escursionistica):
 * piano 4 km/h; salita 300 m/h; discesa 500 m/h. Il tempo totale è il maggiore dei due
 * più metà del minore. Arrotondato a 5 minuti.
 */
export function tempoCai(km, dPos, dNeg) {
  const orizz = km / 4;
  const vert = dPos / 300 + dNeg / 500;
  const ore = Math.max(orizz, vert) + Math.min(orizz, vert) / 2;
  return Math.max(5, Math.round((ore * 60) / 5) * 5);
}

export function formatTempo(min, lang = "it") {
  const h = Math.floor(min / 60); const m = min % 60;
  if (!h) return m + " min";
  return h + " h" + (m ? " " + m + " min" : "");
}

/**
 * Metriche di un tracciato fatto di tratti [[lat, lon, ele], ...].
 * La distanza si somma dentro ogni tratto (i salti tra tratti non contano).
 */
export function metricheTraccia(tratti, { soglia = 4, puntiProfilo = 32 } = {}) {
  const serie = []; // [distM, ele]
  let dist = 0; let dPos = 0; let dNeg = 0;
  for (const tr of tratti) {
    if (!tr.length) continue;
    for (let i = 0; i < tr.length; i++) {
      if (i > 0) dist += distanzaM(tr[i - 1], tr[i]);
      serie.push([dist, tr[i][2]]);
    }
    const d = dislivelli(tr.map((p) => p[2]), soglia);
    dPos += d.pos; dNeg += d.neg;
  }
  const quote = serie.map((s) => s[1]).filter(Number.isFinite);
  const km = dist / 1000;
  const lunghezzaKm = Math.round(km * 10) / 10;
  return {
    lunghezzaKm,
    quotaMinM: quote.length ? Math.round(Math.min(...quote)) : null,
    quotaMaxM: quote.length ? Math.round(Math.max(...quote)) : null,
    dislivelloPosM: dPos,
    dislivelloNegM: dNeg,
    tempoMin: tempoCai(km, dPos, dNeg),
    profilo: ricampionaProfilo(serie, puntiProfilo),
  };
}

/** Profilo a passo costante: n coppie [distKm, eleM] interpolate linearmente. */
export function ricampionaProfilo(serie, n = 32) {
  const s = serie.filter((p) => Number.isFinite(p[1]));
  if (!s.length) return [];
  const tot = s[s.length - 1][0];
  if (tot <= 0 || s.length === 1) return [[0, Math.round(s[0][1])]];
  const out = []; let j = 0;
  for (let k = 0; k < n; k++) {
    const d = (tot * k) / (n - 1);
    while (j < s.length - 2 && s[j + 1][0] < d) j++;
    const [d0, e0] = s[j]; const [d1, e1] = s[j + 1];
    const t = d1 > d0 ? Math.min(1, Math.max(0, (d - d0) / (d1 - d0))) : 0;
    out.push([Math.round(d / 10) / 100, Math.round(e0 + (e1 - e0) * t)]);
  }
  return out;
}

const escXml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** GPX 1.1 standard con un tratto <trkseg> per ogni tratto del percorso. */
export function creaGpx({ nome, descrizione = "", link = "", tratti }) {
  const righe = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Subiaco Isometrica" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
    "  <metadata>", "    <name>" + escXml(nome) + "</name>",
    descrizione ? "    <desc>" + escXml(descrizione) + "</desc>" : null,
    "    <copyright author=\"OpenStreetMap contributors\"><license>https://opendatacommons.org/licenses/odbl/</license></copyright>",
    link ? '    <link href="' + escXml(link) + '"><text>OpenStreetMap</text></link>' : null,
    "  </metadata>", "  <trk>", "    <name>" + escXml(nome) + "</name>"].filter((x) => x !== null);
  for (const tr of tratti) {
    if (tr.length < 2) continue;
    righe.push("    <trkseg>");
    for (const [lat, lon, ele] of tr) {
      righe.push('      <trkpt lat="' + Number(lat).toFixed(6) + '" lon="' + Number(lon).toFixed(6) + '">' + (Number.isFinite(ele) ? "<ele>" + Math.round(ele) + "</ele>" : "") + "</trkpt>");
    }
    righe.push("    </trkseg>");
  }
  righe.push("  </trk>", "</gpx>", "");
  return righe.join("\n");
}

/** Nome file sicuro: «Monte Livata · Sentiero 661B» → monte-livata-sentiero-661b.gpx */
export function nomeFileGpx(regione, nome) {
  const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const r = slug(regione) || "subiaco"; let n = slug(nome) || "sentiero";
  if (!n.startsWith("sentiero") && !n.startsWith("percorso")) n = "sentiero-" + n;
  return (r + "-" + n).slice(0, 90).replace(/-+$/, "") + ".gpx";
}

/** Profilo altimetrico in SVG inline (nessuna libreria). Gestisce percorsi piatti o brevi. */
export function svgProfilo(profilo, { lang = "it", larghezza = 300, altezza = 120, quotaMin = null, quotaMax = null } = {}) {
  const p = (profilo ?? []).filter((x) => Number.isFinite(x[0]) && Number.isFinite(x[1]));
  const titolo = lang === "en" ? "Elevation profile" : "Profilo altimetrico";
  if (!p.length) return "";
  const pts = p.length === 1 ? [p[0], [p[0][0] + 0.01, p[0][1]]] : p;
  const ml = 48; const mr = 8; const mt = 10; const mb = 22;
  const w = larghezza - ml - mr; const h = altezza - mt - mb;
  const dMax = pts[pts.length - 1][0] || 1;
  // Le etichette usano min/max reali del tracciato (non solo dei punti del profilo ricampionato).
  let eMin = Math.min(...pts.map((x) => x[1]), ...(Number.isFinite(quotaMin) ? [quotaMin] : []));
  let eMax = Math.max(...pts.map((x) => x[1]), ...(Number.isFinite(quotaMax) ? [quotaMax] : []));
  const minReale = eMin; const maxReale = eMax;
  if (eMax - eMin < 20) { const c = (eMax + eMin) / 2; eMin = c - 10; eMax = c + 10; }
  const X = (d) => ml + (d / dMax) * w;
  const Y = (e) => mt + (1 - (e - eMin) / (eMax - eMin)) * h;
  const linea = pts.map((q, i) => (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1)).join(" ");
  const area = linea + " L" + X(dMax).toFixed(1) + " " + (mt + h) + " L" + X(0).toFixed(1) + " " + (mt + h) + " Z";
  const km = (d) => (lang === "en" ? d.toFixed(1) : d.toFixed(1).replace(".", ","));
  const desc = (lang === "en" ? "Distance " : "Distanza ") + km(dMax) + " km, " + (lang === "en" ? "elevation " : "quota ") + minReale + "–" + maxReale + " m";
  return '<svg class="profilo-svg" viewBox="0 0 ' + larghezza + " " + altezza + '" role="img" aria-label="' + titolo + ": " + desc + '" xmlns="http://www.w3.org/2000/svg">' +
    "<title>" + titolo + "</title>" +
    '<line class="asse" x1="' + ml + '" y1="' + (mt + h) + '" x2="' + (ml + w) + '" y2="' + (mt + h) + '"/>' +
    '<line class="griglia" x1="' + ml + '" y1="' + Y(maxReale).toFixed(1) + '" x2="' + (ml + w) + '" y2="' + Y(maxReale).toFixed(1) + '"/>' +
    '<line class="griglia" x1="' + ml + '" y1="' + Y(minReale).toFixed(1) + '" x2="' + (ml + w) + '" y2="' + Y(minReale).toFixed(1) + '"/>' +
    '<path class="area" d="' + area + '"/><path class="curva" d="' + linea + '"/>' +
    '<text class="etq" x="' + (ml - 4) + '" y="' + (Y(maxReale) + 3).toFixed(1) + '" text-anchor="end">' + maxReale + " m</text>" +
    '<text class="etq" x="' + (ml - 4) + '" y="' + (Y(minReale) + 3).toFixed(1) + '" text-anchor="end">' + minReale + " m</text>" +
    '<text class="etq" x="' + ml + '" y="' + (altezza - 6) + '" text-anchor="start">0</text>' +
    '<text class="etq" x="' + (ml + w) + '" y="' + (altezza - 6) + '" text-anchor="end">' + km(dMax) + " km</text>" +
    "</svg>";
}

/** Douglas–Peucker approssimato in metri su [lat, lon, ele]. */
export function semplificaTraccia(punti, tolleranzaM = 6) {
  if (punti.length < 3) return punti.slice();
  // Anello chiuso: si semplificano le due metà, altrimenti il tracciato collasserebbe.
  if (punti.length > 4 && distanzaM(punti[0], punti[punti.length - 1]) < tolleranzaM) {
    const k = Math.floor(punti.length / 2);
    return [...semplificaTraccia(punti.slice(0, k + 1), tolleranzaM).slice(0, -1), ...semplificaTraccia(punti.slice(k), tolleranzaM)];
  }
  const lat0 = rad(punti[0][0]);
  const xy = punti.map((p) => [rad(p[1]) * R * Math.cos(lat0), rad(p[0]) * R]);
  const tieni = new Uint8Array(punti.length); tieni[0] = 1; tieni[punti.length - 1] = 1;
  const pila = [[0, punti.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop(); let dMax = 0; let k = -1;
    const [ax, ay] = xy[a]; const [bx, by] = xy[b]; const L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - xy[i][1]) - (ax - xy[i][0]) * (by - ay)) / L;
      if (d > dMax) { dMax = d; k = i; }
    }
    if (dMax > tolleranzaM && k > 0) { tieni[k] = 1; pila.push([a, k], [k, b]); }
  }
  return punti.filter((_, i) => tieni[i]);
}

/** Unisce le vie di una relazione in tratti continui, girandole se serve. */
export function concatenaVie(vie) {
  const tratti = [];
  const ugu = (a, b) => a && b && Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
  for (const v0 of vie) {
    if (!v0 || v0.length < 2) continue;
    let v = v0.slice();
    const cur = tratti[tratti.length - 1];
    if (cur) {
      const fine = cur[cur.length - 1]; const inizio = cur[0];
      if (ugu(fine, v[0])) { cur.push(...v.slice(1)); continue; }
      if (ugu(fine, v[v.length - 1])) { cur.push(...v.reverse().slice(1)); continue; }
      if (ugu(inizio, v[v.length - 1])) { cur.unshift(...v.slice(0, -1)); continue; }
      if (ugu(inizio, v[0])) { cur.unshift(...v.reverse().slice(0, -1)); continue; }
    }
    tratti.push(v);
  }
  return tratti;
}
