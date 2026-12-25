import { orariSole, oraRoma } from "./sole.mjs";
/**
 * Contenuti per il visitatore e logica pura del viewer: luoghi, racconti, giro a piedi,
 * timbri GPS, luce del sole, pinch e limiti della camera. Testi originali.
 * Fonti delle date: voci di Wikipedia in italiano su Subiaco, sulla Rocca abbaziale
 * e sulla chiesa di Sant'Andrea Apostolo (consultate l'11 dicembre 2026).
 * Copyright (c) 2026 NVerlini
 */

export const CATEGORIE = ["Storia", "Chiese", "Monasteri", "Borgo", "Natura", "Sentieri", "Servizi", "Comune"];

const WIKI = "https://it.wikipedia.org/wiki/";

/** Luoghi visibili: coordinate dai centroidi OSM (snapshot 24 novembre 2026), tutti dentro l'area dipinta. */
export const LUOGHI = [
  {
    id: "rocca-abbaziale", nome: "Rocca Abbaziale", categoria: "Storia", osm: "way/153585997",
    lat: 41.92608, lon: 13.09478, oggetto: "chiave",
    sottotitolo: "Il castello degli abati, in cima al borgo",
    racconto: "Dallo sperone più alto la Rocca guarda tutta la valle dell'Aniene. Nacque come fortezza per difendere i beni dell'abbazia di Santa Scolastica; nei secoli i cardinali commendatari la trasformarono in residenza, fino al palazzo con il grande orologio che si vede oggi.",
    tempo: [
      ["1073–1077", "L'abate Giovanni V la fa costruire a difesa dei beni dell'abbazia."],
      ["1349", "Un terremoto la danneggia."],
      ["1476", "Si chiudono i restauri voluti dal cardinale Rodrigo Borgia, con il bastione verso est."],
      ["1778", "Per papa Pio VI l'architetto Pietro Camporese la trasforma in residenza: torre dimezzata, nuovo portale, orologio."],
    ],
    curiosita: "Molti la chiamano ancora «rocca dei Borgia», anche se il nucleo più antico è di quattro secoli prima.",
    fonte: WIKI + "Rocca_abbaziale_(Subiaco)",
  },
  {
    id: "ponte-san-francesco", nome: "Ponte San Francesco", categoria: "Storia", osm: "way/232122864",
    lat: 41.92427, lon: 13.08917, oggetto: "arco",
    sottotitolo: "L'arco di pietra sull'Aniene",
    racconto: "Un solo arco di pietra scavalca l'Aniene e porta dal paese verso il convento di San Francesco. Oggi è pedonale: dal ponte si vede l'acqua scorrere in fondo alla gola, ed è uno dei punti più fotografati di Subiaco.",
    tempo: [],
    curiosita: "La mappa è orientata apposta perché la curva del fiume sotto il ponte e lo sperone della Rocca si vedano insieme.",
    fonte: "https://www.openstreetmap.org/way/232122864",
  },
  {
    id: "san-francesco", nome: "Convento di San Francesco", categoria: "Chiese", osm: "way/1350904608",
    lat: 41.9227, lon: 13.08612, oggetto: "cordone",
    sottotitolo: "Oltre il ponte, sulla riva opposta",
    racconto: "Il convento francescano sta sull'altra sponda dell'Aniene, raggiunto dal ponte che ne porta il nome. È la prima tappa di chi entra a Subiaco dal lato del fiume.",
    tempo: [],
    curiosita: "Il ponte e il convento si guardano: uno dà il nome all'altro.",
    fonte: "https://www.openstreetmap.org/way/1350904608",
  },
  {
    id: "sant-andrea", nome: "Basilica di Sant'Andrea Apostolo", categoria: "Chiese", osm: "way/486865307",
    lat: 41.92347, lon: 13.09622, oggetto: "campana",
    sottotitolo: "La chiesa madre del paese",
    racconto: "È la parrocchiale di Subiaco e la chiesa più grande del centro. Gravemente colpita dai bombardamenti del 1944, fu ricostruita seguendo i disegni originali.",
    tempo: [
      ["1876", "Diventa cattedrale dell'abbazia territoriale di Subiaco."],
      ["1915", "Diventa concattedrale, a favore di Santa Scolastica."],
      ["1944", "I bombardamenti di maggio e giugno la danneggiano gravemente."],
      ["1945–1952", "Ripristino secondo i disegni originali."],
      ["1952", "Il 14 dicembre riceve il titolo di basilica minore."],
    ],
    curiosita: "Dal 2002 la parrocchia fa parte della diocesi di Tivoli.",
    fonte: WIKI + "Chiesa_di_Sant%27Andrea_Apostolo_(Subiaco)",
  },
  {
    id: "santa-maria-della-valle", nome: "Santa Maria della Valle", categoria: "Chiese", osm: "way/153586000",
    lat: 41.92672, lon: 13.09383, oggetto: "candela",
    sottotitolo: "Una chiesa tra i vicoli sotto la Rocca",
    racconto: "Nascosta tra le case del borgo antico, ai piedi della Rocca, è una delle chiese che segnano la salita verso il castello.",
    tempo: [],
    curiosita: "Da qui alla Rocca bastano pochi minuti di scale e vicoli.",
    fonte: "https://www.openstreetmap.org/way/153586000",
  },
  {
    id: "san-pietro", nome: "Chiesa di San Pietro", categoria: "Chiese", osm: "way/1554246697",
    lat: 41.92555, lon: 13.09623, oggetto: "chiavi-pietro",
    sottotitolo: "Nel cuore del borgo",
    racconto: "Piccola chiesa del centro, sul versante del borgo che scende verso l'Aniene.",
    tempo: [],
    curiosita: "Le chiavi incrociate sono il simbolo di san Pietro.",
    fonte: "https://www.openstreetmap.org/way/1554246697",
  },
  {
    id: "museo-carta", nome: "Museo della Carta e della Stampa", categoria: "Storia", osm: "node/14148307138",
    lat: 41.92597, lon: 13.09468, oggetto: "torchio",
    sottotitolo: "Dove si racconta il primo libro stampato in Italia",
    racconto: "Il Museo delle Attività Cartarie e della Stampa ricorda il primato di Subiaco: nel monastero di Santa Scolastica nacque probabilmente la prima tipografia d'Italia. La carta, prodotta con la forza dell'Aniene, è una storia di lungo corso nel paese.",
    tempo: [["1465", "Conrad Sweynheym e Arnold Pannartz stampano a Santa Scolastica i primi libri in Italia."]],
    curiosita: "Il museo è a pochi passi dalla Rocca.",
    fonte: WIKI + "Subiaco_(Italia)",
  },
  {
    id: "borgo-opifici", nome: "Borgo degli Opifici", categoria: "Borgo", osm: "way/230440035",
    lat: 41.92472, lon: 13.09742, oggetto: "carta",
    sottotitolo: "Le strade dei mestieri lungo il fiume",
    racconto: "Via degli Opifici e il vicino parcheggio dell'Ex Cartiera conservano nei nomi il ricordo delle attività che sfruttavano l'acqua dell'Aniene.",
    tempo: [],
    curiosita: "Il nome «opificio» indica un laboratorio o una piccola fabbrica.",
    fonte: "https://www.openstreetmap.org/way/230440035",
  },
  {
    id: "municipio", nome: "Municipio", categoria: "Borgo", osm: "node/12309810412",
    lat: 41.92417, lon: 13.09618, oggetto: "stemma",
    sottotitolo: "La casa del comune",
    racconto: "Il palazzo comunale sta nella parte bassa del centro, vicino a Sant'Andrea. Lo stemma di Subiaco porta il blasone della famiglia Braschi, concesso da papa Pio VI.",
    tempo: [["1954", "Il 30 ottobre un decreto del Presidente della Repubblica concede stemma e gonfalone."]],
    curiosita: "Pio VI, al secolo Giovanni Angelo Braschi, ha lasciato il suo segno sulla Rocca e sullo stemma.",
    fonte: WIKI + "Subiaco_(Italia)",
  },
  {
    id: "lungo-aniene", nome: "Parco fluviale sull'Aniene", categoria: "Natura", osm: "way/154337302",
    lat: 41.92287, lon: 13.09351, oggetto: "trota",
    sottotitolo: "Il verde lungo il fiume",
    racconto: "Il prato del parco fluviale costeggia l'Aniene sotto il centro. Il fiume ha dato il nome al paese: Sublaqueum, «sotto i laghi», i bacini creati per la villa dell'imperatore Nerone più a monte.",
    tempo: [["prima del 60 d.C.", "Viene costruita la villa di Nerone nella gola dell'Aniene."]],
    curiosita: "I resti della villa di Nerone sono lungo la strada che porta ai monasteri.",
    fonte: WIKI + "Subiaco_(Italia)",
  },
  {
    id: "teatro-narzio", nome: "Cinema Teatro Narzio", categoria: "Borgo", osm: "way/1047734699",
    lat: 41.92564, lon: 13.09804, oggetto: "maschera",
    sottotitolo: "La sala del paese",
    racconto: "Il cinema teatro del centro, tra le vie dei negozi e dei caffè.",
    tempo: [],
    curiosita: "Intorno ci sono i locali dove fermarsi dopo il giro.",
    fonte: "https://www.openstreetmap.org/way/1047734699",
  },
  {
    id: "santa-scolastica", nome: "Monastero di Santa Scolastica", categoria: "Monasteri", osm: "relation/5733172",
    lat: 41.91846, lon: 13.11059, oggetto: "libro", monastero: true,
    sottotitolo: "Il più antico monastero benedettino",
    racconto: "Lungo la strada che risale la gola dell'Aniene sorge il monastero di Santa Scolastica, uno dei dodici fondati a Subiaco da san Benedetto. Tre chiostri, un campanile romanico e una chiesa rifatta nel Settecento raccontano quindici secoli di vita monastica; qui, nel Quattrocento, si stamparono i primi libri d'Italia.",
    tempo: [
      ["circa 520", "Nasce tra i dodici monasteri di san Benedetto: è considerato il più antico monastero benedettino."],
      ["980", "Il 4 dicembre papa Benedetto VII consacra la chiesa romanica."],
      ["1052", "Viene eretto il campanile."],
      ["XIII secolo", "Nella prima metà del secolo l'abate Lando fa realizzare il chiostro cosmatesco."],
      ["1456", "Papa Callisto III affida l'abbazia in commenda."],
      ["1465", "Conrad Sweynheym e Arnold Pannartz vi stampano i primi libri in Italia."],
      ["dopo il 1770", "La chiesa abbaziale è rifatta in forme neoclassiche su progetto di Giacomo Quarenghi."],
      ["1915", "Papa Pio X sopprime la commenda."],
      ["1944", "Il 23 maggio il monastero è bombardato; viene poi restaurato."],
    ],
    curiosita: "In origine era dedicato a san Silvestro: il nome della sola Santa Scolastica si afferma dopo il XV secolo.",
    fonte: WIKI + "Monastero_di_Santa_Scolastica",
  },
  {
    id: "sacro-speco", nome: "Monastero di San Benedetto (Sacro Speco)", categoria: "Monasteri", osm: "way/236976582",
    lat: 41.91694, lon: 13.1181, oggetto: "grotta", monastero: true,
    sottotitolo: "Il santuario aggrappato alla roccia",
    racconto: "Sulle pendici del monte Taleo, sopra la gola dell'Aniene, il monastero di San Benedetto segue la parete di roccia con due chiese sovrapposte e molte cappelle. La chiesa inferiore custodisce la grotta, lo Speco, dove il giovane Benedetto da Norcia visse da eremita.",
    tempo: [
      ["1228–1229", "Data dell'affresco con san Francesco, ritratto ancora senza stimmate né aureola."],
      ["1657", "Antonio Raggi scolpisce la statua di san Benedetto."],
    ],
    curiosita: "Gli affreschi raccontano tre storie: la Passione di Cristo, la vita della Madonna e la vita di san Benedetto.",
    fonte: WIKI + "Monastero_di_San_Benedetto_(Subiaco)",
  },
];

