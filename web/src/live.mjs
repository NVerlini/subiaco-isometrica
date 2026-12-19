/**
 * Logica del livello «Dal vivo» (attivo all'avvio):
 * - Bus Cotral reali su tutte le tratte da/per Subiaco e Monte Livata (GTFS-RT via BusOne).
 * - Stazione Spaziale Internazionale (Where The ISS At) e satelliti CelesTrak (SGP4 nel browser).
 * Nessun proxy, degradazione silenziosa se una sorgente esterna non risponde.
 * Copyright (c) 2026 NVerlini
 */

import {
  json2satrec, propagate, gstime, eciToEcf, eciToGeodetic, ecfToLookAngles,
  degreesLat, degreesLong, radiansToDegrees, degreesToRadians,
} from "satellite.js";

export const URL_COTRAL_LIVE = "https://proxy.busone.app/cotral/gtfs-rt/vehicle-positions.json";
export const URL_ISS_LIVE = "https://api.wheretheiss.at/v1/satellites/25544";
export const HEADER_BUSONE_BROWSER = {
  "X-BusOne-Client": "subiaco-isometrica",
  "X-BusOne-Use": "nonprofit",
};

/** Coordinate di riferimento (osservatore) per ciascuna area dipinta. */
export const OSSERVATORI = {
  subiaco: { id: "subiaco", nome: "Subiaco", lat: 41.926, lon: 13.095, altKm: 0.408, quotaM: 408 },
  "monte-livata": { id: "monte-livata", nome: "Monte Livata", lat: 41.946, lon: 13.168, altKm: 1.4, quotaM: 1400 },
};

/** Finestre geografiche [S, W, N, E] delle mappe dipinte. */
export const BBOX_MAPPE = {
  subiaco: [41.9145, 13.08, 41.932, 13.1215],
  "monte-livata": [41.936, 13.1435, 41.9545, 13.194],
};

const RAGGIO_TERRA_KM = 6371.0088;
const PUNTI_CARDINALI = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

export function osservatorePer(regione) {
  return OSSERVATORI[regione] ?? OSSERVATORI.subiaco;
}

export function bboxPer(regione) {
  return BBOX_MAPPE[regione] ?? BBOX_MAPPE.subiaco;
}

export function nelBbox(lat, lon, bbox) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Array.isArray(bbox)) return false;
  const [s, w, n, e] = bbox;
  return lat >= s && lat <= n && lon >= w && lon <= e;
}

