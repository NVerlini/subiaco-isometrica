# Viewer e contenuti per il visitatore

Nessuna nuova pittura: tutto si appoggia alle tile dipinte già pubblicate.

## Dati statici (`npm run dati:viewer`)

`scripts/dati-viewer.mjs` compone la piramide a zoom 6 e ricava:

- `web/public/dati/area.json`: contorno dell'area dipinta in pixel d'arte (apertura morfologica per togliere fiumi e strade fuori dal rilievo, componente maggiore, contorno a raggi);
- `web/public/cornice.webp` e `dati/cornice.json`: sfondo caldo `#e8e4dc`, bordo sfumato e nuvole procedurali (seme fisso), a 1/8 dei pixel d'arte;
- `web/public/og-image.jpg`: ritaglio 1200×630 del centro;
- `dati/quote.json`: griglia DSM per `?at=lat,lon` e per i pin;
- `dati/strade-illuminate.json`: solo le way OSM con `lit=yes` (oggi le due di Piazza del Campo); in OSM non ci sono lampioni mappati nell'area;
- `luci-notte.webp`: bagliore notturno reale dal NASA Black Marble 2016 (VIIRS, ~500 m) via GIBS, interpolato e riproiettato con il DEM, limitato all'area dipinta.

Quote, strade illuminate e luci servono i dati grezzi in `data/raw` (non versionati; il Black Marble si scarica da GIBS in `data/raw/notte`), altrimenti restano i file in repository.

## Viewer

- Camera chiusa nel riquadro dell'area dipinta, zoom minimo alla vista intera; pinch a due dita, frecce della tastiera, `+`/`-`/`0`.
- Luce: Adesso (altezza del sole a Subiaco), Giorno, Pomeriggio, Notte, salvata nel browser. Di notte tinta blu morbida, bagliore Black Marble e strade OSM `lit=yes`; foschia statica dal codice Open-Meteo (la pioggia animata è stata tolta).
- Condividi (`navigator.share` su telefono, appunti su desktop), link `#@x,y,zoom`, `?at=lat,lon`, `#giro`.
- Santa Scolastica e il Sacro Speco hanno scheda completa e timbro GPS sul punto vero. Il primo è al bordo, sotto le nuvole; il secondo è fuori dall'area dipinta (circa 650 m). Il pin resta sul bordo dipinto più vicino, a 420 pixel d'arte dal contorno, con freccia e distanza; la scheda spiega che la pittura dei monasteri arriverà nella prossima fase. La camera non esce mai dall'area dipinta.
- I luoghi di Monte Livata hanno `"stato": "in-arrivo"` in `config/areas.json` e non compaiono.
- Le etichette dei pin compaiono avvicinandosi; dalla vista intera restano i punti.

## Contenuti (`web/src/contenuti.mjs`)

- 13 luoghi (11 nel borgo e i due monasteri) con categoria, racconto, linea del tempo solo con date verificate, curiosità e fonte.
- Giro a piedi di 8 tappe.
- Timbri GPS: lettura di qualche secondo, raggio 30 m più l'accuratezza fino a 20 m; timbri e date solo in `localStorage`, nessun invio della posizione. 5 luoghi nascosti con indizio, gradi da «Di passaggio» a «Sublacense DOC», oggetti con icone SVG disegnate a codice.
