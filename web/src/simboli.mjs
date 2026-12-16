/**
 * Simboli statici sugli edifici e sui luoghi evidenziati: un piccolo cartello color carta
 * con il contorno marrone e un pittogramma, ancorato sul tetto. Niente animazioni.
 * Nella vista d'insieme nessun simbolo è disegnato, così la mappa resta pulita. Il «livello» decide da che zoom
 * ravvicinato compare: «luogo» per primo, «servizio» più da vicino, «dettaglio» (esercizi, fontanelle, parcheggi) ancora più da vicino.
 * A ogni zoom i simboli che si accavallerebbero vengono nascosti in base alla priorità (chiese e servizi essenziali prima).
 * Copyright (c) 2026 NVerlini
 */

/** Pittogrammi in un quadrato 20×20, centrati in (10, 10). Tratto marrone, senza riempimento salvo dove indicato. */
export const ICONE = {
  chiesa: { nome: "Chiesa", livello: "luogo", g: '<path d="M10 3.6V16.4M6 7.6h8"/>' },
  monastero: { nome: "Monastero o convento", livello: "luogo", g: '<path d="M10 3.2v6.6M7.4 5.6h5.2M5 16.4v-3.6a5 3.6 0 0 1 10 0v3.6M4 16.4h12"/>' },
  castello: { nome: "Rocca o castello", livello: "luogo", g: '<path d="M5.5 16.4V6.4h1.8v1.8h1.8V6.4h1.8v1.8h1.8V6.4h1.8v10M4.5 16.4h11M9 16.4v-3a1 1 0 0 1 2 0v3"/>' },
  ponte: { nome: "Ponte", livello: "luogo", g: '<path d="M3.2 8.6h13.6M4.8 8.6v7.4M15.2 8.6v7.4M4.8 16a5.2 4.6 0 0 1 10.4 0"/>' },
  museo: { nome: "Museo", livello: "luogo", g: '<path d="M3.8 7.4 10 3.8l6.2 3.6ZM5.6 9.2v5.4M8.5 9.2v5.4M11.5 9.2v5.4M14.4 9.2v5.4M3.8 16.2h12.4"/>' },
  teatro: { nome: "Teatro o cinema", livello: "luogo", g: '<path d="M4.8 4.6h10.4v4.6a5.2 5.2 0 0 1-10.4 0ZM7.4 8h1.4M11.2 8h1.4M7.6 11a3 2 0 0 0 4.8 0"/>' },
  municipio: { nome: "Municipio", livello: "luogo", g: '<path d="M3.8 16.2h12.4M5 16.2V9.4h10v6.8M3.8 9.4 10 5.6l6.2 3.8M10 5.6V2.8h3.2l-.8 1 .8 1H10M8.6 16.2v-3.4h2.8v3.4"/>' },
  opifici: { nome: "Opifici", livello: "luogo", g: '<path d="M3.8 16.2V9.2l3 2v-2l3 2v-2l3 2V5.4h3v10.8ZM3 16.2h14"/>' },
  ospedale: { nome: "Ospedale", livello: "luogo", g: '<path d="M6.6 4.8v10.4M13.4 4.8v10.4M6.6 10h6.8" stroke-width="2.2"/>' },
  farmacia: { nome: "Farmacia", livello: "servizio", g: '<path d="M8 4.2h4v3.8h3.8v4H12v3.8H8V12H4.2V8H8Z" fill="#2f7a3b" stroke="#1d4f26" stroke-width="0.8"/>' },
  scuola: { nome: "Scuola", livello: "servizio", g: '<path d="M10 6.4C8 5 6 4.9 4 5.4v9.4c2-.5 4-.4 6 1 2-1.4 4-1.5 6-1V5.4c-2-.5-4-.4-6 1ZM10 6.4v9.4"/>' },
  posta: { nome: "Ufficio postale", livello: "servizio", g: '<path d="M3.8 6h12.4v8.4H3.8ZM3.8 6 10 10.8 16.2 6"/>' },
  banca: { nome: "Banca o bancomat", livello: "servizio", g: '<path d="M14.4 6.2a4.6 4.6 0 1 0 0 7.6M4.4 8.8h7.2M4.4 11.2h7.2"/>' },
  carburante: { nome: "Distributore di carburante", livello: "servizio", g: '<path d="M5 16.2V4.8h6v11.4M4 16.2h8M6.4 7.2h3.2M11 9.4h1.8l1.4 1.4v3.4a1 1 0 0 0 2 0V8l-2-2"/>' },
  bus: { nome: "Fermata o capolinea bus", livello: "servizio", g: '<path d="M5.6 4.2h8.8a1 1 0 0 1 1 1v8.8H4.6V5.2a1 1 0 0 1 1-1ZM4.6 9.4h10.8M6.8 14v2M13.2 14v2M6.8 11.8h.1M13.2 11.8h.1"/>' },
  vigili: { nome: "Vigili del fuoco", livello: "servizio", g: '<path d="M10 3.6c3 3 4.2 5.2 4.2 7.8a4.2 4.2 0 0 1-8.4 0c0-1.6.7-2.7 1.6-3.7.3 1.3 1 1.9 1.8 2.1C9 7.8 9.3 5.8 10 3.6Z"/>' },
  polizia: { nome: "Forze dell'ordine", livello: "servizio", g: '<path d="M10 3.8 15.2 5.6v4.2c0 3-2.2 5.2-5.2 6.4-3-1.2-5.2-3.4-5.2-6.4V5.6Z"/>' },
  parcheggio: { nome: "Parcheggio", livello: "dettaglio", g: '<path d="M7.4 15.6V4.6h3.4a3.1 3.1 0 0 1 0 6.2H7.4" stroke-width="2"/>' },
  wc: { nome: "Bagni pubblici", livello: "servizio", g: '<path d="M3.4 6.4 5 13.8l1.6-5.6 1.6 5.6 1.6-7.4M16 7.6a3 3 0 1 0 0 5"/>' },
  ricarica: { nome: "Colonnina di ricarica", livello: "servizio", g: '<path d="M11.2 3.4 5.8 11h3.8l-1 5.6L14.2 9h-3.8Z"/>' },
  defibrillatore: { nome: "Defibrillatore", livello: "servizio", g: '<path d="M10 16 4.6 10.6a3 3 0 0 1 5.4-4 3 3 0 0 1 5.4 4ZM10.6 7.8 8.8 10.6h2.4l-1.4 2.6"/>' },
  fonte: { nome: "Sorgente o fontanella", livello: "dettaglio", g: '<path d="M10 3.8c2.6 3.6 4.2 5.6 4.2 7.6a4.2 4.2 0 0 1-8.4 0c0-2 1.6-4 4.2-7.6Z"/>' },
  belvedere: { nome: "Belvedere", livello: "servizio", g: '<path d="M3.2 10.2s2.6-4.6 6.8-4.6 6.8 4.6 6.8 4.6-2.6 4.6-6.8 4.6-6.8-4.6-6.8-4.6Z"/><circle cx="10" cy="10.2" r="2"/>' },
  grotta: { nome: "Grotta", livello: "servizio", g: '<path d="M3.2 16.2 6.8 7 10 4.4 13.2 7l3.6 9.2M7.4 16.2a2.6 4 0 0 1 5.2 0"/>' },
  rifugio: { nome: "Rifugio o riparo", livello: "servizio", g: '<path d="M3.6 15.8 10 5.2l6.4 10.6ZM8.4 15.8v-3.2h3.2v3.2"/>' },
  cima: { nome: "Cima", livello: "luogo", g: '<path d="M3 15.8 8.4 6.6l2.6 3.6 1.6-2.2 4.4 7.8Z"/>' },
  ristorante: { nome: "Ristorante o trattoria", livello: "dettaglio", g: '<path d="M6.6 3.8v12.4M5 3.8v3.6a1.6 1.6 0 0 0 3.2 0V3.8M13.4 16.2V3.8c-1.9 1-2.6 3.1-2.6 5.6h2.6"/>' },
  bar: { nome: "Bar, caffè o gelateria", livello: "dettaglio", g: '<path d="M4.6 8h8.4v4a4.2 4.2 0 0 1-8.4 0ZM13 9h1.4a1.6 1.6 0 0 1 0 3.2H13M4 16.2h10M7.2 4.2c0 1 1 1 1 2M10.2 4.2c0 1 1 1 1 2"/>' },
  negozio: { nome: "Negozio", livello: "dettaglio", g: '<path d="M4.8 7.4h10.4l-1 8.8H5.8ZM7.4 7.4V6a2.6 2.6 0 0 1 5.2 0v1.4"/>' },
  alloggio: { nome: "Albergo, B&B o agriturismo", livello: "dettaglio", g: '<path d="M3.4 15.6V5.6M3.4 12.4h13.2v3.2M16.6 12.4V10a2 2 0 0 0-2-2H9.4v4.4"/><circle cx="6.4" cy="9.6" r="1.4"/>' },
  campeggio: { nome: "Campeggio", livello: "dettaglio", g: '<path d="M3.2 15.8 10 4.8l6.8 11ZM10 15.8l-2.2-3.8"/>' },
};

