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

export const URL_BUS_PROXY = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/bus";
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
 * Dimensione su schermo del bus (px) proporzionale allo zoom della mappa.
 * Sopra la soglia il bus è in scala reale (12 m); a zoom panoramico, dove 12 m
 * varrebbero meno di un pixel, una curva morbida (radice della somma dei quadrati)
 * lo tiene piccolo ma leggibile (pavimento ~4 px) invece del vecchio minimo fisso
 * che lo faceva sembrare lungo centinaia di metri sopra gli isolati.
 */
export function scalaBusZoom(pxPerMetro, opt = {}) {
  const pavimento = opt.pavimentoPx ?? 4;
  const maxPx = opt.maxPx ?? 108;
  const reale = Number.isFinite(pxPerMetro) && pxPerMetro > 0 ? pxPerMetro * LUNGHEZZA_BUS_M : 0;
  return Math.min(maxPx, Math.sqrt(reale * reale + pavimento * pavimento));
}

/**
 * Differenza angolare minima con segno in (-180, +180] gradi.
 */
export function diffAngoloMinimo(daDeg, aDeg) {
  if (!Number.isFinite(daDeg) || !Number.isFinite(aDeg)) return 0;
  let d = (((aDeg - daDeg) % 360) + 540) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Interpolazione angolare fluida lungo l'arco più breve (0 <= fattore <= 1).
 */
export function interpolaAngolo(daDeg, aDeg, fattore = 0.35) {
  if (!Number.isFinite(aDeg)) return Number.isFinite(daDeg) ? ((daDeg % 360) + 360) % 360 : 0;
  if (!Number.isFinite(daDeg)) return ((aDeg % 360) + 360) % 360;
  const f = Math.max(0, Math.min(1, Number(fattore) || 0));
  return (((daDeg + diffAngoloMinimo(daDeg, aDeg) * f) % 360) + 360) % 360;
}

function distPianaM(lat1, lon1, lat2, lon2) {
  const cosLat = Math.cos((((lat1 + lat2) * 0.5) * Math.PI) / 180);
  const dy = (lat2 - lat1) * 111320;
  const dx = (lon2 - lon1) * 111320 * cosLat;
  return Math.hypot(dx, dy);
}

/**
 * Prepara una rete stradale indicizzata a partire da un elenco di polilinee [[lat, lon], ...]:
 * - precalcola le distanze cumulative lungo ciascuna polilinea;
 * - costruisce il grafo delle giunzioni tra polilinee contigue (entro raggioGiunzioneM)
 *   per far proseguire i bus lungo le strade anche attraverso incroci e tratti OSM consecutivi.
 */
export function preparaReteStradale(tracciati, opt = {}) {
  const linee = [];
  if (!Array.isArray(tracciati)) return { linee, giunzioni: [], principaleFino: 0 };
  const principaleFino = Number.isFinite(opt.principali) ? opt.principali : tracciati.length;
  const raggioGiunzioneM = opt.raggioGiunzioneM ?? 14;

  for (let idx = 0; idx < tracciati.length; idx++) {
    const raw = tracciati[idx];
    if (!Array.isArray(raw) || raw.length < 2) continue;
    const punti = [];
    const cumDist = [0];
    let acc = 0;
    for (let i = 0; i < raw.length; i++) {
      const pt = raw[i];
      if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (punti.length > 0) {
        const prev = punti[punti.length - 1];
        const d = distPianaM(prev[0], prev[1], pt[0], pt[1]);
        if (d < 0.05) continue;
        acc += d;
        cumDist.push(acc);
      }
      punti.push([pt[0], pt[1]]);
    }
    if (punti.length >= 2) {
      linee.push({
        idx: linee.length,
        punti,
        cumDist,
        lunghezzaM: acc,
        principale: idx < principaleFino,
      });
    }
  }

  // Indice spaziale a griglia (~20 m) per collegare vertici condivisi o vicini tra polilinee diverse
  const cellDeg = 0.0002;
  const griglia = new Map();
  const aggiungiCella = (lat, lon, voce) => {
    const cx = Math.floor(lon / cellDeg);
    const cy = Math.floor(lat / cellDeg);
    const k = cx + "," + cy;
    let arr = griglia.get(k);
    if (!arr) { arr = []; griglia.set(k, arr); }
    arr.push(voce);
  };

  for (const l of linee) {
    for (let v = 0; v < l.punti.length; v++) {
      aggiungiCella(l.punti[v][0], l.punti[v][1], {
        lineaIdx: l.idx,
        vertIdx: v,
        distM: l.cumDist[v],
        lat: l.punti[v][0],
        lon: l.punti[v][1],
      });
    }
  }

  const giunzioni = Array.from({ length: linee.length }, () => []);
  const coppieViste = new Set();

  for (const l of linee) {
    for (let v = 0; v < l.punti.length; v++) {
      const [lat, lon] = l.punti[v];
      const cx = Math.floor(lon / cellDeg);
      const cy = Math.floor(lat / cellDeg);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const vicini = griglia.get((cx + dx) + "," + (cy + dy));
          if (!vicini) continue;
          for (const u of vicini) {
            if (u.lineaIdx <= l.idx) continue;
            const d = distPianaM(lat, lon, u.lat, u.lon);
            if (d > raggioGiunzioneM) continue;
            const key = l.idx + ":" + v + "-" + u.lineaIdx + ":" + u.vertIdx;
            if (coppieViste.has(key)) continue;
            coppieViste.add(key);
            giunzioni[l.idx].push({ daDistM: l.cumDist[v], aLineaIdx: u.lineaIdx, aDistM: u.distM, costoM: d });
            giunzioni[u.lineaIdx].push({ daDistM: u.distM, aLineaIdx: l.idx, aDistM: l.cumDist[v], costoM: d });
          }
        }
      }
    }
  }

  return { linee, giunzioni, principaleFino };
}

