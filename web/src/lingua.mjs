/**
 * Selettore bilingue IT / EN per Subiaco Isometrica.
 * Salva la preferenza in localStorage ("subiaco-lang") e supporta ?lang=en / ?lang=it.
 * I nomi propri dei luoghi restano in italiano autentico; interfaccia, categorie,
 * pannelli (Natura, Area Protetta 9210*, Dal vivo, Timbri, Meteo) si traducono in inglese.
 * Copyright (c) 2026 NVerlini
 */

export const LINGUE = ["it", "en"];
export const CHIAVE_LINGUA = "subiaco-lang";

export function normalizzaLingua(valore) {
  const v = String(valore ?? "").trim().toLowerCase();
  return v === "en" ? "en" : "it";
}

export function leggiLinguaIniziale({
  search = typeof location !== "undefined" ? location.search : "",
  storage = typeof localStorage !== "undefined" ? localStorage : null,
} = {}) {
  const params = new URLSearchParams(search || "");
  const q = params.get("lang");
  if (q && LINGUE.includes(q.trim().toLowerCase())) {
    const scelta = normalizzaLingua(q);
    try { storage?.setItem(CHIAVE_LINGUA, scelta); } catch { /* modalità privata */ }
    return scelta;
  }
  try {
    const salvata = storage?.getItem(CHIAVE_LINGUA);
    if (salvata && LINGUE.includes(salvata.trim().toLowerCase())) {
      return normalizzaLingua(salvata);
    }
  } catch { /* modalità privata */ }
  return "it";
}

export function salvaLingua(lang, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const scelta = normalizzaLingua(lang);
  try { storage?.setItem(CHIAVE_LINGUA, scelta); } catch { /* modalità privata */ }
  return scelta;
}