/** Livelli: da che zoom compare il simbolo (zoom del viewer: 8 è 1:1 con i pixel d'arte). */
export const ZOOM_LIVELLO = { luogo: 6.3, servizio: 6.9, dettaglio: 7.5 };
/** Sentieri tratteggiati e confine del Parco: visibili solo da questo zoom in su. */
export const ZOOM_SENTIERI = 6.3;
/** Spazio minimo fra due cartelli, in pixel dello schermo. */
export const DISTANZA_SIMBOLI = 3;

const PRIORITA = {
  chiesa: 0, monastero: 0,
  ospedale: 1, farmacia: 1, municipio: 1, polizia: 1, vigili: 1, defibrillatore: 1,
  castello: 2, ponte: 2, museo: 2, teatro: 2, opifici: 2, cima: 2,
};
const PRIORITA_LIVELLO = { luogo: 3, servizio: 4, dettaglio: 5 };

/** Priorità di un simbolo: numero più basso = resta visibile se si accavalla con un altro. */
export function prioritaSimbolo(icona) {
  if (icona in PRIORITA) return PRIORITA[icona];
  return PRIORITA_LIVELLO[ICONE[icona]?.livello] ?? 9;
}

/**
 * Scelta senza sovrapposizioni: riceve candidati { id, icona, ordine, x, y } già filtrati per zoom e vista,
 * restituisce l'insieme degli id da disegnare. Si scorre per priorità (poi per ordine dei dati) e si tiene un
 * simbolo solo se il suo quadrato di lato l, allargato di DISTANZA_SIMBOLI, non tocca quelli già tenuti.
 */
