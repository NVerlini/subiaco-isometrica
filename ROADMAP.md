# Subiaco Isometrica – Roadmap

Mappa isometrica interattiva di Subiaco (RM), Lazio, costruita da dati aperti e dipinta con AI.
Ispirata a [Mondo Isometrico / Roma Isometrica](https://github.com/dg996/mondoisometrico) di Domenico (@dom_gag_96), basato su [krasun/isometricworld](https://github.com/krasun/isometricworld) (MIT).

Fonti dati: OpenStreetMap, Carta Tecnica Regione Lazio, ESA WorldCover, Copernicus DEM.

## Stato attuale
- [x] Roadmap definita
- [x] Analisi copertura OSM e bounding box (docs/fase0-dati-osm.md)
- [x] Profilo GitHub personale creato
- [x] Via all'implementazione (FASE 0–5 pronte; il sito è su GitHub Pages: https://nverlini.github.io/subiaco-isometrica/)

## FASE 0 – Setup e preparazione
- [x] Creare repo personale (`isometric-subiaco` o `mondoisometrico-subiaco`), fork o base su dg996/mondoisometrico o krasun/isometricworld
- [x] Ambiente locale: Node 24+, Chromium, dipendenze npm, `.env`
- [x] Verificare copertura OSM (edifici, strade, landuse) via Overpass Turbo
- [x] Definire bounding box del centro storico
- [x] README e ROADMAP.md nel repo

Esito: repo `NVerlini/subiaco-isometrica`, indipendente, senza fork. Stessi stadi della pipeline e `playwright-core` per Chromium di sistema, senza copia di sorgente. Le bounding box e i landmark stanno in `config/areas.json`. Camera (pitch 45°, 0,25 m/px, tile 1024), piramide web (tile 512, zoom 8→2), pittura a finestre e percorsi di cache stanno in `config/pipeline.json`. Il confronto fase per fase con i riferimenti è in `docs/riferimenti-pipeline.md`. La copertura OSM si riverifica con `npm run check:osm` (Overpass `out count`, senza scaricare geometrie). L'ambiente è descritto in `.env.example`; il file `.env` resta locale e non va versionato.

## FASE 1 – Geometria e dati
- [x] Fetch OSM: buildings, roads, water, landuse, monuments
- [x] Integrazione Carta Tecnica Regione Lazio (se utile)
- [x] Alberi e vegetazione da ESA WorldCover o OSM
- [x] Terrain da Copernicus DEM
- [x] Pipeline fetch → ground → scene
- [x] Landmark: Sacro Speco, Santa Scolastica, Rocca Abbaziale, Ponte di San Francesco, centro storico
- [x] Monte Livata (stazione sciistica, ~1.350 m): piste di discesa, pista di sci di fondo a Campo dell'Osso (priorità, tra le più belle d'Europa), seggiovia Monna dell'Orso, rifugi, faggete, strada di collegamento da Subiaco (OSM `piste:*`, `aerialway`), terrain DEM ad alta quota

Esito (17 novembre 2026, dettaglio in `docs/fase1-geometria.md`): `npm run fetch && npm run ground && npm run scene` sul centro storico produce OSM in cache, suolo, `scene.json`, anteprima PNG e `scena.glb`. Sul centro, 194 edifici su 290 hanno l'altezza dall'unità volumetrica CTR (foglio DBT RM376, campo `UN_VOL_AV`); gli altri 96 usano il default di tipologia. La Rocca è a 19,6 m misurati, il Ponte San Francesco è la spezzata OSM. Santa Scolastica (31 m) e il Sacro Speco (9,2 m) stanno nella finestra `centro-monasteri`. Il DEM GLO-30, tile N41 E013, misura 365 m nel fondovalle e 1 745 m sulla cresta di Monte Livata: dislivello 1 380 m, quindi il pass altezze passa da 1 cm a 3 cm (`heightBase` 420, `geoidM` 49,78, `groundH` 547,7). A Monte Livata solo la seggiovia Monna dell'Orso è attiva; gli altri aerialway sono da verificare. La pista di fondo di Campo dell'Osso non è in OSM e non ha una geometria inventata. Il render a tile resta in FASE 2.

## FASE 2 – Rendering isometrico
- [x] Render ortografico 45° a tile
- [x] Test su area piccola del centro storico
- [x] Export tile di base (non dipinti)