export const TESTI = {
  it: {
    // Testata e controlli principali
    mappaAriaSubiaco: "Mappa isometrica di Subiaco",
    mappaAriaLivata: "Mappa isometrica di Monte Livata",
    caricamentoMappa: "Caricamento della mappa…",
    caricamento: "Caricamento",
    selettoreRegioneAria: "Mappa",
    luoghi: "Luoghi",
    scopriSubiaco: "Scopri Subiaco",
    esciGiro: "Esci dal giro",
    timbri: "Timbri",
    natura: "Natura",
    dalVivo: "Dal vivo",
    cambiaLinguaLabel: "EN",
    cambiaLinguaAria: "Switch language to English",
    cambiaLinguaTitle: "English / Italiano",

    // Elenco luoghi e ricerca
    cercaPlaceholder: "Cerca un luogo…",
    cercaAria: "Cerca un luogo",
    categorieAria: "Categorie",
    tutteCategorie: "Tutte",
    nessunLuogo: "Nessun luogo trovato.",
    legendaSimboli: "Legenda dei simboli",

    // Luce, neve, meteo e aria
    meteoCaricamento: "Meteo in caricamento…",
    meteoNonDisponibile: "Meteo non disponibile.",
    neveAria: "Neve",
    zeroTermico: "Zero termico",
    neveLabel: "neve",
    webcamLive: "Webcam live: ",
    alba: "Alba",
    tramonto: "Tramonto",
    meteoDettagli: "Dettagli",
    aria: "Aria",
    ariaDettagli: "Dettagli",
    pollini: "Pollini",
    clima12Mesi: "Clima 12 mesi",
    climaCarica: "Caricamento clima storico…",
    climaNonDisp: "Clima storico non disponibile.",
    climaMese: "Mese",
    climaMin: "Min",
    climaMed: "Med",
    climaMax: "Max",
    climaPioggia: "Pioggia",
    climaMedia: "Media",

    // Zoom e azioni in basso
    zoomAvvicina: "Avvicina",
    zoomAllontana: "Allontana",
    zoomVistaIntera: "Vista intera",
    condividi: "Condividi",
    segnalaErrore: "Segnala un errore",
    linkCopiato: "Link copiato",
    copiaLinkManuale: "Copia il link dalla barra degli indirizzi",
    testoCondivisione: "Guarda Subiaco in mappa isometrica",

    // Scheda luogo e giro
    chiudi: "Chiudi",
    loSapevi: "Lo sapevi? ",
    sentProfilo: "Profilo altimetrico",
    sentLunghezza: "Lunghezza",
    sentDislivello: "Dislivello",
    sentQuota: "Quota",
    sentTempo: "Tempo stimato",
    sentScaricaGpx: "Scarica GPX",
    sentScaricaGpxAria: "Scarica la traccia GPX del sentiero",
    sentNotaTempo: "Quote dal modello digitale del terreno Copernicus; tempo indicativo secondo la regola CAI, soste escluse.",
    fonte: "Fonte",
    timbro: "Timbro",
    timbra: "Timbra",
    timbroRaccolto: "Timbro raccolto",
    timbroDaRaccogliere: "Timbro da raccogliere",
    timbroIstruzione: "Vai sul posto e premi Timbra.",
    timbroIl: "Il ",
    gpsLettura: "Leggo il GPS…",
    gpsNonDisponibile: "Posizione non disponibile: controlla i permessi del GPS.",
    gpsImpreciso: "GPS non abbastanza preciso. Riprova all'aperto.",
    gpsDistanzaPrefix: "Sei a circa ",
    gpsDistanzaSuffix: " metri dal punto.",
    timbroRaccoltoAvviso: "Timbro raccolto: ",
    indietro: "← Indietro",
    avanti: "Avanti →",
    fineGiro: "Fine giro",
    giroCompletato: "Giro completato!",
    tappa: "Tappa",
    di: "di",

    // Pannello Timbri
    timbriTitolo: "Quanto sei sublacense?",
    timbriSpiega: "Vai sul posto e premi «Timbra»: il telefono legge il GPS per qualche secondo. Timbri e date restano solo in questo browser.",
    timbriCollezione: "Collezione",
    timbriNascosti: "Luoghi nascosti",
    timbriSu: "timbri su",
    perDiventare: "per diventare",

    // Pannello Natura & Area Protetta
    naturaAria: "Natura e Area Protetta dei Monti Simbruini",
    naturaEyebrow: "Monti Simbruini · Valle dell'Aniene",
    naturaTitolo: "Natura e Area Protetta",
    naturaTabsAria: "Sezioni naturalistiche",
    naturaTabBio: "Biodiversità",
    naturaTabArea: "Area Protetta 9210*",
    naturaFiltroZonaAria: "Filtra per zona",
    naturaZonaTutte: "Tutto il territorio",
    naturaZonaSubiaco: "Subiaco e Valle dell'Aniene",
    naturaZonaLivata: "Monte Livata e Faggete",
    naturaFiltroGruppoAria: "Filtra per gruppo",
    naturaGruppoTutti: "Tutti",
    naturaGruppoFlora: "Flora",
    naturaGruppoFauna: "Fauna",
    naturaGruppoFunghi: "Funghi",
    naturaOssVerificate: "osservazioni verificate",
    naturaSpecieRilevate: "specie rilevate",
    naturaZonaTutteLabel: "Subiaco, Valle dell'Aniene e Monte Livata",
    naturaVuoto: "Nessuna specie in questa selezione. Prova un altro filtro.",
    naturaCaricamento: "Caricamento delle specie osservate…",
    naturaErrore: "Impossibile caricare l'elenco delle specie in questo momento.",
    naturaOssAbb: "oss.",
    naturaApriScheda: "Apri scheda di",
    naturaSuInat: "su iNaturalist",
    naturaPiedePre: "Dati da osservazioni verificate di citizen science su ",
    naturaPiedeMid: " (aggiornati al ",
    naturaPiedePost: "), con fotografie in licenza Creative Commons. Per la tutela della fauna e della flora selvatica non sono mostrate coordinate esatte dei singoli avvistamenti.",

    // Pannello Dal vivo
    liveAria: "Dal vivo: bus Cotral, ISS, satelliti e aerei in volo",
    liveChiudiAria: "Chiudi pannello dal vivo",
    liveFiltriAria: "Sorgenti dal vivo",
    liveChipBus: "Bus Cotral",
    liveChipCielo: "ISS e satelliti",
    livePiede: "Fonti: Cotral via BusOne, Where The ISS At, CelesTrak, adsb.lol",
    liveBusTitolo: "Bus Cotral",
    liveBusErrore: "Feed Cotral temporaneamente non raggiungibile.",
    liveBusCaricamento: "Ricerca bus in corso…",
    liveBusNessuno: "Nessun bus Cotral attivo sulle tratte di Subiaco in questo momento.",
    liveBusInMappa: "In mappa",
    liveBusAvvicinamento: "In avvicinamento",
    liveIssTitolo: "Stazione Spaziale (ISS)",
    liveIssErrore: "Posizione ISS temporaneamente non disponibile.",
    liveIssCaricamento: "Connessione alla telemetria ISS…",
    liveIssQuota: "Quota",
    liveIssDistanzaPre: "A ",
    liveIssDistanzaMid: " da ",
    liveSatTitolo: "Satelliti sopra ",
    liveSatErrore: "Dati orbitali temporaneamente non disponibili.",
    liveSatCaricamento: "Calcolo orbite in corso…",
    gps: "La mia posizione",
    gpsCarica: "Ricerca della posizione…",
    gpsNegato: "Permesso di posizione negato: attivalo nelle impostazioni del browser per vederti sulla mappa.",
    gpsNonSupp: "Il tuo dispositivo non supporta la geolocalizzazione.",
    gpsTimeout: "Posizione non disponibile al momento: riprova tra poco.",
    gpsTrovato: "Sei qui!",
    gpsSpento: "Posizione nascosta.",
    liveVerso: "Verso ",
    liveAgg: "Agg. ",
    liveInCorsa: "In corsa",
    liveQuota: "Quota ",
    liveSopraTesta: " · sopra la testa",
    liveIssNome: "Stazione Spaziale Internazionale (ISS)",
    liveMostraMappa: "Mostra sulla mappa",
    liveFuoriBusMid: " è ancora fuori mappa: ",
    liveFuoriIss: "La ISS ora è sotto l'orizzonte: ",
    liveFuoriKm: " km verso ",
    liveSatSceso: "Satellite appena sceso sotto l'orizzonte.",
    liveSatNessuno: "Nessun satellite luminoso sopra i 10° in questo istante.",
    liveAereiTitolo: "Aerei in volo",
    liveAereiErrore: "Dati degli aerei temporaneamente non disponibili.",
    liveAereiCaricamento: "Ricerca aerei in corso…",
    liveAereiNessuno: "Nessun aereo rilevato sopra Subiaco e i Monti Simbruini in questo momento.",
    liveAereoNome: "Aereo",
    liveAereoQuotaIgnota: "quota non disponibile",
    liveFuoriAereoPre: "L'aereo ",
    liveFuoriAereoMid: " è fuori mappa: ",
    liveAereoSparito: "Questo aereo non è più rilevato nell'area.",

    // Crediti
    toccaDettagli: "tocca per i dettagli",
    clicDettagli: "clic per i dettagli",
    timbroIndizio: "Indizio: ",
    timbraQui: "Timbra qui",
    timbroAncoraDaTrovare: "Ancora da trovare",
    notaDintorni: "Questo luogo è fuori dalla mappa dipinta di Subiaco.",
    notaFuoriArea: "Questo luogo è fuori dalla parte di mappa visibile.",
    notaBordo: "Il monastero è al bordo della mappa, in parte sotto le nuvole.",
    notaDistanzaBordo: "Distanza dal bordo dipinto: circa ",
    liveCorsaCotral: "Corsa Cotral",
    liveLinea: "Linea ",
    liveAlSole: "al sole",
    liveInOmbra: "in ombra",
    creditiBottone: "© OpenStreetMap, Regione Lazio e altri",
  },
  en: {
    // Header & main controls
    mappaAriaSubiaco: "Isometric map of Subiaco",
    mappaAriaLivata: "Isometric map of Monte Livata",
    caricamentoMappa: "Loading map…",
    caricamento: "Loading",
    selettoreRegioneAria: "Map",
    luoghi: "Places",
    scopriSubiaco: "Discover Subiaco",
    esciGiro: "Exit walk",
    timbri: "Stamps",
    natura: "Nature",
    dalVivo: "Live",
    cambiaLinguaLabel: "IT",
    cambiaLinguaAria: "Passa alla lingua italiana",
    cambiaLinguaTitle: "Italiano / English",

    // Places list & search
    cercaPlaceholder: "Search a place…",
    cercaAria: "Search a place",
    categorieAria: "Categories",
    tutteCategorie: "All",
    nessunLuogo: "No places found.",
    legendaSimboli: "Map symbols legend",

    // Light, snow, weather & air
    meteoCaricamento: "Loading weather…",
    meteoNonDisponibile: "Weather unavailable.",
    neveAria: "Snow",
    zeroTermico: "Freezing level",
    neveLabel: "snow",
    webcamLive: "Live webcams: ",
    alba: "Sunrise",
    tramonto: "Sunset",
    meteoDettagli: "Details",
    aria: "Air",
    ariaDettagli: "Details",
    pollini: "Pollen",
    clima12Mesi: "12-month climate",
    climaCarica: "Loading historical climate…",
    climaNonDisp: "Historical climate unavailable.",
    climaMese: "Month",
    climaMin: "Min",
    climaMed: "Avg",
    climaMax: "Max",
    climaPioggia: "Rain",
    climaMedia: "Avg",

    // Zoom & bottom actions
    zoomAvvicina: "Zoom in",
    zoomAllontana: "Zoom out",
    zoomVistaIntera: "Full view",
    condividi: "Share",
    segnalaErrore: "Report an issue",
    linkCopiato: "Link copied",
    copiaLinkManuale: "Copy the link from the address bar",
    testoCondivisione: "Explore Subiaco on an interactive isometric map",

    // Place card & guided walk
    chiudi: "Close",
    loSapevi: "Did you know? ",
    sentProfilo: "Elevation profile",
    sentLunghezza: "Distance",
    sentDislivello: "Elevation gain",
    sentQuota: "Elevation",
    sentTempo: "Est. time",
    sentScaricaGpx: "Download GPX",
    sentScaricaGpxAria: "Download the GPX track of this trail",
    sentNotaTempo: "Elevations from the Copernicus digital elevation model; indicative walking time using the CAI rule, breaks excluded.",
    fonte: "Source",
    timbro: "Stamp",
    timbra: "Stamp",
    timbroRaccolto: "Stamp collected",
    timbroDaRaccogliere: "Stamp to collect",
    timbroIstruzione: "Visit the spot and tap Stamp.",
    timbroIl: "On ",
    gpsLettura: "Reading GPS…",
    gpsNonDisponibile: "Location unavailable: check GPS permissions.",
    gpsImpreciso: "GPS accuracy too low. Try again outdoors.",
    gpsDistanzaPrefix: "You are about ",
    gpsDistanzaSuffix: " meters from the spot.",
    timbroRaccoltoAvviso: "Stamp collected: ",
    indietro: "← Back",
    avanti: "Next →",
    fineGiro: "Finish walk",
    giroCompletato: "Walk completed!",
    tappa: "Stop",
    di: "of",

    // Stamps panel
    timbriTitolo: "Subiaco Passport",
    timbriSpiega: "Visit each spot and tap “Stamp”: your phone checks GPS for a few seconds. Stamps and dates stay only in this browser.",
    timbriCollezione: "Collection",
    timbriNascosti: "Hidden spots",
    timbriSu: "stamps of",
    perDiventare: "to reach",

    // Nature & Protected Area panel
    naturaAria: "Nature and Protected Area of Monti Simbruini",
    naturaEyebrow: "Monti Simbruini · Aniene Valley",
    naturaTitolo: "Nature & Protected Area",
    naturaTabsAria: "Nature sections",
    naturaTabBio: "Biodiversity",
    naturaTabArea: "Protected Area 9210*",
    naturaFiltroZonaAria: "Filter by area",
    naturaZonaTutte: "All areas",
    naturaZonaSubiaco: "Subiaco & Aniene Valley",
    naturaZonaLivata: "Monte Livata & Beech Forests",
    naturaFiltroGruppoAria: "Filter by group",
    naturaGruppoTutti: "All",
    naturaGruppoFlora: "Flora",
    naturaGruppoFauna: "Fauna",
    naturaGruppoFunghi: "Fungi",
    naturaOssVerificate: "verified observations",
    naturaSpecieRilevate: "recorded species",
    naturaZonaTutteLabel: "Subiaco, Aniene Valley & Monte Livata",
    naturaVuoto: "No species match this filter. Try another selection.",
    naturaCaricamento: "Loading recorded species…",
    naturaErrore: "Unable to load the species list right now.",
    naturaOssAbb: "obs.",
    naturaApriScheda: "Open page for",
    naturaSuInat: "on iNaturalist",
    naturaPiedePre: "Data from verified citizen-science observations on ",
    naturaPiedeMid: " (updated ",
    naturaPiedePost: "), with Creative Commons licensed photographs. To protect wild flora and fauna, exact sighting coordinates are never displayed.",

    // Live panel
    liveAria: "Live: Cotral buses, ISS, satellites and aircraft",
    liveChiudiAria: "Close live panel",
    liveFiltriAria: "Live layers",
    liveChipBus: "Cotral Buses",
    liveChipCielo: "ISS & Satellites",
    livePiede: "Sources: Cotral via BusOne, Where The ISS At, CelesTrak, adsb.lol",
    liveBusTitolo: "Cotral Buses",
    liveBusErrore: "Cotral live feed temporarily unreachable.",
    liveBusCaricamento: "Looking for active buses…",
    liveBusNessuno: "No active Cotral buses on Subiaco routes right now.",
    liveBusInMappa: "On map",
    liveBusAvvicinamento: "Approaching",
    liveIssTitolo: "Space Station (ISS)",
    liveIssErrore: "ISS position temporarily unavailable.",
    liveIssCaricamento: "Connecting to ISS telemetry…",
    liveIssQuota: "Altitude",
    liveIssDistanzaPre: "",
    liveIssDistanzaMid: " from ",
    liveSatTitolo: "Satellites over ",
    liveSatErrore: "Orbital data temporarily unavailable.",
    liveSatCaricamento: "Computing orbits…",
    gps: "My location",
    gpsCarica: "Finding your location…",
    gpsNegato: "Location permission denied: enable it in your browser settings to see yourself on the map.",
    gpsNonSupp: "Your device does not support geolocation.",
    gpsTimeout: "Location unavailable right now: please try again shortly.",
    gpsTrovato: "You are here!",
    gpsSpento: "Location hidden.",
    liveVerso: "Towards ",
    liveAgg: "Updated ",
    liveInCorsa: "En route",
    liveQuota: "Altitude ",
    liveSopraTesta: " · overhead",
    liveIssNome: "International Space Station (ISS)",
    liveMostraMappa: "Show on map",
    liveFuoriBusMid: " is still off the map: ",
    liveFuoriIss: "The ISS is below the horizon right now: ",
    liveFuoriKm: " km to the ",
    liveSatSceso: "Satellite has just dropped below the horizon.",
    liveSatNessuno: "No bright satellites above 10° right now.",
    liveAereiTitolo: "Live aircraft",
    liveAereiErrore: "Aircraft data temporarily unavailable.",
    liveAereiCaricamento: "Looking for aircraft…",
    liveAereiNessuno: "No aircraft detected over Subiaco and the Simbruini Mountains right now.",
    liveAereoNome: "Aircraft",
    liveAereoQuotaIgnota: "altitude unavailable",
    liveFuoriAereoPre: "Aircraft ",
    liveFuoriAereoMid: " is off the map: ",
    liveAereoSparito: "This aircraft is no longer detected in the area.",

    // Credits
    toccaDettagli: "tap for details",
    clicDettagli: "click for details",
    timbroIndizio: "Clue: ",
    timbraQui: "Stamp here",
    timbroAncoraDaTrovare: "Still to be found",
    notaDintorni: "This place is outside the painted map of Subiaco.",
    notaFuoriArea: "This place is outside the visible part of the map.",
    notaBordo: "The monastery is at the edge of the map, partly under the clouds.",
    notaDistanzaBordo: "Distance from the edge of the painted area: about ",
    liveCorsaCotral: "Cotral service",
    liveLinea: "Line ",
    liveAlSole: "in sunlight",
    liveInOmbra: "in eclipse",
    creditiBottone: "© OpenStreetMap, Regione Lazio & others",
  },
};

