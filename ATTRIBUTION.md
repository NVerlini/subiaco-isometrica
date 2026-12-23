# Attribuzioni e crediti

## Progetti di riferimento
- [Mondo Isometrico](https://github.com/dg996/mondoisometrico) di Domenico (@dom_gag_96), licenza MIT
- [isometricworld](https://github.com/krasun/isometricworld) di krasun, licenza MIT

## Codice
Non è stato fatto un fork. In FASE 0 non era stato copiato sorgente.
In FASE 1 e in FASE 2 alcuni moduli riprendono, adattandoli, pezzi di isometricworld e di Mondo Isometrico.
Quei file portano la nota MIT:

- Copyright (c) 2026 Dmytro Krasun
- Copyright (c) 2026 Domenico Gagliardi (dove il sorgente viene dal fork di Roma)
- Copyright (c) 2026 NVerlini

File con quella nota: `pipeline/src/geo.mjs` (camera ENU e camera di tile), `pipeline/page/renderer.js` (pagina Three.js), `pipeline/src/render.mjs` (Chromium), `pipeline/src/export.mjs` (piramide degli zoom), `pipeline/src/overpass.mjs`, `pipeline/src/dem.mjs`, `pipeline/src/worldcover.mjs` (tavolozza), `pipeline/src/shapefile.mjs` (lettura shp/dbf della CTR), `pipeline/src/fetch.mjs` e `pipeline/src/ground.mjs` (cache e apertura del DSM).
Il resto della scena, le regole di Subiaco (landmark, torri, impianti, pista di fondo, fallback delle altezze), il viewer in `web/` e questo repository restano MIT, Copyright (c) 2026 NVerlini. Il viewer non copia OpenSeadragon né la pagina Astro del riferimento.
Il dettaglio di cosa si prende e in quale fase è in `docs/riferimenti-pipeline.md`.

## Viewer
Il piè di pagina di `web/public/index.html` cita, con link, le stesse fonti di questa pagina:

- © contributori OpenStreetMap (ODbL)
- © Regione Lazio, DBGT (CC BY 4.0)
- Copernicus Sentinel-2 e ortofoto AGEA 2023, via Geoportale Regione Lazio (CC BY 4.0)
- Copernicus DEM
- © ESA WorldCover (CC BY 4.0), con la citazione Sentinel nel titolo del link
- Meteo: Open-Meteo (CC BY 4.0)
- Terremoti: INGV, DBMI15 v4.0 (CC BY 4.0); allerta: Dipartimento della Protezione Civile (CC BY 4.0); neve: NASA GIBS / ESDIS; geologia: ISPRA (CC BY 4.0); Wikidata (CC0); foto Wikimedia Commons (autore e licenza su ogni foto); Ministero della Salute, MIM, MIMIT (IODL 2.0)
- Mondo Isometrico e isometricworld (MIT)
- @dom_gag_96

La stessa lista, in forma breve, è `pipeline/src/crediti.mjs` e finisce in `world.json`.

## Dati
- **OpenStreetMap**: © contributori OpenStreetMap, dati disponibili con licenza [ODbL](https://opendatacommons.org/licenses/odbl/). https://www.openstreetmap.org/copyright
  Usato per edifici, strade, Aniene, uso del suolo, alberi puntuali, POI, piste e impianti, via Overpass.
- **Regione Lazio, DBGT / Carta Tecnica**: © Regione Lazio, licenza Creative Commons BY 4.0 (i livelli pubblici del Geoportale vanno citati). https://geoportale.regione.lazio.it/
  Altezze dal foglio DBGT 2014 `DBT_Lazio_RM376`, classe unità volumetriche, campo `UN_VOL_AV`.
  Integrazione dal DBGT 2020 del comune (`2020_DBGT_5K_SHP/Subiaco.zip`), stessa classe `UN_VOL`: il campo data è 20140101, quindi non è un rilievo più recente del foglio.
  Integrazione parziale dal WFS `geonode:web_020104_ele_cp_a` (elemento di copertura, quote 3D).
  I volumi UN_VOL con pianta libera entrano in scena. Se il baricentro cade in un edificio già tenuto, o la sovrapposizione supera il 20% della loro area, restano su quell'edificio e possono alzarne l'altezza; la parte aggiunta è l'intersezione con l'impronta. Sotto i 12 m² si scartano. Un edificio DBGT che copre più del 20% di un edificio già tenuto, o ne è coperto per più del 20%, non si aggiunge: si tiene il rilievo 2020, a parità di fonte il più grande.
  La CTRN raster 1:5 000 non contiene le altezze degli edifici.
- **Copernicus Sentinel-2** e **ortofoto AGEA 2023**: distribuite dal Geoportale della Regione Lazio, licenza CC BY 4.0. https://geoportale.regione.lazio.it/
  Servono alla pittura: palette e lettura del suolo delle tile dipinte del centro abitato.
- **ESA WorldCover**: © ESA WorldCover project 2021, licenza CC BY 4.0. Prodotto 10 m 2021 v200, doi:10.5281/zenodo.7254221.
  Citazione richiesta: «© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium».
- **Copernicus DEM**: Copernicus DEM GLO-30 Public, © DLR e/o Airbus, fornito nell'ambito del programma Copernicus dell'Unione Europea.
  Tile `Copernicus_DSM_COG_10_N41_00_E013_00_DEM`, quote ortometriche EGM2008.
  https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM
- **Luci notturne**: nessun lampione è inventato. In OpenStreetMap, nell'area di Subiaco (bbox 41.915–41.934 N, 13.078–13.122 E, API OSM consultata il 12 dicembre 2026) non c'è nessun `highway=street_lamp` o `man_made=street_lamp`; le uniche strade con `lit=yes` sono le due way di Piazza del Campo (way/154317289 e way/1337340461), elencate in `web/public/dati/strade-illuminate.json` (© contributori OpenStreetMap, ODbL) ma non più disegnate sulla mappa. Nei dati DBGT usati dal progetto non ci sono pali dell'illuminazione pubblica e non è stato trovato un open data comunale.
  Il bagliore notturno (`web/public/luci-notte.webp`) viene dalla luminosità reale del layer **NASA Black Marble 2016** (VIIRS Day/Night Band, circa 500 m), letto da NASA GIBS (layer `VIIRS_Black_Marble`, WMS EPSG:4326, bbox 41.90–41.95 N, 13.05–13.14 E), interpolato con una gaussiana e riproiettato sulla vista isometrica con il DEM. «We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).» Credito: NASA Earth Observatory / NASA Black Marble. https://earthdata.nasa.gov/gibs
- **Open-Meteo**: previsioni, alba e tramonto nel viewer, senza chiave. Licenza [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). https://open-meteo.com/

### Dati aperti nelle schede dei luoghi (dettaglio in docs/dati-aperti.md)
- **OpenStreetMap** (ODbL): sagome degli edifici e dei monasteri, servizi essenziali, cime e geometria delle piste (solo per le lunghezze indicative). Snapshot Overpass del 15 dicembre 2026.
- **INGV, DBMI15 v4.0**: Locati M. et al. (2022), Database Macrosismico Italiano (DBMI15), versione 4.0, Istituto Nazionale di Geofisica e Vulcanologia (INGV), https://doi.org/10.13127/DBMI/DBMI15.4 — licenza [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Dipartimento della Protezione Civile**: bollettini di criticità idrogeologica e idraulica, https://github.com/pcm-dpc/DPC-Bollettini-Criticita-Idrogeologica-Idraulica — licenza CC BY 4.0.
- **NASA GIBS**, layer `VIIRS_NOAA20_NDSI_Snow_Cover`: «We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).»
- **ISPRA – Servizio Geologico d'Italia**, Carta Geologica d'Italia 1:100.000, servizio `SGI_ISPRA_geologia100K` (sinacloud.isprambiente.it) — licenza CC BY 4.0. Nelle schede compaiono unità, età e descrizione della roccia sotto il luogo.
- **Wikidata**: CC0. **Wikimedia Commons**: ogni foto riporta autore e licenza (CC BY, CC BY-SA, CC0 o pubblico dominio) e rimanda alla pagina del file.
- **Ministero della Salute** (elenco farmacie), **MIM** (anagrafe scuole statali 2026/27), **MIMIT** (anagrafica impianti carburante): Italian Open Data License 2.0.
- **Copernicus DEM GLO-30**: quote per la proiezione delle aree sensibili e per il confronto delle quote delle cime.
- **ICCD, Catalogo generale dei beni culturali** (dati.beniculturali.it): schede dei siti di Subiaco collegate per nome ai luoghi.
- **livata.it** (© Maurizio Orzella): planimetria generale «Monna dell'Orso» (colori e numeri delle piste, punti di servizio) e descrizione delle zone, https://livata.it/. **C.E.S.A. S.r.l.**, gestore dell'impianto di risalita, https://www.cesasrl.org/. Quote e anno della seggiovia da Wikipedia, voce Monte Livata (CC BY-SA 4.0).
- **OpenStreetMap**, relazioni dei percorsi escursionistici e MTB, confine del Parco dei Monti Simbruini (relazione 17278735), sorgenti e fontane, belvedere, grotte, rifugi, cime, parcheggi, bagni pubblici, ricarica: © contributori OpenStreetMap, ODbL. Snapshot del 16 dicembre 2026 (Overpass e API `relation/full`).
- **iNaturalist**: nomi e conteggi delle specie osservate (qualità «ricerca», entro 8 km), https://www.inaturalist.org/. Le foto sono usate solo con licenza CC0, CC BY 4.0 o CC BY-SA 4.0; ogni foto riporta autore, licenza e link all'osservazione.
- **OpenCoesione**: progetti localizzati nel comune di Subiaco, API pubblica, licenza CC BY 4.0, https://opencoesione.gov.it/.
- **Italia Domani – open data PNRR**: dataset «Progetti» e «Localizzazione dei progetti», licenza CC BY 4.0 (estrazione del 13/06/2026), https://www.italiadomani.gov.it/it/home.html.
- **ISPRA, piattaforma IdroGEO**: indicatori comunali di pericolosità da frana e idraulica, licenza CC BY 4.0, https://idrogeo.isprambiente.it/app/.
- **ISTAT**: popolazione residente al 1° gennaio (flusso 22_289), licenza CC BY 4.0, https://esploradati.istat.it/.
- **Dipartimento della Protezione Civile**: classificazione sismica dei comuni (maggio 2025), https://rischi.protezionecivile.gov.it/it/sismico/attivita/classificazione-sismica/.
- **INGV**: bollettino sismico in diretta (FDSN Web Services, eventi entro 25 km da Subiaco), CC BY 4.0, https://terremoti.ingv.it/.
- **MIMIT**: Osservaprezzi Carburanti (prezzi giornalieri e anagrafica impianti attivi di Subiaco), IODL 2.0, https://carburanti.mise.gov.it/.
- **Open-Meteo**: meteo, qualità dell'aria (CAMS), indice UV, pollini e rianalisi climatica storica ERA5 (2016–2025), CC BY 4.0, https://open-meteo.com/.
- **Copernicus EFFIS**: Fire Weather Index (rischio incendi giornaliero), CC BY 4.0, https://effis.jrc.ec.europa.eu/.
- I **simboli** sulla mappa (`web/src/simboli.mjs`) sono disegnati per questo progetto.
- **Webcam** (solo collegamento, nessuna immagine incorporata): RAMSAT / RMS Multimedia, https://ramsat.it/webcam-montelivata/; livata.it; Vedetta, https://vedetta.org/webcam/italia/lazio/roma/fiume-aniene/.

Le tile dipinte del centro abitato e dell'area dei monasteri verso est (`web/tiles/centro-storico`, 86 tile da 1024 px: 7 nuove e 7 del centro ritoccate al raccordo) sono derivate dai render dei dati sopra indicati e pubblicate con il sito; le immagini sono rilasciate in CC BY 4.0 con l'attribuzione delle fonti.
Le anteprime PNG, il GLB e le tile di render della FASE 2 sono geometria, non pittura.
La cornice a nuvole (`web/public/cornice.webp`), l'anteprima social (`web/public/og-image.jpg`), il contorno dell'area dipinta e la griglia delle quote in `web/public/dati/` sono generati da `scripts/dati-viewer.mjs` a partire dalle tile già dipinte e dal Copernicus DEM, senza nuova pittura AI.
I testi delle schede dei luoghi sono originali; le date vengono dalle voci di Wikipedia in italiano su Subiaco, sulla Rocca abbaziale, sulla chiesa di Sant'Andrea Apostolo, sul monastero di Santa Scolastica e sul monastero di San Benedetto (CC BY-SA 4.0, consultate l'11 dicembre 2026), le coordinate da OpenStreetMap.
Le JPEG in `docs/fase3-anteprima.jpg` e `docs/fase3-maschere.jpg` sono lo shading procedurale del provider mock, non un'immagine di un modello e non un ritaglio di Mondo Isometrico.
La pittura (`pipeline/src/finestre.mjs`, `pipeline/src/paint.mjs`, `pipeline/src/vegetazione.mjs`, `pipeline/src/ponte.mjs`) non copia `paint.ts` dei riferimenti: ne segue i numeri di finestra, sovrapposizione e sfumatura.

## Dati dal vivo (livello opzionale «Dal vivo»)
- **Cotral S.p.A. / BusOne**: linee, fermate GTFS e posizioni in tempo reale dei bus Cotral (GTFS-RT), tramite il proxy pubblico [BusOne](https://proxy.busone.app/#data-terms) per uso non commerciale con attribuzione.
- **Where The ISS At**: posizione in tempo reale della Stazione Spaziale Internazionale (`https://api.wheretheiss.at/v1/satellites/25544`), [wheretheiss.at](https://wheretheiss.at/).
- **CelesTrak**: elementi orbitali pubblici GP/OMM (gruppi `stations` e `visual`) per il calcolo SGP4 dei satelliti nel browser tramite `satellite.js`, [celestrak.org](https://celestrak.org/).
- **adsb.lol / adsb.fi e OpenSky Network**: posizioni in tempo reale degli aerei in volo (ADS-B aperto), tramite il servizio `/api/aerei` del server MCP di Subiaco Isometrica; dati adsb.lol con licenza [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), [adsb.lol](https://adsb.lol/) e [adsb.fi](https://adsb.fi/) e [OpenSky Network](https://opensky-network.org/).
