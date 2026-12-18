/**
 * Dati verificati a mano su fonti ufficiali per il comprensorio di Monte Livata e per le webcam.
 * Ogni voce riporta la fonte; nulla qui è dedotto da OpenStreetMap.
 * Copyright (c) 2026 NVerlini
 */

/** Colori delle piste come nella planimetria generale «Monna dell'Orso» di livata.it (legenda: blu facile, rosso media, nero esperti). */
export const PISTE_UFFICIALI = [
  { n: 1, nome: "del Topolino", difficolta: "facile", colore: "#1d6fd1" },
  { n: 2, nome: "delle Signore", difficolta: "facile", colore: "#1d6fd1" },
  { n: 3, nome: "Nordica", difficolta: "esperti", colore: "#1a1a1a" },
  { n: 4, nome: "Trasversale", difficolta: "media", colore: "#cf2e2e", nota: "snow park" },
  { n: 5, nome: "dell'Orso", difficolta: "media", colore: "#cf2e2e" },
  { n: 6, nome: "del Sole", difficolta: "media", colore: "#cf2e2e" },
];

export const IMPIANTO = {
  righe: [
    ["Tipo", "seggiovia quadriposto"],
    ["Quota", "da circa 1.618 m a circa 1.758 m"],
    ["Inaugurazione", "2013"],
    ["Gestore", "C.E.S.A. S.r.l., Roma"],
    ["Altri impianti", "nessuno skilift: la planimetria ufficiale mostra solo la seggiovia"],
  ],
  nota: "Quote e anno da Wikipedia (voce Monte Livata); la pagina del gestore conferma l'impianto di risalita a Monna dell'Orso ma non riporta le quote. Lo stato di apertura va verificato sui canali di livata.it o del gestore.",
  fonti: [],
  servizi: ["A · Biglietteria e noleggio", "B · Parcheggio", "C · Partenza seggiovia", "D · Arrivo seggiovia", "E · Bar e ristoro"],
};

export const LIVATA_TESTO = "Monte Livata, nel comune di Subiaco, è divisa in tre zone: la principale a 1.350 m, con la maggior parte di servizi e negozi, il Centro sportivo dell'Anello e la slittinovia; Campo dell'Osso a 1.550 m, base per la maggior parte delle escursioni, con il Family Park e la pista da fondo «Tricolore»; Monna dell'Orso a 1.650 m, sede della seggiovia e partenza della sterrata per la vetta di Monte Autore e per il principale punto panoramico. Non è dipinta sulla mappa: qui trovi le informazioni verificate.";

/** Webcam verificate: nessun fornitore dichiara che l'incorporamento da siti terzi sia consentito, quindi solo link. */
export const WEBCAM = [
  { id: "ramsat-livata", zona: "livata", nome: "Monte Livata, panoramica 4K (diretta e 2 viste)", fornitore: "RAMSAT / RMS Multimedia", url: "https://ramsat.it/webcam-montelivata/", incorporabile: false },
  { id: "meteo-lazio-rm175", zona: "livata", nome: "Monte Livata, Centro Visite (RM-175)", fornitore: "Meteo Lazio", url: "https://www.meteoregionelazio.it/rete/webcam.php?id=RM-175", incorporabile: false },
  { id: "livata-it", zona: "livata", nome: "Monte Livata, Orzella Sport / livata.it", fornitore: "livata.it / Orzella Sport", url: "https://livata.it/", incorporabile: false },
  { id: "vedetta-aniene", zona: "subiaco", nome: "Subiaco, fiume Aniene", fornitore: "Vedetta", url: "https://vedetta.org/webcam/italia/lazio/roma/fiume-aniene/", incorporabile: false },
];

/** Schede del Catalogo generale dei beni culturali (ICCD) associate per nome ai luoghi. */
const BASE = "http://dati.beniculturali.it/iccd/schede/resource/CulturalInstituteOrSite/";
export const ICCD = {
  "sant-andrea": { titolo: "Chiesa di S. Andrea", uri: BASE + "S018339_Chiesa_di_S__Andrea" },
  "san-francesco": { titolo: "Chiesa di S. Francesco", uri: BASE + "S018341_Chiesa_di_S__Francesco" },
  "santa-maria-della-valle": { titolo: "Chiesa S. Maria della Valle", uri: BASE + "S018342_Chiesa_S__Maria_della_Valle" },
  "rocca-abbaziale": { titolo: "Rocca", uri: BASE + "S018345_Rocca" },
  "santa-scolastica": { titolo: "Monastero di S. Scolastica", uri: BASE + "S018350_Monastero_di_S__Scolastica" },
  "sacro-speco": { titolo: "Monastero del S. Speco", uri: BASE + "S018348_Monastero_del_S__Speco" },
};