export function t(chiave, lang = "it") {
  const l = normalizzaLingua(lang);
  return TESTI[l][chiave] ?? TESTI.it[chiave] ?? chiave;
}

const CATEGORIE_EN = {
  Tutte: "All",
  Storia: "History",
  Chiese: "Churches",
  Monasteri: "Monasteries",
  Borgo: "Old Town",
  Natura: "Nature",
  Sentieri: "Trails",
  Servizi: "Services",
  Comune: "Civic",
  Piste: "Slopes",
  Impianti: "Lifts",
  Rifugi: "Refuges",
  Vette: "Peaks",
  "Punti panoramici": "Viewpoints",
  "Impianto di risalita": "Ski lift",
  "Pista da discesa · nera (difficile)": "Downhill slope \u00b7 black (difficult)",
  "Pista da discesa · rossa (media)": "Downhill slope \u00b7 red (intermediate)",
  "Pista da discesa · blu (facile)": "Downhill slope \u00b7 blue (easy)",
  "Collegamento sci": "Ski link",
  "Sci di fondo": "Cross-country skiing",
  "Località montana": "Mountain village",
  "Servizio pubblico": "Public service",
  "Salute": "Health",
  "Sorgente": "Spring",
  "Panorama": "Viewpoint",
  "Area pubblica": "Public area",
  "Parcheggio pubblico": "Public car park",
  "Sentiero escursionistico": "Hiking trail",
  "Percorso MTB": "MTB route",
  "Nascosto": "Hidden",
};

