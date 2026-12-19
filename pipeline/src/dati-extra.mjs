/**
 * Parser e formattatori per i dati aperti aggiuntivi:
 * - Ultimi terremoti entro 25 km (INGV FDSN, CC BY 4.0);
 * - Prezzi carburanti giornalieri (MIMIT Osservaprezzi, IODL 2.0);
 * - Clima storico mese per mese (Open-Meteo ERA5, CC BY 4.0);
 * - Rischio incendi FWI (Copernicus EFFIS, CC BY 4.0).
 * Nessun valore inventato: se i dati mancano o non sono validi, ritornano null o [].
 * Copyright (c) 2026 NVerlini
 */

export const FONTE_INGV_RECENTI = {
  t: "INGV, bollettino sismico (CC BY 4.0)",
  u: "https://terremoti.ingv.it/",
};

export const FONTE_MIMIT_PREZZI = {
  t: "MIMIT, Osservaprezzi Carburanti (IODL 2.0)",
  u: "https://carburanti.mise.gov.it/",
};

export const FONTE_CLIMA_ERA5 = {
  t: "Open-Meteo, rianalisi ERA5 (CC BY 4.0)",
  u: "https://open-meteo.com/en/docs/historical-weather-api",
};

export const FONTE_EFFIS_FWI = {
  t: "Copernicus EFFIS, Fire Weather Index (CC BY 4.0)",
  u: "https://effis.jrc.ec.europa.eu/",
};

export const URL_FWI_EFFIS =
  "https://maps.effis.emergency.copernicus.eu/gwis?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo" +
  "&LAYERS=ecmwf.query&QUERY_LAYERS=ecmwf.query&STYLES=&INFO_FORMAT=text/html" +
  "&CRS=EPSG:4326&BBOX=41.9,13.05,41.96,13.15&WIDTH=100&HEIGHT=100&I=45&J=56";

/* --- 1. Ultimi terremoti entro 25 km (INGV FDSN) --- */

export function urlTerremotiIngv(ora = new Date(), { lat = 41.926, lon = 13.095, raggioKm = 25, giorni = 365, limite = 8 } = {}) {
  const inizio = new Date(ora.getTime() - giorni * 86400000).toISOString().slice(0, 10);
  return (
    "https://webservices.ingv.it/fdsnws/event/1/query?lat=" + lat +
    "&lon=" + lon +
    "&maxradiuskm=" + raggioKm +
    "&starttime=" + inizio + "T00:00:00" +
    "&limit=" + limite +
    "&format=geojson&orderby=time"
  );
}

/** Formatta un timestamp ISO (INGV fornisce UTC senza Z) in dd/MM/yyyy HH:mm nel fuso Europe/Rome. */
export function formattaDataOraRoma(iso) {
  if (!iso || typeof iso !== "string") return null;
  const norm = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z";
  const d = new Date(norm);
  if (Number.isNaN(d.getTime())) return null;
  const parti = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const g = (t) => parti.find((p) => p.type === t)?.value ?? "";
  return `${g("day")}/${g("month")}/${g("year")} ${g("hour")}:${g("minute")}`;
}

export function leggiTerremotiIngv(geojson) {
  const feats = geojson?.features;
  if (!Array.isArray(feats)) return [];
  const out = [];
  for (const f of feats) {
    const p = f?.properties;
    if (!p || typeof p.mag !== "number" || !Number.isFinite(p.mag)) continue;
    const dataOra = formattaDataOraRoma(p.time);
    if (!dataOra) continue;
    const coords = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : [];
    const prof = typeof coords[2] === "number" && Number.isFinite(coords[2]) ? Math.round(coords[2] * 10) / 10 : null;
    const id = p.eventId != null ? String(p.eventId) : null;
    out.push({
      id,
      dataOra,
      magnitudo: Math.round(p.mag * 10) / 10,
      tipoMag: typeof p.magType === "string" && p.magType.trim() ? p.magType.trim() : "M",
      profonditaKm: prof,
      luogo: typeof p.place === "string" && p.place.trim() ? p.place.trim() : null,
      url: id ? "https://terremoti.ingv.it/event/" + id : null,
    });
  }
  return out;
}