function normalizzaRete(tracciatiORete) {
  if (!tracciatiORete) return null;
  if (Array.isArray(tracciatiORete.linee) && Array.isArray(tracciatiORete.giunzioni)) return tracciatiORete;
  if (Array.isArray(tracciatiORete)) return preparaReteStradale(tracciatiORete);
  return null;
}

/**
 * Aggancia una posizione GPS (lat, lon) al segmento stradale più vicino nella rete
 * entro maxDistM metri, restituendo coordinate sulla carreggiata, indice polilinea,
 * distanza cumulativa distM e tangente stradale coerente con la direzione di marcia del bus.
 */
export const PENALITA_VICOLO_M = 15;
export const RAGGIO_RECUPERO_PRINCIPALE_M = 120;

export function agganciaStrada(lat, lon, tracciatiORete, rottaPreferita = null, maxDistM = 45, soloPrincipali = false) {
  const rete = normalizzaRete(tracciatiORete);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !rete || rete.linee.length === 0) {
    return {
      lat, lon, rotta: rottaPreferita, agganciato: false,
      distanzaM: Infinity, stradaIdx: -1, distM: 0, direzioneStrada: rottaPreferita,
    };
  }
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat;

  let bestScore = Infinity;
  let bestDistM = Infinity;
  let bestLat = lat;
  let bestLon = lon;
  let bestTangente = rottaPreferita;
  let bestStradaIdx = -1;
  let bestDistLungo = 0;

  for (const linea of rete.linee) {
    if (soloPrincipali && !linea.principale) continue;
    const pts = linea.punti;
    for (let i = 0; i < pts.length - 1; i++) {
      const [aLat, aLon] = pts[i];
      const [bLat, bLon] = pts[i + 1];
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
      const d = Math.hypot(px, py);
      if (d > maxDistM) continue;

      const tangente = azimutGradi(aLat, aLon, bLat, bLon);
      // Leggera preferenza per arterie principali (evita agganci a vicoli laterali) e direzione coerente agli incroci
      let score = d;
      if (!linea.principale) score += PENALITA_VICOLO_M;
      if (Number.isFinite(rottaPreferita)) {
        const diff = Math.abs(diffAngoloMinimo(tangente, rottaPreferita));
        const alignErr = Math.min(diff, 180 - diff);
        score += (alignErr / 90) * 2.5;
      }

      if (score < bestScore) {
        bestScore = score;
        bestDistM = d;
        bestLat = aLat + t * (bLat - aLat);
        bestLon = aLon + t * (bLon - aLon);
        bestTangente = tangente;
        bestStradaIdx = linea.idx;
        bestDistLungo = linea.cumDist[i] + t * (linea.cumDist[i + 1] - linea.cumDist[i]);
      }
    }
  }

  if ((bestStradaIdx < 0 || !Number.isFinite(bestDistM) || bestDistM > maxDistM) && !soloPrincipali
    && maxDistM < RAGGIO_RECUPERO_PRINCIPALE_M && rete.linee.some((l) => l.principale)) {
    // GPS rumoroso o bus fermo al capolinea fuori carreggiata: recupera sull'arteria principale più vicina
    const rec = agganciaStrada(lat, lon, rete, rottaPreferita, RAGGIO_RECUPERO_PRINCIPALE_M, true);
    if (rec.agganciato) return rec;
  }
  if (bestStradaIdx < 0 || !Number.isFinite(bestDistM) || bestDistM > maxDistM) {
    return {
      lat, lon, rotta: rottaPreferita, agganciato: false,
      distanzaM: bestDistM, stradaIdx: -1, distM: 0, direzioneStrada: rottaPreferita,
    };
  }

  let rottaFinale = bestTangente;
  if (Number.isFinite(rottaPreferita) && Number.isFinite(bestTangente)) {
    const diff = Math.abs(diffAngoloMinimo(bestTangente, rottaPreferita));
    if (diff > 90) rottaFinale = (bestTangente + 180) % 360;
  }

  return {
    lat: bestLat,
    lon: bestLon,
    rotta: rottaFinale,
    agganciato: true,
    distanzaM: bestDistM,
    stradaIdx: bestStradaIdx,
    distM: bestDistLungo,
    direzioneStrada: bestTangente,
  };
}