export function traduciCategoria(cat, lang = "it") {
  if (normalizzaLingua(lang) === "it") return cat;
  if (CATEGORIE_EN[cat]) return CATEGORIE_EN[cat];
  const cima = /^Cima · (.+)$/.exec(cat ?? "");
  if (cima) return "Peak · " + cima[1];
  return cat;
}

const SEZIONI_EN = {
  natura: "Nature & Mountains",
  sentieri: "Trails & Routes",
  servizi: "Services",
  comune: "Municipality",
};

export function traduciSezione(id, titoloIt, lang = "it") {
  if (normalizzaLingua(lang) === "it") return titoloIt;
  return SEZIONI_EN[id] ?? titoloIt;
}

const GRUPPI_NATURA_EN = {
  Tutti: "All",
  Flora: "Flora",
  Fauna: "Fauna",
  Funghi: "Fungi",
};

export function traduciGruppoNatura(gruppo, lang = "it") {
  if (normalizzaLingua(lang) === "it") return gruppo;
  return GRUPPI_NATURA_EN[gruppo] ?? gruppo;
}

const GRADI_EN = {
  "Di passaggio": "Passing through",
  Visitatore: "Visitor",
  "Amico dell'Aniene": "Friend of the Aniene",
  Sublacense: "Sublacense",
  "Sublacense DOC": "True Sublacense",
};