/** Luoghi con pin ma non ancora dipinti: restano nei dati, nascosti finché la mappa non li copre. */
export const IN_ARRIVO = ["seggiovia-monna-dell-orso", "sci-fondo-campo-dell-osso"];

/** Testo per i luoghi che la pittura attuale non copre ancora (i monasteri). */
export const NOTA_FUORI_AREA = "Questo luogo è fuori dalla parte di mappa visibile.";

export const NOTA_BORDO = "Il monastero è al bordo della mappa, in parte sotto le nuvole.";

/**
 * Punto d'appoggio per un luogo al bordo o fuori dall'area dipinta: si va dal luogo verso
 * un centro interno finché si è dentro il contorno con almeno «margine» pixel d'arte di distanza dal bordo.
 * Restituisce null se il luogo è già ben dentro.
 */
export function ancoraLuogo(p, centro, anello, margine, dentro, distanzaBordo) {
  const ok = (x, y) => dentro([x, y], anello) && distanzaBordo([x, y], anello) >= margine;
  if (ok(p[0], p[1])) return null;
  for (let t = 0.01; t <= 1; t += 0.01) {
    const x = p[0] + (centro[0] - p[0]) * t; const y = p[1] + (centro[1] - p[1]) * t;
    if (ok(x, y)) return { x, y, t };
  }
  return { x: centro[0], y: centro[1], t: 1 };
}

