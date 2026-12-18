# Dati aperti nelle schede dei luoghi

La mappa è quella dipinta del sito: nessun livello, nessun bottone, nessun puntino; solo piccoli simboli statici sugli edifici segnalati e i sentieri tratteggiati. Passando con il mouse (o toccando col dito) su un edificio o un luogo segnalato compare una piccola etichetta con il nome e un contorno leggero; un clic (o un secondo tocco, o un tocco sull'etichetta) apre la scheda con tutte le informazioni utili. Niente animazioni.

Le aree sensibili sono le sagome degli edifici OpenStreetMap, già proiettate in pixel d'arte con la stessa camera delle tile (heading 315°, quote dal Copernicus DEM GLO-30, altezze degli edifici da DBGT/CTR Regione Lazio): impronta a terra più tetto, involucro convesso. Con aree sovrapposte vince la più piccola. Dove il punto OSM non cade in un edificio, vale l'edificio entro 6 m, altrimenti un piccolo cerchio. Le aree sotto le nuvole della cornice o fuori dall'area dipinta non vengono create (restano raggiungibili dall'elenco «Luoghi»).

## Cosa trova chi apre una scheda

| Contenuto | Dove compare | Fonte | Licenza |
| --- | --- | --- | --- |
| Racconto, date, curiosità | luoghi del giro | testi originali, date da Wikipedia | CC BY-SA 4.0 (date) |
| Foto con autore e licenza | luoghi con elemento Wikidata (P18 o categoria Commons P373) | Wikimedia Commons | licenza indicata sotto ogni foto |
| Scheda del Catalogo generale dei beni culturali | Sant'Andrea, San Francesco, Santa Maria della Valle, Rocca, i due monasteri | ICCD, dati.beniculturali.it | open data (collegamento al record) |
| Roccia sotto il luogo (unità, età, descrizione) | luoghi del giro e Monte Livata | ISPRA, Carta geologica 1:100.000 | CC BY 4.0 |
| Servizi: tipo, nome, indirizzo, gestore, telefono, orari se in OSM | scuola, farmacie, posta, banca, carburante, fermate, capolinea COTRAL | OpenStreetMap | ODbL |
| Elenchi ufficiali: farmacie, scuole statali, distributori | schede dei servizi e «Servizi essenziali di Subiaco» | Ministero della Salute, MIM, MIMIT | IODL 2.0 |
| Allerta del giorno (zona Aniene) | Municipio e Monte Livata | Dipartimento della Protezione Civile | CC BY 4.0 |
| Terremoti storici a Subiaco (MCS ≥ 5) | Municipio | INGV, DBMI15 v4.0 | CC BY 4.0 |
| Neve vista dal satellite (indicativa) | Monte Livata | NASA GIBS, VIIRS NOAA-20 NDSI | dati NASA aperti, citazione richiesta |
| Webcam | Monte Livata; Parco fluviale sull'Aniene | RAMSAT, livata.it, Vedetta | solo collegamento |

Dall'elenco «Luoghi» si raggiungono anche due schede senza mappa: **Monte Livata e Monna dell'Orso** e **Servizi essenziali di Subiaco** (ospedale e vigili del fuoco da OSM, numero unico 112, elenchi ufficiali; dove OSM non ha carabinieri, polizia o guardia medica lo dice).

## Simboli sulla mappa

Ogni edificio o luogo segnalato ha un piccolo cartello statico color carta, con contorno marrone sottile e un pittogramma, ancorato sul tetto (definizioni in `web/src/simboli.mjs`, legenda in fondo al pannello «Luoghi»). Non sono puntini e non si animano. Nella vista d'insieme (zoom iniziale circa 4,6) non compare nessun simbolo, nessun sentiero tratteggiato e nessun confine del Parco: la mappa resta pulita. Avvicinando, simboli e sentieri compaiono a scaglioni alle soglie della tabella, senza animazioni. A ogni zoom due simboli non si toccano mai: se due cartelli si sovrapporrebbero resta solo quello con priorità più alta (prima chiese, monasteri, ospedale, municipio e servizi essenziali, poi luoghi, servizi e infine fontanelle e parcheggi); i luoghi nascosti restano raggiungibili dall'elenco «Luoghi» e passando sull'edificio. Il cartello fa parte dell'area sensibile: passandoci sopra compare il nome, con un clic si apre la scheda.