export function simboliSenzaSovrapposizioni(candidati, l, distanza = DISTANZA_SIMBOLI) {
  const ordinati = [...candidati].sort((a, b) => prioritaSimbolo(a.icona) - prioritaSimbolo(b.icona) || a.ordine - b.ordine);
  const tenuti = []; const ids = new Set();
  const passo = l + distanza;
  for (const c of ordinati) {
    if (tenuti.some((t) => Math.abs(t.x - c.x) < passo && Math.abs(t.y - c.y) < passo)) continue;
    tenuti.push(c); ids.add(c.id);
  }
  return ids;
}

/** Simbolo dei luoghi del racconto, per id. */
export const ICONA_LUOGO = {
  "rocca-abbaziale": "castello", "ponte-san-francesco": "ponte", "san-francesco": "monastero",
  "sant-andrea": "chiesa", "santa-maria-della-valle": "chiesa", "san-pietro": "chiesa",
  "museo-carta": "museo", "borgo-opifici": "opifici", municipio: "municipio", "teatro-narzio": "teatro",
  "santa-scolastica": "monastero", "sacro-speco": "monastero", "lungo-aniene": "fonte",
};

/** Simbolo da tag OpenStreetMap. Restituisce null se nessun simbolo è adatto. */
export function iconaDaTag(t = {}) {
  const a = t.amenity; const tu = t.tourism; const n = t.natural;
  if (t.emergency === "defibrillator") return "defibrillatore";
  if (a === "place_of_worship") return t.building === "monastery" || t.amenity === "monastery" || /monaster|convento/i.test(t.name ?? "") ? "monastero" : "chiesa";
  if (a === "monastery") return "monastero";
  const perAmenity = {
    hospital: "ospedale", pharmacy: "farmacia", school: "scuola", kindergarten: "scuola", post_office: "posta",
    bank: "banca", atm: "banca", fuel: "carburante", bus_station: "bus", townhall: "municipio", fire_station: "vigili",
    police: "polizia", parking: "parcheggio", toilets: "wc", charging_station: "ricarica",
    drinking_water: "fonte", fountain: "fonte", shelter: "rifugio",
    restaurant: "ristorante", fast_food: "ristorante", bar: "bar", cafe: "bar", pub: "bar", ice_cream: "bar", biergarten: "bar",
    theatre: "teatro", cinema: "teatro",
  };
  if (a && perAmenity[a]) return perAmenity[a];
  if (t.highway === "bus_stop" || t.public_transport === "platform" && t.bus === "yes") return "bus";
  if (t.man_made === "water_tap" || n === "spring") return "fonte";
  if (n === "cave_entrance") return "grotta";
  if (n === "peak") return "cima";
  if (tu === "viewpoint") return "belvedere";
  if (tu === "museum") return "museo";
  if (tu === "alpine_hut" || tu === "wilderness_hut") return "rifugio";
  if (tu === "camp_site") return "campeggio";
  if (["hotel", "guest_house", "apartment", "hostel", "chalet", "motel"].includes(tu) || t.agricultural === "agrotourism") return "alloggio";
  if (t.shop) return "negozio";
  if (t.historic === "castle") return "castello";
  if (t.bridge && t.bridge !== "no" && t.historic) return "ponte";
  return null;
}