/** Timbri nascosti: luoghi reali OSM dentro l'area dipinta, con un indizio. */
export const NASCOSTI = [
  { id: "palazzo-moraschi", nome: "Palazzo Moraschi", lat: 41.92654, lon: 13.09279, oggetto: "finestra", indizio: "Un palazzo storico sul lato del borgo che guarda il fiume, poco sotto Santa Maria della Valle." },
  { id: "salita-don-gigi", nome: "Salita Don Gigi", lat: 41.9259, lon: 13.09488, oggetto: "scalino", indizio: "Una salita pedonale che porta verso la Rocca, accanto al museo." },
  { id: "via-del-torrione", nome: "Via del Torrione", lat: 41.925, lon: 13.09599, oggetto: "torre", indizio: "Una via del borgo che porta il nome di una torre." },
  { id: "via-della-pila", nome: "Via della Pila", lat: 41.9231, lon: 13.09692, oggetto: "macina", indizio: "Una strada bassa vicino a Sant'Andrea: la «pila» era un attrezzo per battere e pestare." },
  { id: "vasca-di-carico", nome: "Vasca di carico", lat: 41.92671, lon: 13.10408, oggetto: "goccia", indizio: "Uno specchio d'acqua artificiale a est del paese, sopra la valle." },
];

/** Giro a piedi «Scopri Subiaco»: tappe in ordine di cammino. */
export const GIRO = ["san-francesco", "ponte-san-francesco", "lungo-aniene", "sant-andrea", "municipio", "borgo-opifici", "museo-carta", "rocca-abbaziale"];

