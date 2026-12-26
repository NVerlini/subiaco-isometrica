/**
 * Vista del viewer: pixel d'arte, landmark, meteo, giorno/notte, segnalazione.
 * La proiezione è quella di pipeline/src/geo.mjs (ENU, pitch 45°, heading della regione).
 * Copyright (c) 2026 NVerlini
 */

import aree from "../../config/areas.json" with { type: "json" };
import pipeline from "../../config/pipeline.json" with { type: "json" };
import { creaQuadro } from "../../pipeline/src/geo.mjs";

export const PIPELINE = pipeline;
export const REGIONE = pipeline.regione;

/** Tile web da 512 px. Lo zoom 8 è 1:1 con i pixel d'arte, come in export.mjs. */
export const TILE = 512;
export const ZOOM_NATIVO = 8;

/**
 * Punti usati per i pin. I nomi restano in config/areas.json.
 * Le quote ortometriche, tranne la seggiovia, sono le misure DEM del 17 novembre 2026
 * in config/pipeline.json. La seggiovia è il punto medio delle due stazioni OSM
 * di way/131304704 (API OSM, 22 novembre 2026); la quota è l'elevazione Open-Meteo
 * in quel punto (1669 m), non una cella del DSM di progetto.
 */
const POSTI = {
  "rocca-abbaziale": {
    lat: 41.92609,
    lon: 13.09482,
    quotaOrtometrica: 497.9,
    lato: "destra",
    scheda: "Castello sul costone sopra il borgo, affacciato sui tetti del centro storico e sulla valle dell'Aniene.",
  },
  "ponte-san-francesco": {
    lat: 41.92427,
    lon: 13.08917,
    quotaOrtometrica: 372.8,
    lato: "sinistra",
    scheda: "Ponte pedonale sull'Aniene, all'ingresso del paese, tra le case del borgo e il fiume.",
  },
  "santa-scolastica": {
    lat: 41.91846,
    lon: 13.11059,
    quotaOrtometrica: 526.2,
    lato: "destra",
    scheda: "Monastero benedettino a valle del borgo, lungo l'Aniene.",
  },
  "sacro-speco": {
    lat: 41.91684,
    lon: 13.11814,
    quotaOrtometrica: 633.6,
    lato: "destra",
    scheda: "Monastero di San Benedetto, aggrappato alla parete sopra il fiume.",
  },
  "seggiovia-monna-dell-orso": {
    lat: 41.949461,
    lon: 13.184623,
    quotaOrtometrica: 1669,
    lato: "sinistra",
    scheda: "Seggiovia quadriposto che serve le piste da discesa di Monna dell'Orso.",
  },
  "sci-fondo-campo-dell-osso": {
    lat: 41.94813,
    lon: 13.16653,
    quotaOrtometrica: 1543.2,
    lato: "destra",
    scheda: "Pista di sci di fondo sull'altopiano di Campo dell'Osso, a circa 1.550 m.",
  },
};

export const METEO = [
  { id: "subiaco", nome: "Subiaco", lat: 41.92609, lon: 13.09482 },
  { id: "monte-livata", nome: "Monte Livata", lat: 41.93978, lon: 13.14658 },
];

export function elencoLandmark(config = aree) {
  const voci = [
    ...config.landmark,
    config.monteLivata.impiantoAttivo,
    config.monteLivata.pistaPrioritaria,
  ];
  return voci.map((lm) => {
    const posto = POSTI[lm.id];
    if (!posto) throw new Error(`Manca il punto geografico per ${lm.id}.`);
    return { ...lm, ...posto };
  });
}

/** Regione effettiva: l'heading e l'origine sono quelli scritti nella piramide. */
export function regioneVista(world, regione = REGIONE) {
  return {
    ...regione,
    headingDeg: world?.camera?.headingDeg ?? regione.headingDeg,
    origine: world?.camera?.origin ?? regione.origine,
    mpp: world?.camera?.mpp ?? regione.mpp,
  };
}

/**
 * Lat/lon e quota ortometrica → pixel d'arte.
 * Stessa catena della FASE 2: ECEF, ENU, suOrtometrico, pixel con heading e pitch.
 */