| Livello | Quando compare | Simboli |
| --- | --- | --- |
| Luoghi | da zoom 6,3 (insieme ai sentieri) | chiesa (croce), monastero, Rocca, ponte, museo, teatro, municipio, opifici, ospedale (H), cima |
| Servizi | da zoom 6,9 | farmacia (croce verde), scuola, posta, banca, carburante, bus, vigili del fuoco, forze dell'ordine, bagni, ricarica, defibrillatore, belvedere, grotta, rifugio |
| Dettaglio | da zoom 7,5 | fontanelle e sorgenti, parcheggi |

Al 16 dicembre 2026 le aree sensibili sono 81: 63 con simbolo, 17 tratti di sentiero e il confine del Parco. Gli esercenti privati (bar, ristoranti, negozi, alloggi, campeggi) non compaiono sulla mappa né negli elenchi e nelle schede: restano i servizi pubblici e utili a tutti.

## Sentieri, cammini e Parco

Fonte: relazioni OpenStreetMap `route=hiking|foot|mtb` nel riquadro 41,86–41,99 N / 13,03–13,24 E (elenco via Overpass, geometria completa dall'API di OpenStreetMap `relation/{id}/full`, perché Overpass con le relazioni lunghe come l'E1 andava in timeout). Al 16 dicembre 2026: **61 percorsi** (54 escursionistici, 7 MTB), tra cui Cammino di San Benedetto (tappe 10 e 11), CNP 05, 06 Subiaco–Livata e 07, E1, Sentiero Coleman, Sentiero Italia, Via dei Lupi, Cammino di San Tommaso e i sentieri CAI numerati del Parco.

- **17 percorsi** attraversano l'area dipinta: lì sono una linea sottile tratteggiata, statica, con nome al passaggio del mouse. Compaiono solo da zoom 6,3: da lontano non si vedono e non rispondono al passaggio del mouse. I sentieri passano sotto a edifici e luoghi: vincono il passaggio del mouse solo dove non c'è altro.
- Tutti i 61 sono nell'elenco «Luoghi», sezione «Sentieri e cammini». La scheda riporta solo i tag presenti: numero, segnavia (`osmc:symbol` descritto in italiano), da/a, difficoltà CAI, lunghezza calcolata dalla geometria OSM, lunghezza, dislivelli e durata dichiarati nei tag, rete, gestore (solo enti e associazioni), descrizione OSM, sito e collegamento alla relazione.
- **Parco naturale regionale dei Monti Simbruini**: relazione OSM 17278735 (EUAP0186). Il confine OSM attraversa l'area dipinta ed è un bordo tratteggiato verde scuro; la scheda ricorda che il perimetro ufficiale è quello della Regione Lazio.

## Natura

