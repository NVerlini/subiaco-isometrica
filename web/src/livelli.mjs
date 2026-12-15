/**
 * Livelli di dati aperti: tutti spenti all'apertura, si accendono uno per uno dal pannello «Livelli».
 * Disegno statico (nessuna animazione) sopra la mappa dipinta e nella vista «Dintorni»,
 * che copre monasteri, Monte Livata e Monna dell'Orso fuori dall'area dipinta.
 * Le geometrie sono già in pixel d'arte (scripts/dati-aperti.mjs), stessa camera delle tile.
 * Copyright (c) 2026 NVerlini
 */

import { nelPoligono } from "../../pipeline/src/geo.mjs";

export const LIVELLI = [
  { id: "sentieri", nome: "Sentieri e cammini", file: "sentieri", fonte: "OpenStreetMap (ODbL)" },
  { id: "parco", nome: "Confine del Parco dei Simbruini", file: "parco", fonte: "OpenStreetMap (ODbL)" },
  { id: "monasteri", nome: "Monasteri (sagome OSM)", file: "dintorni", fonte: "OpenStreetMap (ODbL)" },
  { id: "piste", nome: "Piste da sci e seggiovia", file: "piste", fonte: "OpenStreetMap (ODbL)" },
  { id: "cime", nome: "Cime con quota", file: "cime", fonte: "OpenStreetMap, Wikidata, Copernicus DEM" },
  { id: "servizi", nome: "Servizi essenziali", file: "servizi", fonte: "OpenStreetMap; Min. Salute, MIM, MIMIT (IODL 2.0)" },
  { id: "geologia", nome: "Geologia", file: "geologia", fonte: "ISPRA, Carta Geologica d'Italia 1:100.000 (CC BY 4.0)" },
  { id: "neve", nome: "Neve vista dal satellite", file: null, fonte: "NASA GIBS, VIIRS NOAA-20" },
  { id: "allerta", nome: "Allerta meteo del giorno", file: null, fonte: "Protezione Civile (CC BY 4.0)" },
];

const DIFFICOLTA = { novice: ["#3f8f4f", "principianti"], easy: ["#2f6fb3", "facile"], intermediate: ["#c0392b", "media"], advanced: ["#1c1915", "difficile"], expert: ["#1c1915", "esperti"] };
const COLORI_SERVIZI = { Ospedale: "#b3261e", Farmacia: "#2e7d32", "Vigili del fuoco": "#d84315", Municipio: "#5d4037", Posta: "#f9a825", Scuola: "#6a1b9a", Autobus: "#1565c0", Carburante: "#455a64", Banca: "#00695c", Bancomat: "#00695c" };
const PALETTE_GEO = ["#d9c27a", "#c9a06b", "#a9c27a", "#e0b58c", "#b9a3c9", "#9fc3c9", "#d8d0a8", "#c98f8f", "#b5b5b5", "#e3cf9a", "#a8b88a", "#cbb0d6", "#e6d3b3", "#9db3a3", "#d4a373"];
const NS = "http://www.w3.org/2000/svg";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const dLinea = (l) => "M" + l.map((p) => p[0] + " " + p[1]).join("L");
const dAnello = (a) => dLinea(a) + "Z";
const urlOsm = (id) => "https://www.openstreetmap.org/" + id;
const dataIt = (iso) => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "";

