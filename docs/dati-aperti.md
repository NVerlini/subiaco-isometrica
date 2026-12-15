# Dati aperti nelle schede dei luoghi

La mappa è quella dipinta del sito: nessun livello, nessun bottone, nessun puntino. Passando con il mouse (o toccando col dito) su un edificio o un luogo segnalato compare una piccola etichetta con il nome e un contorno leggero; un clic (o un secondo tocco, o un tocco sull'etichetta) apre la scheda con tutte le informazioni utili. Niente animazioni.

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
- **Non inclusi**: inquinamento luminoso (Falchi et al. 2016, CC BY-NC 4.0, bassa priorità), Natura 2000 e perimetri regionali (licenza senza versione), sentieri, Parco dei Simbruini.