export function traduciGrado(nomeIt, lang = "it") {
  if (normalizzaLingua(lang) === "it") return nomeIt;
  return GRADI_EN[nomeIt] ?? nomeIt;
}

const ARIA_EN = {
  Ottima: "Excellent",
  Buona: "Good",
  Discreta: "Fair",
  Mediocre: "Moderate",
  Scarsa: "Poor",
  Pessima: "Very poor",
};

export function traduciAriaEtichetta(etichettaIt, lang = "it") {
  if (normalizzaLingua(lang) === "it") return etichettaIt;
  return ARIA_EN[etichettaIt] ?? etichettaIt;
}

const METEO_EN = {
  sereno: "clear",
  "poco nuvoloso": "mostly clear",
  "parzialmente nuvoloso": "partly cloudy",
  nuvoloso: "cloudy",
  coperto: "overcast",
  nebbia: "fog",
  pioggerella: "drizzle",
  pioggia: "rain",
  "pioggia forte": "heavy rain",
  neve: "snow",
  rovesci: "showers",
  "rovesci di neve": "snow showers",
  temporale: "thunderstorm",
  variabile: "variable",
};

export function traduciMeteoTesto(testoIt, lang = "it") {
  if (normalizzaLingua(lang) === "it" || !testoIt) return testoIt;
  const key = String(testoIt).trim().toLowerCase();
  return METEO_EN[key] ?? testoIt;
}

