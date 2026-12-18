/**
 * Parsing e formattazione dello stato reale (Aperto / Chiuso) degli impianti di Monte Livata
 * dal bollettino neve strutturato (schema.org SkiResort) di Skiinfo.
 * Nessun valore viene inventato: se la fonte non espone uno stato esplicito, restituisce null.
 * Copyright (c) 2026 NVerlini
 */

export const FONTE_IMPIANTI_URL = "https://www.skiinfo.it/lazio/monte-livata/bollettino-neve";
export const SITO_UFFICIALE_LIVATA = "https://livata.it/";

function trovaSkiResort(nodo) {
  if (!nodo || typeof nodo !== "object") return null;
  if (Array.isArray(nodo)) {
    for (const item of nodo) {
      const trovato = trovaSkiResort(item);
      if (trovato) return trovato;
    }
    return null;
  }
  const tipo = nodo["@type"];
  if (tipo === "SkiResort" || (Array.isArray(tipo) && tipo.includes("SkiResort"))) return nodo;
  if (Array.isArray(nodo["@graph"])) return trovaSkiResort(nodo["@graph"]);
  return null;
}

/** Estrae lo stato aperto/chiuso degli impianti dall'HTML del bollettino neve Skiinfo. */
export function estraiStatoImpianti(html, verificatoIso = new Date().toISOString()) {
  if (typeof html !== "string" || !html) return null;
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let resort = null;
  for (const m of html.matchAll(re)) {
    try {
      const parsed = JSON.parse(m[1]);
      resort = trovaSkiResort(parsed);
      if (resort) break;
    } catch { /* ignora blocchi non JSON */ }
  }
  if (!resort || !Array.isArray(resort.additionalProperty)) return null;

  const prop = (nome) => resort.additionalProperty.find((p) => p?.name === nome)?.value ?? null;
  const rawStato = prop("Resort status");
  if (typeof rawStato !== "string") return null;
  const etichetta = rawStato.trim();
  let stato = null;
  if (/^apert/i.test(etichetta)) stato = "aperto";
  else if (/^chius/i.test(etichetta)) stato = "chiuso";
  if (!stato) return null;

  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const rawData = prop("Last snow report update");
  const aggiornatoBollettino = typeof rawData === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawData.trim())
    ? rawData.trim()
    : null;

  return {
    stato,
    etichetta,
    impiantiAperti: num(prop("Open lifts")),
    neveBaseCm: num(prop("Base snow depth")),
    neveVettaCm: num(prop("Summit snow depth")),
    aggiornatoBollettino,
    verificato: verificatoIso,
    fonte: { t: "Skiinfo · Bollettino neve Monte Livata", u: FONTE_IMPIANTI_URL },
    sitoUfficiale: { t: "livata.it", u: SITO_UFFICIALE_LIVATA },
  };
}

/** Formatta una data ISO (YYYY-MM-DD) in GG/MM/AAAA. */
export function formattaDataIt(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  return isoDate.split("-").reverse().join("/");
}

/** Formatta un timestamp ISO in data e ora locale italiana (Europe/Rome). */
export function formattaOraRoma(isoTs, breve = false) {
  if (typeof isoTs !== "string") return null;
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return null;
  const parti = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(d);
  const p = (t) => parti.find((x) => x.type === t)?.value ?? "";
  return breve
    ? p("day") + "/" + p("month") + " " + p("hour") + ":" + p("minute")
    : p("day") + "/" + p("month") + "/" + p("year") + " ore " + p("hour") + ":" + p("minute");
}

/** Prepara etichetta e classe pulite per il badge nel riquadro meteo live. */
export function formattaStatoImpianti(impianti) {
  if (!impianti || (impianti.stato !== "aperto" && impianti.stato !== "chiuso")) {
    return {
      disponibile: false,
      badge: "Impianti",
      classe: "badge-nd",
      oraBreve: null,
      linkTesto: "Verifica su livata.it ↗",
      linkUrl: SITO_UFFICIALE_LIVATA,
    };
  }
  const aperto = impianti.stato === "aperto";
  const count = aperto && typeof impianti.impiantiAperti === "number" ? " (" + impianti.impiantiAperti + ")" : "";
  return {
    disponibile: true,
    badge: (aperto ? "Impianti: Aperti" : "Impianti: Chiusi") + count,
    classe: aperto ? "badge-aperto" : "badge-chiuso",
    oraBreve: formattaOraRoma(impianti.verificato, true),
    linkTesto: "Skiinfo ↗",
    linkUrl: impianti.fonte?.u ?? FONTE_IMPIANTI_URL,
  };
}
