/**
 * Pannello «Natura e Biodiversità dei Simbruini» e «Area Protetta & Faggete 9210*».
 * Dati statici verificati da iNaturalist (foto Creative Commons, zero coordinate GPS)
 * e contatti istituzionali ufficiali per la tutela del territorio.
 */

import { normalizzaLingua, t, traduciGruppoNatura } from "./lingua.mjs";

export const CONTATTI_TUTELA = [
  {
    ente: "Parco Naturale Regionale dei Monti Simbruini",
    enteEn: "Monti Simbruini Regional Natural Park",
    ruolo: "Ente gestore dell'area protetta e della ZPS IT6050008",
    ruoloEn: "Managing authority of the protected area and SPA IT6050008",
    link: "https://www.parcomontisimbruini.it/",
    linkTesto: "parcomontisimbruini.it",
    linkTestoEn: "parcomontisimbruini.it",
    secondoLink: "https://www.parcomontisimbruini.it/IT6050008.php",
    secondoLinkTesto: "Scheda ZPS IT6050008",
    secondoLinkTestoEn: "SPA IT6050008 Sheet",
    telefono: "0774 827221",
    telefonoHref: "tel:+390774827221",
  },
  {
    ente: "Carabinieri Forestali · Emergenze ambientali",
    enteEn: "Carabinieri Forestry Unit · Environmental Emergencies",
    ruolo: "Numero pubblico nazionale attivo 24 ore su 24 per incendi boschivi ed emergenze ambientali",
    ruoloEn: "24/7 Italian public emergency number for wildfires and environmental emergencies",
    telefono: "1515",
    telefonoHref: "tel:1515",
  },
  {
    ente: "Regione Lazio · Rete Natura 2000 e VINCA",
    enteEn: "Regione Lazio · Natura 2000 Network & Impact Assessment",
    ruolo: "Informazioni istituzionali su Rete Natura 2000 e Valutazione di Incidenza Ambientale",
    ruoloEn: "Official information on the European Natura 2000 network and environmental assessments",
    link: "https://www.regione.lazio.it/cittadini/tutela-ambientale-difesa-suolo/parchi-rete-natura-2000/rete-europea-natura-2000",
    linkTesto: "Portale Regione Lazio",
    linkTestoEn: "Regione Lazio Portal",
  },
  {
    ente: "Global Forest Watch · Monitoraggio satellitare",
    enteEn: "Global Forest Watch · Satellite Monitoring",
    ruolo: "Cruscotto pubblico dei dati satellitari sulla copertura forestale in Italia",
    ruoloEn: "Public dashboard of satellite data on forest cover across Italy",
    link: "https://www.globalforestwatch.org/dashboards/country/ITA/",
    linkTesto: "Dati satellitari Italia",
    linkTestoEn: "Italy Satellite Data",
  },
];

export function formattaLicenza(lic) {
  if (!lic) return "CC";
  return String(lic).trim().toUpperCase().replace(/-/g, " ");
}