export function formattaTerremotoIngv(e) {
  const mag = e.tipoMag + " " + e.magnitudo.toFixed(1).replace(".", ",");
  const parti = [e.dataOra, mag];
  if (e.profonditaKm != null) parti.push("prof. " + e.profonditaKm.toFixed(1).replace(".", ",") + " km");
  if (e.luogo) parti.push(e.luogo);
  return parti.join(" · ");
}

/* --- 2. Prezzi carburanti giornalieri (MIMIT) --- */

function titoloParole(s) {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s\-'.(])([a-zàèéìòù])/g, (_, a, b) => a + b.toUpperCase());
}

const ORDINE_CARB = ["benzina", "gasolio", "gpl", "metano"];
function rangoCarburante(nome) {
  const n = String(nome ?? "").toLowerCase();
  const i = ORDINE_CARB.findIndex((c) => n === c || n.startsWith(c + " "));
  return i >= 0 ? i : ORDINE_CARB.length;
}

export function formattaPrezzoEuro(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  return v.toFixed(3).replace(".", ",") + " €";
}

function parseDataIt(s) {
  const m = String(s ?? "").match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (!m) return 0;
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
}

export function estraiCarburantiMimit(csvAnagrafica, csvPrezzi, comune = "SUBIACO") {
  if (typeof csvAnagrafica !== "string" || typeof csvPrezzi !== "string") return null;
  const righeAnag = csvAnagrafica.split(/\r?\n/);
  const righePrez = csvPrezzi.split(/\r?\n/);
  const mEstr = (righePrez[0] || righeAnag[0] || "").match(/(\d{4}-\d{2}-\d{2})/);
  const estrazione = mEstr ? mEstr[1] : null;
  const target = comune.trim().toUpperCase();

  const impiantiMap = new Map();
  for (let i = 1; i < righeAnag.length; i++) {
    const line = righeAnag[i];
    if (!line || !line.includes("|")) continue;
    const c = line.split("|");
    if (c.length < 8) continue;
    if (c[6].trim().toUpperCase() !== target) continue;
    const id = c[0].trim();
    if (!id || id === "idImpianto") continue;
    const bandiera = c[2]?.trim() || "";
    const nome = c[4]?.trim() || "";
    const indirizzo = titoloParole(c[5]?.replace(/\b00028\b/g, "").replace(/\bSNC\b|\bSN\b/gi, "").trim() || "");
    impiantiMap.set(id, {
      id,
      gestore: titoloParole(c[1]),
      bandiera: bandiera || titoloParole(nome),
      nome: nome ? titoloParole(nome) : bandiera,
      indirizzo,
      prezzi: [],
    });
  }
  if (!impiantiMap.size) return null;

  for (let i = 1; i < righePrez.length; i++) {
    const line = righePrez[i];
    if (!line || !line.includes("|")) continue;
    const c = line.split("|");
    if (c.length < 5) continue;
    const imp = impiantiMap.get(c[0].trim());
    if (!imp) continue;
    const carburante = c[1].trim();
    const prezzo = Number(c[2].trim().replace(",", "."));
    if (!carburante || !Number.isFinite(prezzo) || prezzo <= 0) continue;
    const isSelf = c[3].trim() === "1";
    const comunicato = c[4].trim() || null;
    imp.prezzi.push({ carburante, self: isSelf, prezzo: Math.round(prezzo * 1000) / 1000, comunicato });
  }

  const impianti = [];
  for (const imp of impiantiMap.values()) {
    if (!imp.prezzi.length) continue;
    imp.prezzi.sort((a, b) => {
      const ra = rangoCarburante(a.carburante);
      const rb = rangoCarburante(b.carburante);
      if (ra !== rb) return ra - rb;
      if (a.carburante !== b.carburante) return a.carburante.localeCompare(b.carburante, "it");
      return (b.self ? 1 : 0) - (a.self ? 1 : 0);
    });
    const ultimo = imp.prezzi.reduce((best, p) => (parseDataIt(p.comunicato) > parseDataIt(best) ? p.comunicato : best), "");
    impianti.push({
      id: imp.id,
      gestore: imp.gestore,
      bandiera: imp.bandiera,
      nome: imp.nome,
      indirizzo: imp.indirizzo,
      aggiornato: ultimo || null,
      prezzi: imp.prezzi,
    });
  }
  if (!impianti.length) return null;
  return { estrazione, fonte: FONTE_MIMIT_PREZZI, impianti };
}

