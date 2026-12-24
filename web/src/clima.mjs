/**
 * Sezione espandibile «Clima 12 mesi (ERA5)» dentro il riquadro meteo.
 * Caricamento on-demand all'apertura da /api/clima?zona=... (cache 24 h su Cloudflare Workers).
 * Copyright (c) 2026 NVerlini
 */

import { URL_CLIMA_LIVE } from "./vista.mjs";
import { t } from "./lingua.mjs";

const MESI_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function caricaClimaZona(sv, zona) {
  if (sv.clima[zona]) return sv.clima[zona];
  const r = await fetch(URL_CLIMA_LIVE + "?zona=" + encodeURIComponent(zona), { cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  const d = await r.json();
  if (!Array.isArray(d?.mesi)) throw new Error("formato");
  sv.clima[zona] = d;
  return d;
}

function riempiCorpoClima(corpo, dati, lingua) {
  corpo.replaceChildren();
  const fmt = (v) => (typeof v === "number" ? (lingua === "en" ? v.toFixed(1) : v.toFixed(1).replace(".", ",")) + "°" : "–");
  if (dati.riepilogoAnnuale) {
    const r = dati.riepilogoAnnuale;
    const riep = document.createElement("div");
    riep.className = "clima-riepilogo";
    riep.textContent = t("climaMedia", lingua) + " " + fmt(r.tempMediaC) + " · " + t("climaPioggia", lingua) + " " + r.pioggiaTotaleMm + " mm";
    corpo.appendChild(riep);
  }
  const tab = document.createElement("table");
  tab.className = "tabella-clima";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const h of [t("climaMese", lingua), t("climaMin", lingua), t("climaMed", lingua), t("climaMax", lingua), "mm"]) {
    const th = document.createElement("th");
    th.textContent = h;
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  tab.appendChild(thead);
  const tbody = document.createElement("tbody");
  for (const m of dati.mesi) {
    const tr = document.createElement("tr");
    const nomeMese = lingua === "en" ? (MESI_EN[(m.meseNum ?? 1) - 1] ?? m.mese) : m.mese;
    const annoBreve = typeof m.annoMese === "string" ? " " + m.annoMese.slice(2, 4) : "";
    for (const val of [nomeMese + annoBreve, fmt(m.tempMinC), fmt(m.tempMediaC), fmt(m.tempMaxC), m.pioggiaMm != null ? String(m.pioggiaMm) : "–"]) {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  tab.appendChild(tbody);
  corpo.appendChild(tab);
  const fonte = document.createElement("div");
  fonte.className = "aria-fonte";
  fonte.textContent = "Open-Meteo · ERA5 (CC BY 4.0)";
  corpo.appendChild(fonte);
}

export function disegnaClimaMeteo(meteo, sv, aggiornaLayoutPannelli) {
  meteo.querySelector(".clima-live")?.remove();
  const zona = sv.regione === "monte-livata" ? "monte-livata" : "subiaco";
  const box = document.createElement("details");
  box.className = "clima-live";
  box.open = Boolean(sv.climaAperto);
  const testa = document.createElement("summary");
  testa.className = "clima-testa";
  const titolo = document.createElement("span");
  titolo.className = "aria-titolo";
  titolo.textContent = t("clima12Mesi", sv.lingua);
  const pill = document.createElement("span");
  pill.className = "aria-pill aria-nd";
  pill.textContent = "ERA5";
  const freccia = document.createElement("span");
  freccia.className = "aria-freccia";
  freccia.setAttribute("aria-hidden", "true");
  testa.append(titolo, pill, freccia);
  box.appendChild(testa);
  const corpo = document.createElement("div");
  corpo.className = "clima-corpo";
  box.appendChild(corpo);

  const assicuratiDati = () => {
    if (sv.clima[zona]) {
      riempiCorpoClima(corpo, sv.clima[zona], sv.lingua);
      aggiornaLayoutPannelli();
      return;
    }
    corpo.textContent = t("climaCarica", sv.lingua);
    caricaClimaZona(sv, zona).then((d) => {
      if ((sv.regione === "monte-livata" ? "monte-livata" : "subiaco") !== zona) return;
      riempiCorpoClima(corpo, d, sv.lingua);
      aggiornaLayoutPannelli();
    }).catch(() => {
      corpo.textContent = t("climaNonDisp", sv.lingua);
      aggiornaLayoutPannelli();
    });
  };
  if (box.open) assicuratiDati();
  box.addEventListener("toggle", () => {
    sv.climaAperto = box.open;
    if (box.open) assicuratiDati();
    aggiornaLayoutPannelli();
  });
  meteo.appendChild(box);
}
