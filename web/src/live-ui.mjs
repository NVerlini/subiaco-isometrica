/**
 * Interfaccia del livello «Dal vivo» (attivo all'avvio, pannello chiuso):
 * - Bus Cotral in scala reale (12 m) ancorati alle coordinate della strada dipinta (interpolazione geografica).
 * - ISS (109 m) e satelliti CelesTrak (~16 m) ancorati al mondo della mappa (si muovono con pan e zoom).
 * - Nessuna pillola galleggiante sui bordi dello schermo: bus in avvicinamento e dettagli sono nel pannello «Dal vivo».
 * Copyright (c) 2026 NVerlini
 */

import { pixelLuogo, regioneVista } from "./vista.mjs";
import { normalizzaLingua, t } from "./lingua.mjs";

function nomeBusLingua(nome, lingua) {
  if (lingua !== "en" || !nome) return nome;
  if (nome === "Corsa Cotral") return t("liveCorsaCotral", lingua);
  return String(nome).replace(/^Linea /, t("liveLinea", lingua));
}
function visibilitaLingua(v, lingua) {
  if (lingua !== "en" || !v) return v;
  if (v === "al sole") return t("liveAlSole", lingua);
  if (v === "in ombra") return t("liveInOmbra", lingua);
  return v;
}
import { quotaDa } from "./contenuti.mjs";
import { cardinaleLingua } from "./gps.mjs";
import {
  URL_BUS_PROXY, URL_COTRAL_LIVE, URL_ISS_LIVE, HEADER_BUSONE_BROWSER, URL_AEREI_LIVE,
  LUNGHEZZA_BUS_M, APERTURA_ISS_M, APERTURA_SAT_M,
  osservatorePer, distanzaKm, classificaBusCotral, analizzaIss, preparaSatelliti, calcolaSatelliti,
  calcolaRottaBus, preparaReteStradale, scalaBusZoom, agganciaStrada, calcolaPercorsoStradale,
  interpolaLungoStrada, interpolaAngolo, scalaMetriInPixel, coordVoltaCeleste, numeroIt, risolviBersaglioLive,
  analizzaAerei, testoDistanzaAereo,
} from "./live.mjs";
import {
  svgBusIsometrico, svgIss, svgSatellite, svgAereo,
} from "./live-illustrazioni.mjs";

const INTERVALLO_BUS_MS = 18000;
const INTERVALLO_ISS_MS = 12000;
const INTERVALLO_SAT_MS = 2000;
const INTERVALLO_INTERP_MS = 100;
const INTERVALLO_AEREI_MS = 15000;
const TIMEOUT_AEREI_MS = 20000;
const DIMENSIONE_AEREO_PX = 30;