/** Distanza ortodromica (Haversine) in chilometri tra due punti WGS84. */
export function distanzaKm(lat1, lon1, lat2, lon2) {
  const f1 = (lat1 * Math.PI) / 180;
  const f2 = (lat2 * Math.PI) / 180;
  const df = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return 2 * RAGGIO_TERRA_KM * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/** Azimut iniziale (0° = Nord, 90° = Est, 180° = Sud, 270° = Ovest). */
export function azimutGradi(lat1, lon1, lat2, lon2) {
  const f1 = (lat1 * Math.PI) / 180;
  const f2 = (lat2 * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function direzioneCardinale(gradi) {
  if (!Number.isFinite(gradi)) return "";
  const idx = Math.round((((gradi % 360) + 360) % 360) / 45) % 8;
  return PUNTI_CARDINALI[idx];
}

/** Formatta un numero con virgola italiana (es. 6,2). */
export function numeroIt(valore, decimali = 1) {
  if (!Number.isFinite(valore)) return "–";
  return valore.toFixed(decimali).replace(".", ",");
}

/** Formatta un timestamp Unix (in secondi o ms) in HH:MM Europe/Rome. */
export function oraRoma(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const ms = n < 1e12 ? n * 1000 : n;
  try {
    return new Intl.DateTimeFormat("it-IT", {
      timeZone: "Europe/Rome",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

/**
 * Determina la rotta geografica (0–360°) di un bus usando:
 * 1) il campo bearing GPS se valido;
 * 2) il vettore di spostamento rispetto alla posizione precedente (se mosso di almeno 5 m);
 * 3) la direzione di marcia lungo l'asse della valle come ripiego.
 */
export function calcolaRottaBus(bus, precedente = null) {
  if (Number.isFinite(bus?.rotta) && bus.rotta >= 0 && bus.rotta <= 360 && !(bus.rotta === 0 && !bus.velocitaKmh)) {
    return bus.rotta;
  }
  if (precedente && Number.isFinite(precedente.lat) && Number.isFinite(precedente.lon)) {
    const spostKm = distanzaKm(precedente.lat, precedente.lon, bus.lat, bus.lon);
    if (spostKm >= 0.005) {
      return azimutGradi(precedente.lat, precedente.lon, bus.lat, bus.lon);
    }
    if (Number.isFinite(precedente.rottaCalcolata)) return precedente.rottaCalcolata;
  }
  return 110;
}

/**
 * Calcola la posizione (x, y) sul bordo del viewport per un indicatore direzionale
 * dato un azimut geografico (0° = N, 90° = E) e l'heading della camera isometrica.
 */
export function puntoSulBordo(larghezza, altezza, azimutDeg, headingDeg = 0, margini = {}) {
  const sx = margini.sinistra ?? 16;
  const dx = margini.destra ?? 16;
  const alto = margini.alto ?? 72;
  const basso = margini.basso ?? 66;
  const cx = larghezza / 2;
  const cy = altezza / 2;
  const ang = ((azimutDeg - headingDeg) * Math.PI) / 180;
  const vx = Math.sin(ang);
  const vy = -Math.cos(ang);

  const halfW = Math.max(40, (larghezza - sx - dx) / 2);
  const halfH = Math.max(40, (altezza - alto - basso) / 2);
  const midX = sx + halfW;
  const midY = alto + halfH;

  const tx = Math.abs(vx) > 1e-6 ? (vx > 0 ? (midX + halfW - cx) / vx : (midX - halfW - cx) / vx) : Infinity;
  const ty = Math.abs(vy) > 1e-6 ? (vy > 0 ? (midY + halfH - cy) / vy : (midY - halfH - cy) / vy) : Infinity;
  const t = Math.min(Math.abs(tx), Math.abs(ty));
  const x = Math.min(midX + halfW, Math.max(midX - halfW, cx + vx * t));
  const y = Math.min(midY + halfH, Math.max(midY - halfH, cy + vy * t));
  const angoloFreccia = (Math.atan2(vx, -vy) * 180) / Math.PI;
  return { x, y, angoloFreccia };
}

/**
 * Proietta un oggetto celeste (ISS o satellite ad alta elevazione) sulla volta del cielo
 * sopra la mappa dipinta: allo zenit (90°) è al centro, a 25° scorre verso il margine del cielo.
 */
export function proiettaVoltaCeleste(larghezza, altezza, azimutDeg, elevazioneDeg, headingDeg = 0) {
  const el = Math.max(0, Math.min(90, Number(elevazioneDeg) || 0));
  const rNorm = Math.cos((el * Math.PI) / 180);
  const raggioX = Math.max(80, larghezza * 0.38);
  const raggioY = Math.max(80, altezza * 0.34);
  const ang = ((azimutDeg - headingDeg) * Math.PI) / 180;
  const x = larghezza / 2 + Math.sin(ang) * rNorm * raggioX;
  const y = altezza * 0.46 - Math.cos(ang) * rNorm * raggioY;
  return {
    x: Math.max(48, Math.min(larghezza - 48, x)),
    y: Math.max(76, Math.min(altezza - 86, y)),
  };
}

/**
 * Classifica i bus Cotral dal feed GTFS-RT vehicle-positions.json rispetto a Subiaco / Monte Livata.
 */
export function classificaBusCotral(feed, lookup, regione = "subiaco", opt = {}) {
  const raggioBordoKm = opt.raggioBordoKm ?? 15;
  const raggioAreaKm = opt.raggioAreaKm ?? 35;
  const raggioLineaMaxKm = opt.raggioLineaMaxKm ?? 85;
  const obs = osservatorePer(regione);
  const bbox = bboxPer(regione);
  const linee = lookup?.linee ?? {};
  const fermate = lookup?.fermate ?? {};
  const entita = Array.isArray(feed?.entity) ? feed.entity : [];

  const risultati = [];
  for (const e of entita) {
    const v = e?.vehicle;
    const pos = v?.position;
    const lat = Number(pos?.latitude);
    const lon = Number(pos?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const routeId = v?.trip?.route_id != null ? String(v.trip.route_id) : "";
    const linea = routeId ? linee[routeId] ?? null : null;
    const distSubiaco = distanzaKm(OSSERVATORI.subiaco.lat, OSSERVATORI.subiaco.lon, lat, lon);
    const distObs = distanzaKm(obs.lat, obs.lon, lat, lon);
    const inMappa = nelBbox(lat, lon, bbox);

    const suLineaSubiaco = Boolean(linea) && distSubiaco <= raggioLineaMaxKm;
    const vicinoZona = distObs <= raggioBordoKm || distSubiaco <= raggioBordoKm;
    const nelCorridoio = Boolean(linea) || distSubiaco <= raggioAreaKm;
    if (!inMappa && !suLineaSubiaco && !vicinoZona) continue;
    if (!inMappa && !suLineaSubiaco && !nelCorridoio) continue;

    const az = azimutGradi(obs.lat, obs.lon, lat, lon);
    const card = direzioneCardinale(az);
    const velRaw = Number(pos?.speed);
    const velocitaKmh = Number.isFinite(velRaw) && velRaw > 0 ? Math.round(velRaw) : null;
    const rotta = pos?.bearing != null && Number.isFinite(Number(pos.bearing)) ? Number(pos.bearing) : null;
    const stopId = v?.stop_id != null ? String(v.stop_id) : "";
    const fermata = stopId && fermate[stopId] ? fermate[stopId].n : "";
    const ts = Number(v?.timestamp ?? feed?.header?.timestamp ?? 0);

    risultati.push({
      id: String(v?.vehicle?.id ?? e?.id ?? routeId + "_" + lat.toFixed(4)),
      etichetta: String(v?.vehicle?.label ?? v?.vehicle?.id ?? ""),
      routeId,
      codiceLinea: linea?.c ?? "",
      nomeLinea: linea?.n ?? (routeId ? `Linea ${routeId}` : "Corsa Cotral"),
      suLineaSubiaco: Boolean(linea),
      lat,
      lon,
      rotta,
      velocitaKmh,
      fermata,
      ora: oraRoma(ts),
      timestamp: ts,
      distanzaKm: distObs,
      azimut: az,
      cardinale: card,
      inMappa,
      sulBordo: !inMappa && distObs <= raggioBordoKm,
    });
  }

  risultati.sort((a, b) => {
    if (a.inMappa !== b.inMappa) return a.inMappa ? -1 : 1;
    if (a.suLineaSubiaco !== b.suLineaSubiaco) return a.suLineaSubiaco ? -1 : 1;
    return a.distanzaKm - b.distanzaKm;
  });

  return {
    totaleFeed: entita.length,
    inMappa: risultati.filter((b) => b.inMappa),
    sulBordo: risultati.filter((b) => b.sulBordo).slice(0, 4),
    tutti: risultati,
  };
}

/**
 * Analizza la posizione live della ISS da api.wheretheiss.at/v1/satellites/25544,
 * includendo una stima geometrica dell'elevazione sull'orizzonte locale.
 */
export function analizzaIss(dato, regione = "subiaco") {
  const lat = Number(dato?.latitude);
  const lon = Number(dato?.longitude);
  const altKm = Number(dato?.altitude);
  const velKmh = Number(dato?.velocity);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const obs = osservatorePer(regione);
  const bbox = bboxPer(regione);
  const distKm = distanzaKm(obs.lat, obs.lon, lat, lon);
  const az = azimutGradi(obs.lat, obs.lon, lat, lon);
  const improntaKm = Number(dato?.footprint);
  const raggioImpronta = Number.isFinite(improntaKm) && improntaKm > 0 ? improntaKm / 2 : 2200;
  const inImpronta = distKm <= raggioImpronta;
  const sopraItalia = distKm <= 600;
  const visRaw = String(dato?.visibility ?? "").toLowerCase();
  const visibilita = visRaw === "daylight" ? "al sole" : visRaw === "eclipsed" ? "in ombra" : "";

  // Elevazione geometrica approssimata sull'orizzonte locale (gradi)
  const h = Number.isFinite(altKm) && altKm > 0 ? altKm : 420;
  const psi = distKm / RAGGIO_TERRA_KM;
  const num = (RAGGIO_TERRA_KM + h) * Math.cos(psi) - RAGGIO_TERRA_KM;
  const den = (RAGGIO_TERRA_KM + h) * Math.sin(psi);
  const elevazione = distKm < 1 ? 90 : (Math.atan2(num, Math.max(1e-6, den)) * 180) / Math.PI;

  return {
    id: "iss",
    nome: "ISS",
    lat,
    lon,
    altKm: Number.isFinite(altKm) ? altKm : null,
    velKmh: Number.isFinite(velKmh) ? velKmh : null,
    distanzaKm: distKm,
    azimut: az,
    elevazione,
    cardinale: direzioneCardinale(az),
    visibilita,
    inImpronta,
    sopraItalia,
    inCielo: inImpronta || elevazione >= 15,
    inMappa: nelBbox(lat, lon, bbox),
    ora: oraRoma(dato?.timestamp),
  };
}

/**
 * Prepara i record SGP4 a partire dal JSON compatto web/public/dati/satelliti.json.
 */
export function preparaSatelliti(datiJson) {
  const lista = Array.isArray(datiJson?.oggetti) ? datiJson.oggetti : [];
  const out = [];
  for (const omm of lista) {
    try {
      const satrec = json2satrec(omm);
      if (!satrec || satrec.error) continue;
      out.push({
        id: Number(omm.NORAD_CAT_ID),
        nome: pulisciNomeSatellite(omm.OBJECT_NAME),
        gruppo: omm.g === "s" ? "stazione" : "visibile",
        satrec,
      });
    } catch {
      // Ignora eventuali record malformati
    }
  }
  return out;
}

export function pulisciNomeSatellite(nome) {
  return String(nome ?? "").trim().replace(/\s+/g, " ");
}

/**
 * Propaga in SGP4 tutti i satelliti preparati per un dato istante rispetto a Subiaco o Monte Livata,
 * calcolando anche la direzione di moto reale nel cielo (rottaCielo) e i passaggi alti (>= 25°).
 */
export function calcolaSatelliti(satelliti, data = new Date(), regione = "subiaco", opt = {}) {
  const minElevazione = opt.minElevazione ?? 10;
  const minElevazioneCielo = opt.minElevazioneCielo ?? 25;
  const limite = opt.limite ?? 6;
  const obs = osservatorePer(regione);
  const bbox = bboxPer(regione);
  const observerGd = {
    longitude: degreesToRadians(obs.lon),
    latitude: degreesToRadians(obs.lat),
    height: obs.altKm,
  };
  const gmst = gstime(data);
  const dataDopo = new Date(data.getTime() + 8000);
  const gmstDopo = gstime(dataDopo);

  const sopraOrizzonte = [];
  const inMappa = [];
  const inCielo = [];

  for (const sat of satelliti) {
    let pv;
    try { pv = propagate(sat.satrec, data); } catch { continue; }
    if (!pv || !pv.position || typeof pv.position === "boolean") continue;
    const posEcf = eciToEcf(pv.position, gmst);
    const look = ecfToLookAngles(observerGd, posEcf);
    const elDeg = radiansToDegrees(look.elevation);
    if (!Number.isFinite(elDeg) || elDeg < minElevazione) continue;

    const azDeg = ((radiansToDegrees(look.azimuth) % 360) + 360) % 360;
    const geo = eciToGeodetic(pv.position, gmst);
    const lat = degreesLat(geo.latitude);
    const lon = degreesLong(geo.longitude);
    const altKm = geo.height;
    const dentro = nelBbox(lat, lon, bbox);

    // Calcola la direzione del moto nel cielo 8 secondi dopo
    let rottaCielo = 45;
    try {
      const pv2 = propagate(sat.satrec, dataDopo);
      if (pv2?.position && typeof pv2.position !== "boolean") {
        const geo2 = eciToGeodetic(pv2.position, gmstDopo);
        const lat2 = degreesLat(geo2.latitude);
        const lon2 = degreesLong(geo2.longitude);
        rottaCielo = azimutGradi(lat, lon, lat2, lon2);
      }
    } catch { /* mantieni default */ }

    const voce = {
      id: sat.id,
      nome: sat.nome,
      gruppo: sat.gruppo,
      elevazione: elDeg,
      azimut: azDeg,
      rottaCielo,
      cardinale: direzioneCardinale(azDeg),
      altKm: Number.isFinite(altKm) ? altKm : null,
      distanzaKm: Number.isFinite(look.rangeSat) ? look.rangeSat : null,
      lat,
      lon,
      sopraTesta: elDeg >= 60,
      inMappa: dentro,
      inCielo: dentro || elDeg >= minElevazioneCielo,
    };
    sopraOrizzonte.push(voce);
    if (dentro) inMappa.push(voce);
    if (voce.inCielo) inCielo.push(voce);
  }

  sopraOrizzonte.sort((a, b) => b.elevazione - a.elevazione);
  inCielo.sort((a, b) => b.elevazione - a.elevazione);
  return {
    totaleOrizzonte: sopraOrizzonte.length,
    visibili: sopraOrizzonte.slice(0, limite),
    principale: sopraOrizzonte[0] ?? null,
    inMappa,
    inCielo: inCielo.slice(0, 3),
  };
}

export const LUNGHEZZA_BUS_M = 12;
export const APERTURA_ISS_M = 109;
export const APERTURA_SAT_M = 16;

/**
 * Converte una dimensione fisica reale (metri) in pixel su schermo
 * in base alla scala corrente della mappa (pxPerMetro).
 */
export function scalaMetriInPixel(pxPerMetro, metriReali, opt = {}) {
  const minPx = opt.minPx ?? 6;
  const maxPx = opt.maxPx ?? 160;
  const fattore = opt.fattore ?? 1;
  const px = Number.isFinite(pxPerMetro) && pxPerMetro > 0 ? pxPerMetro * metriReali * fattore : minPx;
  return Math.max(minPx, Math.min(maxPx, px));
}

/**
 * Aggancia una posizione GPS (lat, lon) al segmento stradale più vicino nei tracciati Cotral
 * entro maxDistM metri, restituendo coordinate sulla carreggiata e la tangente stradale coerente
 * con la direzione di marcia del bus.
 */
export function agganciaStrada(lat, lon, tracciati, rottaPreferita = null, maxDistM = 45) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Array.isArray(tracciati) || tracciati.length === 0) {
    return { lat, lon, rotta: rottaPreferita, agganciato: false, distanzaM: Infinity };
  }
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat;

  let bestDist2 = Infinity;
  let bestLat = lat;
  let bestLon = lon;
  let bestTangente = rottaPreferita;

  for (const linea of tracciati) {
    if (!Array.isArray(linea) || linea.length < 2) continue;
    for (let i = 0; i < linea.length - 1; i++) {
      const [aLat, aLon] = linea[i];
      const [bLat, bLon] = linea[i + 1];
      const ax = (aLon - lon) * mPerDegLon;
      const ay = (aLat - lat) * mPerDegLat;
      const bx = (bLon - lon) * mPerDegLon;
      const by = (bLat - lat) * mPerDegLat;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-4) continue;
      let t = -(ax * dx + ay * dy) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d2 = px * px + py * py;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        bestLat = aLat + t * (bLat - aLat);
        bestLon = aLon + t * (bLon - aLon);
        bestTangente = azimutGradi(aLat, aLon, bLat, bLon);
      }
    }
  }

  const distM = Math.sqrt(bestDist2);
  if (distM > maxDistM || !Number.isFinite(distM)) {
    return { lat, lon, rotta: rottaPreferita, agganciato: false, distanzaM: distM };
  }

  let rottaFinale = bestTangente;
  if (Number.isFinite(rottaPreferita) && Number.isFinite(bestTangente)) {
    const diff = Math.abs((((bestTangente - rottaPreferita) + 540) % 360) - 180);
    if (diff > 90) rottaFinale = (bestTangente + 180) % 360;
  }

  return { lat: bestLat, lon: bestLon, rotta: rottaFinale, agganciato: true, distanzaM: distM };
}

/**
 * Converte azimut ed elevazione di un satellite/ISS nella volta del cielo
 * in una coordinata geografica (lat, lon) ancorata al mondo della mappa dipinta.
 * In questo modo pan e zoom muovono l'oggetto insieme alla mappa, mai fisso sullo schermo.
 */
export function coordVoltaCeleste(regione, azimutDeg, elevazioneDeg) {
  const obs = osservatorePer(regione);
  const [s, w, n, e] = bboxPer(regione);
  const halfLat = ((n - s) / 2) * 0.72;
  const halfLon = ((e - w) / 2) * 0.72;
  const el = Math.max(15, Math.min(90, Number(elevazioneDeg) || 45));
  const rNorm = Math.cos((el * Math.PI) / 180);
  const rad = (azimutDeg * Math.PI) / 180;
  return {
    lat: obs.lat + Math.cos(rad) * rNorm * halfLat,
    lon: obs.lon + Math.sin(rad) * rNorm * halfLon,
  };
}

/**
 * Interpola linearmente una posizione geografica (lat, lon) tra due istanti di aggiornamento,
 * evitando qualunque CSS transition su coordinate schermo durante pan/zoom.
 */
export function interpolaPosizione(stato, oraMs) {
  if (!stato) return null;
  const dur = Math.max(1, Number(stato.durataMs) || 1);
  const t = Math.max(0, Math.min(1, (oraMs - stato.t0) / dur));
  return {
    lat: stato.daLat + (stato.aLat - stato.daLat) * t,
    lon: stato.daLon + (stato.aLon - stato.daLon) * t,
  };
}