/* --- 3. Clima storico mese per mese (Open-Meteo ERA5) --- */

export const MESI_BREVI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

export function calcolaClimaMensile(archivio, { luogo = "", periodo = "2016–2025" } = {}) {
  const d = archivio?.daily;
  if (!d || !Array.isArray(d.time) || !Array.isArray(d.temperature_2m_min) || !Array.isArray(d.temperature_2m_max) || !Array.isArray(d.precipitation_sum)) {
    return null;
  }
  const acc = Array.from({ length: 12 }, () => ({ tminSum: 0, tminN: 0, tmaxSum: 0, tmaxN: 0, pioggiaAnni: new Map() }));
  for (let i = 0; i < d.time.length; i++) {
    const t = String(d.time[i] ?? "");
    const m = t.match(/^(\d{4})-(\d{2})-/);
    if (!m) continue;
    const anno = m[1];
    const idx = Number(m[2]) - 1;
    if (idx < 0 || idx > 11) continue;
    const b = acc[idx];
    const tmin = d.temperature_2m_min[i];
    const tmax = d.temperature_2m_max[i];
    const pr = d.precipitation_sum[i];
    if (typeof tmin === "number" && Number.isFinite(tmin)) { b.tminSum += tmin; b.tminN++; }
    if (typeof tmax === "number" && Number.isFinite(tmax)) { b.tmaxSum += tmax; b.tmaxN++; }
    if (typeof pr === "number" && Number.isFinite(pr) && pr >= 0) {
      b.pioggiaAnni.set(anno, (b.pioggiaAnni.get(anno) ?? 0) + pr);
    }
  }
  const mesi = acc.map((b, i) => {
    if (!b.tminN || !b.tmaxN) return null;
    const anniPioggia = [...b.pioggiaAnni.values()];
    const pioggia = anniPioggia.length ? Math.round(anniPioggia.reduce((s, v) => s + v, 0) / anniPioggia.length) : null;
    return {
      mese: MESI_BREVI[i],
      tmin: Math.round((b.tminSum / b.tminN) * 10) / 10,
      tmax: Math.round((b.tmaxSum / b.tmaxN) * 10) / 10,
      pioggia,
    };
  });
  if (mesi.some((x) => !x)) return null;
  return { luogo, periodo, mesi };
}

export function bloccoClima(clima, titolo) {
  if (!clima?.mesi?.length) return null;
  return {
    titolo: titolo || "Clima storico mese per mese (" + clima.periodo + ")",
    testo: "Medie mensili di temperatura minima, massima e precipitazioni nel decennio " + clima.periodo + ".",
    clima: clima.mesi,
    fonte: FONTE_CLIMA_ERA5,
  };
}

/* --- 4. Rischio incendi FWI (Copernicus EFFIS) --- */

/** Classi ufficiali EFFIS per il Fire Weather Index (FWI). */
export const FASCE_FWI = [
  { max: 5.2, classe: "molto-basso", etichetta: "Molto basso" },
  { max: 11.2, classe: "basso", etichetta: "Basso" },
  { max: 21.3, classe: "moderato", etichetta: "Moderato" },
  { max: 38.0, classe: "alto", etichetta: "Alto" },
  { max: 50.0, classe: "molto-alto", etichetta: "Molto alto" },
  { max: Infinity, classe: "estremo", etichetta: "Estremo" },
];

export function classificaFwi(valore) {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  return FASCE_FWI.find((f) => valore < f.max) ?? FASCE_FWI.at(-1);
}

export function estraiFwiEffis(html, dataIso = null) {
  if (typeof html !== "string" || !html) return null;
  const m = html.match(/Fire\s+Weather\s+Index\s*\(FWI\)<\/td>\s*<td[^>]*>\s*([0-9]+(?:[.,][0-9]+)?)/i);
  if (!m) return null;
  const valore = Number(m[1].replace(",", "."));
  const fascia = classificaFwi(valore);
  if (!fascia) return null;
  return {
    valore: Math.round(valore * 10) / 10,
    classe: fascia.classe,
    etichetta: fascia.etichetta,
    data: dataIso || new Date().toISOString().slice(0, 10),
    fonte: FONTE_EFFIS_FWI,
  };
}