export function pixelLuogo(regione, luogo) {
  const quadro = creaQuadro(regione);
  const [e, n] = quadro.piano(luogo.lon, luogo.lat);
  const u = quadro.suOrtometrico(e, n, luogo.quotaOrtometrica);
  const [x, y] = quadro.pixel(e, n, u);
  return { e, n, u, x, y };
}

export function spanTile(zoom, tile = TILE, nativo = ZOOM_NATIVO) {
  return tile * 2 ** (nativo - zoom);
}

/** Indice assoluto della tile, lo stesso del percorso tiles/photo/{z}/{x}/{y}. */
export function indiceTile(x, y, zoom, tile = TILE, nativo = ZOOM_NATIVO) {
  const span = spanTile(zoom, tile, nativo);
  return { x: Math.floor(x / span), y: Math.floor(y / span), span };
}

export function urlOsm(osm) {
  if (!osm || !osm.includes("/")) return null;
  const [tipo, id] = osm.split("/");
  if (!/^(node|way|relation)$/.test(tipo) || !/^\d+$/.test(id)) return null;
  return `https://www.openstreetmap.org/${tipo}/${id}`;
}

export function testoMeteo(codice) {
  const n = Number(codice);
  if (!Number.isFinite(n)) return "cielo non indicato";
  if (n === 0) return "sereno";
  if (n <= 3) return "nuvoloso";
  if (n === 45 || n === 48) return "nebbia";
  if (n >= 51 && n <= 57) return "pioviggine";
  if (n >= 61 && n <= 67) return "pioggia";
  if (n >= 71 && n <= 77) return "neve";
  if (n >= 80 && n <= 82) return "rovesci";
  if (n >= 85 && n <= 86) return "neve";
  if (n >= 95) return "temporale";
  return "cielo coperto";
}

export function urlMeteo(punti = METEO) {
  const lat = punti.map((p) => p.lat).join(",");
  const lon = punti.map((p) => p.lon).join(",");
  return "https://api.open-meteo.com/v1/forecast?"
    + `latitude=${lat}&longitude=${lon}`
    + "&current=temperature_2m,weather_code,wind_speed_10m"
    + "&daily=sunrise,sunset&timezone=Europe%2FRome&forecast_days=1";
}

export function leggiMeteo(payload, punti = METEO) {
  const lista = Array.isArray(payload) ? payload : [payload];
  return lista.map((voce, i) => ({
    id: punti[i]?.id ?? `luogo-${i}`,
    nome: punti[i]?.nome ?? voce?.timezone ?? `Località ${i + 1}`,
    temperatura: voce?.current?.temperature_2m ?? null,
    codice: voce?.current?.weather_code ?? null,
    vento: voce?.current?.wind_speed_10m ?? null,
    testo: testoMeteo(voce?.current?.weather_code),
    alba: voce?.daily?.sunrise?.[0] ?? null,
    tramonto: voce?.daily?.sunset?.[0] ?? null,
    offset: voce?.utc_offset_seconds ?? 0,
  }));
}

/** «2026-11-22T07:05» è l'ora di Europe/Rome: si toglie l'offset per avere l'istante UTC. */
export function istanteLocale(iso, offsetSecondi) {
  const [data, ora = "00:00"] = String(iso).split("T");
  const [anno, mese, giorno] = data.split("-").map(Number);
  const [hh, mm, ss] = ora.split(":").map(Number);
  return Date.UTC(anno, mese - 1, giorno, hh || 0, mm || 0, ss || 0) - offsetSecondi * 1000;
}

/** Alba inclusa nel giorno, tramonto incluso nella notte. */
export function faseGiorno(adessoMs, albaIso, tramontoIso, offsetSecondi) {
  if (!albaIso || !tramontoIso) return "giorno";
  const alba = istanteLocale(albaIso, offsetSecondi);
  const tramonto = istanteLocale(tramontoIso, offsetSecondi);
  if (adessoMs < alba || adessoMs >= tramonto) return "notte";
  return "giorno";
}

export function oraBreve(iso) {
  if (!iso) return "–";
  const ora = iso.split("T")[1] || "";
  return ora.slice(0, 5);
}

/**
 * Issue nuova, senza token. GitHub legge titolo e corpo dalla query.
 * Le coordinate sono i pixel d'arte al centro della vista e la tile sotto quel punto.
 */