export const GRADI = [
  { da: 0, nome: "Di passaggio" },
  { da: 2, nome: "Visitatore" },
  { da: 5, nome: "Amico dell'Aniene" },
  { da: 9, nome: "Sublacense" },
  { da: 14, nome: "Sublacense DOC" },
];

export const RAGGIO_M = 30;
export const PRECISIONE_MAX_M = 20;

export function grado(conto) {
  let g = GRADI[0];
  for (const voce of GRADI) if (conto >= voce.da) g = voce;
  const i = GRADI.indexOf(g);
  return { ...g, prossimo: GRADI[i + 1] ?? null };
}

export function distanzaMetri(lat1, lon1, lat2, lon2) {
  const r = 6371008.8;
  const f1 = (lat1 * Math.PI) / 180;
  const f2 = (lat2 * Math.PI) / 180;
  const df = f2 - f1;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Esito di un timbro dalla posizione letta: ok, impreciso o lontano. */
export function esitoTimbro(luogo, pos, raggio = RAGGIO_M, precisioneMax = PRECISIONE_MAX_M) {
  if (!pos || !(pos.accuracy <= precisioneMax * 3)) return { esito: "impreciso" };
  const d = distanzaMetri(pos.lat, pos.lon, luogo.lat, luogo.lon);
  if (d <= raggio + Math.min(pos.accuracy, precisioneMax)) return { esito: "ok", metri: Math.round(d) };
  if (pos.accuracy > precisioneMax) return { esito: "impreciso", metri: Math.round(d) };
  return { esito: "lontano", metri: Math.round(d) };
}

export function filtraLuoghi(luoghi, testo = "", categoria = null) {
  const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const q = norm(testo.trim());
  return luoghi.filter((l) => (!categoria || l.categoria === categoria)
    && (!q || norm(l.nome + " " + l.sottotitolo + " " + l.categoria).includes(q)));
}

/** Altezza del sole in gradi (approssimazione NOAA), per «Adesso». */
export function altezzaSole(ms, lat, lon) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0;
  const g = ((357.529 + 0.98560028 * d) * Math.PI) / 180;
  const q = 280.459 + 0.98564736 * d;
  const L = ((q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * Math.PI) / 180;
  const e = ((23.439 - 0.00000036 * d) * Math.PI) / 180;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = ((gmst * 15 + lon) * Math.PI) / 180 - ra;
  const f = (lat * Math.PI) / 180;
  return (Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(ha)) * 180) / Math.PI;
}