function puntoADistanza(punti, cumDist, distM) {
  const n = punti.length;
  if (n === 0) return null;
  if (distM <= 0 || n === 1) return [punti[0][0], punti[0][1]];
  const tot = cumDist[n - 1];
  if (distM >= tot) return [punti[n - 1][0], punti[n - 1][1]];
  for (let i = 0; i < n - 1; i++) {
    if (distM <= cumDist[i + 1]) {
      const span = cumDist[i + 1] - cumDist[i];
      const f = span > 1e-6 ? (distM - cumDist[i]) / span : 0;
      return [
        punti[i][0] + (punti[i + 1][0] - punti[i][0]) * f,
        punti[i][1] + (punti[i + 1][1] - punti[i][1]) * f,
      ];
    }
  }
  return [punti[n - 1][0], punti[n - 1][1]];
}

/**
 * Estrae la sotto-polilinea esatta (con tutti i vertici intermedi di curve e tornanti)
 * tra daDistM e aDistM lungo una singola strada, in avanti o all'indietro.
 */
export function estraiTrattoPolilinea(punti, cumDist, daDistM, aDistM) {
  if (!Array.isArray(punti) || punti.length < 2) return [];
  const p0 = puntoADistanza(punti, cumDist, daDistM);
  const p1 = puntoADistanza(punti, cumDist, aDistM);
  if (!p0 || !p1) return [];
  if (Math.abs(aDistM - daDistM) < 0.05) return [p0];

  const out = [p0];
  if (aDistM >= daDistM) {
    for (let i = 0; i < punti.length; i++) {
      if (cumDist[i] > daDistM + 0.05 && cumDist[i] < aDistM - 0.05) {
        out.push([punti[i][0], punti[i][1]]);
      }
    }
  } else {
    for (let i = punti.length - 1; i >= 0; i--) {
      if (cumDist[i] < daDistM - 0.05 && cumDist[i] > aDistM + 0.05) {
        out.push([punti[i][0], punti[i][1]]);
      }
    }
  }
  out.push(p1);
  return out;
}

function costruisciPercorsoDaPunti(punti) {
  const puliti = [];
  const cumDist = [0];
  let acc = 0;
  for (const pt of punti) {
    if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    if (puliti.length > 0) {
      const prev = puliti[puliti.length - 1];
      const d = distPianaM(prev[0], prev[1], pt[0], pt[1]);
      if (d < 0.05) continue;
      acc += d;
      cumDist.push(acc);
    }
    puliti.push([pt[0], pt[1]]);
  }
  return { percorso: puliti, cumDist, lunghezzaM: acc };
}

/**
 * Calcola il percorso esatto lungo le carreggiate della rete stradale tra due posizioni agganciate:
 * - stessa polilinea: segue ogni vertice intermedio della curva;
 * - polilinee diverse: cerca il cammino minimo sul grafo stradale (Dijkstra, max maxPercorsoM metri)
 *   così il bus svolta agli incroci e non taglia mai sopra gli edifici.
 */