- **Acqua**: 44 sorgenti, fontane e fontanelle OSM (22 sulla mappa). Nessuna promessa di potabilità: ogni scheda dice che non è verificata.
- **Belvedere, grotte, rifugi e ripari**: 23 luoghi OSM (3 belvedere sulla mappa).
- **Cime principali**: 48 cime con nome e quota OSM, dalla più alta; dove il DEM Copernicus differisce di oltre 30 m lo indichiamo (stesso criterio della scheda di Monte Livata).
- **Specie osservate**: iNaturalist API, osservazioni di qualità «ricerca» entro 8 km dal centro (980 specie al 16 dicembre 2026). Per gruppo, le specie con più osservazioni, con link alla scheda del taxon. Foto solo con licenza CC0, CC BY o CC BY-SA (6 foto, autore e licenza sotto ciascuna, link all'osservazione). Nessuna specie «tipica» aggiunta a mano.

## Servizi pratici

OpenStreetMap, riquadro dell'area dipinta più Monte Livata: 40 parcheggi, 4 bagni pubblici, 1 colonnina di ricarica; 18 sono sulla mappa con il loro simbolo. Nessun defibrillatore è mappato in OSM: la scheda lo dice e invita ad aggiungerlo. Nella scheda: gestore, accesso, pagamento, posti, accessibilità, prese e orari, solo se taggati.

## Monasteri dentro la mappa

Santa Scolastica e il Sacro Speco (Monastero di San Benedetto) sono dipinti dentro la mappa, nella parte che scende verso est lungo l'Aniene, e si vedono già nella vista d'insieme. Non hanno etichette fisse: come gli altri edifici, al passaggio del mouse (o al primo tocco) compare il nome, con un clic (o il secondo tocco) si apre la scheda. Le sagome sensibili vengono dalle impronte OSM (relation/5733172 e way/236976582) proiettate con le altezze della scena.

## Il Comune

- **Progetti finanziati**: OpenCoesione (API progetti del comune, CC BY 4.0): 297 progetti, 14.193.199 € di finanziamento pubblico, 7.843.591 € di pagamenti; i 15 con l'importo più alto con CUP, importo e stato dichiarato. PNRR (Italia Domani, open data «Progetti» e «Localizzazione», CC BY 4.0, estrazione del 13/06/2026): 60 progetti localizzati a Subiaco, 12 di lavori pubblici e 48 di servizi, digitale e altro, con CUP, importo PNRR, stato dichiarato e attuatore; per i progetti su più comuni l'importo è quello dell'intero progetto e la quota di localizzazione è indicata. Si scrive sempre «finanziato», mai che ci sia un cantiere. I progetti che citano Teatro Narzio, Santa Maria della Valle, Santa Scolastica e il convento di San Francesco compaiono anche nelle loro schede.
- **Territorio e rischi**: zona sismica 2B (Protezione Civile, classificazione di maggio 2025); terremoti storici INGV; indicatori ISPRA IdroGEO del comune (frane P3+P4 0,82 km², 1,3%; 169 abitanti e 61 edifici in quelle aree; pericolosità idraulica media 0,84 km², 217 abitanti; 1 bene culturale), con l'avviso che non indicano il rischio del singolo edificio; popolazione ISTAT al 1° gennaio dal 2019 (8.753) al 2025 (8.499); allerta del giorno.
- La scheda del **Municipio** ha i pulsanti per aprire «Progetti finanziati», «Territorio e rischi» e «Servizi essenziali».

Gli snapshot si scaricano con `npm run dati:territorio` (`scripts/dati-territorio.mjs`, con cache in `data/raw/dintorni/` e tentativi ripetuti); `npm run dati:aperti` li trasforma in `info.json`. Se una fonte non risponde, il suo blocco non compare.

## Monte Livata e Monna dell'Orso

Non è dipinta sulla mappa, quindi vive solo nella scheda. Dati verificati a mano in `scripts/dati-livata.mjs`:

- **Impianti**: solo la seggiovia quadriposto di Monna dell'Orso, da circa 1.618 m a circa 1.758 m, inaugurata nel 2013 (Wikipedia, voce Monte Livata); gestore C.E.S.A. S.r.l., Roma (https://www.cesasrl.org/index.php/impianto-di-risalita/). Nessuno skilift: la planimetria generale di livata.it (https://livata.it/skimap.jpg) mostra solo la seggiovia. I tre `aerialway=platter` mappati in OSM (way/681313709 «Bandita», way/681313710, way/903843778) non vengono usati.
- **Piste** (planimetria ufficiale, colori come in legenda: blu facile, rosso media, nero esperti): 1 Topolino (facile), 2 delle Signore (facile), 3 Nordica (esperti), 4 Trasversale, snow park (media), 5 dell'Orso (media), 6 del Sole (media). Le lunghezze sono stimate dalla geometria OSM, non ufficiali.
- **Punti di servizio** alla base: A biglietteria e noleggio, B parcheggio, C partenza seggiovia, D arrivo seggiovia, E bar e ristoro.
- **Zone** (livata.it/dove): paese a 1.350 m, Campo dell'Osso a 1.550 m, Monna dell'Orso a 1.650 m.
- **Discrepanze OSM / ufficiale**: way/131304587 «Pista del Topolino» è `novice` (verde) in OSM, ufficialmente facile (blu); way/131304584 «Pista Nordica» è `intermediate` (rossa) in OSM, ufficialmente per esperti (nera); la cima «Monna dell'Orso» in OSM è 1.745 m (DEM 1.741 m): è la quota del rilievo, non dell'arrivo della seggiovia (1.758 m). Le stazioni OSM della seggiovia non hanno `ele`. Il collegamento way/131304590 non compare sulla planimetria ufficiale.
- Lo stato di apertura non è verificato: va controllato sui canali di livata.it o del gestore.

## Webcam

Si aprono sul sito del fornitore; nessun fornitore dichiara che l'incorporamento da siti terzi sia consentito, quindi le immagini non vengono incorporate.

| Webcam | Fornitore | Pagina | Incorporabile |
| --- | --- | --- | --- |
| Monte Livata, panoramica 4K | RAMSAT / RMS Multimedia | https://ramsat.it/webcam-montelivata/ | no (non dichiarato) |
| Monte Livata, webcam di livata.it | livata.it | https://livata.it/ | no (non dichiarato) |
| Subiaco, fiume Aniene | Vedetta | https://vedetta.org/webcam/italia/lazio/roma/fiume-aniene/ | no (non dichiarato) |

Verificate il 15 dicembre 2026 (immagini aggiornate in giornata). Non esiste una webcam comunale né una del centro storico o della Rocca; la webcam di Campo dell'Osso (Lazio Experience) non è stata verificata e non è inclusa.

## Aggiornamento

- `npm run dati:aperti` rigenera `web/public/dati/info.json` dagli snapshot in `data/raw/dintorni/` (non versionati) e dalla scena in `data/derived/centro-storico/scene/scene.json`; `-- --aggiorna` riscarica gli snapshot. Serve il DEM in `data/raw/dem/`. Il file porta la data (`generato`) e le fonti.
- `npm run dati:oggi` scrive `web/public/dati/oggi.json` (allerta e neve). Il workflow `pages.yml` lo esegue a ogni build e ricostruisce il sito ogni giorno alle 06:00 e alle 15:30 UTC. Se una fonte non risponde, il blocco non compare: nessun valore inventato.
- Gli elenchi ufficiali (`data/raw/dintorni/ufficiali.json`) vengono da `FRM_FARMA_5_20261215.csv` (Ministero della Salute, solo righe senza data di fine), `SCUANAGRAFESTAT20262720260901.csv` (MIM, anno 2026/27) e `anagrafica_impianti_attivi.csv` (MIMIT, estrazione del 14 dicembre 2026). Le osservazioni DBMI15 sono le righe con `MDPmunicipality2015 = Subiaco` del file XLSX ufficiale.

## Controlli e limiti dichiarati

- **Farmacie**: le coordinate ministeriali di via Cadorna e via Garibaldi coincidono (punto generico) e i due punti OSM non hanno nome, quindi non si può dire con certezza quale sia quale: la scheda mostra il punto OSM e l'elenco ufficiale come testo.
- **Servizi**: in OSM, al 15 dicembre 2026, nel comune non risultano carabinieri, polizia né guardia medica, e non sono stati aggiunti a mano. L'ospedale è sotto le nuvole della cornice: la sua scheda è in «Servizi essenziali di Subiaco».
- **Cime** (nella scheda di Monte Livata, quote OSM): Capo Collofio ha `ele` 1448 m in OSM ma il DEM sul nodo dà 1045 m; Monte Pratiglio ha 1421 m in OSM e 1437 m in Wikidata.
- **ICCD**: il catalogo espone per Subiaco 12 siti con il solo nome, senza descrizione né coordinate; l'associazione ai luoghi è per nome (per la Rocca, «Rocca» è la voce più probabile ma non c'è un identificativo comune).
- **Effetti simulati**: la pioggia animata è stata rimossa. Resta solo la tinta statica `#foschia` quando Open-Meteo segnala nebbia: da decidere se tenerla.
- **Non inclusi**: inquinamento luminoso (Falchi et al. 2016, CC BY-NC 4.0, bassa priorità), Natura 2000 e perimetro regionale ufficiale del Parco (licenza senza versione: si usa il confine OSM), livelli PAI disegnati sulla mappa (solo i numeri ISPRA nella scheda), foto iNaturalist con licenza NC o ND.
- **Sentieri**: i tratti che corrono sulle strade asfaltate si sovrappongono alla strada dipinta. Le relazioni senza nome mostrano «Sentiero» più il numero. I gestori tagged come persone fisiche non vengono mostrati.
- **PNRR**: il CSV dice dove è localizzato un progetto e il suo stato dichiarato, non a che punto sono i lavori. Alcuni progetti (es. il Piano urbano integrato della Città metropolitana) coprono molti comuni.


### Monte Livata · Neve live e webcam verificate
- **Open-Meteo (CC BY 4.0)**: letture live `temperature_2m`, `snow_depth`, `snowfall`, `freezing_level_height`, `wind_speed_10m` su 3 quote reali (Livata 1.339 m, Campo dell'Osso 1.547 m, Monna dell'Orso 1.758 m); fallback satellitare su NASA GIBS (`dati/oggi.json`).
- **Webcam (solo link diretti, nessun embed di terzi)**:
  - RAMSAT panoramica 4K (diretta + 2 viste): `https://ramsat.it/webcam-montelivata/`
  - Meteo Lazio RM-175 Centro Visite: `https://www.meteoregionelazio.it/rete/webcam.php?id=RM-175`
  - livata.it / Orzella Sport: `https://livata.it/`
  - Vedetta Aniene (Subiaco): `https://vedetta.org/webcam/italia/lazio/roma/fiume-aniene/`