export function filtraSpecie(specie, { zona = "tutte", gruppo = "Tutti" } = {}) {
  if (!Array.isArray(specie)) return [];
  return specie.filter((s) => {
    if (zona !== "tutte" && s.zona !== zona) return false;
    if (gruppo !== "Tutti" && s.gruppo !== gruppo) return false;
    return true;
  });
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formattaNumero(n, lang = "it") {
  return Number(n || 0).toLocaleString(lang === "en" ? "en-US" : "it-IT");
}

function formattaData(iso, lang = "it") {
  if (!iso) return "";
  const [a, m, g] = String(iso).split("-");
  if (!a || !m || !g) return iso;
  return lang === "en" ? `${a}-${m}-${g}` : `${g}/${m}/${a}`;
}

export function renderAreaProtetta(contenitore, lang = "it") {
  const l = normalizzaLingua(lang);
  const en = l === "en";

  const contattiHtml = CONTATTI_TUTELA.map((c) => {
    const azioni = [];
    if (c.link) {
      azioni.push(`<a href="${escapeHtml(c.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(en ? (c.linkTestoEn || c.linkTesto) : c.linkTesto)}</a>`);
    }
    if (c.secondoLink) {
      azioni.push(`<a href="${escapeHtml(c.secondoLink)}" target="_blank" rel="noopener noreferrer">${escapeHtml(en ? (c.secondoLinkTestoEn || c.secondoLinkTesto) : c.secondoLinkTesto)}</a>`);
    }
    if (c.telefono) {
      azioni.push(`<a class="tutela-tel" href="${escapeHtml(c.telefonoHref)}">${en ? "Phone" : "Tel."} ${escapeHtml(c.telefono)}</a>`);
    }
    return `<li>
      <strong>${escapeHtml(en ? (c.enteEn || c.ente) : c.ente)}</strong>
      <p>${escapeHtml(en ? (c.ruoloEn || c.ruolo) : c.ruolo)}</p>
      <div class="tutela-azioni">${azioni.join(" · ")}</div>
    </li>`;
  }).join("");

  if (en) {
    contenitore.innerHTML = `
      <article class="area-card">
        <p class="area-badge">Natura 2000 Network · SPA IT6050008</p>
        <h3>Monti Simbruini Regional Natural Park</h3>
        <p>Subiaco and Monte Livata lie within the <strong>Monti Simbruini Regional Natural Park</strong> and the European Special Protection Area <strong>SPA IT6050008</strong> (<em>Monti Simbruini – Monti Ernici</em>, <strong>52,099 hectares</strong>), one of the largest mountain and forest ecosystems in the central Apennines.</p>
      </article>

      <article class="area-card area-faggete">
        <p class="area-badge">EU Priority Habitat · Code 9210*</p>
        <h3>Apennine Beech Forests with <em>Taxus</em> and <em>Ilex</em></h3>
        <p>Between 1,000 and 1,800 meters of elevation, the Simbruini beech forests preserve the European priority habitat <strong>9210*</strong>, defined by beech (<em>Fagus sylvatica</em>) growing alongside yew (<em>Taxus baccata</em>) and holly (<em>Ilex aquifolium</em>) in the understory.</p>
        <ul class="area-pilastri">
          <li><strong>Water &amp; Aniene springs:</strong> the forest canopy and soil absorb rain and snowmelt, steadily recharging karst aquifers and the springs of the Aniene river basin.</li>
          <li><strong>Slope stability:</strong> root networks protect steep mountain slopes from erosion and regulate surface runoff.</li>
          <li><strong>Biodiversity &amp; microclimate:</strong> mature woodlands shelter raptors, amphibians, mammals, wild orchids and fungi while moderating summer heat.</li>
        </ul>
      </article>

      <section class="tutela-box" aria-label="Conservation and official contacts">
        <h3>Conservation &amp; official contacts</h3>
        <p class="tutela-intro">Institutional references for information on protected areas, Natura 2000 habitats and environmental emergency reporting.</p>
        <ul class="tutela-elenco">${contattiHtml}</ul>
      </section>
    `;
    return;
  }

  contenitore.innerHTML = `
    <article class="area-card">
      <p class="area-badge">Rete Natura 2000 · ZPS IT6050008</p>
      <h3>Parco Naturale Regionale dei Monti Simbruini</h3>
      <p>Il territorio di Subiaco e Monte Livata rientra nel <strong>Parco Naturale Regionale dei Monti Simbruini</strong> e nella Zona di Protezione Speciale europea <strong>ZPS IT6050008</strong> (<em>Monti Simbruini – Monti Ernici</em>, <strong>52.099 ettari</strong>), uno dei più estesi complessi montani e forestali dell'Appennino centrale.</p>
    </article>

    <article class="area-card area-faggete">
      <p class="area-badge">Habitat prioritario UE · Codice 9210*</p>
      <h3>Faggete degli Appennini con <em>Taxus</em> e <em>Ilex</em></h3>
      <p>Tra i 1.000 e i 1.800 metri di quota, le faggete dei Simbruini ospitano l'habitat prioritario europeo <strong>9210*</strong>, caratterizzato dalla presenza di faggio (<em>Fagus sylvatica</em>) associato a tasso (<em>Taxus baccata</em>) e agrifoglio (<em>Ilex aquifolium</em>) nel sottobosco.</p>
      <ul class="area-pilastri">
        <li><strong>Acqua e sorgenti dell'Aniene:</strong> la chioma e il suolo forestale trattengono pioggia e neve, alimentando gradualmente le falde carsiche e le sorgenti del bacino dell'Aniene.</li>
        <li><strong>Stabilità dei versanti:</strong> gli apparati radicali proteggono i pendii montani dall'erosione e regolano il deflusso delle acque superficiali.</li>
        <li><strong>Biodiversità e microclima:</strong> i boschi maturi offrono rifugio a rapaci, anfibi, mammiferi, orchidee spontanee e funghi, mitigando le temperature estive.</li>
      </ul>
    </article>

    <section class="tutela-box" aria-label="Tutela e contatti ufficiali">
      <h3>Tutela e contatti ufficiali</h3>
      <p class="tutela-intro">Riferimenti istituzionali per informazioni sulle aree protette, sugli habitat della Rete Natura 2000 e per segnalazioni di emergenze ambientali.</p>
      <ul class="tutela-elenco">${contattiHtml}</ul>
    </section>
  `;
}

export function inizializzaNatura({ pannello, bottone, chiudiBottone, suApertura, linguaIniziale = "it" }) {
  if (!pannello || !bottone) return { apri() {}, chiudi() {}, aperto: () => false, aggiornaLingua() {} };

  let dati = null;
  let caricamento = null;
  let tabAttivo = "biodiversita";
  let zonaAttiva = "tutte";
  let gruppoAttivo = "Tutti";
  let lingua = normalizzaLingua(linguaIniziale);

  const tabs = [...pannello.querySelectorAll("[data-natura-tab]")];
  const vistaBio = pannello.querySelector("#natura-biodiversita");
  const vistaArea = pannello.querySelector("#natura-area-protetta");
  const riepilogoEl = pannello.querySelector("#natura-riepilogo");
  const grigliaEl = pannello.querySelector("#natura-griglia");
  const piedeEl = pannello.querySelector("#natura-piede");
  const filtriZona = [...pannello.querySelectorAll("[data-natura-zona]")];
  const filtriGruppo = [...pannello.querySelectorAll("[data-natura-gruppo]")];

  renderAreaProtetta(vistaArea, lingua);

  function aggiornaTab(nome) {
    tabAttivo = nome;
    for (const tBtn of tabs) {
      const attivo = tBtn.dataset.naturaTab === nome;
      tBtn.setAttribute("aria-selected", attivo ? "true" : "false");
    }
    vistaBio.hidden = nome !== "biodiversita";
    vistaArea.hidden = nome !== "area-protetta";
  }

  function renderSpecie() {
    if (!dati) return;
    const zInfo = zonaAttiva === "tutte" ? null : dati.zone?.[zonaAttiva];
    const obsCount = zInfo ? zInfo.osservazioniTotali : dati.osservazioniTotali;
    const spCount = zInfo ? zInfo.specieTotali : dati.specieTotali;
    const etichettaZona = zInfo
      ? `${lingua === "en" ? (zonaAttiva === "livata" ? t("naturaZonaLivata", "en") : t("naturaZonaSubiaco", "en")) : zInfo.etichetta} (${zInfo.quota})`
      : t("naturaZonaTutteLabel", lingua);

    riepilogoEl.innerHTML = `
      <span class="natura-stat"><strong>${formattaNumero(obsCount, lingua)}</strong> ${escapeHtml(t("naturaOssVerificate", lingua))}</span>
      <span class="natura-sep" aria-hidden="true">·</span>
      <span class="natura-stat"><strong>${formattaNumero(spCount, lingua)}</strong> ${escapeHtml(t("naturaSpecieRilevate", lingua))}</span>
      <span class="natura-zona-label">${escapeHtml(etichettaZona)}</span>
    `;

    const lista = filtraSpecie(dati.specie, { zona: zonaAttiva, gruppo: gruppoAttivo });
    if (!lista.length) {
      grigliaEl.innerHTML = `<p class="natura-vuoto">${escapeHtml(t("naturaVuoto", lingua))}</p>`;
      return;
    }

    grigliaEl.innerHTML = lista.map((s) => {
      const zonaBadge = s.zona === "livata" ? "Monte Livata" : "Subiaco · Aniene";
      const gruppoClasse = s.gruppo.toLowerCase();
      const gruppoTesto = traduciGruppoNatura(s.gruppo, lingua);
      return `<article class="specie-card">
        <a class="specie-foto-link" href="${escapeHtml(s.link)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(t("naturaApriScheda", lingua))} ${escapeHtml(s.nomeComune)} ${escapeHtml(t("naturaSuInat", lingua))}">
          <img src="${escapeHtml(s.fotoUrl)}" alt="${escapeHtml(s.nomeComune)} (${escapeHtml(s.nomeScientifico)})" width="400" height="300" loading="lazy" decoding="async">
          <span class="specie-badge specie-${gruppoClasse}">${escapeHtml(gruppoTesto)}</span>
        </a>
        <div class="specie-corpo">
          <h4><a href="${escapeHtml(s.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.nomeComune)}</a></h4>
          <p class="specie-sci">${escapeHtml(s.nomeScientifico)}</p>
          <p class="specie-meta">${escapeHtml(zonaBadge)} · <strong>${formattaNumero(s.osservazioni, lingua)}</strong> ${escapeHtml(t("naturaOssAbb", lingua))}</p>
          <p class="specie-attr" title="${escapeHtml(s.attribuzione)}">${escapeHtml(s.attribuzione)}${/\bCC\b/i.test(s.attribuzione) ? "" : ` · <span class="specie-lic">${escapeHtml(formattaLicenza(s.licenza))}</span>`}</p>
        </div>
      </article>`;
    }).join("");

    piedeEl.innerHTML = `${escapeHtml(t("naturaPiedePre", lingua))}<a href="${escapeHtml(dati.fonteUrl)}" target="_blank" rel="noopener noreferrer">iNaturalist</a>${escapeHtml(t("naturaPiedeMid", lingua))}${escapeHtml(formattaData(dati.aggiornatoIl, lingua))}${escapeHtml(t("naturaPiedePost", lingua))}`;
  }

  async function caricaDati() {
    if (dati) return dati;
    if (!caricamento) {
      grigliaEl.innerHTML = `<p class="natura-stato">${escapeHtml(t("naturaCaricamento", lingua))}</p>`;
      caricamento = fetch("dati/biodiversita.json")
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((json) => {
          dati = json;
          renderSpecie();
          return dati;
        })
        .catch(() => {
          caricamento = null;
          grigliaEl.innerHTML = `<p class="natura-vuoto">${escapeHtml(t("naturaErrore", lingua))}</p>`;
        });
    }
    return caricamento;
  }

  function apri(tab = tabAttivo) {
    if (typeof suApertura === "function") suApertura();
    pannello.hidden = false;
    bottone.setAttribute("aria-expanded", "true");
    aggiornaTab(tab);
    caricaDati();
  }

  function chiudi() {
    pannello.hidden = true;
    bottone.setAttribute("aria-expanded", "false");
  }

  function aggiornaLingua(nuova) {
    lingua = normalizzaLingua(nuova);
    renderAreaProtetta(vistaArea, lingua);
    if (dati) renderSpecie();
  }

  bottone.addEventListener("click", () => {
    if (pannello.hidden) apri();
    else chiudi();
  });

  if (chiudiBottone) {
    chiudiBottone.addEventListener("click", chiudi);
  }

  for (const tBtn of tabs) {
    tBtn.addEventListener("click", () => aggiornaTab(tBtn.dataset.naturaTab));
  }

  for (const b of filtriZona) {
    b.addEventListener("click", () => {
      zonaAttiva = b.dataset.naturaZona;
      for (const x of filtriZona) x.setAttribute("aria-pressed", x === b ? "true" : "false");
      renderSpecie();
    });
  }

  for (const b of filtriGruppo) {
    b.addEventListener("click", () => {
      gruppoAttivo = b.dataset.naturaGruppo;
      for (const x of filtriGruppo) x.setAttribute("aria-pressed", x === b ? "true" : "false");
      renderSpecie();
    });
  }

  return { apri, chiudi, aperto: () => !pannello.hidden, aggiornaLingua };
}