/** Luce automatica: notte prima dell'alba e dal tramonto in poi (orari reali del giorno, Europe/Rome), poi pomeriggio con il sole basso. */
export function luceEffettiva(ms, lat = 41.92609, lon = 13.09482, sole = null) {
  const orari = sole && sole.alba && sole.tramonto ? sole : orariSole(ms, lat > 41.935 && lon > 13.12 ? "monte-livata" : "subiaco");
  const ora = oraRoma(ms);
  if (orari.alba && orari.tramonto && (ora < orari.alba || ora >= orari.tramonto)) return "notte";
  const h = altezzaSole(ms, lat, lon);
  if (!orari.alba && h < -4) return "notte";
  if (h < 14) return "pomeriggio";
  return "giorno";
}

/** Pinch: nuovo zoom e centro che tengono fermo il punto medio tra le dita. */
export function pinch({ zoom, cx, cy }, prima, dopo, w, h, nativo = 8, limiti = null) {
  const d0 = Math.hypot(prima[1].x - prima[0].x, prima[1].y - prima[0].y);
  const d1 = Math.hypot(dopo[1].x - dopo[0].x, dopo[1].y - dopo[0].y);
  const m0 = { x: (prima[0].x + prima[1].x) / 2, y: (prima[0].y + prima[1].y) / 2 };
  const m1 = { x: (dopo[0].x + dopo[1].x) / 2, y: (dopo[0].y + dopo[1].y) / 2 };
  const s0 = 2 ** (zoom - nativo);
  const artX = cx + (m0.x - w / 2) / s0;
  const artY = cy + (m0.y - h / 2) / s0;
  // Con dita quasi sovrapposte (< 8 px) evita salti di log2 e sposta soltanto il punto medio.
  let z = (d0 >= 8 && d1 >= 8) ? zoom + Math.log2(d1 / d0) : zoom;
  if (limiti) {
    if (Number.isFinite(limiti.min)) z = Math.max(limiti.min, z);
    if (Number.isFinite(limiti.max)) z = Math.min(limiti.max, z);
  }
  const s1 = 2 ** (z - nativo);
  return { zoom: z, cx: artX - (m1.x - w / 2) / s1, cy: artY - (m1.y - h / 2) / s1 };
}

/**
 * Gestore dei puntatori tattili/mouse per la mappa:
 * - accoppia esplicitamente le due dita del pinch (evitando scambi d'ordine);
 * - applica una breve pausa al pan nel passaggio 2 -> 1 dito per evitare salti al rilascio;
 * - ripulisce puntatori "fantasma" su pointercancel / touchend / scadenza (frequenti su iOS Safari).
 */
