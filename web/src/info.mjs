/**
 * Informazioni sui luoghi: area sensibile sotto il mouse o il dito e schede con i dati aperti.
 * Le aree sono le sagome degli edifici OSM già proiettate in pixel d'arte da scripts/dati-aperti.mjs.
 * Copyright (c) 2026 NVerlini
 */

import { nelPoligono } from "../../pipeline/src/geo.mjs";
import { SITO_UFFICIALE_LIVATA, formattaDataIt, formattaOraRoma } from "../../pipeline/src/impianti-livata.mjs";
import { FONTE_INGV_RECENTI, formattaTerremotoIngv, formattaPrezzoEuro } from "../../pipeline/src/dati-extra.mjs";
import { traduciDatiScheda } from "./traduzioni-schede.mjs";

/** Distanza (pixel d'arte) di un punto da un segmento. */
export function distanzaSegmento(p, a, b) {
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

function distanzaLinea(p, linea) {
  let d = Infinity;
  for (let i = 1; i < linea.length; i++) d = Math.min(d, distanzaSegmento(p, linea[i - 1], linea[i]));
  return d;
}
function distanzaContorno(p, poly) {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distanzaSegmento(p, poly[i], poly[(i + 1) % poly.length]));
  return d;
}
function areaPoligono(poly) {
  return Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
}

/**
 * Area sensibile sotto il punto (x, y) in pixel d'arte. «tolleranza» allarga l'area (dito: qualche pixel dello schermo).
 * Con aree sovrapposte vince la più piccola, che di solito è quella più vicina al punto.
 */
export function trovaArea(aree, x, y, tolleranza = 0) {
  const p = [x, y];
  let migliore = null;
  let misura = Infinity;
  for (const a of aree ?? []) {
    let dentro = false;
    if (a.linee) dentro = a.linee.some((l) => distanzaLinea(p, l) <= (a.w ?? 30) / 2 + tolleranza);
    else if (a.linea) dentro = distanzaLinea(p, a.linea) <= (a.w ?? 40) / 2 + tolleranza;
    else dentro = nelPoligono(p, a.poly) || (tolleranza > 0 && distanzaContorno(p, a.poly) <= tolleranza);
    if (!dentro) continue;
    // Sentieri e confini passano sotto a edifici e luoghi: vincono solo se non c'è altro.
    const m = a.linee ? 1e12 + (a.parco ? 1 : 0) : a.linea ? (a.w ?? 40) * 100 : areaPoligono(a.poly);
    if (m < misura) { misura = m; migliore = a; }
  }
  return migliore;
}

/** Percorso SVG di un'area, dati i pixel d'arte e la funzione che li porta sullo schermo. */
export function percorsoArea(a, schermo) {
  if (a.linee) return a.linee.map((l) => "M" + l.map((p) => schermo(p[0], p[1]).map((v) => v.toFixed(1)).join(" ")).join(" L")).join(" ");
  if (a.linea) return "M" + a.linea.map((p) => schermo(p[0], p[1]).map((v) => v.toFixed(1)).join(" ")).join(" L");
  return "M" + a.poly.map((p) => schermo(p[0], p[1]).map((v) => v.toFixed(1)).join(" ")).join(" L") + " Z";
}

const el = (nome, classe, testo) => {
  const e = document.createElement(nome);
  if (classe) e.className = classe;
  if (testo != null) e.textContent = testo;
  return e;
};
function link(testo, url, classe) {
  const a = el("a", classe, testo);
  a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
  return a;
}
function fonteRiga(f, lang = "it") {
  const p = el("p", "fonte-blocco");
  p.append(lang === "en" ? "Source: " : "Fonte: ", link(f.t, f.u));
  return p;
}