export function traduciFonte(testoIt, lang = "it") {
  if (normalizzaLingua(lang) === "it" || !testoIt) return testoIt;
  return String(testoIt)
    .replace("Piramide dipinta", "Painted map")
    .replace("Piramide demo", "Demo map")
    .replace("innevata", "snowy")
    .replace("senza neve", "snow-free");
}

export function traduciNeveSintesi(sintesiIt, lang = "it") {
  if (normalizzaLingua(lang) === "it" || !sintesiIt) return sintesiIt;
  return String(sintesiIt)
    .replace(/^Innevata/, "Snow cover")
    .replace(/^Senza neve/, "No snow")
    .replace("Live: nessuna neve", "Live: no snow")
    .replace("Live: neve (satellite)", "Live: snow (satellite)")
    .replace(/^Live: neve /, "Live: snow ");
}

/** Applica le traduzioni statiche agli elementi DOM già presenti in index.html. */
export function applicaLinguaDom(lang = "it", doc = typeof document !== "undefined" ? document : null) {
  const l = normalizzaLingua(lang);
  if (!doc) return l;
  doc.documentElement.lang = l;

  const setText = (sel, key) => {
    const el = doc.querySelector(sel);
    if (el) el.textContent = t(key, l);
  };
  const setAttr = (sel, attr, key) => {
    const el = doc.querySelector(sel);
    if (el) el.setAttribute(attr, t(key, l));
  };

  setAttr("#selettore-regione", "aria-label", "selettoreRegioneAria");
  setText("#apri-luoghi", "luoghi");
  setText("#apri-timbri", "timbri");
  setText("#apri-natura", "natura");
  const btnLive = doc.querySelector("#apri-live");
  if (btnLive) {
    btnLive.innerHTML = '<span class="punto-live" aria-hidden="true"></span>' + t("dalVivo", l);
  }
  const btnLingua = doc.querySelector("#cambia-lingua");
  if (btnLingua) {
    btnLingua.textContent = t("cambiaLinguaLabel", l);
    btnLingua.setAttribute("aria-label", t("cambiaLinguaAria", l));
    btnLingua.setAttribute("title", t("cambiaLinguaTitle", l));
  }

  setAttr("#luoghi", "aria-label", "luoghi");
  setAttr("#cerca", "placeholder", "cercaPlaceholder");
  setAttr("#cerca", "aria-label", "cercaAria");
  setAttr("#categorie", "aria-label", "categorieAria");
  setText("#legenda summary", "legendaSimboli");



  setAttr("#zoom-piu", "aria-label", "zoomAvvicina");
  setAttr("#zoom-meno", "aria-label", "zoomAllontana");
  setAttr("#zoom-casa", "aria-label", "zoomVistaIntera");
  setAttr("#zoom-casa", "title", "zoomVistaIntera");

  setText("#condividi", "condividi");
  setText("#segnala", "segnalaErrore");

  setAttr("#chiudi", "aria-label", "chiudi");
  setText("#scheda .timbra", "timbra");
  setText("#scheda .giro-nav .indietro", "indietro");
  setText("#scheda .fonte-scheda a:first-child", "fonte");

  setAttr("#timbri", "aria-label", "timbriTitolo");
  setAttr("#chiudi-timbri", "aria-label", "chiudi");
  setText("#timbri h2", "timbriTitolo");
  setText("#timbri .spiega", "timbriSpiega");
  const timbriH3 = doc.querySelectorAll("#timbri h3");
  if (timbriH3[0]) timbriH3[0].textContent = t("timbriCollezione", l);
  if (timbriH3[1]) timbriH3[1].textContent = t("timbriNascosti", l);

  setAttr("#natura", "aria-label", "naturaAria");
  setAttr("#chiudi-natura", "aria-label", "chiudi");
  setText("#natura .natura-eyebrow", "naturaEyebrow");
  setText("#natura h2", "naturaTitolo");
  setAttr("#natura .natura-tabs", "aria-label", "naturaTabsAria");
  setText('#natura [data-natura-tab="biodiversita"]', "naturaTabBio");
  setText('#natura [data-natura-tab="area-protetta"]', "naturaTabArea");
  setAttr("#natura .natura-filtri-riga", "aria-label", "naturaFiltroZonaAria");
  setText('#natura [data-natura-zona="tutte"]', "naturaZonaTutte");
  setText('#natura [data-natura-zona="subiaco"]', "naturaZonaSubiaco");
  setText('#natura [data-natura-zona="livata"]', "naturaZonaLivata");
  setAttr("#natura .natura-filtri-gruppo", "aria-label", "naturaFiltroGruppoAria");
  setText('#natura [data-natura-gruppo="Tutti"]', "naturaGruppoTutti");
  setText('#natura [data-natura-gruppo="Flora"]', "naturaGruppoFlora");
  setText('#natura [data-natura-gruppo="Fauna"]', "naturaGruppoFauna");
  setText('#natura [data-natura-gruppo="Funghi"]', "naturaGruppoFunghi");

  setAttr("#pannello-live", "aria-label", "liveAria");
  const liveTitolo = doc.querySelector("#pannello-live .live-titolo");
  if (liveTitolo) {
    liveTitolo.innerHTML = '<span class="punto-live" aria-hidden="true"></span>' + t("dalVivo", l);
  }
  setAttr("#chiudi-live", "aria-label", "liveChiudiAria");
  setAttr("#pannello-live .live-filtri", "aria-label", "liveFiltriAria");
  setText('#pannello-live [data-live-filtro="bus"]', "liveChipBus");
  setText('#pannello-live [data-live-filtro="cielo"]', "liveChipCielo");
  setText("#pannello-live .live-piede", "livePiede");

  setText("#apri-crediti", "creditiBottone");

  return l;
}