export function creaGestorePuntatori({ pausaDopoPinchMs = 120, scadenzaMs = 15000 } = {}) {
  const puntatori = new Map();
  const inizi = new Map();
  let gesto = null;
  let coppia = null;
  let pausaPanFino = 0;

  function aggiornaCoppia() {
    if (puntatori.size < 2) { coppia = null; return null; }
    if (coppia && puntatori.has(coppia[0]) && puntatori.has(coppia[1])) return coppia;
    const ids = [...puntatori.keys()];
    coppia = [ids[0], ids[1]];
    return coppia;
  }

  function pulisciScaduti(now) {
    if (!Number.isFinite(now) || scadenzaMs <= 0) return;
    for (const [id, p] of [...puntatori.entries()]) {
      if (p.tipo === "touch" && now - p.t > scadenzaMs) {
        puntatori.delete(id);
        inizi.delete(id);
      }
    }
    aggiornaCoppia();
    if (!puntatori.size) { gesto = null; pausaPanFino = 0; }
  }

  return {
    attivi: () => puntatori.size,
    gesto: () => gesto,

    giu({ id, x, y, tipo = "touch", suPin = false, now = 0 }) {
      if (tipo === "touch") pulisciScaduti(now);
      puntatori.set(id, { x, y, tipo, t: now });
      inizi.set(id, { x, y, suPin, altri: puntatori.size > 1 });
      if (puntatori.size > 1) {
        for (const v of inizi.values()) v.altri = true;
        aggiornaCoppia();
        pausaPanFino = 0;
      } else {
        gesto = null;
        coppia = null;
        pausaPanFino = 0;
      }
    },

    muovi({ id, x, y, now = 0 }, stato, { rect = { left: 0, top: 0 }, w, h, nativo = 8, limiti = null }) {
      if (!puntatori.has(id)) return { gestito: false, cambiato: false, spostatoOltre6: false };
      const i0 = inizi.get(id);
      const spostatoOltre6 = Boolean(i0 && Math.hypot(x - i0.x, y - i0.y) > 6);
      if (puntatori.size >= 2) {
        const pair = aggiornaCoppia();
        const prev = puntatori.get(id);
        if (!pair || (id !== pair[0] && id !== pair[1])) {
          puntatori.set(id, { ...prev, x, y, t: now });
          return { gestito: true, cambiato: false, gesto, spostatoOltre6 };
        }
        const prec = [
          { x: puntatori.get(pair[0]).x - rect.left, y: puntatori.get(pair[0]).y - rect.top },
          { x: puntatori.get(pair[1]).x - rect.left, y: puntatori.get(pair[1]).y - rect.top },
        ];
        puntatori.set(id, { ...prev, x, y, t: now });
        const ora = [
          { x: puntatori.get(pair[0]).x - rect.left, y: puntatori.get(pair[0]).y - rect.top },
          { x: puntatori.get(pair[1]).x - rect.left, y: puntatori.get(pair[1]).y - rect.top },
        ];
        const n = pinch(stato, prec, ora, w, h, nativo, limiti);
        gesto = "pinch";
        return { gestito: true, cambiato: true, gesto, spostatoOltre6, zoom: n.zoom, cx: n.cx, cy: n.cy };
      }
      const p0 = puntatori.get(id);
      puntatori.set(id, { ...p0, x, y, t: now });
      if (now < pausaPanFino) {
        return { gestito: true, cambiato: false, gesto, spostatoOltre6 };
      }
      const s = 2 ** (stato.zoom - nativo);
      gesto = gesto ?? "pan";
      return {
        gestito: true,
        cambiato: true,
        gesto,
        spostatoOltre6,
        zoom: stato.zoom,
        cx: stato.cx - (x - p0.x) / s,
        cy: stato.cy - (y - p0.y) / s,
      };
    },

    su({ id, x, y, tipoEvento = "pointerup", now = 0 }) {
      if (!puntatori.has(id)) return { gestito: false, tap: false, fine: false };
      const eranoDueOPiu = puntatori.size >= 2;
      const i0 = inizi.get(id);
      inizi.delete(id);
      puntatori.delete(id);
      const tap = tipoEvento === "pointerup" && Boolean(i0) && !i0.suPin && !i0.altri && gesto === null && Math.hypot(x - i0.x, y - i0.y) <= 8;
      if (eranoDueOPiu && puntatori.size === 1) {
        coppia = null;
        pausaPanFino = now + pausaDopoPinchMs;
      } else {
        aggiornaCoppia();
      }
      const fine = puntatori.size === 0;
      if (fine) {
        gesto = null;
        coppia = null;
        pausaPanFino = 0;
      }
      return { gestito: true, tap, fine };
    },

    sincronizzaTocchi(tocchiAttivi) {
      let rimossi = false;
      if (tocchiAttivi === 0) {
        for (const [id, p] of [...puntatori.entries()]) {
          if (p.tipo === "touch") { puntatori.delete(id); inizi.delete(id); rimossi = true; }
        }
      } else if (tocchiAttivi === 1) {
        const touchEntries = [...puntatori.entries()].filter(([, p]) => p.tipo === "touch");
        if (touchEntries.length > 1) {
          touchEntries.sort((a, b) => b[1].t - a[1].t);
          for (const [id] of touchEntries.slice(1)) {
            puntatori.delete(id);
            inizi.delete(id);
            rimossi = true;
          }
        }
      }
      if (rimossi) {
        aggiornaCoppia();
        if (!puntatori.size) { gesto = null; pausaPanFino = 0; }
      }
      return rimossi;
    },

    pulisci() {
      const aveva = puntatori.size > 0;
      puntatori.clear();
      inizi.clear();
      gesto = null;
      coppia = null;
      pausaPanFino = 0;
      return aveva;
    },
  };
}