/** Disegna i blocchi di una scheda nel contenitore. «oggi» è il file dati/oggi.json (può mancare). */
export function disegnaDati(contenitore, scheda, { terremoti = null, terremotiRecenti = null, oggi = null, meteoLivata = null, neveLive = null, apri = null, lang = "it" } = {}) {
  const en = lang === "en";
  const L = (it, eng) => (en ? eng : it);
  contenitore.replaceChildren();
  if (!scheda) return;
  if (scheda.foto?.length) {
    const g = el("div", "foto-luogo");
    for (const f of scheda.foto) {
      const fig = el("figure");
      const img = el("img"); img.src = f.thumb; img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
      const cap = el("figcaption");
      if (f.titolo) cap.append(el("b", null, f.titolo), " · ");
      cap.append(link(f.autore, f.pagina), " · ", f.licenzaUrl ? link(f.licenza, f.licenzaUrl) : f.licenza);
      fig.append(img, cap); g.append(fig);
    }
    contenitore.append(g);
  }
  if (scheda.righe?.length) contenitore.append(blocco({ righe: scheda.righe }, null, lang));
  for (const b of scheda.blocchi ?? []) {
    let x = b;
    if (b.id === "terremoti") x = terremoti;
    else if (b.id === "terremoti-recenti") x = bloccoTerremotiRecenti(terremotiRecenti);
    else if (b.id === "oggi-allerta") x = bloccoAllerta(oggi);
    else if (b.id === "oggi-incendi") x = bloccoIncendi(oggi);
    else if (b.id === "oggi-carburanti") x = bloccoCarburanti(oggi);
    else if (b.id === "oggi-livata") x = bloccoNeve(oggi);
    else if (b.id === "live-neve") x = bloccoNeveLive(meteoLivata, neveLive, oggi, lang);
    else if (b.id === "live-impianti") x = bloccoImpiantiLive(oggi);
    if (x && x !== b) x = traduciDatiScheda(x, lang);
    if (x) contenitore.append(blocco(x, apri, lang));
  }
  if (scheda.fonti?.length) {
    const p = el("p", "fonti-scheda");
    p.append(L("Fonti: ", "Sources: "));
    scheda.fonti.forEach((f, i) => { if (i) p.append(" · "); p.append(link(f.t, f.u)); });
    contenitore.append(p);
  }
}

function bloccoAllerta(oggi) {
  const a = oggi?.allerta?.oggi;
  if (!a) return null;
  return {
    titolo: "Allerta di oggi (zona Aniene)",
    righe: [["Sintesi", a.sintesi], ["Bollettino", "emesso il " + oggi.allerta.emesso]].filter((r) => r[1]),
    fonte: { t: "Protezione Civile, bollettino (CC BY 4.0)", u: a.file ?? "https://github.com/pcm-dpc/DPC-Bollettini-Criticita-Idrogeologica-Idraulica" },
  };
}
function bloccoNeve(oggi) {
  const n = oggi?.neve;
  const righe = [];
  if (n?.punti?.length) for (const p of n.punti) if (p.stato) righe.push([p.nome, p.stato]);
  const a = oggi?.allerta?.oggi;
  if (a?.sintesi) righe.push(["Allerta zona Aniene", a.sintesi]);
  if (!righe.length) return null;
  return {
    titolo: "Oggi",
    testo: (n ? "Neve dal satellite del " + n.data.split("-").reverse().join("/") + " (circa 375 m di risoluzione: indicativa, non è un bollettino neve)." : "") + (oggi.allerta?.emesso ? " Allerta: bollettino emesso il " + oggi.allerta.emesso + "." : ""),
    righe,
    fonte: { t: "NASA GIBS (VIIRS) e Protezione Civile", u: "https://earthdata.nasa.gov/eosdis/science-system-description/eosdis-components/gibs" },
  };
}

