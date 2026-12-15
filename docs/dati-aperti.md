# Livelli di dati aperti

La mappa si apre pulita: **tutti i livelli sono spenti**. Il bottone «Livelli» in alto apre un pannello con un interruttore per livello; ogni livello si scarica solo quando lo si accende (all'apertura della pagina non parte nessuna richiesta verso `dati/livelli/`). Niente animazioni: solo segni statici.

Le geometrie sono già proiettate in pixel d'arte con la stessa camera delle tile (heading 315°, quote dal Copernicus DEM GLO-30). Sulla mappa dipinta i livelli sono ritagliati al contorno dell'area dipinta; la vista «Dintorni» (dal pannello) mostra lo stesso schema fino a Monte Livata, Campo dell'Osso e Monna dell'Orso, con pan, pinch e zoom propri.

## Livelli

| Livello | Cosa si vede | Fonte | Licenza | File |
|---|---|---|---|---|
| Sentieri e cammini | 47 relazioni `route=hiking/mtb` (CNP, Cammino di San Benedetto, E1, sentieri CAI…), clic per nome, numero e rete | OpenStreetMap | ODbL 1.0 | `dati/livelli/sentieri.json` |
| Confine del Parco dei Simbruini | Perimetro tratteggiato della relazione 17278735 (non è il perimetro ufficiale dell'ente) | OpenStreetMap | ODbL 1.0 | `parco.json` |
| Monasteri (sagome OSM) | Contorni di Santa Scolastica (relation/5733172) e del Sacro Speco (way/236976582) e 41 edifici OSM; il clic apre la scheda | OpenStreetMap | ODbL 1.0 | `dintorni.json` |
| Piste da sci e seggiovia | 7 piste `piste:type=downhill` colorate per `piste:difficulty`, un collegamento, la seggiovia Monna dell'Orso e 3 skilift mappati (stato non verificato) | OpenStreetMap | ODbL 1.0 | `piste.json` |
| Cime con quota | 18 cime `natural=peak` con `ele` ≥ 1400 m o collegate a Wikidata; nel dettaglio il confronto con Wikidata P2044 e con il DEM | OSM, Wikidata, Copernicus DEM | ODbL, CC0 | `cime.json` |
| Servizi essenziali | Punti OSM nel comune (ospedale, farmacie, vigili del fuoco, municipio, posta, scuola, autobus COTRAL, carburante, banca) e gli elenchi ufficiali di farmacie, scuole statali e distributori | OSM; Ministero della Salute, MIM, MIMIT | ODbL; IODL 2.0 | `servizi.json` |
| Geologia | 73 poligoni delle unità geologiche, 11 sorgenti e 3 grotte; clic per nome, età e legenda | ISPRA, Carta Geologica d'Italia 1:100.000 | CC BY 4.0 | `geologia.json` |
| Neve vista dal satellite | Stato del pixel VIIRS a Livata, Campo dell'Osso e Monna dell'Orso (neve, nessuna neve, nuvole) con la data | NASA GIBS, `VIIRS_NOAA20_NDSI_Snow_Cover` | dati NASA aperti, citazione richiesta | `dati/oggi.json` |
| Allerta meteo del giorno | Livello di allerta della zona «Aniene» per oggi e domani, con link al GeoJSON ufficiale | Dipartimento della Protezione Civile | CC BY 4.0 | `dati/oggi.json` |

Nel pannello c'è anche il racconto **«I terremoti di Subiaco»**: le 18 osservazioni con intensità MCS ≥ 5 a Subiaco nel Database Macrosismico Italiano DBMI15 v4.0 (INGV, CC BY 4.0, doi:10.13127/DBMI/DBMI15.4), su 95 osservazioni totali nel comune.

Le **schede dei luoghi** mostrano fino a quattro foto di Wikimedia Commons, con autore e licenza sotto ogni foto: solo file della proprietà P18 o della categoria Commons (P373) dell'elemento Wikidata collegato all'oggetto OSM del luogo, con licenza libera dichiarata. Per la Rocca e i due monasteri la scheda indica anche l'unità geologica ISPRA sul punto.

## Aggiornamento

- `npm run dati:aperti` rigenera i file in `web/public/dati/livelli/` dagli snapshot in `data/raw/dintorni/` (non versionati); `-- --aggiorna` li riscarica. Serve il DEM in `data/raw/dem/`. Ogni file porta la data (`generato`) e la fonte.
- `npm run dati:oggi` scrive `web/public/dati/oggi.json` (allerta e neve). Il workflow `pages.yml` lo esegue a ogni build e ricostruisce il sito ogni giorno alle 06:00 e alle 15:30 UTC. Se una fonte non risponde, il riquadro dice «non disponibile»: nessun valore inventato.
- Gli elenchi ufficiali (`data/raw/dintorni/ufficiali.json`) vengono da `FRM_FARMA_5_20261215.csv` (Ministero della Salute, solo righe senza data di fine), `SCUANAGRAFESTAT20262720260901.csv` (MIM, anno 2026/27) e `anagrafica_impianti_attivi.csv` (MIMIT, estrazione del 14 dicembre 2026). Le osservazioni DBMI15 (`dbmi-subiaco.json`) sono le righe con `MDPmunicipality2015 = Subiaco` del file XLSX ufficiale.

## Controlli e limiti dichiarati

- **Cime**: Capo Collofio ha `ele` 1448 m in OSM ma il DEM sul nodo dà 1045 m (nodo fuori posto o quota da verificare); Monte Pratiglio ha 1421 m in OSM e 1437 m in Wikidata. Nel dettaglio della cima compaiono tutte le quote. Le altre cime coincidono entro 30 m col DEM.
- **Servizi**: in OSM, al 15 dicembre 2026, nel comune non risultano carabinieri, polizia né guardia medica, e non sono stati aggiunti a mano. Le coordinate ministeriali delle farmacie di via Cadorna e via Garibaldi coincidono (punto generico), quindi sulla mappa restano i punti OSM e l'elenco ufficiale è testuale. Nessun numero di telefono: OSM non ne riporta per questi punti.
- **Monasteri e Monte Livata** non sono ancora dipinti: le tile si dipingono con la pipeline della FASE 3. Qui sono rappresentati come schema vettoriale dai dati OSM.
- **Non inclusi** in questo giro: inquinamento luminoso (Falchi et al. 2016, CC BY-NC 4.0, bassa priorità), Natura 2000 e perimetri regionali (licenza senza versione).