/** Zoom da cui il simbolo è visibile. */
export function zoomSimbolo(icona) {
  return ZOOM_LIVELLO[ICONE[icona]?.livello] ?? Infinity;
}

/** Lato del cartello in pixel dello schermo: cresce con lo zoom, entro 13 e 22. */
export function latoSimbolo(zoom) {
  return Math.round(Math.max(13, Math.min(22, 13 + (zoom - 4.6) * 2.6)));
}

/** Definizioni SVG (<symbol>) di tutti i cartelli: piastrina color carta, contorno marrone sottile, pittogramma. */
export function defsSimboli() {
  return Object.entries(ICONE).map(([k, v]) =>
    '<symbol id="si-' + k + '" viewBox="0 0 20 20">' +
    '<rect x="0.6" y="0.6" width="18.8" height="18.8" rx="4.2" fill="#f6efe2" stroke="#5b4030" stroke-width="1.2"/>' +
    '<g fill="none" stroke="#4a3527" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + v.g + "</g></symbol>").join("");
}

/** Un simbolo isolato come SVG in linea (per la legenda). */
export function svgSimbolo(icona, lato = 18) {
  const v = ICONE[icona];
  if (!v) return "";
  return '<svg class="simbolo" width="' + lato + '" height="' + lato + '" viewBox="0 0 20 20" aria-hidden="true">' +
    '<rect x="0.6" y="0.6" width="18.8" height="18.8" rx="4.2" fill="#f6efe2" stroke="#5b4030" stroke-width="1.2"/>' +
    '<g fill="none" stroke="#4a3527" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + v.g + "</g></svg>";
}