function blocco(b, apri = null, lang = "it") {
  const L = (it, eng) => (lang === "en" ? eng : it);
  const sez = el("section", "blocco");
  if (b.titolo) sez.append(el("h3", null, b.titolo));
  if (b.testo) sez.append(el("p", "testo-blocco", b.testo));
  if (b.righe?.length) {
    const dl = el("dl");
    for (const [k, v] of b.righe) { dl.append(el("dt", null, k)); dl.append(el("dd", null, String(v))); }
    sez.append(dl);
  }
  if (b.piste?.length) {
    const ul = el("ul", "piste");
    for (const p of b.piste) {
      const li = el("li");
      const barra = el("span", "colore"); barra.style.background = p.colore;
      barra.setAttribute("role", "img"); barra.setAttribute("aria-label", L("colore ", "colour ") + p.difficolta);
      const nome = el("span", "nome-pista", p.n + " · " + p.nome);
      const dif = el("small", null, p.difficolta + (p.metri ? L(" · circa ", " · about ") + (p.metri >= 1000 ? (p.metri / 1000).toFixed(1).replace(".", ",") + " km" : p.metri + " m") : ""));
      li.append(barra, nome, dif); ul.append(li);
    }
    sez.append(ul);
    if (b.piste.some((p) => p.metri)) sez.append(el("p", "testo-blocco", L("Le lunghezze delle piste sono indicative.", "Slope lengths are approximate.")));
  }
  if (b.clima?.length) {
    const tab = el("table", "tabella-clima");
    const thead = el("thead");
    const trh = el("tr");
    for (const h of [L("Mese", "Month"), "Min", "Max", L("Pioggia", "Rain")]) trh.append(el("th", null, h));
    thead.append(trh);
    tab.append(thead);
    const tbody = el("tbody");
    const fmtT = (v) => (typeof v === "number" ? v.toFixed(1).replace(".", ",") + "°" : "–");
    for (const m of b.clima) {
      const tr = el("tr");
      tr.append(
        el("td", null, m.mese),
        el("td", null, fmtT(m.tmin)),
        el("td", null, fmtT(m.tmax)),
        el("td", null, m.pioggia != null ? m.pioggia + " mm" : "–")
      );
      tbody.append(tr);
    }
    tab.append(tbody);
    sez.append(tab);
  }
  if (b.carburanti?.length) {
    const ul = el("ul", "carburanti");
    for (const imp of b.carburanti) {
      const li = el("li");
      const head = el("div", "carb-testa");
      head.append(el("strong", null, imp.titolo));
      if (imp.aggiornato) head.append(el("small", null, L("agg. ", "upd. ") + imp.aggiornato));
      li.append(head);
      const list = el("div", "carb-righe");
      for (const riga of imp.righe) list.append(el("div", null, riga));
      li.append(list);
      ul.append(li);
    }
    sez.append(ul);
  }
  if (b.voci?.length) {
    const ul = el("ul", "voci");
    for (const v of b.voci) { const li = el("li"); if (v.u) li.append(link(v.testo, v.u)); else li.textContent = v.testo; ul.append(li); }
    sez.append(ul);
  }
  if (b.webcam?.length) {
    const ul = el("ul", "webcam");
    for (const w of b.webcam) {
      const li = el("li");
      li.append(link(w.nome + " ↗", w.url), el("small", null, L("Webcam di ", "Webcam by ") + w.fornitore));
      ul.append(li);
    }
    sez.append(ul);
    sez.append(el("p", "testo-blocco", L("Si aprono sul sito del fornitore.", "They open on the provider's website.")));
  }
  if (b.nota) sez.append(el("p", "testo-blocco", b.nota));
  if (b.link) sez.append(link(b.link.t, b.link.u, "apri-esterno"));
  for (const l of b.links ?? []) sez.append(link(l.t, l.u, "apri-esterno"));
  if (b.apri?.length && apri) {
    const div = el("div", "apri-interno");
    for (const a of b.apri) {
      const bt = el("button", null, a.t + " →"); bt.type = "button";
      bt.addEventListener("click", () => apri(a.id));
      div.append(bt);
    }
    sez.append(div);
  }
  if (b.link?.length) {
    const pLink = el("p", "link-webcam");
    b.link.forEach((lk, i) => { if (i) pLink.append(" · "); pLink.append(link(lk.t, lk.u, "webcam-link")); });
    sez.append(pLink);
  }
  if (b.fonte) sez.append(fonteRiga(b.fonte, lang));
  return sez;
}

function bloccoNeveLive(meteoLivata, neveLive, oggi, lang = "it") {
  const L = (it, eng) => (lang === "en" ? eng : it);
  const righe = [];
  if (neveLive?.sintesi) righe.push(["Condizioni", neveLive.sintesi]);
  if (Array.isArray(meteoLivata) && meteoLivata.length) {
    for (const p of meteoLivata) {
      const parti = [];
      if (p.temp != null) parti.push(p.temp.toFixed(1).replace(".", ",") + " °C");
      if (p.neveCm != null) parti.push(L("neve ", "snow ") + p.neveCm + " cm");
      if (p.vento != null) parti.push(L("vento ", "wind ") + p.vento + " km/h");
      righe.push([p.nome + " (" + p.quota + " m)", parti.join(" · ") || "n/d"]);
    }
    const zt = meteoLivata.find((p) => p.zeroTermico != null)?.zeroTermico;
    if (zt != null) righe.push(["Zero termico", zt + " m"]);
  } else if (oggi?.neve?.punti?.length) {
    for (const p of oggi.neve.punti) if (p.stato) righe.push([p.nome, p.stato]);
  }
  if (!righe.length) return null;
  return {
    titolo: "Neve e meteo live alle 3 quote",
    righe,
    fonte: { t: "Open-Meteo (CC BY 4.0)", u: "https://open-meteo.com/" },
  };
}