export function calcolaPercorsoStradale(daSnap, aSnap, tracciatiORete, opt = {}) {
  const maxPercorsoM = opt.maxPercorsoM ?? 850;
  if (!aSnap || !Number.isFinite(aSnap.lat) || !Number.isFinite(aSnap.lon)) {
    return costruisciPercorsoDaPunti([]);
  }
  if (!daSnap || !Number.isFinite(daSnap.lat) || !Number.isFinite(daSnap.lon)) {
    return costruisciPercorsoDaPunti([[aSnap.lat, aSnap.lon]]);
  }

  const rete = normalizzaRete(tracciatiORete);
  if (!rete || !daSnap.agganciato || !aSnap.agganciato || daSnap.stradaIdx < 0 || aSnap.stradaIdx < 0) {
    const dDiretta = distPianaM(daSnap.lat, daSnap.lon, aSnap.lat, aSnap.lon);
    if (dDiretta <= 40) return costruisciPercorsoDaPunti([[daSnap.lat, daSnap.lon], [aSnap.lat, aSnap.lon]]);
    return costruisciPercorsoDaPunti([[aSnap.lat, aSnap.lon]]);
  }

  // Caso 1: stessa polilinea stradale
  if (daSnap.stradaIdx === aSnap.stradaIdx) {
    const l = rete.linee[daSnap.stradaIdx];
    if (l && Math.abs(aSnap.distM - daSnap.distM) <= maxPercorsoM) {
      return costruisciPercorsoDaPunti(estraiTrattoPolilinea(l.punti, l.cumDist, daSnap.distM, aSnap.distM));
    }
    return costruisciPercorsoDaPunti([[aSnap.lat, aSnap.lon]]);
  }

  // Caso 2: polilinee diverse — cammino minimo sul grafo delle giunzioni
  // Stato del grafo: { lineaIdx, distM } — espandiamo sui punti di giunzione
  const startKey = "S";
  const goalKey = "G";
  const dist = new Map([[startKey, 0]]);
  const prev = new Map();
  const nodoInfo = new Map([
    [startKey, { lineaIdx: daSnap.stradaIdx, distM: daSnap.distM }],
    [goalKey, { lineaIdx: aSnap.stradaIdx, distM: aSnap.distM }],
  ]);
  const coda = [{ key: startKey, d: 0 }];
  const visitati = new Set();

  let trovato = false;
  while (coda.length > 0) {
    let bestI = 0;
    for (let i = 1; i < coda.length; i++) {
      if (coda[i].d < coda[bestI].d) bestI = i;
    }
    const cur = coda.splice(bestI, 1)[0];
    if (visitati.has(cur.key)) continue;
    visitati.add(cur.key);
    if (cur.d > maxPercorsoM) break;
    if (cur.key === goalKey) { trovato = true; break; }

    const info = nodoInfo.get(cur.key);
    // Se siamo sulla polilinea di arrivo, possiamo raggiungere direttamente il goal
    if (info.lineaIdx === aSnap.stradaIdx) {
      const costoGoal = Math.abs(aSnap.distM - info.distM);
      const nd = cur.d + costoGoal;
      if (nd <= maxPercorsoM && nd < (dist.get(goalKey) ?? Infinity)) {
        dist.set(goalKey, nd);
        prev.set(goalKey, { daKey: cur.key, lineaIdx: info.lineaIdx, daDistM: info.distM, aDistM: aSnap.distM });
        coda.push({ key: goalKey, d: nd });
      }
    }

    // Esplora tutte le giunzioni in uscita da questa polilinea
    const giunz = rete.giunzioni[info.lineaIdx] || [];
    for (const g of giunz) {
      const costo = Math.abs(g.daDistM - info.distM) + g.costoM;
      const nd = cur.d + costo;
      if (nd > maxPercorsoM) continue;
      const nextKey = g.aLineaIdx + "@" + Math.round(g.aDistM * 10);
      if (nd < (dist.get(nextKey) ?? Infinity)) {
        dist.set(nextKey, nd);
        nodoInfo.set(nextKey, { lineaIdx: g.aLineaIdx, distM: g.aDistM });
        prev.set(nextKey, { daKey: cur.key, lineaIdx: info.lineaIdx, daDistM: info.distM, aDistM: g.daDistM });
        coda.push({ key: nextKey, d: nd });
      }
    }
  }

  if (!trovato) {
    return costruisciPercorsoDaPunti([[aSnap.lat, aSnap.lon]]);
  }

  // Ricostruisci la sequenza di tratti stradali dal goal allo start
  const tratti = [];
  let k = goalKey;
  while (k !== startKey) {
    const passo = prev.get(k);
    if (!passo) break;
    tratti.push(passo);
    k = passo.daKey;
  }
  tratti.reverse();

  const puntiPercorso = [];
  for (const tr of tratti) {
    const l = rete.linee[tr.lineaIdx];
    if (!l) continue;
    const sub = estraiTrattoPolilinea(l.punti, l.cumDist, tr.daDistM, tr.aDistM);
    for (const pt of sub) puntiPercorso.push(pt);
  }
  return costruisciPercorsoDaPunti(puntiPercorso);
}