Esito (17 novembre 2026, dettaglio in `docs/fase2-render.md`): heading congelato a **315°** (l'Aniene a sinistra e in primo piano, Rocca al centro, borgo verso destra). `npm run render` scrive 33 tile da 1024 px del centro storico, il pass altezze a 3 cm e un mosaico. La finestra Rocca–Ponte San Francesco è `--finestra rocca-ponte` (14 tile, 8,9 s). `npm run export` costruisce la piramide AVIF zoom 8→2 (132 tile da 512 px allo zoom nativo) in `data/web/regions/subiaco/`. Sant'Andrea è corpo 25,4 m più campanile 56,3 m e 42,4 m. Gli edifici senza volume DBGT scendono da 96 a 68. La carreggiata torna all'erosione del DSM (media −10,5 m sulle celle toccate). Le tile non sono nel repository.

## FASE 3 – Painting AI
- [x] Stile in config (illustrazione calda, coppi, calcare, Aniene), senza copiare i PNG di Roma
- [x] Finestre 1024 px, overlap 128, fusione a 64 px, piramide dalle tile dipinte
- [x] Provider mock se manca la chiave; OpenAI Images se `PAINT_API_KEY` è nel `.env`
- [x] Classe faggeta (WorldCover / `leaf_type=broadleaved`, quota > 1000 m) pronta per Livata
- [x] Pittura delle 79 tile del centro abitato
- [x] Estensione dipinta verso est lungo l'Aniene: Santa Scolastica e Sacro Speco dentro la mappa (86 tile)
- [x] Monte Livata e sua variante invernale (doppia piramide dipinta a 0,5 m/px, 41 tile, live su `main`)

Esito (18 novembre 2026, dettaglio in `docs/fase3-painting.md`): `npm run paint` legge il render e il pass a 3 cm, costruisce le maschere (edificio, strada, acqua, bosco, faggeta) e fonde le finestre. Senza chiave non c'è rete. Le anteprime in `docs/` sono il mock su una finestra di prova. Il Ponte San Francesco (way/232122864) è un arco singolo nella mesh: le tile già renderizzate non sono state ridisegnate. Restano segnalati, senza bloccare, i 68 edifici senza quota misurata e gli split way/1047734686 e way/1180637482.

## FASE 4 – Interattività e feature live
- [x] Viewer web (zoom, pan, share view)
- [x] Meteo real-time (Open-Meteo)
- [x] Illuminazione giorno/notte
- [ ] (Opzionale) traffico semplificato o animazioni leggere
- [x] Cornice a nuvole, limiti di navigazione, pinch e frecce della tastiera
- [x] Luce Adesso / Giorno / Pomeriggio / Notte, foschia statica e luci notturne da fonti reali (NASA Black Marble, OSM lit=yes)
- [x] Condividi, anteprima social, manifest
- [x] Luoghi con ricerca e categorie, schede racconto, giro a piedi «Scopri Subiaco» e gioco dei timbri GPS (dettaglio in docs/fase6-viewer-contenuti.md)
- [x] Bottone segnalazione bug/idee verso GitHub issues
- [x] Mappa invariata, con etichette e schede al passaggio del mouse o al tocco sugli edifici: foto Commons, ICCD, geologia ISPRA, servizi, allerta DPC, terremoti INGV, scheda di Monte Livata con seggiovia, piste ufficiali e webcam (dettaglio in docs/dati-aperti.md)
- [x] Simboli statici sugli edifici (croce sulle chiese, croce verde sulle farmacie, H, scuola, posta, banca, bus…) con legenda nel pannello «Luoghi»
- [x] Sentieri e cammini OSM (61, di cui 17 sulla mappa tratteggiati) e confine del Parco dei Monti Simbruini
- [x] Natura: sorgenti e fontane, belvedere, grotte, rifugi, cime con quota, specie osservate su iNaturalist
- [x] Servizi pratici (parcheggi, bagni, ricarica) da OSM
- [x] Comune: progetti finanziati (OpenCoesione, PNRR) e «Territorio e rischi» (zona sismica, IdroGEO, ISTAT)
- [x] Qualità dell'aria live (Open-Meteo · CAMS Europa: EAQI, PM2.5, PM10, NO₂, O₃) nel riquadro compatto di Subiaco e Monte Livata
- [x] Stato apertura impianti di Monte Livata in diretta (aggiornamento automatico 4 volte al giorno) e link diretti alle webcam verificate
- [x] Nitidezza Retina su schermi HiDPI e mobile
- [x] Natura e biodiversità verificata dei Monti Simbruini (iNaturalist, foto CC, senza coordinate GPS per le specie) e Area Protetta 9210* (ZPS IT6050008, contatti del Parco)
- [x] Dal vivo / Live: bus Cotral, aerei in volo (ADS-B via Worker Cloudflare), satelliti e ISS cliccabili per centrarli sulla mappa
- [x] Pulsante GPS «La mia posizione»
- [x] Indice UV e pollini europei live (Open-Meteo)
- [x] Profili altimetrici dal DEM Copernicus, dislivelli D+/D−, tempi stimati CAI/DAV e download GPX 1.1 sui 36 sentieri (17 Subiaco + 19 Monte Livata)
- [x] Interfaccia bilingue IT/EN
- [ ] Sezione produttori agricoli e allevatori locali di Subiaco e dintorni (vendita diretta e mercati, inserimento su adesione)
- [ ] Prezzi carburanti MIMIT, rischio incendi EFFIS e clima ERA5

Esito (22 novembre 2026, dettaglio in `docs/fase4-viewer.md`): `npm run dev` apre una pagina statica. Legge la piramide AVIF in `data/web` (dipinta se `world.json` lo dice, altrimenti il render) e, se non c'è, genera uno schema di circa 60 KB. I sei luoghi di `config/areas.json` sono pin con scheda in italiano; il pixel usa la stessa proiezione ENU della FASE 2, heading 315°, alla quota del suolo. Open-Meteo, senza chiave, copre Subiaco e Monte Livata; il filtro notte segue alba e tramonto. «Segnala un errore» apre un'issue GitHub già compilata, senza token. I crediti stanno nel piè di pagina. Il traffico non c'è. Le tile non sono nel repository.

## FASE 5 – Pubblicazione e manutenzione
- [x] Preparazione hosting: GitHub Pages (workflow `pages.yml`, piramide leggera nel repository). `vercel.json` e `npm run publish:tiles` restano per un eventuale R2, non sono il percorso in uso.
- [x] Pages attivo: https://nverlini.github.io/subiaco-isometrica/
- [x] Documentazione: ATTRIBUTION, crediti OSM / Regione Lazio DBGT / Copernicus / ESA WorldCover / Open-Meteo / Mondo Isometrico / isometricworld
- [x] Post di lancio pubblicati su X (Subiaco + monasteri con tag a @dom_gag_96, e Monte Livata con clip video interattiva)
- [x] Aggiornamenti OSM: workflow manuale (cron mensile commentato) che rilancia fetch e check e segnala le differenze, senza pubblicare

- [x] PWA installabile e fruibile offline (`sw.js`) e dati strutturati JSON-LD (`TouristDestination`)
- [x] Agenti IA, passo 1: `/llms.txt`, `/llms-full.txt` e `/dati/agenti.json`
- [x] Agenti IA, passo 2: server MCP remoto in sola lettura in `mcp-worker/` (6 tool read-only, inclusi aerei live) e proxy `/api/aerei` su Cloudflare Workers
- [x] Deploy del server MCP su Cloudflare Workers (`https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp`) e URL pubblico in `llms.txt`, `llms-full.txt` e `agenti.json`
- [x] Luce 100% automatica su alba/tramonto reali, ora locale esatta (`Europe/Rome`), neve satellitare automatica su Monte Livata (`/api/neve` NASA VIIRS / NOAA IMS), clima storico ERA5 12 mesi (`/api/clima`) e proxy cachati per bus Cotral (`/api/bus`) e impianti (`/api/impianti`) con 9 tool MCP
- [ ] Presentazione del progetto a Comune di Subiaco, Pro Loco e Parco dei Monti Simbruini

## FASE 6 – Estensioni ad altri comuni (dopo Subiaco)
- [ ] Dolo (VE): Riviera del Brenta, ville venete, terreno pianeggiante; dati cartografici Regione Veneto
- [ ] Rocca di Cambio e/o Rocca di Mezzo con Campo Felice (AQ): altopiano delle Rocche e comprensorio sciistico; dati cartografici Regione Abruzzo
- [ ] Un repository separato per ogni comune (es. `isometric-dolo`, `isometric-campofelice`), riusando la stessa pipeline con config per area, fonti regionali e landmark

## FASE 7 – Comunicazione e promozione
- [ ] Piano di post su X e altri social per ogni comune pubblicato
- [ ] Contenuti sui benefici: turismo e valorizzazione del borgo, dati aperti, uso educativo, strumento per comuni e Pro Loco
- [ ] Clip e screenshot della mappa (zoom, giorno/notte, neve su Monte Livata e Campo Felice)
- [ ] Tag a @dom_gag_96 e possibili collaborazioni con enti locali
- [ ] Ogni post va preparato come bozza e pubblicato solo dopo conferma


## Monte Livata (pubblicata su `main`)
- Scala dedicata `0,5 m/px` sull'area `[41.936, 13.1435, 41.9545, 13.194]` (41 tile: abitato di Livata, Campo dell'Osso, seggiovia e piste di Monna dell'Orso).
- Doppia piramide dipinta allineata al pixel (**senza neve** e **innevata**) con cornice a nuvole dedicata (`cornice-livata.webp`) e peso complessivo del sito entro il limite di 50 MB.
- Viewer multi-regione (**Subiaco** ↔ **Monte Livata**) con neve 100% automatica guidata dalle immagini satellitari NASA GIBS VIIRS (regola 2 quote su 3, riserva NOAA IMS 1 km e Open-Meteo) via `/api/neve`.
- Interattività zoom-gated: seggiovia attiva Monna dell'Orso, 7 piste da discesa + 1 collegamento, 19 sentieri escursionistici, 4 percorsi MTB, 4 cime con quote, servizi pubblici, scheda dedicata per la pista di sci di fondo di Campo dell'Osso e link diretti alle webcam verificate.