/** Zoom minimo e centro chiuso nel riquadro dell'area dipinta. */
export function zoomAdatto(bbox, w, h, nativo = 8) {
  const bw = bbox[2] - bbox[0];
  const bh = bbox[3] - bbox[1];
  return nativo + Math.log2(Math.min(w / bw, h / bh));
}

export function limitaCentro(cx, cy, bbox) {
  return [Math.min(bbox[2], Math.max(bbox[0], cx)), Math.min(bbox[3], Math.max(bbox[1], cy))];
}

/** Quota DSM bilineare dalla griglia di web/public/dati/quote.json. */
export function quotaDa(griglia, lat, lon) {
  const fy = (lat - griglia.sud) / griglia.passo;
  const fx = (lon - griglia.ovest) / griglia.passo;
  const R = griglia.righe;
  if (fy < 0 || fx < 0 || fy > R.length - 1 || fx > R[0].length - 1) return null;
  const y = Math.min(R.length - 2, Math.floor(fy));
  const x = Math.min(R[0].length - 2, Math.floor(fx));
  const ay = fy - y; const ax = fx - x;
  return (R[y][x] * (1 - ax) + R[y][x + 1] * ax) * (1 - ay) + (R[y + 1][x] * (1 - ax) + R[y + 1][x + 1] * ax) * ay;
}

export function daAt(search) {
  const m = new URLSearchParams(search).get("at")?.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  return m ? { lat: Number(m[1]), lon: Number(m[2]) } : null;
}

/** Icone degli oggetti, SVG originali in 24×24. */
export const ICONE = {
  chiave: '<circle cx="7" cy="12" r="4"/><path d="M11 12h10M17 12v3M20 12v2"/>',
  arco: '<path d="M2 19h20M4 19c0-6 3.5-10 8-10s8 4 8 10"/><path d="M9 19c0-2 1.3-4 3-4s3 2 3 4"/>',
  cordone: '<path d="M12 3c-3 4 3 6 0 10s3 6 0 8"/><circle cx="12" cy="21" r="1"/>',
  campana: '<path d="M6 17c1-2 1-6 2-8a4 4 0 0 1 8 0c1 2 1 6 2 8z"/><path d="M4 17h16M11 20h2"/>',
  candela: '<path d="M9 21V10h6v11M12 7c-1-1 0-3 0-4 1 1 2 3 0 4"/>',
  "chiavi-pietro": '<path d="M5 5l14 14M19 5L5 19"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/>',
  torchio: '<path d="M4 20h16M6 20V8h12v12M12 3v5M8 3h8M9 13h6"/>',
  carta: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6M9 18h4"/>',
  stemma: '<path d="M5 4h14v7c0 5-3.5 8-7 9-3.5-1-7-4-7-9z"/><path d="M12 4v16"/>',
  trota: '<path d="M3 12c4-5 10-5 14 0-4 5-10 5-14 0zM17 12l4-3v6z"/><circle cx="7" cy="11" r=".8"/>',
  maschera: '<path d="M4 6h16v5c0 4-4 7-8 7s-8-3-8-7z"/><path d="M8 10h2M14 10h2M9 14c2 1.5 4 1.5 6 0"/>',
  finestra: '<path d="M6 21V8a6 6 0 0 1 12 0v13z"/><path d="M12 4v17M6 13h12"/>',
  scalino: '<path d="M3 20h5v-4h5v-4h5V8h3"/>',
  torre: '<path d="M7 21V7h10v14M7 7V4h2v2h2V4h2v2h2V4h2v3M10 21v-4h4v4"/>',
  macina: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v6M12 14v6"/>',
  libro: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/>',
  grotta: '<path d="M2 20c2-7 5-14 10-14s8 7 10 14z"/><path d="M8 20c0-3 2-6 4-6s4 3 4 6"/>',
  goccia: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
};

export function svgOggetto(nome, misura = 28) {
  const corpo = ICONE[nome] ?? ICONE.goccia;
  return '<svg viewBox="0 0 24 24" width="' + misura + '" height="' + misura + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + corpo + "</svg>";
}