export function creaLivelli({ vista, area, apriLuogo }) {
  const stato = Object.fromEntries(LIVELLI.map((l) => [l.id, false]));
  const dati = {};
  const info = document.getElementById("info-livello");

  // Strato sulla mappa principale: un gruppo trasformato come le tile, ritagliato all'area dipinta.
  const svg = document.createElementNS(NS, "svg");
  svg.id = "livelli-mappa";
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<defs><clipPath id="ritaglio-area" clipPathUnits="userSpaceOnUse"><path d="' + (area ? dAnello(area.anello) : "") + '"/></clipPath></defs><g class="camera"><g class="ritaglio" clip-path="url(#ritaglio-area)"></g></g>';
  vista.insertBefore(svg, document.getElementById("tracciato"));
  const gMappa = svg.querySelector(".ritaglio");
  const dentro = (p) => !area || nelPoligono(p, area.anello);

  async function carica(nome) {
    if (!dati[nome]) dati[nome] = fetch("dati/livelli/" + nome + ".json").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    return dati[nome];
  }
  let oggi = null;
  const caricaOggi = () => (oggi ??= fetch("dati/oggi.json").then((r) => (r.ok ? r.json() : null)).catch(() => null));

  /* Simboli puntuali: posizione in pixel d'arte, dimensione costante sullo schermo (--k). */
  const punto = (p, { colore = "#1c1915", etichetta = "", forma = "cerchio", dati: d = {} } = {}) => {
    const attr = Object.entries(d).map(([k, v]) => " data-" + k + '="' + esc(v) + '"').join("");
    const simbolo = forma === "triangolo" ? '<path d="M0 -7L6 4H-6Z" fill="' + colore + '" stroke="#fffaf3" stroke-width="1.5"/>'
      : forma === "quadrato" ? '<rect x="-4.5" y="-4.5" width="9" height="9" rx="2" fill="' + colore + '" stroke="#fffaf3" stroke-width="1.6"/>'
      : '<circle r="5.5" fill="' + colore + '" stroke="#fffaf3" stroke-width="1.8"/>';
    return '<g class="pt" style="--x:' + p[0] + ";--y:" + p[1] + '"' + attr + ">" + simbolo + (etichetta ? '<text x="9" y="4">' + esc(etichetta) + "</text>" : "") + "</g>";
  };

  const disegnatori = {
    async sentieri(perMappa) {
      const j = await carica("sentieri");
      return j.sentieri.map((s) => '<path class="sentiero ' + (s.tipo === "mtb" || s.tipo === "bicycle" ? "bici" : "piedi") + '" data-tipo="sentiero" data-osm="' + s.osm + '" d="' + s.linee.map(dLinea).join("") + '"/>').join("");
    },
    async parco() {
      const j = await carica("parco");
      return '<path class="parco" d="' + j.linee.map(dLinea).join("") + '"/>';
    },
    async monasteri(perMappa) {
      const j = await carica("dintorni");
      let s = j.edifici.map((e) => '<path class="edificio" d="' + dAnello(e.anello) + '"/>').join("");
      s += j.monasteri.map((m) => '<path class="monastero" data-luogo="' + m.id + '" d="' + m.contorni.map(dAnello).join("") + '"/>').join("");
      if (!perMappa) s += j.monasteri.map((m) => { const c = m.contorni[0]?.[0]; return c ? punto(c, { colore: "#8c3b2c", etichetta: m.nome.replace("Monastero di San Benedetto Sacro Speco", "Sacro Speco"), dati: { luogo: m.id } }) : ""; }).join("");
      return s;
    },
    async piste(perMappa) {
      const j = await carica("piste");
      let s = j.piste.map((p) => '<path class="pista" style="stroke:' + (DIFFICOLTA[p.difficolta]?.[0] ?? "#777") + '" data-tipo="pista" data-osm="' + p.osm + '" d="' + dLinea(p.linea) + '"/>').join("");
      s += j.impianti.map((i) => '<path class="impianto ' + (i.tipo === "chair_lift" ? "seggiovia" : "skilift") + '" data-tipo="impianto" data-osm="' + i.osm + '" d="' + dLinea(i.linea) + '"/>').join("");
      if (!perMappa) {
        const seg = j.impianti.find((i) => i.tipo === "chair_lift");
        if (seg) s += punto(seg.linea[0], { colore: "#1c1915", etichetta: seg.nome, dati: { tipo: "impianto", osm: seg.osm } });
      }
      return s;
    },
    async cime(perMappa) {
      const j = await carica("cime");
      return j.cime.filter((c) => !perMappa || dentro(c.p)).map((c) => punto(c.p, { forma: "triangolo", colore: "#5c4a3a", etichetta: c.nome + " " + Math.round(c.ele) + " m", dati: { tipo: "cima", osm: c.osm } })).join("");
    },
    async servizi(perMappa) {
      const j = await carica("servizi");
      return j.punti.filter((p) => !perMappa || dentro(p.p)).map((p) => punto(p.p, { forma: "quadrato", colore: COLORI_SERVIZI[p.categoria] ?? "#555", dati: { tipo: "servizio", osm: p.osm } })).join("");
    },
    async geologia(perMappa) {
      const j = await carica("geologia");
      const chiavi = Object.keys(j.legende);
      let s = j.poligoni.map((p) => '<path class="geo" style="fill:' + PALETTE_GEO[chiavi.indexOf(p.chiave) % PALETTE_GEO.length] + '" data-tipo="geo" data-chiave="' + p.chiave + '" d="' + p.anelli.map(dAnello).join("") + '"/>').join("");
      s += [...j.sorgenti, ...j.carsismo].filter((p) => !perMappa || dentro(p.p)).map((p) => punto(p.p, { colore: p.tipo === "Sorgente" ? "#1565c0" : "#4e342e", dati: { tipo: "geopunto", descrizione: p.descrizione } })).join("");
      return s;
    },
    async neve(perMappa) {
      if (perMappa) return "";
      const [j, d] = await Promise.all([caricaOggi(), carica("dintorni")]);
      if (!j?.neve) return "";
      return j.neve.punti.map((p) => { const q = d.puntiNeve.find((x) => x.id === p.id); return q && p.stato ? punto(q.p, { colore: p.stato === "neve" ? "#ffffff" : p.stato === "nessuna neve" ? "#7a9a5a" : "#9fb7c9", etichetta: p.nome + ": " + p.stato, dati: { tipo: "neve" } }) : ""; }).join("");
    },
    async allerta() { return ""; },
  };

  // Vista «Dintorni»: SVG con viewBox in pixel d'arte, pan e zoom propri.
  const dintorni = document.getElementById("dintorni");
  const svgD = dintorni.querySelector("svg");
  let vb = null; let estensione = null;
  async function preparaDintorni() {
    const d = await carica("dintorni");
    estensione = d.estensione;
    const base = '<rect x="' + estensione[0] + '" y="' + estensione[1] + '" width="' + (estensione[2] - estensione[0]) + '" height="' + (estensione[3] - estensione[1]) + '" class="fondo"/>' +
      (area ? '<path class="area-dipinta" d="' + dAnello(area.anello) + '"/>' : "") +
      d.aniene.map((l) => '<path class="fiume" d="' + dLinea(l) + '"/>').join("");
    const nomi = d.localita.map((l) => punto(l.p, { colore: "#2f4a3a", etichetta: l.nome, dati: { tipo: "localita", nome: l.nome, quota: l.quota, osm: l.osm } })).join("");
    svgD.innerHTML = '<g class="base">' + base + '</g><g class="strati"></g><g class="nomi">' + nomi + "</g>";
    const fuoco = [...d.localita.filter((l) => ["Subiaco", "Livata", "Campo dell'Osso"].includes(l.nome)).map((l) => l.p), ...d.puntiNeve.map((p) => p.p)];
    const xs = fuoco.map((p) => p[0]); const ys = fuoco.map((p) => p[1]);
    const m = 2500;
    vb = [Math.min(...xs) - m, Math.min(...ys) - m * 1.6, Math.max(...xs) - Math.min(...xs) + 2 * m + 2500, Math.max(...ys) - Math.min(...ys) + 3.2 * m];
    applicaVb();
  }
  function applicaVb() {
    if (!vb) return;
    const w = svgD.clientWidth || 1; const h = svgD.clientHeight || 1;
    const r = w / h;
    if (vb[2] / vb[3] > r) { const nh = vb[2] / r; vb[1] -= (nh - vb[3]) / 2; vb[3] = nh; } else { const nw = vb[3] * r; vb[0] -= (nw - vb[2]) / 2; vb[2] = nw; }
    svgD.setAttribute("viewBox", vb.map((v) => v.toFixed(1)).join(" "));
    svgD.style.setProperty("--k", (vb[2] / w).toFixed(3));
  }
  function zoomD(f, cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2) {
    const nw = Math.min(estensione[2] - estensione[0], Math.max(1500, vb[2] * f));
    const k = nw / vb[2];
    vb = [cx - (cx - vb[0]) * k, cy - (cy - vb[1]) * k, vb[2] * k, vb[3] * k];
    applicaVb();
  }
  const puntatoriD = new Map();
  let trascinato = 0;
  svgD.addEventListener("pointerdown", (ev) => { trascinato = 0; if (ev.target.closest(".pt")) return; puntatoriD.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); try { svgD.setPointerCapture(ev.pointerId); } catch { /* sintetico */ } });
  svgD.addEventListener("pointermove", (ev) => {
    const prima = puntatoriD.get(ev.pointerId); if (!prima || !vb) return;
    const k = vb[2] / svgD.clientWidth;
    trascinato += Math.abs(ev.clientX - prima.x) + Math.abs(ev.clientY - prima.y);
    if (puntatoriD.size === 1) { vb[0] -= (ev.clientX - prima.x) * k; vb[1] -= (ev.clientY - prima.y) * k; applicaVb(); }
    else if (puntatoriD.size === 2) {
      const altro = [...puntatoriD.entries()].find(([id]) => id !== ev.pointerId)[1];
      const d0 = Math.hypot(prima.x - altro.x, prima.y - altro.y); const d1 = Math.hypot(ev.clientX - altro.x, ev.clientY - altro.y);
      if (d0 > 0 && d1 > 0) zoomD(d0 / d1);
    }
    puntatoriD.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  });
  const fine = (ev) => puntatoriD.delete(ev.pointerId);
  svgD.addEventListener("pointerup", fine); svgD.addEventListener("pointercancel", fine);
  svgD.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const r = svgD.getBoundingClientRect();
    zoomD(ev.deltaY > 0 ? 1.2 : 1 / 1.2, vb[0] + ((ev.clientX - r.left) / r.width) * vb[2], vb[1] + ((ev.clientY - r.top) / r.height) * vb[3]);
  }, { passive: false });
  dintorni.querySelector(".zoom-piu").addEventListener("click", () => zoomD(1 / 1.5));
  dintorni.querySelector(".zoom-meno").addEventListener("click", () => zoomD(1.5));

  async function ridisegna() {
    const attivi = LIVELLI.filter((l) => stato[l.id]);
    const ordine = ["geologia", "parco", "sentieri", "piste", "monasteri", "servizi", "cime", "neve"];
    const perMappa = await Promise.all(ordine.filter((id) => stato[id]).map((id) => disegnatori[id](true).catch(() => "")));
    gMappa.innerHTML = perMappa.join("");
    if (!dintorni.hidden) {
      const perD = await Promise.all(ordine.filter((id) => stato[id]).map((id) => disegnatori[id](false).catch(() => "")));
      svgD.querySelector(".strati").innerHTML = perD.join("");
    }
    await aggiornaMeteo();
    document.body.classList.toggle("livelli-attivi", attivi.length > 0);
  }

  // Righe nel riquadro meteo: allerta e neve, solo se accese.
  async function aggiornaMeteo() {
    const meteo = document.getElementById("riquadro-oggi");
    meteo.replaceChildren();
    meteo.hidden = !stato.allerta && !stato.neve;
    if (meteo.hidden) return;
    const j = await caricaOggi();
    const riga = (html) => { const p = document.createElement("p"); p.className = "riga-livello"; p.innerHTML = html; meteo.appendChild(p); };
    if (stato.allerta) {
      const a = j?.allerta;
      if (!a) riga("Allerta: bollettino non disponibile");
      else for (const g of [a.oggi, a.domani].filter(Boolean)) {
        const breve = String(g.sintesi ?? "").split("/").pop().trim().toLowerCase();
        riga('<span class="dove">Allerta ' + esc(dataIt(g.giorno).slice(0, 5)) + '</span><a class="quanto" href="' + esc(g.file) + '" target="_blank" rel="noopener noreferrer">' + esc(breve || "n.d.") + "</a>");
      }
      if (a) riga('<small>Zona «Aniene», bollettino DPC del ' + esc(a.emesso) + "</small>");
    }
    if (stato.neve) {
      const n = j?.neve;
      if (!n) riga("Neve dal satellite: dato non disponibile");
      else riga('<span class="dove">Neve a Livata</span><span class="quanto">' + esc(n.punti.find((p) => p.id === "livata")?.stato ?? "n.d.") + "</span>"), riga("<small>VIIRS NOAA-20 del " + esc(dataIt(n.data)) + ", NASA GIBS</small>");
    }
  }

  function aggiorna(cam) {
    const s = cam.scala;
    svg.querySelector(".camera").setAttribute("transform", "translate(" + (cam.w / 2 - cam.cx * s).toFixed(2) + " " + (cam.h / 2 - cam.cy * s).toFixed(2) + ") scale(" + s + ")");
    svg.style.setProperty("--k", (1 / s).toFixed(4));
  }

  // Scheda informativa per un elemento cliccato.
  async function mostraInfo(el) {
    const d = el.dataset;
    let titolo = ""; const righe = []; let link = d.osm ? urlOsm(d.osm) : null;
    if (d.luogo) { apriLuogo(d.luogo); return; }
    if (d.tipo === "sentiero") {
      const s = (await carica("sentieri")).sentieri.find((x) => x.osm === d.osm);
      titolo = s?.nome ?? s?.ref ?? "Percorso"; righe.push([s?.tipo === "mtb" ? "Percorso MTB" : s?.tipo === "bicycle" ? "Percorso in bici" : "Sentiero", s?.ref, s?.rete, s?.operatore].filter(Boolean).join(" · "));
    } else if (d.tipo === "pista") {
      const p = (await carica("piste")).piste.find((x) => x.osm === d.osm);
      titolo = p?.nome ?? "Pista"; righe.push(p?.tipo === "connection" ? "Collegamento tra piste" : "Pista da discesa" + (p?.difficolta ? ", difficoltà " + (DIFFICOLTA[p.difficolta]?.[1] ?? p.difficolta) : ""));
    } else if (d.tipo === "impianto") {
      const i = (await carica("piste")).impianti.find((x) => x.osm === d.osm);
      titolo = i?.nome ?? (i?.tipo === "platter" ? "Skilift" : "Impianto"); righe.push(i?.tipo === "chair_lift" ? "Seggiovia" + (i.posti ? " a " + i.posti + " posti" : "") : "Skilift mappato in OSM, stato di esercizio non verificato");
    } else if (d.tipo === "cima") {
      const c = (await carica("cime")).cime.find((x) => x.osm === d.osm);
      titolo = c.nome; righe.push("Quota OSM " + c.ele + " m");
      righe.push("Confronto: " + [c.eleWikidata != null ? "Wikidata " + c.eleWikidata + " m" : "Wikidata senza quota", Number.isFinite(c.eleDem) ? "DEM " + c.eleDem + " m" : null].filter(Boolean).join(" · "));
      if (c.scarti.length) righe.push("Le fonti non coincidono: va verificato sul posto.");
    } else if (d.tipo === "servizio") {
      const p = (await carica("servizi")).punti.find((x) => x.osm === d.osm);
      titolo = p.nome ?? p.categoria; righe.push([p.categoria, p.operatore, p.indirizzo, p.telefono].filter(Boolean).join(" · "));
    } else if (d.tipo === "geo") {
      const g = (await carica("geologia")).legende[d.chiave];
      titolo = g.nome.charAt(0).toUpperCase() + g.nome.slice(1); righe.push("Età: " + g.eta, g.legenda); link = "https://www.isprambiente.gov.it/it/progetti/cartella-progetti-in-corso/suolo-e-territorio-1/progetto-carg-cartografia-geologica-e-geotematica";
    } else if (d.tipo === "geopunto") { titolo = d.descrizione; righe.push("Carta Geologica d'Italia 1:100.000, ISPRA"); }
    else if (d.tipo === "localita") { titolo = d.nome; righe.push("Quota del terreno circa " + d.quota + " m (Copernicus DEM)"); }
    else if (d.tipo === "neve") { const j = await caricaOggi(); titolo = "Neve dal satellite"; righe.push("Osservazione VIIRS NOAA-20 del " + dataIt(j?.neve?.data) + ", circa 375 m per pixel. Le nuvole coprono il segnale."); link = "https://worldview.earthdata.nasa.gov/"; }
    else return;
    info.querySelector("h3").textContent = titolo;
    const corpo = info.querySelector(".righe"); corpo.replaceChildren();
    for (const r of righe.filter(Boolean)) { const p = document.createElement("p"); p.textContent = r; corpo.appendChild(p); }
    const a = info.querySelector("a"); a.hidden = !link; if (link) { a.href = link; a.textContent = link.includes("openstreetmap") ? "Vedi su OpenStreetMap" : "Fonte"; }
    info.hidden = false;
  }
  const suClic = (ev) => { if (ev.currentTarget === svgD && trascinato > 6) return; const el = ev.target.closest(".pt, [data-tipo], [data-luogo]"); if (el) { ev.stopPropagation(); mostraInfo(el); } };
  svg.addEventListener("click", suClic);
  svgD.addEventListener("click", suClic);
  info.querySelector(".chiudi").addEventListener("click", () => { info.hidden = true; });

  // Pannello con un interruttore per livello.
  const pannello = document.getElementById("livelli");
  const lista = pannello.querySelector(".interruttori");
  for (const l of LIVELLI) {
    const r = document.createElement("label");
    r.className = "interruttore";
    r.innerHTML = '<input type="checkbox"><span><b></b><small></small></span>';
    r.querySelector("b").textContent = l.nome; r.querySelector("small").textContent = l.fonte;
    const cb = r.querySelector("input"); cb.dataset.livello = l.id;
    cb.addEventListener("change", () => { stato[l.id] = cb.checked; ridisegna(); if (l.id === "servizi") mostraUfficiali(cb.checked); });
    lista.appendChild(r);
  }
  async function mostraUfficiali(si) {
    const box = pannello.querySelector(".ufficiali");
    box.hidden = !si; if (!si || box.dataset.pronto) return;
    const j = await carica("servizi"); const u = j.ufficiali;
    const sez = (titolo, voci, fmt, fonte, url) => "<details><summary>" + esc(titolo) + " (" + voci.length + ")</summary><ul>" + voci.map((v) => "<li>" + esc(fmt(v)) + "</li>").join("") + '</ul><small><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(fonte) + "</a></small></details>";
    box.innerHTML = sez("Farmacie (elenco ministeriale)", u.farmacie.voci, (v) => v.nome + ", " + v.indirizzo, u.farmacie.fonte, u.farmacie.url)
      + sez("Scuole statali (MIM)", u.scuole.voci, (v) => v.nome + " · " + v.tipo + ", " + v.indirizzo, u.scuole.fonte, u.scuole.url)
      + sez("Distributori (MIMIT)", u.carburanti.voci, (v) => v.nome + " (" + v.bandiera + "), " + v.indirizzo, u.carburanti.fonte, u.carburanti.url)
      + "<p>" + esc(j.nota) + "</p>";
    box.dataset.pronto = "1";
  }
  pannello.querySelector(".apri-dintorni").addEventListener("click", async () => {
    dintorni.hidden = false;
    await preparaDintorni();
    ridisegna();
  });
  dintorni.querySelector(".chiudi").addEventListener("click", () => { dintorni.hidden = true; });
  window.addEventListener("resize", () => { if (!dintorni.hidden) applicaVb(); });

  // Racconto dai dati: i terremoti risentiti a Subiaco (INGV DBMI15).
  const terremoti = document.getElementById("terremoti");
  pannello.querySelector(".apri-terremoti").addEventListener("click", async () => {
    const j = await carica("terremoti");
    const ol = terremoti.querySelector("ol"); ol.replaceChildren();
    for (const e of [...j.eventi].sort((a, b) => b.intensitaNum - a.intensitaNum || a.anno - b.anno)) {
      const li = document.createElement("li");
      li.innerHTML = '<b></b><span></span><i><em style="width:' + Math.min(100, (e.intensitaNum / 11) * 100).toFixed(0) + '%"></em></i>';
      li.querySelector("b").textContent = e.data;
      const grado = /^\d/.test(e.intensita) ? e.intensita + " MCS" : e.intensita === "HD" ? "danni gravi (HD, senza grado numerico)" : e.intensita;
      li.querySelector("span").textContent = "Intensità a Subiaco " + grado + " · area epicentrale: " + e.area;
      ol.appendChild(li);
    }
    terremoti.querySelector(".nota").textContent = j.nota;
    terremoti.querySelector(".fonte-dati").textContent = j.fonte;
    terremoti.hidden = false;
  });
  terremoti.querySelector(".chiudi").addEventListener("click", () => { terremoti.hidden = true; });

  // Schede dei luoghi: foto Commons, unità geologica e collegamento Wikidata.
  async function arricchisciScheda(luogo, schedaEl) {
    const box = schedaEl.querySelector(".dati-aperti");
    box.hidden = true; box.replaceChildren();
    let j; try { j = await carica("schede"); } catch { return; }
    const s = j.schede[luogo.id];
    if (!s || schedaEl.hidden) return;
    if (s.foto.length) {
      const g = document.createElement("div"); g.className = "galleria";
      for (const f of s.foto) {
        const fig = document.createElement("figure");
        fig.innerHTML = '<a target="_blank" rel="noopener noreferrer"><img loading="lazy" alt=""></a><figcaption></figcaption>';
        fig.querySelector("a").href = f.pagina; fig.querySelector("img").src = f.thumb;
        fig.querySelector("img").alt = "Foto di " + luogo.nome;
        fig.querySelector("figcaption").textContent = f.autore + " · " + f.licenza;
        g.appendChild(fig);
      }
      box.appendChild(g);
    }
    const righe = [];
    if (s.geologia) righe.push("Roccia: " + s.geologia.nome + " (" + s.geologia.eta + "), ISPRA 1:100.000.");
    if (righe.length) { const p = document.createElement("p"); p.className = "meta"; p.textContent = righe.join(" "); box.appendChild(p); }
    if (s.wikidata || s.commons) {
      const p = document.createElement("p"); p.className = "meta";
      p.innerHTML = [s.wikidata ? '<a target="_blank" rel="noopener noreferrer" href="https://www.wikidata.org/wiki/' + esc(s.wikidata) + '">Wikidata</a>' : "", s.commons ? '<a target="_blank" rel="noopener noreferrer" href="' + esc(s.commons) + '">Altre foto su Commons</a>' : ""].filter(Boolean).join(" · ");
      box.appendChild(p);
    }
    box.hidden = !box.children.length || sAperta(schedaEl, luogo);
  }
  const sAperta = (schedaEl, luogo) => schedaEl.querySelector("h2").textContent !== luogo.nome;

  const bottone = document.getElementById("apri-livelli");
  bottone.addEventListener("click", () => {
    pannello.hidden = !pannello.hidden;
    bottone.setAttribute("aria-expanded", String(!pannello.hidden));
  });
  pannello.querySelector(".chiudi").addEventListener("click", () => { pannello.hidden = true; bottone.setAttribute("aria-expanded", "false"); });

  return { aggiorna, arricchisciScheda, stato };
}