/**
 * Interpola la posizione e la tangente istantanea di un bus lungo il percorso stradale
 * calcolato, seguendo ogni curva vertice per vertice senza mai tagliare sugli edifici.
 */
export function interpolaLungoStrada(stato, oraMs) {
  if (!stato || !Array.isArray(stato.percorso) || stato.percorso.length === 0) return null;
  const dur = Math.max(1, Number(stato.durataMs) || 1);
  const t = Math.max(0, Math.min(1, (oraMs - stato.t0) / dur));
  const pts = stato.percorso;
  const cum = stato.cumDist;
  const tot = Number(stato.lunghezzaM) || 0;

  if (pts.length < 2 || tot < 0.25 || !Array.isArray(cum) || cum.length !== pts.length) {
    return {
      lat: pts[0][0],
      lon: pts[0][1],
      rotta: stato.rottaFallback ?? null,
      progresso: t,
      inMoto: false,
    };
  }

  const s = t * tot;
  for (let i = 0; i < pts.length - 1; i++) {
    if (s <= cum[i + 1] || i === pts.length - 2) {
      const span = cum[i + 1] - cum[i];
      const f = span > 1e-6 ? Math.max(0, Math.min(1, (s - cum[i]) / span)) : 0;
      const lat = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f;
      const lon = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      const rotta = azimutGradi(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      return { lat, lon, rotta, progresso: t, inMoto: true };
    }
  }
  const last = pts[pts.length - 1];
  const pen = pts[pts.length - 2];
  return {
    lat: last[0],
    lon: last[1],
    rotta: azimutGradi(pen[0], pen[1], last[0], last[1]),
    progresso: 1,
    inMoto: true,
  };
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

export const URL_AEREI_LIVE = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/aerei";

const numeroFinito = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Nome mostrato di un aereo: nominativo del volo, altrimenti codice ICAO in maiuscolo. */
export function nomeAereo(a) {
  const cs = typeof a?.callsign === "string" ? a.callsign.trim() : "";
  if (cs) return cs;
  return String(a?.icao ?? "").trim().toUpperCase();
}

/**
 * Analizza la risposta di /api/aerei ({ fonte, aggiornato, conteggio, aerei }).
 * Distanza e direzione sono calcolate da Subiaco; inMappa indica se l'aereo sorvola la mappa dipinta della regione attiva.
 * Restituisce null se la risposta non ha il formato atteso.
 */
export function analizzaAerei(dato, regione = "subiaco", opt = {}) {
  const lista = Array.isArray(dato?.aerei) ? dato.aerei : null;
  if (!lista) return null;
  const limite = opt.limite ?? 40;
  const bbox = bboxPer(regione);
  const S = OSSERVATORI.subiaco;
  const visti = new Set();
  const tutti = [];
  for (const a of lista) {
    const lat = numeroFinito(a?.lat), lon = numeroFinito(a?.lon);
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const icao = String(a?.icao ?? "").trim().toLowerCase();
    const id = icao || nomeAereo(a);
    if (!id || visti.has(id)) continue;
    visti.add(id);
    const dist = distanzaKm(S.lat, S.lon, lat, lon);
    const az = azimutGradi(S.lat, S.lon, lat, lon);
    const rotta = numeroFinito(a?.rotta);
    const quota = numeroFinito(a?.quotaM);
    const vel = numeroFinito(a?.velocitaKmh);
    tutti.push({
      id,
      icao,
      callsign: typeof a?.callsign === "string" && a.callsign.trim() ? a.callsign.trim() : null,
      nome: nomeAereo(a) || id.toUpperCase(),
      tipo: typeof a?.tipo === "string" && a.tipo.trim() ? a.tipo.trim().toUpperCase() : null,
      lat,
      lon,
      quotaM: quota === null ? null : Math.round(quota),
      velocitaKmh: vel === null ? null : Math.round(vel),
      rotta: rotta === null ? null : ((rotta % 360) + 360) % 360,
      distanzaKm: dist,
      azimut: az,
      cardinale: direzioneCardinale(az),
      inMappa: nelBbox(lat, lon, bbox),
    });
  }
  tutti.sort((x, y) => x.distanzaKm - y.distanzaKm);
  const lista2 = tutti.slice(0, limite);
  return {
    fonte: typeof dato?.fonte === "string" ? dato.fonte : "",
    aggiornato: typeof dato?.aggiornato === "string" ? dato.aggiornato : null,
    tutti: lista2,
    inMappa: lista2.filter((a) => a.inMappa),
  };
}

/** Testo distanza + direzione da Subiaco, localizzato (es. "12,4 km SO" / "12.4 km SW"). */
export function testoDistanzaAereo(a, lingua = "it", cardinaleFn = (c) => c) {
  if (!a || !Number.isFinite(a.distanzaKm)) return "";
  const km = lingua === "en" ? a.distanzaKm.toFixed(1) : numeroIt(a.distanzaKm, 1);
  return km + " km " + cardinaleFn(a.cardinale ?? "", lingua);
}

/**
 * Risolve dove mostrare sulla mappa un elemento selezionato nel pannello «Dal vivo».
 * sel: { tipo: "bus", id } | { tipo: "cielo", id: "iss" | "sat_<norad>" } | { tipo: "aereo", id }
 * Esiti: "mappa" (posizione geografica nella mappa), "cielo" (proiezione sulla volta celeste
 * dell'osservatore), "fuori" (fuori mappa / sotto l'orizzonte: solo distanza e direzione), "assente".
 */
export function risolviBersaglioLive(sel, stato = {}, regione = "subiaco") {
  if (!sel || !sel.tipo) return { esito: "assente" };
  if (sel.tipo === "bus") {
    const b = (stato.bus?.tutti ?? []).find((x) => String(x.id) === String(sel.id));
    if (!b) return { esito: "assente" };
    if (b.inMappa) return { esito: "mappa", nome: b.nomeLinea, lat: b.latStrada ?? b.lat, lon: b.lonStrada ?? b.lon, quotaExtra: 0, zoomMin: 7.2 };
    return { esito: "fuori", nome: b.nomeLinea, distanzaKm: b.distanzaKm ?? null, cardinale: b.cardinale ?? "" };
  }
  if (sel.tipo === "aereo") {
    const a = (stato.aerei?.tutti ?? []).find((x) => String(x.id) === String(sel.id));
    if (!a) return { esito: "assente" };
    if (a.inMappa) return { esito: "mappa", nome: a.nome, lat: a.lat, lon: a.lon, quotaExtra: 0, zoomMin: 6.5 };
    return { esito: "fuori", nome: a.nome, distanzaKm: a.distanzaKm ?? null, cardinale: a.cardinale ?? "" };
  }
  if (sel.tipo === "cielo") {
    if (sel.id === "iss") {
      const i = stato.iss;
      if (!i) return { esito: "assente" };
      if (i.inMappa) return { esito: "mappa", nome: "ISS", lat: i.lat, lon: i.lon, quotaExtra: 180, zoomMin: 6 };
      if (i.inCielo) {
        const c = coordVoltaCeleste(regione, i.azimut, Math.max(15, i.elevazione ?? 45));
        return { esito: "cielo", nome: "ISS", lat: c.lat, lon: c.lon, quotaExtra: 180, zoomMin: 6 };
      }
      return { esito: "fuori", nome: "ISS", distanzaKm: i.distanzaKm ?? null, cardinale: i.cardinale ?? "" };
    }
    const id = String(sel.id).replace(/^sat_/, "");
    const s = (stato.cielo?.visibili ?? []).find((x) => String(x.id) === id)
      ?? (stato.cielo?.inCielo ?? []).find((x) => String(x.id) === id);
    if (!s) return { esito: "fuori", nome: null, distanzaKm: null, cardinale: "" };
    if (s.inMappa) return { esito: "mappa", nome: s.nome, lat: s.lat, lon: s.lon, quotaExtra: 180, zoomMin: 6 };
    const c = coordVoltaCeleste(regione, s.azimut, s.elevazione);
    return { esito: "cielo", nome: s.nome, lat: c.lat, lon: c.lon, quotaExtra: 180, zoomMin: 6 };
  }
  return { esito: "assente" };
}
