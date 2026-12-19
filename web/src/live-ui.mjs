/**
 * Interfaccia del livello «Dal vivo» (attivo all'avvio, pannello chiuso):
 * - Bus Cotral in scala reale (12 m) agganciati alle strade dipinte, con scorrimento fluido.
 * - ISS (109 m) e satelliti CelesTrak (~16 m) in scala reale nella volta del cielo.
 * - Etichette nascoste finché non ci si passa sopra o si tocca, così il diorama resta pulito.
 * Copyright (c) 2026 NVerlini
 */

import { pixelLuogo, regioneVista } from "./vista.mjs";
import { quotaDa } from "./contenuti.mjs";
import {
  URL_COTRAL_LIVE, URL_ISS_LIVE, HEADER_BUSONE_BROWSER,
  LUNGHEZZA_BUS_M, APERTURA_ISS_M, APERTURA_SAT_M,
  osservatorePer, distanzaKm, classificaBusCotral, analizzaIss, preparaSatelliti, calcolaSatelliti,
  calcolaRottaBus, agganciaStrada, scalaMetriInPixel, puntoSulBordo, proiettaVoltaCeleste, numeroIt,
} from "./live.mjs";
import {
  orientamentoBusIsometrico, svgBusCotral, svgIss, svgSatellite,
} from "./live-illustrazioni.mjs";

const INTERVALLO_BUS_MS = 18000;
const INTERVALLO_ISS_MS = 12000;
const INTERVALLO_SAT_MS = 2000;