function bloccoImpiantiLive(oggi) {
  const imp = oggi?.impianti;
  if (!imp || (imp.stato !== "aperto" && imp.stato !== "chiuso")) {
    return {
      titolo: "Stato impianti e piste",
      testo: "Consulta il sito ufficiale per verificare l'apertura degli impianti.",
      link: { t: "Verifica su livata.it ↗", u: SITO_UFFICIALE_LIVATA },
    };
  }
  const righe = [["Stato", imp.etichetta]];
  if (typeof imp.impiantiAperti === "number") righe.push(["Impianti aperti", String(imp.impiantiAperti)]);
  const ora = formattaOraRoma(imp.verificato);
  if (ora) righe.push(["Ultimo aggiornamento", ora]);
  const dataBoll = formattaDataIt(imp.aggiornatoBollettino);
  if (dataBoll) righe.push(["Bollettino stazione", dataBoll]);
  return {
    titolo: "Stato impianti e piste",
    righe,
    link: { t: "Aggiornamenti su livata.it ↗", u: imp.sitoUfficiale?.u ?? SITO_UFFICIALE_LIVATA },
    fonte: imp.fonte,
  };
}

function bloccoTerremotiRecenti(lista) {
  if (!Array.isArray(lista) || !lista.length) return null;
  return {
    titolo: "Ultimi terremoti entro 25 km",
    voci: lista.map((e) => ({ testo: formattaTerremotoIngv(e), u: e.url })),
    fonte: FONTE_INGV_RECENTI,
  };
}

function bloccoIncendi(oggi) {
  const inc = oggi?.incendi;
  if (!inc || typeof inc.valore !== "number" || !inc.etichetta) return null;
  const righe = [
    ["Livello", inc.etichetta],
    ["Indice FWI", inc.valore.toFixed(1).replace(".", ",")],
  ];
  const data = formattaDataIt(inc.data);
  if (data) righe.push(["Data", data]);
  return {
    titolo: "Rischio incendi di oggi (indice FWI)",
    righe,
    fonte: inc.fonte ?? { t: "Copernicus EFFIS, Fire Weather Index (CC BY 4.0)", u: "https://effis.jrc.ec.europa.eu/" },
  };
}

function bloccoCarburanti(oggi) {
  const c = oggi?.carburanti;
  if (!c?.impianti?.length) return null;
  const carburanti = [];
  for (const imp of c.impianti) {
    const titolo = [imp.bandiera || imp.nome, imp.indirizzo].filter(Boolean).join(" · ");
    const perTipo = new Map();
    for (const p of imp.prezzi ?? []) {
      const f = formattaPrezzoEuro(p.prezzo);
      if (!f) continue;
      if (!perTipo.has(p.carburante)) perTipo.set(p.carburante, []);
      perTipo.get(p.carburante).push((p.self ? "self " : "servito ") + f);
    }
    const righe = [...perTipo.entries()].map(([k, v]) => k + ": " + v.join(" · "));
    if (!righe.length) continue;
    carburanti.push({ titolo, aggiornato: imp.aggiornato ? imp.aggiornato.slice(0, 10) : null, righe });
  }
  if (!carburanti.length) return null;
  const estr = formattaDataIt(c.estrazione);
  return {
    titolo: "Prezzi carburanti di oggi",
    testo: estr ? "Prezzi comunicati dai gestori (estrazione del " + estr + ")." : "Prezzi comunicati dai gestori.",
    carburanti,
    fonte: c.fonte ?? { t: "MIMIT, Osservaprezzi Carburanti (IODL 2.0)", u: "https://carburanti.mise.gov.it/" },
  };
}