export function urlSegnalazione({ x, y, zoom, tile, fonte, regione }) {
  const nomeRegione = regione === "monte-livata" ? "Monte Livata" : "Subiaco";
  const title = `Errore nel viewer di ${nomeRegione}`;
  const body = [
    "Segnalazione dal viewer.",
    "",
    `Regione: ${nomeRegione}`,
    `Vista: #@${Math.round(x)},${Math.round(y)},${Number(zoom).toFixed(2)}`,
    `Tile: ${tile.z}/${tile.x}/${tile.y}`,
    `Sorgente: ${fonte}`,
    "",
    "Cosa non torna:",
    "",
  ].join("\n");
  const params = new URLSearchParams({ title, body });
  return `https://github.com/NVerlini/subiaco-isometrica/issues/new?${params}`;
}

export function fontePiramide(world) {
  if (world?.demo) return "demo";
  if (world?.dipinte === "parziale") return "parziale";
  if (world?.dipinte) return "dipinta";
  return "render";
}

export function etichettaFonte(fonte) {
  if (fonte === "dipinta") return "Piramide dipinta";
  if (fonte === "parziale") return "Dipinto in parte, il resto è render";
  if (fonte === "render") return "Render, non dipinto";
  return "Schema di demo";
}

/**
 * Margine massimo oltre lo zoom nativo (in livelli di zoom).
 * Oltre lo zoom nativo le tessere vengono solo ingrandite: con il vecchio
 * maxZoomPixelRatio 2,5 si arrivava a 9,32 e l'immagine sgranava.
 * Le piramidi di Subiaco e Monte Livata arrivano al livello nativo 8 (tessere 512 px):
 * lo zoom massimo coincide con lo zoom nativo, senza ingrandire oltre le tessere.
 */
export const MARGINE_ZOOM_MASSIMO = 0;

export function zoomMassimo(world) {
  const nativo = world?.native_zoom ?? ZOOM_NATIVO;
  const rapporto = world?.maxZoomPixelRatio ?? pipeline.piramide.maxZoomPixelRatio ?? 2.5;
  const extra = Math.max(0, Math.log2(rapporto));
  return nativo + Math.min(extra, MARGINE_ZOOM_MASSIMO);
}

/**
 * Livello della piramide da caricare. Sugli schermi ad alta densità (Retina)
 * si sale di log2(dpr) livelli, con dpr limitato a 2: tessere nitide senza
 * scaricare troppi file sugli schermi 3x. dpr = 1 resta identico a prima.
 */
export function livelloVista(zoom, world, dpr = 1) {
  const min = world?.min_zoom ?? 2;
  const max = world?.native_zoom ?? ZOOM_NATIVO;
  const boost = Math.log2(Math.min(2, Math.max(1, Number(dpr) || 1)));
  return Math.min(max, Math.max(min, Math.ceil(zoom + boost - 0.15)));
}

/** Base pubblica delle tile. Vuota in locale: il server di dev legge data/. */
export function normalizzaBaseTile(base) {
  if (base == null) return "";
  const testo = String(base).trim();
  if (!testo) return "";
  return testo.replace(/\/+$/, "");
}

export function baseTile(valore = globalThis.__TILES_PUBLIC_URL__) {
  return normalizzaBaseTile(typeof valore === "string" ? valore : "");
}

/**
 * Percorso della risorsa. Con TILES_PUBLIC_URL vuoto è relativo
 * (stessa origine: in locale la radice del dev server, su Pages il base path).
 * Con un URL https resta assoluto, per un bucket esterno.
 */
export function urlRisorsa(percorso, base = baseTile()) {
  if (!String(percorso).startsWith("/")) throw new Error(`Percorso non assoluto: ${percorso}`);
  const radice = normalizzaBaseTile(base);
  if (!radice) return percorso.slice(1);
  return `${radice}${percorso}`;
}

/** I 3 punti altimetrici reali di Monte Livata per i dati neve live Open-Meteo. */
export const PUNTI_LIVATA = [
  { id: "livata", nome: "Livata", quota: 1339, lat: 41.93978, lon: 13.14658 },
  { id: "campo-osso", nome: "Campo dell'Osso", quota: 1547, lat: 41.94785, lon: 13.16560 },
  { id: "monna-orso", nome: "Monna dell'Orso", quota: 1758, lat: 41.94735, lon: 13.18750 },
];

