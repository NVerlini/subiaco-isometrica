# Viewer e contenuti per il visitatore

Nessuna nuova pittura: tutto si appoggia alle tile dipinte già pubblicate.

## Dati statici (`npm run dati:viewer`)

`scripts/dati-viewer.mjs` compone la piramide a zoom 6 e ricava:

- `web/public/dati/area.json`: contorno dell'area dipinta in pixel d'arte (apertura morfologica per togliere fiumi e strade fuori dal rilievo, componente maggiore, contorno a raggi);
- `web/public/cornice.webp` e `dati/cornice.json`: sfondo caldo `#e8e4dc`, bordo sfumato e nuvole procedurali (seme fisso), a 1/8 dei pixel d'arte;
- `web/public/og-image.jpg`: ritaglio 1200×630 del centro;
- `dati/lampioni.json` e `dati/quote.json`: punti luce lungo le strade OSM dell'area dipinta e griglia DSM per `?at=lat,lon`; servono i dati grezzi in `data/raw` (non versionati), altrimenti restano quelli in repository.

## Viewer

- Camera chiusa nel riquadro dell'area dipinta, zoom minimo alla vista intera; pinch a due dita, frecce della tastiera, `+`/`-`/`0`.
- Luce: Adesso (altezza del sole a Subiaco), Giorno, Pomeriggio, Notte, salvata nel browser. Di notte tinta blu morbida e lampioni; pioggia e foschia dal codice Open-Meteo.
- Condividi (`navigator.share` su telefono, appunti su desktop), link `#@x,y,zoom`, `?at=lat,lon`, `#giro`.
- I luoghi non ancora dipinti (monasteri e Monte Livata) hanno `"stato": "in-arrivo"` in `config/areas.json` e non compaiono.
- Le etichette dei pin compaiono avvicinandosi; dalla vista intera restano i punti.

## Contenuti (`web/src/contenuti.mjs`)

- 11 luoghi con categoria, racconto, linea del tempo solo con date verificate, curiosità e fonte.
- Giro a piedi di 8 tappe.
- Timbri GPS: lettura di qualche secondo, raggio 30 m più l'accuratezza fino a 20 m; timbri e date solo in `localStorage`, nessun invio della posizione. 5 luoghi nascosti con indizio, gradi da «Di passaggio» a «Sublacense DOC», oggetti con icone SVG disegnate a codice.
