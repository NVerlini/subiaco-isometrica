/**
 * Funzioni pure per i nuovi dati aperti: lunghezze, semplificazione e ritaglio delle linee,
 * segnavia dei sentieri, etichette in italiano dei tag OSM, importi.
 * Usate da scripts/dati-aperti.mjs e dai test.
 * Copyright (c) 2026 NVerlini
 */

/** Lunghezza in metri di una spezzata [[lon, lat], …] (approssimazione locale, errore trascurabile a questa scala). */
export function lunghezzaM(punti) {
  let s = 0;
  for (let i = 1; i < punti.length; i++) {
    const [lo1, la1] = punti[i - 1]; const [lo2, la2] = punti[i];
    const dx = (lo2 - lo1) * 111320 * Math.cos(((la1 + la2) / 2) * Math.PI / 180);
    const dy = (la2 - la1) * 110574;
    s += Math.hypot(dx, dy);
  }
  return s;
}

/** Douglas-Peucker su punti [x, y] (pixel d'arte). */
export function semplifica(punti, tolleranza = 6) {
  if (punti.length <= 2) return punti.slice();
  const d = (p, a, b) => {
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
  };
  const tieni = new Uint8Array(punti.length); tieni[0] = 1; tieni[punti.length - 1] = 1;
  const pila = [[0, punti.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop();
    let m = -1; let dm = tolleranza;
    for (let k = i + 1; k < j; k++) { const v = d(punti[k], punti[i], punti[j]); if (v > dm) { dm = v; m = k; } }
    if (m >= 0) { tieni[m] = 1; pila.push([i, m], [m, j]); }
  }
  return punti.filter((_, i) => tieni[i]);
}

/** Tratti consecutivi di una spezzata con almeno un estremo dentro (include il punto di confine). */
export function trattiDentro(punti, dentro) {
  const out = []; let cur = [];
  for (let i = 0; i < punti.length; i++) {
    const ok = dentro(punti[i]);
    if (ok) {
      if (!cur.length && i > 0) cur.push(punti[i - 1]);
      cur.push(punti[i]);
    } else if (cur.length) { cur.push(punti[i]); out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out.filter((t) => t.length >= 2);
}

const COLORI = {
  red: "rosso", white: "bianco", yellow: "giallo", green: "verde", blue: "blu", black: "nero", brown: "marrone",
  orange: "arancione", purple: "viola", gray: "grigio", grey: "grigio",
};
const FORME = {
  stripe: "striscia", bar: "barra", corner: "angolo", frame: "cornice", round: "cerchio", dot: "punto", triangle: "triangolo",
  diamond: "rombo", cross: "croce", circle: "cerchio", lower: "metà inferiore", turned_T: "T rovesciata", arch: "arco",
};
/**
 * Descrizione in italiano del tag osmc:symbol (colore traccia : sfondo : simbolo : testo : colore testo).
 * Esempio: "red:red:white_stripe:661B:black" → "bianco-rosso (sfondo rosso, striscia bianca), numero 661B".
 */
export function descriviSegnavia(sym) {
  if (!sym) return null;
  const [, sfondo, simbolo, testo] = String(sym).split(":");
  if (/^red$|^red_/.test(sfondo ?? "") && /^white_stripe$/.test(simbolo ?? "")) return "bianco-rosso del CAI" + (testo ? ", numero " + testo : "");
  const parti = [];
  const col = (s) => COLORI[s] ?? s;
  if (sfondo) {
    const [c, ...f] = sfondo.split("_");
    parti.push("sfondo " + col(c) + (f.length ? " (" + (FORME[f.join("_")] ?? f.join(" ")) + ")" : ""));
  }
  if (simbolo) {
    const [c, ...f] = simbolo.split("_");
    parti.push("simbolo " + (FORME[f.join("_")] ?? f.join(" ") ?? "") + " " + col(c));
  }
  if (testo) parti.push("scritta «" + testo + "»");
  return parti.join(", ").replace(/\s+/g, " ").trim();
}

/** Scala di difficoltà CAI (tag cai_scale). */
export const SCALA_CAI = {
  T: "T · turistico", E: "E · escursionistico", EE: "EE · per escursionisti esperti",
  EEA: "EEA · per escursionisti esperti con attrezzatura", EAI: "EAI · escursionistico in ambiente innevato",
};

/** Etichetta in italiano di un esercizio da tag OSM. */
export function tipoEsercizio(t = {}) {
  const am = { restaurant: "Ristorante", fast_food: "Cibo da asporto", bar: "Bar", cafe: "Caffè", pub: "Pub", ice_cream: "Gelateria", biergarten: "Birreria all'aperto" };
  if (am[t.amenity]) return am[t.amenity];
  if (t.agricultural === "agrotourism" || t.guest_house === "agritourism" || t.guest_house === "agriturismo") return "Agriturismo";
  if (t.tourism === "guest_house") return t.guest_house === "bed_and_breakfast" ? "B&B" : "Affittacamere o B&B";
  const tu = { hotel: "Albergo", apartment: "Casa vacanze", hostel: "Ostello", camp_site: "Campeggio", chalet: "Chalet", motel: "Motel" };
  if (tu[t.tourism]) return tu[t.tourism];
  const sh = {
    supermarket: "Supermercato", convenience: "Alimentari", bakery: "Panificio", confectionery: "Pasticceria", pastry: "Pasticceria",
    butcher: "Macelleria", greengrocer: "Frutta e verdura", deli: "Gastronomia", wine: "Enoteca", alcohol: "Enoteca", beverages: "Bevande",
    doityourself: "Ferramenta e fai da te", hardware: "Ferramenta", sports: "Articoli sportivi", gift: "Souvenir e regali",
    bicycle: "Biciclette", religion: "Articoli religiosi", tobacco: "Tabaccheria", optician: "Ottica", clothes: "Abbigliamento",
    shoes: "Calzature", hairdresser: "Parrucchiere", beauty: "Estetista", books: "Libreria", newsagent: "Edicola", florist: "Fiorista",
    chemist: "Drogheria", mobile_phone: "Telefonia", electronics: "Elettronica", furniture: "Arredamento", jewelry: "Gioielleria",
    car_repair: "Autofficina", car: "Concessionaria auto", pet: "Animali", stationery: "Cartoleria", kiosk: "Chiosco", farm: "Prodotti agricoli",
    cheese: "Formaggi", seafood: "Pescheria", variety_store: "Bazar", copyshop: "Copisteria", laundry: "Lavanderia", travel_agency: "Agenzia di viaggi",
  };
  if (t.shop) return sh[t.shop] ?? "Negozio";
  return "Esercizio";
}

/** Gruppo dell'esercizio, per la sezione dell'elenco. */
export function gruppoEsercizio(t = {}) {
  if (["restaurant", "fast_food", "bar", "cafe", "pub", "ice_cream", "biergarten"].includes(t.amenity)) return "mangiare";
  if (t.tourism || t.agricultural === "agrotourism") return "dormire";
  return "negozi";
}

/** Importo in euro con separatori italiani, senza decimali. Accetta "1160761,50" o numeri. */
export function euro(v) {
  const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  return Math.round(n).toLocaleString("it-IT") + " €";
}

/** Link per correggere o aggiungere un'attività su OpenStreetMap. */
export function linkEsercente(tipo, id, lat, lon) {
  return [
    { t: "Modifica i dati su OpenStreetMap", u: "https://www.openstreetmap.org/edit?" + tipo + "=" + id },
    { t: "Segnala una correzione con una nota OSM", u: "https://www.openstreetmap.org/note/new#map=19/" + lat.toFixed(5) + "/" + lon.toFixed(5) },
  ];
}

/** Osservazione iNaturalist utilizzabile: foto con licenza CC0, CC BY o CC BY-SA. */
export const LICENZE_FOTO = { cc0: "CC0", "cc-by": "CC BY 4.0", "cc-by-sa": "CC BY-SA 4.0" };
export const URL_LICENZA = {
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/", "cc-by": "https://creativecommons.org/licenses/by/4.0/",
  "cc-by-sa": "https://creativecommons.org/licenses/by-sa/4.0/",
};