export const URL_NEVE_LIVE = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/neve";
export const URL_IMPIANTI_LIVE = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/impianti";
export const URL_CLIMA_LIVE = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/clima";

function formattaDataBreve(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [, m, g] = iso.slice(0, 10).split("-");
  return g + "/" + m;
}

function etichettaFonteNeve(neveSat) {
  const sat = String(neveSat?.satellite ?? "");
  if (/^NOAA/i.test(sat)) return "NASA VIIRS";
  if (/^IMS$/i.test(sat)) return "NOAA IMS";
  return "Open-Meteo";
}

export function urlMeteoLivata(punti = PUNTI_LIVATA) {
  const lat = punti.map((p) => p.lat).join(",");
  const lon = punti.map((p) => p.lon).join(",");
  const ele = punti.map((p) => p.quota).join(",");
  return "https://api.open-meteo.com/v1/forecast?latitude=" + lat +
    "&longitude=" + lon + "&elevation=" + ele +
    "&current=temperature_2m,weather_code,wind_speed_10m,snowfall,snow_depth" +
    "&hourly=freezing_level_height&daily=sunrise,sunset&forecast_days=1&timezone=Europe%2FRome";
}

export function leggiMeteoLivata(risposta, punti = PUNTI_LIVATA) {
  const lista = Array.isArray(risposta) ? risposta : [risposta];
  const oraCor = new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Rome", hour: "2-digit" });
  return punti.map((p, i) => {
    const r = lista[i] || {};
    const c = r.current || {};
    const hT = r.hourly?.time || [];
    const hZ = r.hourly?.freezing_level_height || [];
    let idx = hT.findIndex((t) => String(t).includes("T" + oraCor));
    if (idx < 0) idx = 0;
    const neveM = typeof c.snow_depth === "number" ? c.snow_depth : null;
    const nevicata = typeof c.snowfall === "number" ? c.snowfall : null;
    return {
      ...p,
      temp: typeof c.temperature_2m === "number" ? Math.round(c.temperature_2m * 10) / 10 : null,
      vento: typeof c.wind_speed_10m === "number" ? Math.round(c.wind_speed_10m) : null,
      neveCm: neveM == null ? null : Math.round(neveM * 100),
      nevicataCm: nevicata == null ? null : Math.round(nevicata * 10) / 10,
      zeroTermico: typeof hZ[idx] === "number" ? Math.round(hZ[idx]) : null,
      alba: r.daily?.sunrise?.[0] ?? null,
      tramonto: r.daily?.sunset?.[0] ?? null,
      codice: typeof c.weather_code === "number" ? c.weather_code : null,
    };
  });
}

/**
 * Determina lo stato neve automatico a Monte Livata con priorità al satellite:
 * 1) /api/neve dal Worker (NASA GIBS VIIRS / NOAA IMS / Open-Meteo);
 * 2) fallback su dati/oggi.json (NASA GIBS, regola 2 quote su 3);
 * 3) ultima riserva: Open-Meteo snow_depth sulle 3 quote (regola 2 quote su 3).
 */
