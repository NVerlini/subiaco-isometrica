# Subiaco Isometrica

Mappa isometrica interattiva di **Subiaco (RM)** e **Monte Livata**, costruita da dati aperti e dipinta con AI.

Ispirata a [Mondo Isometrico](https://github.com/dg996/mondoisometrico) a sua volta basato su [isometricworld](https://github.com/krasun/isometricworld).

> Il sito è pubblicato su GitHub Pages: [nverlini.github.io/subiaco-isometrica](https://nverlini.github.io/subiaco-isometrica/). In locale il viewer legge ancora le tile da `data/`.

Per vederlo online: nel repository, **Settings → Pages → Source: GitHub Actions**. Non servono token. Il dettaglio è in [docs/fase5-pubblicazione.md](docs/fase5-pubblicazione.md).

## Cosa trovi sulla mappa
**Sito live: [nverlini.github.io/subiaco-isometrica](https://nverlini.github.io/subiaco-isometrica/)**

Due regioni dipinte, navigabili con zoom e pan:
- **Subiaco**: il centro storico, la Rocca Abbaziale, il Ponte San Francesco, il fiume Aniene e i monasteri benedettini di Santa Scolastica e del Sacro Speco.
- **Monte Livata**: le piste di sci alpino di Monna dell'Orso e la pista di sci di fondo di Campo dell'Osso, immerse nella faggeta più estesa d'Europa, con variante **innevata** aggiornata automaticamente da satellite (NASA GIBS VIIRS, riserva NOAA IMS e Open-Meteo).

Funzioni disponibili:
- **Nitidezza Retina** su schermi HiDPI e mobile.
- **Natura**: biodiversità verificata dei Monti Simbruini da iNaturalist (foto con licenza libera CC, senza coordinate GPS per le specie) e **Area Protetta 9210\*** (ZPS `IT6050008`, Parco Naturale Regionale dei Monti Simbruini) con i contatti istituzionali.
- **Dal vivo / Live**: ora locale esatta (`Europe/Rome`), alba e tramonto giornalieri, meteo Open-Meteo, clima storico ERA5 degli ultimi 12 mesi, qualità dell'aria CAMS, indice UV e pollini europei, stato degli impianti di Monte Livata, bus Cotral, aerei in volo (ADS-B), satelliti e ISS. Bus, aerei e satelliti si possono toccare per centrarli subito sulla mappa.
- **Sentieri e montagna**: per i 36 sentieri mappati (17 a Subiaco e 19 a Monte Livata) profilo altimetrico dal DEM Copernicus, dislivello D+/D−, tempo stimato (regola CAI/DAV) e download **GPX 1.1** anche offline.
- **La mia posizione**: pulsante GPS che ti mostra sulla mappa.
- **Interfaccia bilingue IT/EN**.
- **App installabile e fruibile offline** (PWA, `sw.js`) e dati strutturati **JSON-LD** (`TouristDestination`).
- Ciclo giorno/notte 100% automatico su alba e tramonto reali, luoghi con schede, ricerca, giro a piedi e condivisione della vista.

### Accesso per agenti IA
- Endpoint statici: [`/llms.txt`](https://nverlini.github.io/subiaco-isometrica/llms.txt), [`/llms-full.txt`](https://nverlini.github.io/subiaco-isometrica/llms-full.txt) e [`/dati/agenti.json`](https://nverlini.github.io/subiaco-isometrica/dati/agenti.json).
- Server MCP remoto in sola lettura attivo su Cloudflare Workers: [`https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp`](https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp) ([`/health`](https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/health), sorgente in [`mcp-worker/`](mcp-worker/README.md)). Espone 9 tool read-only (luoghi, meteo e aria, neve satellitare e impianti di Monte Livata, clima storico ERA5, bus Cotral live, aerei live, biodiversità e area protetta senza coordinate GPS) e i proxy cachati `/api/aerei`, `/api/neve`, `/api/clima`, `/api/bus` e `/api/impianti`.

## Fonti dati
- [OpenStreetMap](https://www.openstreetmap.org/copyright) (© contributori OpenStreetMap, ODbL)
- Carta Tecnica Regionale della Regione Lazio
- [ESA WorldCover](https://esa-worldcover.org/)
- [Copernicus DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)
- Schede dei luoghi con dati aperti, al passaggio del mouse o al tocco sugli edifici (dettaglio in [docs/dati-aperti.md](docs/dati-aperti.md)): INGV DBMI15 v4.0 (CC BY 4.0), bollettini di criticità del Dipartimento della Protezione Civile (CC BY 4.0), NASA GIBS (neve VIIRS), ISPRA Carta Geologica d'Italia 1:100.000 (CC BY 4.0), ICCD, Wikidata (CC0), Wikimedia Commons (licenza per file), Ministero della Salute, MIM e MIMIT (IODL 2.0), livata.it, webcam RAMSAT e Vedetta (solo collegamento)
- Simboli sugli edifici, sentieri e Parco dei Monti Simbruini, natura, servizi pratici, traffico aereo live e dati del Comune: OpenStreetMap (ODbL), iNaturalist (foto solo CC0, CC BY, CC BY-SA), adsb.lol / adsb.fi / OpenSky Network (ADS-B live), OpenCoesione e Italia Domani PNRR (CC BY 4.0), ISPRA IdroGEO (CC BY 4.0), ISTAT (CC BY 4.0), classificazione sismica della Protezione Civile

## Roadmap
Vedi [ROADMAP.md](ROADMAP.md). L'analisi iniziale dei dati OpenStreetMap è in [docs/fase0-dati-osm.md](docs/fase0-dati-osm.md). La geometria è in [docs/fase1-geometria.md](docs/fase1-geometria.md). Il render a tile e l'heading congelato sono in [docs/fase2-render.md](docs/fase2-render.md). La pittura è in [docs/fase3-painting.md](docs/fase3-painting.md). Il viewer è in [docs/fase4-viewer.md](docs/fase4-viewer.md). La pubblicazione è in [docs/fase5-pubblicazione.md](docs/fase5-pubblicazione.md). Le bounding box e i landmark stanno in [config/areas.json](config/areas.json). Camera, zoom, cache e quote stanno in [docs/riferimenti-pipeline.md](docs/riferimenti-pipeline.md) e in [config/pipeline.json](config/pipeline.json). Lo stile della pittura sta in [config/paint.json](config/paint.json).

## Sviluppo

### Requisiti
- Node.js 24 o successivo. Il file `.nvmrc` contiene `24` (`nvm use`).
- npm, incluso con Node.
- Chromium o Google Chrome sul sistema, solo dal render in poi (FASE 2). La dipendenza è `playwright-core`, come in Mondo Isometrico: non scarica un browser e userà il percorso in `CHROME_PATH`. La verifica OSM non avvia Chromium.

### Primo avvio

```bash
nvm use
npm install
cp .env.example .env
npm run check:osm
```

`.env` è facoltativo per la verifica: senza file valgono i default (Overpass pubblico). Non inserire segreti nel repository. I dati scaricati, le tile e `.env` sono in `.gitignore`.

### Comandi

| Comando | Cosa fa |
|---|---|
| `npm run dati:territorio` | Scarica (con cache e tentativi) gli snapshot di sentieri, Parco, natura, servizi pratici, iNaturalist, OpenCoesione, PNRR, IdroGEO, ISTAT e classificazione sismica in `data/raw/dintorni/`. `-- --aggiorna` li riscarica. |
| `npm test` | Controlli locali: pipeline, viewer, dati live, biodiversità, PWA e bilingue, GPS, sentieri, agenti IA e server MCP. |
| `npm run check:osm` | Conta edifici, strade e altre categorie sull'area predefinita (`centro-storico`) e controlla i landmark. Non salva dati. |
| `npm run check:osm -- monte-livata` | Stessa verifica su un'altra area (`centro-storico`, `centro-monasteri`, `monte-livata`). |
| `npm run check:osm -- --list` | Elenca aree e landmark, senza rete. |
| `npm run fetch` | Scarica OSM, CTR e (se mancano) DEM e WorldCover. Cache in `data/raw/`. |
| `npm run ground` | Suolo, acqua e classi WorldCover in `data/derived/<area>/ground/`. |
| `npm run scene` | Edifici, strade, landmark, alberi, GLB e anteprime PNG. |
| `npm run render` | Tutte le tile del centro abitato (bbox di lavoro, circa 76). Vedi [docs/fase2-render.md](docs/fase2-render.md). |
| `npm run render -- centro-storico --finestra rocca-ponte` | Solo le tile intorno alla Rocca e al Ponte San Francesco. |
| `npm run paint` | Finestre da 1024 px sulle tile di render, fusione, piramide dalle tile dipinte. Vedi [docs/fase3-painting.md](docs/fase3-painting.md). |
| `npm run paint -- --anteprima-stile` | Riscrive le JPEG di stile in `docs/` con il provider mock, senza le tile del borgo. |
| `npm run export` | Piramide AVIF zoom 8 → 2, tile web da 512 px, dal render geometrico. Non pubblica. |
| `npm run export -- --dipinte` | La stessa piramide, letta da `data/derived/<area>/paint/`. |
| `npm run dev` | Viewer su `http://127.0.0.1:4321/`. Piramide in `data/web` se c'è, altrimenti uno schema leggero. Non usa `TILES_PUBLIC_URL`. Vedi [docs/fase4-viewer.md](docs/fase4-viewer.md). |
| `npm run build` | Viewer statico in `web/dist`, con la piramide del centro storico. `TILES_PUBLIC_URL` vuoto: tile sulla stessa origine. `BASE_PATH` serve a GitHub Pages (`/subiaco-isometrica`). |
| `npm run publish:tiles -- --dry-run` | Elenca le tile da caricare su R2. Non apre connessioni, anche senza credenziali. |
| `npm run publish:tiles` | Carica `data/web/regions/subiaco/` sul bucket. Senza le variabili R2 in `.env` si ferma. Non pubblica il sito. |
| `npm run publish` | Stesso upload di `publish:tiles`. |
| `npm run deploy` | Non pubblica. Ricorda di impostare GitHub Pages su **Source: GitHub Actions**. Vedi [docs/fase5-pubblicazione.md](docs/fase5-pubblicazione.md). |
| `npm run dati:aperti` | Rigenera `web/public/dati/info.json` (aree sensibili sugli edifici, schede dei luoghi, Monte Livata, servizi). `-- --aggiorna` riscarica gli snapshot. Vedi [docs/dati-aperti.md](docs/dati-aperti.md). |
| `npm run dati:oggi` | Allerta DPC della zona Aniene e neve NASA GIBS a Monte Livata in `web/public/dati/oggi.json`. Lo esegue anche il workflow Pages. |
| `npm run osm:diff` | Confronta gli edifici scaricati con `config/osm-baseline.json` e segnala i landmark assenti. Non pubblica. |
| `npm run dati:biodiversita` | Aggiorna le specie verificate dei Monti Simbruini (iNaturalist, solo foto con licenza libera, senza coordinate). |
| `npm run dati:sentieri` | Arricchisce i sentieri con profilo altimetrico DEM, dislivelli e tempi stimati. |
| `npm run dati:agenti` | Rigenera `llms.txt`, `llms-full.txt` e `dati/agenti.json` per gli agenti IA. |
| `npm run build` | Prepara il sito statico in `web/dist`. |

Senza argomenti `fetch`, `ground`, `scene`, `render`, `paint` ed `export` usano `centro-storico`. Un'altra area si passa come argomento (`npm run scene -- monte-livata`); `--all` esegue le tre finestre su fetch, ground e scene. I dati scaricati e il render restano in `data/` e non vanno committati. Fa eccezione la piramide leggera del centro storico in `web/tiles/centro-storico/`, quella che GitHub Pages pubblica. `paint` non chiama un'API se `PAINT_API_KEY` è vuota: usa il provider mock. `npm run dev` serve il viewer in locale e, se la piramide manca, genera solo uno schema in `data/`. Il meteo, a pagina aperta, chiama Open-Meteo senza chiave. `npm run build` prepara `web/dist`: percorsi relativi, e se `TILES_PUBLIC_URL` è vuoto le tile sono sulla stessa origine. Le PNG da 1024 px in `tiles/dipinte/centro-storico/` sostituiscono lo schema. `npm run publish:tiles` carica le tile su R2 solo se `.env` ha le variabili; non è il percorso in uso. `npm run deploy` non chiama alcun servizio. La pipeline prevista resta: fetch → ground → scene → render → paint → export → viewer → publish → deploy.

Non serve un fork di Mondo Isometrico né di isometricworld. I due progetti sono MIT: il codice si può adattare più avanti, file per file, tenendo la nota di copyright. Questo repository resta indipendente. Il perché è in [docs/riferimenti-pipeline.md](docs/riferimenti-pipeline.md).

### Cartelle
- `config/areas.json` — bounding box in formato S, W, N, E e landmark con id OSM
- `config/pipeline.json` — camera a 45°, piramide di zoom, finestre di pittura, cache, regione con heading congelato
- `config/paint.json` — prompt, tavolozza, soglia della faggeta, edifici e split da verificare
- `scripts/check-osm.mjs` — verifica Overpass (`out count`, senza geometrie). Rifiuta `http://` e rispetta `Retry-After` sui 429
- `scripts/fase.mjs` — avvia fetch, ground, scene, render, paint, export, dev e publish; deploy non contatta alcun servizio
- `scripts/publish-tiles.mjs` — upload incrementale su R2, non usato da GitHub Pages
- `tiles/dipinte/centro-storico/` — PNG future da 1024 px, con i nomi delle tile di render
- `web/tiles/centro-storico/` — piramide AVIF e JPEG del centro storico, versionata
- `.github/workflows/pages.yml` — pubblica `web/dist` su GitHub Pages
- `.github/workflows/osm-aggiornamenti.yml` — controllo OSM manuale, senza pubblicazione
- `pipeline/src` — fetch, suolo, scena, render, pittura, export, DEM, WorldCover, CTR
- `pipeline/page` — pagina Three.js del render. `pipeline/style` resta vuoto: lo stile è il testo in `config/paint.json`
- `config/altezze.json` — default di tipologia quando la CTR non ha un volume
- `mcp-worker/` — server MCP in sola lettura e proxy `/api/aerei` per Cloudflare Workers (vedi il suo README)
- `web/src`, `web/public` — viewer statico (pan, zoom, luoghi, meteo, giorno/notte). Le tile del sito stanno in `web/tiles/`, non in `web/public`

## Licenza
Codice: [MIT](LICENSE). I dati restano soggetti alle licenze delle rispettive fonti: vedi [ATTRIBUTION.md](ATTRIBUTION.md).