export function creaControlloLive({ sv, vista, schermo, centraSu, aggiornaLayoutPannelli, suApertura }) {
  const btn = document.querySelector("#apri-live");
  const pannello = document.querySelector("#pannello-live");
  const strato = document.querySelector("#strato-live");
  if (!btn || !pannello || !strato) {
    return { disegna: () => {}, aggiornaRegione: () => {}, aggiornaLingua: () => {}, attivo: () => false, chiudiPannello: () => {} };
  }
  let lingua = normalizzaLingua(sv.lingua);

  const btnChiudi = pannello.querySelector("#chiudi-live");
  const chipBus = pannello.querySelector('[data-live-filtro="bus"]');
  const chipCielo = pannello.querySelector('[data-live-filtro="cielo"]');
  const boxBus = pannello.querySelector("#live-bus");
  const boxIss = pannello.querySelector("#live-iss");
  const boxSat = pannello.querySelector("#live-sat");
  const boxAerei = pannello.querySelector("#live-aerei");

  const stratoBus = document.createElement("div");
  stratoBus.className = "live-sottostrato live-sottostrato-bus";
  const stratoCielo = document.createElement("div");
  stratoCielo.className = "live-sottostrato live-sottostrato-cielo";
  const stratoAerei = document.createElement("div");
  stratoAerei.className = "live-sottostrato live-sottostrato-aerei";
  const stratoScheda = document.createElement("div");
  stratoScheda.className = "live-sottostrato live-sottostrato-scheda";
  const avviso = document.createElement("div");
  avviso.className = "live-avviso pannello";
  avviso.setAttribute("role", "status");
  avviso.setAttribute("aria-live", "polite");
  avviso.hidden = true;
  strato.replaceChildren(stratoBus, stratoAerei, stratoCielo, stratoScheda);
  document.querySelectorAll(".live-avviso").forEach((el) => el.remove());
  document.body.appendChild(avviso);
  let timerAvviso = null;
  let timerEvidenza = null;
  const DURATA_EVIDENZA_MS = 7000;

  const nodiBus = new Map();
  const nodiCielo = new Map();
  const nodiAerei = new Map();
  const posizioniBusPrec = new Map();
  const interpBus = new Map();

  const st = {
    attivo: true,
    pannelloAperto: false,
    mostraBus: true,
    mostraCielo: true,
    lookupCotral: null,
    reteStradale: null,
    satelliti: null,
    bus: null,
    erroreBus: false,
    iss: null,
    erroreIss: false,
    cielo: null,
    erroreSat: false,
    aereiDati: null,
    aerei: null,
    erroreAerei: false,
    mostraAerei: true,
    selezionato: null,
    evidenza: null,
    timerBus: null,
    timerIss: null,
    timerSat: null,
    timerAerei: null,
    timerInterp: null,
  };

  function aggiornaBadgeBottone() {
    const nBus = st.mostraBus ? (st.bus?.tutti?.length ?? 0) : 0;
    const nSat = st.mostraCielo ? (st.cielo?.totaleOrizzonte ?? 0) : 0;
    const nAerei = st.mostraAerei ? (st.aerei?.tutti?.length ?? 0) : 0;
    const tot = nBus + nSat + nAerei;
    let badge = btn.querySelector(".live-conteggio");
    if (tot > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "live-conteggio";
        btn.appendChild(badge);
      }
      badge.textContent = String(tot);
    } else if (badge) {
      badge.remove();
    }
  }

  function apriPannello(aperto) {
    const eraAperto = st.pannelloAperto;
    st.pannelloAperto = Boolean(aperto);
    if (st.pannelloAperto && !eraAperto && typeof suApertura === "function") suApertura();
    pannello.hidden = !st.pannelloAperto;
    btn.setAttribute("aria-expanded", String(st.pannelloAperto));
    if (st.pannelloAperto) disegnaPannello();
    aggiornaLayoutPannelli?.();
  }

  function proiettaPunto(lat, lon, quotaFallback) {
    if (!sv.world) return null;
    // Stessa quota dei luoghi/pin (client.mjs: quotaDa ?? 420) per un ancoraggio identico al rilievo dipinto
    const quota = (sv.quote && quotaDa(sv.quote, lat, lon)) ?? quotaFallback;
    const p = pixelLuogo(regioneVista(sv.world), { lat, lon, quotaOrtometrica: quota });
    const [sx, sy] = schermo(p.x, p.y);
    return { artX: p.x, artY: p.y, x: sx, y: sy };
  }

  function calcolaPxPerMetro(obs, headingDeg = 315) {
    if (!sv.world) return 0.5;
    const p0 = proiettaPunto(obs.lat, obs.lon, obs.quotaM);
    if (!p0) return 0.5;
    // Passo di 50 m lungo l'asse orizzontale della camera (right = heading + 90°)
    const radRight = ((headingDeg + 90) * Math.PI) / 180;
    const dLat = (50 * Math.cos(radRight)) / 111320;
    const dLon = (50 * Math.sin(radRight)) / (111320 * Math.cos((obs.lat * Math.PI) / 180));
    const pR = proiettaPunto(obs.lat + dLat, obs.lon + dLon, obs.quotaM);
    if (!pR) return 0.5;
    const mR = distanzaKm(obs.lat, obs.lon, obs.lat + dLat, obs.lon + dLon) * 1000;
    return mR > 1 ? Math.hypot(pR.x - p0.x, pR.y - p0.y) / mR : 0.5;
  }

  function gestisciTimerInterp() {
    const haBusInMappa = st.mostraBus && (st.bus?.inMappa?.length ?? 0) > 0;
    if (haBusInMappa && !st.timerInterp) {
      st.timerInterp = setInterval(() => disegnaMappa(), INTERVALLO_INTERP_MS);
    } else if (!haBusInMappa && st.timerInterp) {
      clearInterval(st.timerInterp);
      st.timerInterp = null;
    }
  }

  async function caricaStatici() {
    const [resCotral, resStrade, resSat] = await Promise.allSettled([
      fetch("dati/cotral-subiaco.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch("dati/strade-bus.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch("dati/satelliti.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
    ]);
    if (resCotral.status === "fulfilled") st.lookupCotral = resCotral.value;
    if (resStrade.status === "fulfilled" && Array.isArray(resStrade.value?.tracciati) && resStrade.value.tracciati.length > 0) {
      st.reteStradale = preparaReteStradale(resStrade.value.tracciati, { principali: resStrade.value.principali });
    } else if (st.lookupCotral?.tracciati?.length) {
      st.reteStradale = preparaReteStradale(st.lookupCotral.tracciati);
    }
    if (resSat.status === "fulfilled") {
      st.satelliti = preparaSatelliti(resSat.value);
      st.erroreSat = st.satelliti.length === 0;
    } else {
      st.erroreSat = true;
    }
  }

  async function aggiornaBus() {
    if (!st.attivo || !st.mostraBus) return;
    try {
      let feed = null;
      try {
        const rp = await fetch(URL_BUS_PROXY, { cache: "no-store" });
        if (rp.ok) feed = await rp.json();
      } catch { /* riserva diretta */ }
      if (!feed) {
        const r = await fetch(URL_COTRAL_LIVE, { headers: HEADER_BUSONE_BROWSER, cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        feed = await r.json();
      }
      const cls = classificaBusCotral(feed, st.lookupCotral, sv.regione);
      const rete = st.reteStradale;
      const oraMs = Date.now();
      const visti = new Set();

      for (const b of cls.tutti) {
        const prec = posizioniBusPrec.get(b.id) ?? null;
        const rottaBase = calcolaRottaBus(b, prec);
        let snap = null;
        if (b.inMappa && rete) {
          snap = agganciaStrada(b.lat, b.lon, rete, rottaBase, 45);
          b.latStrada = snap.lat;
          b.lonStrada = snap.lon;
          b.rottaCalcolata = snap.rotta ?? rottaBase;
          b.agganciatoStrada = snap.agganciato;
        } else {
          b.latStrada = b.lat;
          b.lonStrada = b.lon;
          b.rottaCalcolata = rottaBase;
          b.agganciatoStrada = false;
        }
        posizioniBusPrec.set(b.id, { lat: b.lat, lon: b.lon, rottaCalcolata: b.rottaCalcolata });

        if (b.inMappa) {
          visti.add(b.id);
          const vecchia = interpBus.get(b.id);
          let daSnap = null;
          if (vecchia) {
            const cur = interpolaLungoStrada(vecchia, oraMs);
            if (cur && rete) {
              daSnap = agganciaStrada(cur.lat, cur.lon, rete, cur.rotta ?? vecchia.rottaMostrata, 45);
            } else if (cur) {
              daSnap = { lat: cur.lat, lon: cur.lon, agganciato: false };
            }
          }
          const aSnap = snap ?? { lat: b.latStrada, lon: b.lonStrada, agganciato: false };
          const percorso = daSnap
            ? calcolaPercorsoStradale(daSnap, aSnap, rete)
            : { percorso: [[aSnap.lat, aSnap.lon]], cumDist: [0], lunghezzaM: 0 };

          interpBus.set(b.id, {
            ...percorso,
            t0: oraMs,
            durataMs: INTERVALLO_BUS_MS,
            rottaFallback: b.rottaCalcolata,
            rottaMostrata: vecchia?.rottaMostrata ?? b.rottaCalcolata,
          });
        }
      }
      for (const id of [...interpBus.keys()]) {
        if (!visti.has(id)) interpBus.delete(id);
      }

      st.bus = cls;
      st.erroreBus = false;
    } catch {
      st.erroreBus = true;
    }
    aggiornaBadgeBottone();
    gestisciTimerInterp();
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa();
  }

  async function aggiornaIss() {
    if (!st.attivo || !st.mostraCielo) return;
    try {
      const r = await fetch(URL_ISS_LIVE, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const dato = await r.json();
      st.iss = analizzaIss(dato, sv.regione);
      st.erroreIss = !st.iss;
    } catch {
      st.erroreIss = true;
    }
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa();
  }

  function ricalcolaAerei() {
    if (st.aereiDati) st.aerei = analizzaAerei(st.aereiDati, sv.regione);
  }

  async function aggiornaAerei() {
    if (!st.attivo || !st.mostraAerei) return;
    try {
      const r = await fetch(URL_AEREI_LIVE, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_AEREI_MS) });
      if (!r.ok) throw new Error(String(r.status));
      const dato = await r.json();
      const ris = analizzaAerei(dato, sv.regione);
      if (!ris) throw new Error("formato");
      st.aereiDati = dato;
      st.aerei = ris;
      st.erroreAerei = false;
    } catch {
      // Sorgente esterna non raggiungibile: degradazione silenziosa (nessun errore in console).
      st.erroreAerei = true;
    }
    aggiornaBadgeBottone();
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa();
  }

  function aggiornaSatelliti() {
    if (!st.attivo || !st.mostraCielo || !st.satelliti?.length) return;
    st.cielo = calcolaSatelliti(st.satelliti, new Date(), sv.regione, { minElevazione: 10, minElevazioneCielo: 25, limite: 5 });
    aggiornaBadgeBottone();
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa();
  }

  function mostraAvviso(testo) {
    avviso.textContent = testo;
    avviso.hidden = false;
    clearTimeout(timerAvviso);
    timerAvviso = setTimeout(() => { avviso.hidden = true; }, 6500);
  }

  function evidenziato(tipo, id) {
    return Boolean(st.evidenza && st.evidenza.tipo === tipo && st.evidenza.id === id && Date.now() < st.evidenza.fino);
  }

  /** Click su una voce del pannello: chiude il pannello, centra ed evidenzia l'elemento sulla mappa. */
  function focalizza(sel) {
    const obs = osservatorePer(sv.regione);
    const r = risolviBersaglioLive(sel, st, sv.regione);
    apriPannello(false);
    avviso.hidden = true;
    if (r.esito === "mappa" || r.esito === "cielo") {
      st.selezionato = sel;
      st.evidenza = { ...sel, fino: Date.now() + DURATA_EVIDENZA_MS };
      const pr = proiettaPunto(r.lat, r.lon, obs.quotaM + (r.quotaExtra ?? 0));
      if (pr) centraSu(pr.artX, pr.artY, Math.max(sv.zoom, r.zoomMin ?? 6.5));
      clearTimeout(timerEvidenza);
      timerEvidenza = setTimeout(() => { st.evidenza = null; disegnaMappa(); }, DURATA_EVIDENZA_MS + 50);
    } else if (r.esito === "fuori") {
      st.selezionato = null;
      if (r.nome && r.distanzaKm != null) {
        const km = Math.round(r.distanzaKm).toLocaleString(lingua === "en" ? "en-US" : "it-IT");
        const testa = sel.id === "iss" ? t("liveFuoriIss", lingua)
          : sel.tipo === "aereo" ? t("liveFuoriAereoPre", lingua) + r.nome + t("liveFuoriAereoMid", lingua)
          : (lingua === "en" ? "Bus " : "Il bus ") + r.nome + t("liveFuoriBusMid", lingua);
        mostraAvviso(testa + km + t("liveFuoriKm", lingua) + cardinaleLingua(r.cardinale, lingua) + ".");
      } else if (sel.tipo === "aereo") {
        mostraAvviso(t("liveAereoSparito", lingua));
      } else {
        mostraAvviso(t("liveSatSceso", lingua));
      }
    }
    disegnaMappa();
  }

  function aggiungiMira(bt) {
    bt.setAttribute("title", t("liveMostraMappa", lingua));
    const m = document.createElement("span");
    m.className = "live-mira";
    m.setAttribute("aria-hidden", "true");
    m.textContent = "⌖";
    bt.appendChild(m);
  }

  function disegnaPannello() {
    if (!st.pannelloAperto) return;
    const obs = osservatorePer(sv.regione);

    if (boxBus) {
      boxBus.hidden = !st.mostraBus;
      if (st.mostraBus) {
        boxBus.replaceChildren();
        const h = document.createElement("h3");
        h.textContent = t("liveBusTitolo", lingua);
        boxBus.appendChild(h);

        if (st.erroreBus && !st.bus) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveBusErrore", lingua);
          boxBus.appendChild(p);
        } else if (!st.bus) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveBusCaricamento", lingua);
          boxBus.appendChild(p);
        } else if (st.bus.tutti.length === 0) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveBusNessuno", lingua);
          boxBus.appendChild(p);
        } else {
          const ul = document.createElement("ul");
          ul.className = "live-lista";
          for (const b of st.bus.tutti.slice(0, 8)) {
            const li = document.createElement("li");
            const bt = document.createElement("button");
            bt.type = "button";
            bt.className = "live-voce" + (b.inMappa ? " in-mappa" : "");
            const nome = document.createElement("strong");
            nome.textContent = nomeBusLingua(b.nomeLinea, lingua);
            const meta = document.createElement("span");
            const parti = [];
            if (b.inMappa) parti.push(t("liveBusInMappa", lingua));
            else parti.push((lingua === "en" ? String(Math.round(b.distanzaKm * 10) / 10) : numeroIt(b.distanzaKm, 1)) + " km " + cardinaleLingua(b.cardinale, lingua));
            if (b.velocitaKmh) parti.push(b.velocitaKmh + " km/h");
            if (b.ora) parti.push(b.ora);
            meta.textContent = parti.join(" · ");
            bt.append(nome, meta);
            bt.setAttribute("aria-label", "Bus " + nomeBusLingua(b.nomeLinea, lingua) + " · " + meta.textContent + " — " + t("liveMostraMappa", lingua));
            aggiungiMira(bt);
            bt.addEventListener("click", () => focalizza({ tipo: "bus", id: b.id }));
            li.appendChild(bt);
            ul.appendChild(li);
          }
          boxBus.appendChild(ul);
        }
      }
    }

    if (boxIss) {
      boxIss.hidden = !st.mostraCielo;
      if (st.mostraCielo) {
        boxIss.replaceChildren();
        const h = document.createElement("h3");
        h.textContent = t("liveIssTitolo", lingua);
        boxIss.appendChild(h);

        if (st.erroreIss && !st.iss) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveIssErrore", lingua);
          boxIss.appendChild(p);
        } else if (!st.iss) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveIssCaricamento", lingua);
          boxIss.appendChild(p);
        } else {
          const iss = st.iss;
          if (iss.sopraItalia || iss.inImpronta) {
            const badge = document.createElement("p");
            badge.className = "live-badge-passaggio";
            badge.textContent = iss.sopraItalia
              ? "In passaggio sull'Italia centrale"
              : "Visibile sopra l'orizzonte di " + obs.nome;
            boxIss.appendChild(badge);
          }
          const riga = document.createElement("p");
          riga.className = "live-dati";
          const parti = [];
          if (iss.altKm != null) parti.push(t("liveIssQuota", lingua) + " " + Math.round(iss.altKm) + " km");
          if (iss.velKmh != null) parti.push(Math.round(iss.velKmh).toLocaleString(lingua === "en" ? "en-US" : "it-IT") + " km/h");
          if (iss.visibilita) parti.push(visibilitaLingua(iss.visibilita, lingua));
          riga.textContent = parti.join(" · ");
          const dist = document.createElement("p");
          dist.className = "live-sotto";
          dist.textContent = t("liveIssDistanzaPre", lingua) + Math.round(iss.distanzaKm).toLocaleString(lingua === "en" ? "en-US" : "it-IT") + " km " + cardinaleLingua(iss.cardinale, lingua) + t("liveIssDistanzaMid", lingua) + obs.nome;
          const btIss = document.createElement("button");
          btIss.type = "button";
          btIss.className = "live-voce live-voce-iss";
          const nIss = document.createElement("strong");
          nIss.textContent = t("liveMostraMappa", lingua);
          btIss.append(nIss);
          btIss.setAttribute("aria-label", "ISS — " + t("liveMostraMappa", lingua));
          aggiungiMira(btIss);
          btIss.addEventListener("click", () => focalizza({ tipo: "cielo", id: "iss" }));
          boxIss.append(riga, dist, btIss);
        }
      }
    }

    if (boxSat) {
      boxSat.hidden = !st.mostraCielo;
      if (st.mostraCielo) {
        boxSat.replaceChildren();
        const h = document.createElement("h3");
        h.textContent = t("liveSatTitolo", lingua) + obs.nome;
        boxSat.appendChild(h);

        if (st.erroreSat) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveSatErrore", lingua);
          boxSat.appendChild(p);
        } else if (!st.cielo) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveSatCaricamento", lingua);
          boxSat.appendChild(p);
        } else if (st.cielo.visibili.length === 0) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = t("liveSatNessuno", lingua);
          boxSat.appendChild(p);
        } else {
          const ul = document.createElement("ul");
          ul.className = "live-lista live-lista-sat";
          for (const s of st.cielo.visibili) {
            const li = document.createElement("li");
            li.className = "live-sat-voce" + (s.sopraTesta ? " sopra-testa" : "");
            const nome = document.createElement("strong");
            nome.textContent = s.nome;
            const meta = document.createElement("span");
            const alt = s.altKm != null ? " · " + Math.round(s.altKm) + " km" : "";
            meta.textContent = Math.round(s.elevazione) + "° " + cardinaleLingua(s.cardinale, lingua) + alt + (s.sopraTesta ? t("liveSopraTesta", lingua) : "");
            const btSat = document.createElement("button");
            btSat.type = "button";
            btSat.className = "live-sat-bottone";
            btSat.append(nome, meta);
            btSat.setAttribute("aria-label", s.nome + " · " + meta.textContent + " — " + t("liveMostraMappa", lingua));
            aggiungiMira(btSat);
            btSat.addEventListener("click", () => focalizza({ tipo: "cielo", id: "sat_" + s.id }));
            li.append(btSat);
            ul.appendChild(li);
          }
          boxSat.appendChild(ul);
        }
      }
    }
    disegnaSezioneAerei();
  }

  function dettagliAereo(a) {
    const parti = [];
    if (a.tipo) parti.push(a.tipo);
    if (a.quotaM != null) parti.push(a.quotaM.toLocaleString(lingua === "en" ? "en-US" : "it-IT") + " m");
    else parti.push(t("liveAereoQuotaIgnota", lingua));
    if (a.velocitaKmh != null) parti.push(a.velocitaKmh + " km/h");
    if (a.inMappa) parti.push(t("liveBusInMappa", lingua));
    parti.push(testoDistanzaAereo(a, lingua, cardinaleLingua));
    return parti;
  }

  function disegnaSezioneAerei() {
    if (!boxAerei) return;
    boxAerei.hidden = !st.mostraAerei;
    if (!st.mostraAerei) return;
    boxAerei.replaceChildren();
    const h = document.createElement("h3");
    h.textContent = t("liveAereiTitolo", lingua);
    boxAerei.appendChild(h);
    const nota = (testo) => {
      const p = document.createElement("p");
      p.className = "live-nota";
      p.textContent = testo;
      boxAerei.appendChild(p);
    };
    if (!st.aerei && st.erroreAerei) return nota(t("liveAereiErrore", lingua));
    if (!st.aerei) return nota(t("liveAereiCaricamento", lingua));
    if (st.aerei.tutti.length === 0) return nota(t("liveAereiNessuno", lingua));
    const ul = document.createElement("ul");
    ul.className = "live-lista live-lista-aerei";
    for (const a of st.aerei.tutti.slice(0, 10)) {
      const li = document.createElement("li");
      const bt = document.createElement("button");
      bt.type = "button";
      bt.className = "live-voce live-voce-aereo" + (a.inMappa ? " in-mappa" : "");
      bt.dataset.liveId = a.id;
      const nome = document.createElement("strong");
      nome.textContent = a.nome;
      const meta = document.createElement("span");
      meta.textContent = dettagliAereo(a).join(" · ");
      bt.append(nome, meta);
      bt.setAttribute("aria-label", t("liveAereoNome", lingua) + " " + a.nome + " · " + meta.textContent + " — " + t("liveMostraMappa", lingua));
      aggiungiMira(bt);
      bt.addEventListener("click", () => focalizza({ tipo: "aereo", id: a.id }));
      li.appendChild(bt);
      ul.appendChild(li);
    }
    boxAerei.appendChild(ul);
    if (st.erroreAerei) nota(t("liveAereiErrore", lingua));
  }

  function disegnaScheda(titolo, dettagli, x, y, w) {
    const tip = document.createElement("div");
    tip.className = "live-scheda pannello";
    const tx = Math.min(w - 135, Math.max(135, x));
    const ty = Math.max(96, y - 24);
    tip.style.left = tx.toFixed(1) + "px";
    tip.style.top = ty.toFixed(1) + "px";
    const h = document.createElement("strong");
    h.textContent = titolo;
    const p = document.createElement("p");
    p.textContent = dettagli;
    tip.append(h, p);
    stratoScheda.appendChild(tip);
  }

  function disegnaMappa() {
    stratoScheda.replaceChildren();
    if (!st.attivo || !sv.world) return;
    const w = vista.clientWidth;
    const h = vista.clientHeight;
    const reg = regioneVista(sv.world);
    const headingDeg = reg?.headingDeg ?? 0;
    const obs = osservatorePer(sv.regione);
    const pxPerMetro = calcolaPxPerMetro(obs, headingDeg);
    const busPx = scalaBusZoom(pxPerMetro);
    const issPx = scalaMetriInPixel(pxPerMetro, APERTURA_ISS_M, { fattore: 0.78, minPx: 14, maxPx: 136 });
    const satPx = scalaMetriInPixel(pxPerMetro, APERTURA_SAT_M, { fattore: 1.0, minPx: 7, maxPx: 54 });
    const busPxKey = busPx.toFixed(1);
    const issPxKey = String(Math.round(issPx));
    const satPxKey = String(Math.round(satPx));
    const oraMs = Date.now();

    // 1. Bus Cotral in scala reale (12 m), ancorati pixel-perfect alle coordinate della mappa (zero CSS transition!)
    const busVisti = new Set();
    if (st.mostraBus && st.bus) {
      for (const b of st.bus.inMappa) {
        const statoBus = interpBus.get(b.id);
        const interp = interpolaLungoStrada(statoBus, oraMs);
        const lat = interp ? interp.lat : (b.latStrada ?? b.lat);
        const lon = interp ? interp.lon : (b.lonStrada ?? b.lon);
        const pr = proiettaPunto(lat, lon, obs.quotaM);
        if (!pr || pr.x < -60 || pr.y < -60 || pr.x > w + 60 || pr.y > h + 60) continue;
        busVisti.add(b.id);

        const rottaTarget = interp?.rotta ?? b.rottaCalcolata ?? b.rotta ?? 90;
        let rottaVis = rottaTarget;
        if (statoBus) {
          rottaVis = interpolaAngolo(statoBus.rottaMostrata ?? rottaTarget, rottaTarget, 0.35);
          statoBus.rottaMostrata = rottaVis;
        }
        const angRelDeg = (((rottaVis - headingDeg) % 360) + 360) % 360;
        const angKey = String(Math.round(angRelDeg / 2) * 2);

        let el = nodiBus.get(b.id);
        if (!el) {
          el = document.createElement("button");
          el.type = "button";
          el.className = "live-bus";
          el.dataset.liveId = b.id;
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            st.selezionato = st.selezionato?.tipo === "bus" && st.selezionato.id === b.id ? null : { tipo: "bus", id: b.id };
            disegnaMappa();
          });
          stratoBus.appendChild(el);
          nodiBus.set(b.id, el);
        }
        if (el.dataset.ang !== angKey || el.dataset.px !== busPxKey) {
          el.dataset.ang = angKey;
          el.dataset.px = busPxKey;
          el.setAttribute("aria-label", `Bus Cotral ${nomeBusLingua(b.nomeLinea, lingua)}`);
          el.innerHTML = svgBusIsometrico((angRelDeg * Math.PI) / 180, busPx) + '<span class="live-etichetta-hover"></span>';
          el.querySelector(".live-etichetta-hover").textContent = nomeBusLingua(b.nomeLinea, lingua);
        }
        el.classList.toggle("aperto", st.selezionato?.tipo === "bus" && st.selezionato.id === b.id);
        el.classList.toggle("live-evidenza", evidenziato("bus", b.id));
        el.style.transform = `translate(${pr.x.toFixed(1)}px,${pr.y.toFixed(1)}px) translate(-50%,-50%)`;

        if (st.selezionato?.tipo === "bus" && st.selezionato.id === b.id) {
          const parti = [];
          if (b.velocitaKmh) parti.push(b.velocitaKmh + " km/h");
          if (b.fermata) parti.push(t("liveVerso", lingua) + b.fermata);
          if (b.ora) parti.push(t("liveAgg", lingua) + b.ora);
          disegnaScheda(nomeBusLingua(b.nomeLinea, lingua), parti.join(" · ") || t("liveInCorsa", lingua), pr.x, pr.y, w);
        }
      }
    }
    for (const [id, el] of nodiBus) {
      if (!busVisti.has(id)) { el.remove(); nodiBus.delete(id); }
    }

    // 1b. Aerei in volo sopra la mappa dipinta, ruotati lungo la rotta
    const aereiVisti = new Set();
    if (st.mostraAerei && st.aerei) {
      for (const a of st.aerei.inMappa) {
        const pr = proiettaPunto(a.lat, a.lon, obs.quotaM);
        if (!pr || pr.x < -60 || pr.y < -60 || pr.x > w + 60 || pr.y > h + 60) continue;
        aereiVisti.add(a.id);
        const angSchermo = ((((a.rotta ?? 0) - headingDeg) % 360) + 360) % 360;
        let el = nodiAerei.get(a.id);
        if (!el) {
          el = document.createElement("button");
          el.type = "button";
          el.className = "live-aereo";
          el.dataset.liveId = a.id;
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const gia = st.selezionato?.tipo === "aereo" && st.selezionato.id === a.id;
            st.selezionato = gia ? null : { tipo: "aereo", id: a.id };
            if (!gia) st.evidenza = { tipo: "aereo", id: a.id, fino: Date.now() + DURATA_EVIDENZA_MS };
            disegnaMappa();
          });
          stratoAerei.appendChild(el);
          nodiAerei.set(a.id, el);
        }
        const rotKey = String(Math.round(angSchermo / 3) * 3);
        if (el.dataset.rot !== rotKey) {
          el.dataset.rot = rotKey;
          el.innerHTML = svgAereo(angSchermo, DIMENSIONE_AEREO_PX) + '<span class="live-etichetta-hover"></span>';
          el.querySelector(".live-etichetta-hover").textContent = a.nome;
        }
        el.setAttribute("aria-label", t("liveAereoNome", lingua) + " " + a.nome);
        el.style.transform = "translate(" + pr.x.toFixed(1) + "px," + pr.y.toFixed(1) + "px) translate(-50%,-50%)";
        el.classList.toggle("aperto", st.selezionato?.tipo === "aereo" && st.selezionato.id === a.id);
        el.classList.toggle("live-evidenza", evidenziato("aereo", a.id));
        if (st.selezionato?.tipo === "aereo" && st.selezionato.id === a.id) {
          disegnaScheda(t("liveAereoNome", lingua) + " " + a.nome, dettagliAereo(a).join(" · "), pr.x, pr.y, w);
        }
      }
    }
    for (const [id, el] of nodiAerei) {
      if (!aereiVisti.has(id)) { el.remove(); nodiAerei.delete(id); }
    }

    // 2. ISS (109 m) e satelliti (~16 m) ancorati in coordinate mondo della mappa (si muovono con pan e zoom!)
    const cieloVisti = new Set();
    const oggettiCielo = [];
    if (st.mostraCielo) {
      if (st.iss && (st.iss.inMappa || st.iss.inCielo)) {
        oggettiCielo.push({
          chiave: "iss",
          tipo: "iss",
          nome: "ISS",
          azimut: st.iss.azimut,
          elevazione: Math.max(15, st.iss.elevazione ?? 45),
          rottaCielo: 52,
          altKm: st.iss.altKm,
          velKmh: st.iss.velKmh,
          cardinale: st.iss.cardinale,
          visibilita: st.iss.visibilita,
          inMappa: st.iss.inMappa,
          lat: st.iss.lat,
          lon: st.iss.lon,
        });
      }
      if (st.cielo?.inCielo?.length) {
        for (const s of st.cielo.inCielo) {
          if (s.id === 25544 && st.iss?.inCielo) continue;
          oggettiCielo.push({
            chiave: "sat_" + s.id,
            tipo: "sat",
            nome: s.nome,
            azimut: s.azimut,
            elevazione: s.elevazione,
            rottaCielo: s.rottaCielo ?? 45,
            altKm: s.altKm,
            cardinale: s.cardinale,
            inMappa: s.inMappa,
            lat: s.lat,
            lon: s.lon,
          });
        }
      }

      // Un satellite scelto dal pannello resta disegnato anche se non è tra i 3 più alti
      const selCielo = st.selezionato?.tipo === "cielo" ? st.selezionato.id : null;
      if (selCielo && selCielo !== "iss" && !oggettiCielo.some((o) => o.chiave === selCielo)) {
        const s = st.cielo?.visibili?.find((x) => "sat_" + x.id === selCielo);
        if (s) oggettiCielo.unshift({ chiave: selCielo, tipo: "sat", nome: s.nome, azimut: s.azimut, elevazione: s.elevazione, rottaCielo: s.rottaCielo ?? 45, altKm: s.altKm, cardinale: s.cardinale, inMappa: s.inMappa, lat: s.lat, lon: s.lon });
      }
      if (selCielo) {
        const i = oggettiCielo.findIndex((o) => o.chiave === selCielo);
        if (i > 0) oggettiCielo.unshift(...oggettiCielo.splice(i, 1));
      }
      for (const o of oggettiCielo.slice(0, 3)) {
        const coord = o.inMappa
          ? { lat: o.lat, lon: o.lon }
          : coordVoltaCeleste(sv.regione, o.azimut, o.elevazione);
        const pr = proiettaPunto(coord.lat, coord.lon, obs.quotaM + 180);
        if (!pr || pr.x < -80 || pr.y < -80 || pr.x > w + 80 || pr.y > h + 80) continue;

        cieloVisti.add(o.chiave);
        const angSchermo = (((o.rottaCielo - headingDeg) % 360) + 360) % 360;
        const dimPx = o.tipo === "iss" ? issPx : satPx;
        const dimKey = o.tipo === "iss" ? issPxKey : satPxKey;
        let el = nodiCielo.get(o.chiave);
        if (!el) {
          el = document.createElement("button");
          el.type = "button";
          el.className = "live-cielo-ogg " + (o.tipo === "iss" ? "live-iss-ogg" : "live-sat-ogg");
          el.dataset.liveId = o.chiave;
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            st.selezionato = st.selezionato?.tipo === "cielo" && st.selezionato.id === o.chiave ? null : { tipo: "cielo", id: o.chiave };
            disegnaMappa();
          });
          stratoCielo.appendChild(el);
          nodiCielo.set(o.chiave, el);
        }
        const rotKey = String(Math.round(angSchermo / 5) * 5);
        if (el.dataset.rot !== rotKey || el.dataset.px !== dimKey) {
          el.dataset.rot = rotKey;
          el.dataset.px = dimKey;
          el.setAttribute("aria-label", `${o.nome}, elevazione ${Math.round(o.elevazione)} gradi`);
          const svg = o.tipo === "iss" ? svgIss(angSchermo, dimPx) : svgSatellite(angSchermo, dimPx, false);
          el.innerHTML = svg + '<span class="live-etichetta-hover"></span>';
          el.querySelector(".live-etichetta-hover").textContent = o.nome;
        }
        el.style.transform = `translate(${pr.x.toFixed(1)}px,${pr.y.toFixed(1)}px) translate(-50%,-50%)`;
        el.classList.toggle("live-evidenza", evidenziato("cielo", o.chiave));

        if (st.selezionato?.tipo === "cielo" && st.selezionato.id === o.chiave) {
          const parti = [Math.round(o.elevazione) + "° " + cardinaleLingua(o.cardinale, lingua)];
          if (o.altKm != null) parti.push(t("liveQuota", lingua) + Math.round(o.altKm) + " km");
          if (o.velKmh != null) parti.push(Math.round(o.velKmh).toLocaleString("it-IT") + " km/h");
          if (o.visibilita) parti.push(visibilitaLingua(o.visibilita, lingua));
          disegnaScheda(o.tipo === "iss" ? t("liveIssNome", lingua) : o.nome, parti.join(" · "), pr.x, pr.y, w);
        }
      }
    }
    for (const [id, el] of nodiCielo) {
      if (!cieloVisti.has(id)) { el.remove(); nodiCielo.delete(id); }
    }
  }

  btn.addEventListener("click", () => apriPannello(!st.pannelloAperto));
  btnChiudi?.addEventListener("click", () => apriPannello(false));

  chipBus?.addEventListener("click", () => {
    st.mostraBus = !st.mostraBus;
    chipBus.setAttribute("aria-pressed", String(st.mostraBus));
    if (st.mostraBus) aggiornaBus();
    aggiornaBadgeBottone();
    gestisciTimerInterp();
    disegnaPannello();
    disegnaMappa();
  });

  chipCielo?.addEventListener("click", () => {
    st.mostraCielo = !st.mostraCielo;
    chipCielo.setAttribute("aria-pressed", String(st.mostraCielo));
    if (st.mostraCielo) { aggiornaIss(); aggiornaSatelliti(); }
    aggiornaBadgeBottone();
    disegnaPannello();
    disegnaMappa();
  });

  vista.addEventListener("pointerdown", (ev) => {
    if (st.selezionato && !ev.target.closest(".live-bus, .live-cielo-ogg, .live-aereo, .live-scheda")) {
      st.selezionato = null;
      st.evidenza = null;
      disegnaMappa();
    }
  });

  (async () => {
    await caricaStatici();
    aggiornaSatelliti();
    aggiornaBus();
    aggiornaIss();
    aggiornaAerei();
    st.timerAerei = setInterval(aggiornaAerei, INTERVALLO_AEREI_MS);
    st.timerBus = setInterval(aggiornaBus, INTERVALLO_BUS_MS);
    st.timerIss = setInterval(aggiornaIss, INTERVALLO_ISS_MS);
    st.timerSat = setInterval(aggiornaSatelliti, INTERVALLO_SAT_MS);
  })();

  return {
    attivo: () => st.attivo,
    disegna: () => disegnaMappa(),
    chiudiPannello: () => apriPannello(false),
    aggiornaLingua: (nuova) => {
      lingua = normalizzaLingua(nuova);
      disegnaPannello();
      disegnaMappa();
    },
    aggiornaRegione: () => {
      st.selezionato = null;
      st.evidenza = null;
      interpBus.clear();
      aggiornaSatelliti();
      aggiornaBus();
      aggiornaIss();
      ricalcolaAerei();
      aggiornaBadgeBottone();
    },
  };
}