export function statoNeveLive(meteoLivata, oggi = null, neveSat = null) {
  if (neveSat && typeof neveSat.innevata === "boolean") {
    const data = formattaDataBreve(neveSat.dataOsservazione);
    const fonte = etichettaFonteNeve(neveSat);
    const base = neveSat.innevata ? "Innevata" : "Senza neve";
    const sintesi = neveSat.satellite
      ? base + " · satellite" + (data ? " " + data : "") + " (" + fonte + ")"
      : base + " · " + fonte;
    return {
      neve: neveSat.innevata,
      cmMax: null,
      fonte,
      data,
      satellite: Boolean(neveSat.satellite),
      quote: Array.isArray(neveSat.quote) ? neveSat.quote : [],
      sintesi,
    };
  }
  const puntiSat = oggi?.neve?.punti || [];
  if (puntiSat.length) {
    const conNeve = puntiSat.filter((p) => p.stato === "neve").length;
    const haNeve = conNeve >= 2;
    const data = formattaDataBreve(oggi?.neve?.data);
    const base = haNeve ? "Innevata" : "Senza neve";
    return {
      neve: haNeve,
      cmMax: null,
      fonte: "NASA VIIRS",
      data,
      satellite: true,
      quote: puntiSat,
      sintesi: base + " · satellite" + (data ? " " + data : "") + " (NASA VIIRS)",
    };
  }
  if (Array.isArray(meteoLivata) && meteoLivata.some((p) => typeof p.neveCm === "number")) {
    const conNeve = meteoLivata.filter((p) => typeof p.neveCm === "number" && p.neveCm > 0).length;
    const cmMax = Math.max(0, ...meteoLivata.map((p) => (typeof p.neveCm === "number" ? p.neveCm : 0)));
    const haNeve = conNeve >= 2;
    return {
      neve: haNeve,
      cmMax,
      fonte: "Open-Meteo",
      data: null,
      satellite: false,
      quote: [],
      sintesi: haNeve ? "Innevata · Open-Meteo" : "Senza neve · Open-Meteo",
    };
  }
  return { neve: false, cmMax: null, fonte: "NASA VIIRS", data: null, satellite: false, quote: [], sintesi: "Senza neve" };
}

/** Stagione automatica di Monte Livata: sempre guidata dai dati neve reali. */
export function stagioneEffettiva(neveLive) {
  return neveLive?.neve ? "inverno" : "estate";
}

/* Qualità dell'aria, UV e pollini live: Open-Meteo Air Quality (modello CAMS Europe). */

export const FONTE_ARIA = "Open-Meteo · CAMS";

/** Fasce ufficiali dell'indice europeo della qualità dell'aria (Agenzia europea dell'ambiente). */
export const FASCE_EAQI = [
  { max: 20, classe: "ottima", etichetta: "Ottima" },
  { max: 40, classe: "buona", etichetta: "Buona" },
  { max: 60, classe: "discreta", etichetta: "Discreta" },
  { max: 80, classe: "mediocre", etichetta: "Mediocre" },
  { max: 100, classe: "scarsa", etichetta: "Scarsa" },
  { max: Infinity, classe: "pessima", etichetta: "Pessima" },
];

/** Scala ufficiale OMS / italiana dell'indice UV. */
export const FASCE_UV = [
  { max: 3, classe: "basso", etichetta: "Basso" },
  { max: 6, classe: "moderato", etichetta: "Moderato" },
  { max: 8, classe: "alto", etichetta: "Alto" },
  { max: 11, classe: "molto-alto", etichetta: "Molto alto" },
  { max: Infinity, classe: "estremo", etichetta: "Estremo" },
];

export const NOMI_POLLINI = [
  ["alder_pollen", "Ontano"],
  ["birch_pollen", "Betulla"],
  ["grass_pollen", "Graminacee"],
  ["mugwort_pollen", "Artemisia"],
  ["olive_pollen", "Olivo"],
  ["ragweed_pollen", "Ambrosia"],
];

export function classificaEaqi(valore) {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  return FASCE_EAQI.find((f) => valore <= f.max) ?? null;
}

export function classificaUv(valore) {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  return FASCE_UV.find((f) => valore < f.max) ?? FASCE_UV[FASCE_UV.length - 1];
}

export function urlAria(punti = METEO) {
  const lat = punti.map((p) => p.lat).join(",");
  const lon = punti.map((p) => p.lon).join(",");
  const campi = [
    "european_aqi", "pm10", "pm2_5", "nitrogen_dioxide", "ozone", "uv_index",
    ...NOMI_POLLINI.map(([k]) => k),
  ].join(",");
  return "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + lat +
    "&longitude=" + lon +
    "&current=" + campi +
    "&hourly=uv_index&daily=uv_index_max&forecast_days=1&timezone=Europe%2FRome";
}