export function creaControlloLive({ sv, vista, schermo, centraSu, aggiornaLayoutPannelli }) {
  const btn = document.querySelector("#apri-live");
  const pannello = document.querySelector("#pannello-live");
  const strato = document.querySelector("#strato-live");
  if (!btn || !pannello || !strato) {
    return { disegna: () => {}, aggiornaRegione: () => {}, attivo: () => false };
  }

  const btnChiudi = pannello.querySelector("#chiudi-live");
  const chipBus = pannello.querySelector('[data-live-filtro="bus"]');
  const chipCielo = pannello.querySelector('[data-live-filtro="cielo"]');
  const boxBus = pannello.querySelector("#live-bus");
  const boxIss = pannello.querySelector("#live-iss");
  const boxSat = pannello.querySelector("#live-sat");

  const stratoBus = document.createElement("div");
  stratoBus.className = "live-sottostrato live-sottostrato-bus";
  const stratoCielo = document.createElement("div");
  stratoCielo.className = "live-sottostrato live-sottostrato-cielo";
  const stratoBordi = document.createElement("div");
  stratoBordi.className = "live-sottostrato live-sottostrato-bordi";
  const stratoScheda = document.createElement("div");
  stratoScheda.className = "live-sottostrato live-sottostrato-scheda";
  strato.replaceChildren(stratoBus, stratoCielo, stratoBordi, stratoScheda);

  const nodiBus = new Map();
  const nodiCielo = new Map();
  const posizioniBusPrec = new Map();

  const st = {
    attivo: true,
    pannelloAperto: false,
    mostraBus: true,
    mostraCielo: true,
    lookupCotral: null,
    satelliti: null,
    bus: null,
    erroreBus: false,
    iss: null,
    erroreIss: false,
    cielo: null,
    erroreSat: false,
    selezionato: null,
    timerBus: null,
    timerIss: null,
    timerSat: null,
  };

  function apriPannello(aperto) {
    st.pannelloAperto = Boolean(aperto);
    pannello.hidden = !st.pannelloAperto;
    btn.setAttribute("aria-expanded", String(st.pannelloAperto));
    if (st.pannelloAperto) disegnaPannello();
    aggiornaLayoutPannelli?.();
  }

  function proiettaPunto(lat, lon, quotaFallback) {
    if (!sv.world) return null;
    const quota = quotaDa(sv.quote, lat, lon) ?? quotaFallback;
    const p = pixelLuogo(regioneVista(sv.world), { lat, lon, quotaOrtometrica: quota });
    const [sx, sy] = schermo(p.x, p.y);
    return { artX: p.x, artY: p.y, x: sx, y: sy };
  }

  /** Misura esattamente i pixel su schermo per metro reale al centro della regione attiva. */
  function calcolaPxPerMetro(obs) {
    if (!sv.world) return 0.5;
    const d = 0.0005;
    const p0 = proiettaPunto(obs.lat, obs.lon, obs.quotaM);
    const pN = proiettaPunto(obs.lat + d, obs.lon, obs.quotaM);
    const pE = proiettaPunto(obs.lat, obs.lon + d, obs.quotaM);
    if (!p0 || !pN || !pE) return 0.5;
    const mN = distanzaKm(obs.lat, obs.lon, obs.lat + d, obs.lon) * 1000;
    const mE = distanzaKm(obs.lat, obs.lon, obs.lat, obs.lon + d) * 1000;
    const pxN = Math.hypot(pN.x - p0.x, pN.y - p0.y) / mN;
    const pxE = Math.hypot(pE.x - p0.x, pE.y - p0.y) / mE;
    return (pxN + pxE) / 2;
  }

  async function caricaStatici() {
    const [resCotral, resSat] = await Promise.allSettled([
      fetch("dati/cotral-subiaco.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch("dati/satelliti.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
    ]);
    if (resCotral.status === "fulfilled") st.lookupCotral = resCotral.value;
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
      const r = await fetch(URL_COTRAL_LIVE, { headers: HEADER_BUSONE_BROWSER });
      if (!r.ok) throw new Error(String(r.status));
      const feed = await r.json();
      const cls = classificaBusCotral(feed, st.lookupCotral, sv.regione);
      const tracciati = st.lookupCotral?.tracciati ?? [];
      for (const b of cls.tutti) {
        const prec = posizioniBusPrec.get(b.id) ?? null;
        const rottaBase = calcolaRottaBus(b, prec);
        if (b.inMappa && tracciati.length > 0) {
          const snap = agganciaStrada(b.lat, b.lon, tracciati, rottaBase, 45);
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
      }
      st.bus = cls;
      st.erroreBus = false;
    } catch {
      st.erroreBus = true;
    }
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa(true);
  }

  async function aggiornaIss() {
    if (!st.attivo || !st.mostraCielo) return;
    try {
      const r = await fetch(URL_ISS_LIVE);
      if (!r.ok) throw new Error(String(r.status));
      const dato = await r.json();
      st.iss = analizzaIss(dato, sv.regione);
      st.erroreIss = !st.iss;
    } catch {
      st.erroreIss = true;
    }
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa(true);
  }

  function aggiornaSatelliti() {
    if (!st.attivo || !st.mostraCielo || !st.satelliti?.length) return;
    st.cielo = calcolaSatelliti(st.satelliti, new Date(), sv.regione, { minElevazione: 10, minElevazioneCielo: 25, limite: 5 });
    if (st.pannelloAperto) disegnaPannello();
    disegnaMappa(true);
  }

  function disegnaPannello() {
    if (!st.pannelloAperto) return;
    const obs = osservatorePer(sv.regione);

    if (boxBus) {
      boxBus.hidden = !st.mostraBus;
      if (st.mostraBus) {
        boxBus.replaceChildren();
        const h = document.createElement("h3");
        h.textContent = "Bus Cotral";
        boxBus.appendChild(h);

        if (st.erroreBus && !st.bus) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Posizione dei bus temporaneamente non disponibile.";
          boxBus.appendChild(p);
        } else if (!st.bus) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Ricerca dei bus in servizio…";
          boxBus.appendChild(p);
        } else if (st.bus.tutti.length === 0) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Nessun bus Cotral attivo sulle tratte di Subiaco in questo momento.";
          boxBus.appendChild(p);
        } else {
          const ul = document.createElement("ul");
          ul.className = "live-lista";
          for (const b of st.bus.tutti.slice(0, 6)) {
            const li = document.createElement("li");
            const bt = document.createElement("button");
            bt.type = "button";
            bt.className = "live-voce" + (b.inMappa ? " in-mappa" : "");
            const nome = document.createElement("strong");
            nome.textContent = b.nomeLinea;
            const meta = document.createElement("span");
            const parti = [];
            if (b.inMappa) parti.push("Sulla mappa");
            else parti.push(numeroIt(b.distanzaKm, 1) + " km " + b.cardinale);
            if (b.velocitaKmh) parti.push(b.velocitaKmh + " km/h");
            if (b.ora) parti.push(b.ora);
            meta.textContent = parti.join(" · ");
            bt.append(nome, meta);
            bt.addEventListener("click", () => {
              st.selezionato = { tipo: "bus", id: b.id };
              if (b.inMappa) {
                const pr = proiettaPunto(b.latStrada ?? b.lat, b.lonStrada ?? b.lon, obs.quotaM);
                if (pr) centraSu(pr.artX, pr.artY, Math.max(sv.zoom, 7.2));
              }
              disegnaMappa(false);
            });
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
        h.textContent = "Stazione Spaziale (ISS)";
        boxIss.appendChild(h);

        if (st.erroreIss && !st.iss) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Posizione della ISS temporaneamente non disponibile.";
          boxIss.appendChild(p);
        } else if (!st.iss) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Lettura posizione ISS…";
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
          if (iss.altKm != null) parti.push("Quota " + Math.round(iss.altKm) + " km");
          if (iss.velKmh != null) parti.push(Math.round(iss.velKmh).toLocaleString("it-IT") + " km/h");
          if (iss.visibilita) parti.push(iss.visibilita);
          riga.textContent = parti.join(" · ");
          const dist = document.createElement("p");
          dist.className = "live-sotto";
          dist.textContent = "A " + Math.round(iss.distanzaKm).toLocaleString("it-IT") + " km " + iss.cardinale + " da " + obs.nome;
          boxIss.append(riga, dist);
        }
      }
    }

    if (boxSat) {
      boxSat.hidden = !st.mostraCielo;
      if (st.mostraCielo) {
        boxSat.replaceChildren();
        const h = document.createElement("h3");
        h.textContent = "Satelliti sopra " + obs.nome;
        boxSat.appendChild(h);

        if (st.erroreSat) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Dati orbitali temporaneamente non disponibili.";
          boxSat.appendChild(p);
        } else if (!st.cielo) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Calcolo orbite in corso…";
          boxSat.appendChild(p);
        } else if (st.cielo.visibili.length === 0) {
          const p = document.createElement("p");
          p.className = "live-nota";
          p.textContent = "Nessun satellite luminoso sopra i 10° in questo istante.";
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
            meta.textContent = Math.round(s.elevazione) + "° " + s.cardinale + alt + (s.sopraTesta ? " · sopra la testa" : "");
            li.append(nome, meta);
            ul.appendChild(li);
          }
          boxSat.appendChild(ul);
        }
      }
    }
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

  function disegnaMappa(animato = false) {
    stratoBordi.replaceChildren();
    stratoScheda.replaceChildren();
    if (!st.attivo || !sv.world) return;
    const w = vista.clientWidth;
    const h = vista.clientHeight;
    const reg = regioneVista(sv.world);
    const headingDeg = reg?.headingDeg ?? 0;
    const obs = osservatorePer(sv.regione);
    const pxPerMetro = calcolaPxPerMetro(obs);
    const busPx = scalaMetriInPixel(pxPerMetro, LUNGHEZZA_BUS_M, { fattore: 1.15, minPx: 6, maxPx: 96 });
    const issPx = scalaMetriInPixel(pxPerMetro, APERTURA_ISS_M, { fattore: 0.78, minPx: 14, maxPx: 136 });
    const satPx = scalaMetriInPixel(pxPerMetro, APERTURA_SAT_M, { fattore: 1.0, minPx: 7, maxPx: 54 });
    const busPxKey = String(Math.round(busPx));
    const issPxKey = String(Math.round(issPx));
    const satPxKey = String(Math.round(satPx));

    const margini = {
      sinistra: w <= 720 ? 18 : 24,
      destra: w <= 720 ? 18 : 24,
      alto: w <= 720 ? 140 : 84,
      basso: w <= 720 ? 150 : 86,
    };

    // 1. Bus Cotral in scala fisica reale (12 m) agganciati alle strade dipinte
    const busVisti = new Set();
    if (st.mostraBus && st.bus) {
      for (const b of st.bus.inMappa) {
        const pr = proiettaPunto(b.latStrada ?? b.lat, b.lonStrada ?? b.lon, obs.quotaM);
        if (!pr || pr.x < -60 || pr.y < -60 || pr.x > w + 60 || pr.y > h + 60) continue;
        busVisti.add(b.id);
        const orient = orientamentoBusIsometrico(b.rottaCalcolata ?? b.rotta, headingDeg);
        let el = nodiBus.get(b.id);
        const nuovo = !el;
        if (nuovo) {
          el = document.createElement("button");
          el.type = "button";
          el.className = "live-bus";
          el.dataset.liveId = b.id;
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            st.selezionato = st.selezionato?.tipo === "bus" && st.selezionato.id === b.id ? null : { tipo: "bus", id: b.id };
            disegnaMappa(false);
          });
          stratoBus.appendChild(el);
          nodiBus.set(b.id, el);
        }
        if (el.dataset.orient !== orient || el.dataset.px !== busPxKey) {
          el.dataset.orient = orient;
          el.dataset.px = busPxKey;
          el.setAttribute("aria-label", `Bus Cotral ${b.nomeLinea}`);
          el.innerHTML = svgBusCotral(orient, busPx) + '<span class="live-etichetta-hover"></span>';
          el.querySelector(".live-etichetta-hover").textContent = b.nomeLinea;
        }
        el.classList.toggle("aperto", st.selezionato?.tipo === "bus" && st.selezionato.id === b.id);
        el.style.transition = animato && !nuovo ? "transform 16s linear" : "none";
        el.style.transform = `translate(${pr.x.toFixed(1)}px,${pr.y.toFixed(1)}px) translate(-50%,-50%)`;

        if (st.selezionato?.tipo === "bus" && st.selezionato.id === b.id) {
          const parti = [];
          if (b.velocitaKmh) parti.push(b.velocitaKmh + " km/h");
          if (b.fermata) parti.push("Verso " + b.fermata);
          if (b.ora) parti.push("Agg. " + b.ora);
          disegnaScheda(b.nomeLinea, parti.join(" · ") || "In corsa", pr.x, pr.y, w);
        }
      }

      // Pillole direzionali discrete sul bordo per bus Cotral entro 15 km
      for (const b of st.bus.sulBordo) {
        const pt = puntoSulBordo(w, h, b.azimut, headingDeg, margini);
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "live-bordo live-bordo-bus";
        pill.style.left = pt.x.toFixed(1) + "px";
        pill.style.top = pt.y.toFixed(1) + "px";
        pill.title = b.nomeLinea;
        pill.innerHTML = `<span class="live-freccia" style="transform:rotate(${pt.angoloFreccia.toFixed(0)}deg)" aria-hidden="true">▲</span>${svgBusCotral("se", 20)}<span class="live-bordo-testo"></span>`;
        pill.querySelector(".live-bordo-testo").textContent = `${numeroIt(b.distanzaKm, 1)} km ${b.cardinale}`;
        pill.addEventListener("click", (ev) => {
          ev.stopPropagation();
          apriPannello(true);
        });
        stratoBordi.appendChild(pill);
      }
    }
    for (const [id, el] of nodiBus) {
      if (!busVisti.has(id)) { el.remove(); nodiBus.delete(id); }
    }

    // 2. ISS (109 m) e satelliti (~16 m) in scala reale nella volta celeste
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

      for (const o of oggettiCielo.slice(0, 3)) {
        let sx; let sy;
        if (o.inMappa) {
          const pr = proiettaPunto(o.lat, o.lon, obs.quotaM + 260);
          if (!pr) continue;
          sx = pr.x; sy = pr.y;
        } else {
          const pt = proiettaVoltaCeleste(w, h, o.azimut, o.elevazione, headingDeg);
          sx = pt.x; sy = pt.y;
        }
        cieloVisti.add(o.chiave);
        const angSchermo = (((o.rottaCielo - headingDeg) % 360) + 360) % 360;
        const dimPx = o.tipo === "iss" ? issPx : satPx;
        const dimKey = o.tipo === "iss" ? issPxKey : satPxKey;
        let el = nodiCielo.get(o.chiave);
        const nuovo = !el;
        if (nuovo) {
          el = document.createElement("button");
          el.type = "button";
          el.className = "live-cielo-ogg " + (o.tipo === "iss" ? "live-iss-ogg" : "live-sat-ogg");
          el.dataset.liveId = o.chiave;
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            st.selezionato = st.selezionato?.tipo === "cielo" && st.selezionato.id === o.chiave ? null : { tipo: "cielo", id: o.chiave };
            disegnaMappa(false);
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
        el.style.transition = animato && !nuovo ? (o.tipo === "iss" ? "transform 11s linear" : "transform 1.9s linear") : "none";
        el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-50%)`;

        if (st.selezionato?.tipo === "cielo" && st.selezionato.id === o.chiave) {
          const parti = [Math.round(o.elevazione) + "° " + o.cardinale];
          if (o.altKm != null) parti.push("Quota " + Math.round(o.altKm) + " km");
          if (o.velKmh != null) parti.push(Math.round(o.velKmh).toLocaleString("it-IT") + " km/h");
          if (o.visibilita) parti.push(o.visibilita);
          disegnaScheda(o.tipo === "iss" ? "Stazione Spaziale Internazionale (ISS)" : o.nome, parti.join(" · "), sx, sy, w);
        }
      }

      // Pillola discreta sul bordo per il satellite più alto sull'orizzonte (>= 10°) se non già in cielo
      if (st.cielo?.principale && !cieloVisti.has("sat_" + st.cielo.principale.id)) {
        const top = st.cielo.principale;
        const pt = puntoSulBordo(w, h, top.azimut, headingDeg, margini);
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "live-bordo live-bordo-sat";
        pill.style.left = pt.x.toFixed(1) + "px";
        pill.style.top = pt.y.toFixed(1) + "px";
        pill.innerHTML = `${svgSatellite(0, 15, true)}<span class="live-bordo-testo"></span>`;
        pill.querySelector(".live-bordo-testo").textContent = `${top.nome} · ${Math.round(top.elevazione)}° ${top.cardinale}`;
        pill.addEventListener("click", (ev) => {
          ev.stopPropagation();
          apriPannello(true);
        });
        stratoBordi.appendChild(pill);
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
    disegnaPannello();
    disegnaMappa(false);
  });

  chipCielo?.addEventListener("click", () => {
    st.mostraCielo = !st.mostraCielo;
    chipCielo.setAttribute("aria-pressed", String(st.mostraCielo));
    if (st.mostraCielo) { aggiornaIss(); aggiornaSatelliti(); }
    disegnaPannello();
    disegnaMappa(false);
  });

  vista.addEventListener("pointerdown", (ev) => {
    if (st.selezionato && !ev.target.closest(".live-bus, .live-cielo-ogg, .live-scheda")) {
      st.selezionato = null;
      disegnaMappa(false);
    }
  });

  (async () => {
    await caricaStatici();
    aggiornaSatelliti();
    aggiornaBus();
    aggiornaIss();
    st.timerBus = setInterval(aggiornaBus, INTERVALLO_BUS_MS);
    st.timerIss = setInterval(aggiornaIss, INTERVALLO_ISS_MS);
    st.timerSat = setInterval(aggiornaSatelliti, INTERVALLO_SAT_MS);
  })();

  return {
    attivo: () => st.attivo,
    disegna: () => disegnaMappa(false),
    aggiornaRegione: () => {
      st.selezionato = null;
      aggiornaSatelliti();
      aggiornaBus();
      aggiornaIss();
    },
  };
}