const numeroAria = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Legge la risposta Open-Meteo (oggetto singolo o elenco) e la indicizza per id del punto. */
export function leggiAria(risposta, punti = METEO) {
  const lista = Array.isArray(risposta) ? risposta : [risposta];
  const out = {};
  punti.forEach((p, i) => {
    const item = lista[i];
    const c = item?.current;
    if (!c) { out[p.id] = null; return; }
    const hourlyUv = Array.isArray(item?.hourly?.uv_index)
      ? item.hourly.uv_index.filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0)
      : [];
    const uv = numeroAria(c.uv_index);
    const uvDay = numeroAria(item?.daily?.uv_index_max?.[0]);
    const uvMax = uvDay != null ? Math.round(uvDay * 10) / 10 : hourlyUv.length ? Math.round(Math.max(...hourlyUv) * 10) / 10 : null;
    const polliniObj = {};
    let haPollini = false;
    for (const [k] of NOMI_POLLINI) {
      const val = numeroAria(c[k]);
      if (val != null) { polliniObj[k] = val; haPollini = true; }
    }
    const voce = {
      id: p.id,
      nome: p.nome,
      eaqi: numeroAria(c.european_aqi),
      pm25: numeroAria(c.pm2_5),
      pm10: numeroAria(c.pm10),
      no2: numeroAria(c.nitrogen_dioxide),
      o3: numeroAria(c.ozone),
      uv,
      uvMax,
      pollini: haPollini ? polliniObj : null,
      ora: typeof c.time === "string" ? c.time : null,
    };
    const vuota = [voce.eaqi, voce.pm25, voce.pm10, voce.no2, voce.o3, voce.uv, voce.uvMax].every((v) => v == null) && !haPollini;
    out[p.id] = vuota ? null : voce;
  });
  return out;
}

export function formattaMicrogrammi(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "–";
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(".", ",");
}

/**
 * Dati pronti per il riquadro: null se non c'è nulla da mostrare.
 * Ritorna { titolo, classe, etichetta, eaqi, valori: [[nome, testo]], uv, pollini, unita, fonte, descrizione }.
 */
export function riepilogoAria(voce) {
  if (!voce) return null;
  const fascia = classificaEaqi(voce.eaqi);
  const valori = [
    ["PM2.5", voce.pm25], ["PM10", voce.pm10], ["NO₂", voce.no2], ["O₃", voce.o3],
  ].filter(([, v]) => v != null).map(([n, v]) => [n, formattaMicrogrammi(v)]);

  let uv = null;
  const uvRif = voce.uv ?? voce.uvMax;
  if (uvRif != null) {
    const fUv = classificaUv(uvRif);
    const parti = [formattaMicrogrammi(uvRif)];
    if (fUv) parti.push(fUv.etichetta);
    let testo = parti.join(" · ");
    if (voce.uv != null && voce.uvMax != null && voce.uvMax > voce.uv + 0.05) {
      testo += " (max " + formattaMicrogrammi(voce.uvMax) + ")";
    }
    uv = { attuale: voce.uv ?? null, max: voce.uvMax ?? null, classe: fUv?.classe ?? null, etichetta: fUv?.etichetta ?? null, testo };
  }

  let pollini = null;
  if (voce.pollini && typeof voce.pollini === "object") {
    const attivi = NOMI_POLLINI
      .map(([k, nome]) => [nome, voce.pollini[k]])
      .filter(([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([nome, v]) => [nome, formattaMicrogrammi(v)]);
    pollini = {
      attivi,
      testo: attivi.length
        ? attivi.slice(0, 3).map(([n, v]) => n + " " + v).join(" · ") + " grani/m³"
        : "assenti",
    };
  }

  if (!fascia && !valori.length && !uv && !pollini) return null;
  const eaqi = fascia ? Math.round(voce.eaqi) : null;
  const descrizione = "Qualità dell'aria a " + voce.nome + ": " +
    (fascia ? fascia.etichetta.toLowerCase() + ", indice europeo " + eaqi : "indice non disponibile") +
    (valori.length ? ". " + valori.map(([n, v]) => n + " " + v).join(", ") + " microgrammi per metro cubo" : "");
  return {
    titolo: "Qualità dell'aria",
    nome: voce.nome,
    classe: fascia?.classe ?? null,
    etichetta: fascia?.etichetta ?? null,
    eaqi,
    valori,
    uv,
    pollini,
    unita: "µg/m³",
    fonte: FONTE_ARIA,
    descrizione,
  };
}
