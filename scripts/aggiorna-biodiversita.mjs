#!/usr/bin/env node
/**
 * Aggiorna web/public/dati/biodiversita.json interrogando le API pubbliche di iNaturalist
 * (solo osservazioni quality_grade=research, foto con licenza Creative Commons verificata HTTP 200,
 * zero coordinate GPS).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "web/public/dati/biodiversita.json");

const ZONE = [
  {
    id: "subiaco",
    etichetta: "Subiaco e Valle dell'Aniene",
    quota: "400–850 m",
    params: { swlat: 41.90, swlng: 13.06, nelat: 41.95, nelng: 13.13 },
  },
  {
    id: "livata",
    etichetta: "Monte Livata e Faggete",
    quota: "1.300–1.850 m",
    params: { swlat: 41.91, swlng: 13.13, nelat: 41.97, nelng: 13.21 },
  },
];

// Specie esotiche invasive da non mettere in evidenza nella selezione naturalistica
const ESCLUSE = new Set(["Ailanthus altissima", "Robinia pseudoacacia"]);

const LICENZA_CC_RE = /^(cc0|cc-by(?:-[a-z-]+)?)$/i;

function mappaGruppo(iconic) {
  if (iconic === "Plantae") return "Flora";
  if (iconic === "Fungi") return "Funghi";
  if (["Mammalia", "Aves", "Reptilia", "Amphibia", "Insecta", "Arachnida", "Mollusca", "Actinopterygii", "Animalia"].includes(iconic)) {
    return "Fauna";
  }
  return null;
}

function capitalizza(s) {
  if (!s) return "";
  const t = String(s).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "SubiacoIsometrica/1.0 (+https://nverlini.github.io/subiaco-isometrica/)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} per ${url}`);
  return res.json();
}

async function verificaImmagine(url) {
  if (!url || !/^https:\/\//.test(url)) return false;
  try {
    let res = await fetch(url, { method: "HEAD" });
    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, { method: "GET" });
    }
    return res.ok;
  } catch {
    return false;
  }
}

function costruisciUrl(endpoint, params) {
  const u = new URL(`https://api.inaturalist.org/v1/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  }
  return u.toString();
}

async function raccogliZona(zona) {
  const base = { ...zona.params, quality_grade: "research", locale: "it" };
  const [generale, faunaVertebrati, funghi, totaleObs] = await Promise.all([
    fetchJson(costruisciUrl("observations/species_counts", { ...base, per_page: 50 })),
    fetchJson(costruisciUrl("observations/species_counts", { ...base, iconic_taxa: "Mammalia,Aves,Amphibia,Reptilia", per_page: 25 })),
    fetchJson(costruisciUrl("observations/species_counts", { ...base, iconic_taxa: "Fungi", per_page: 12 })),
    fetchJson(costruisciUrl("observations", { ...zona.params, quality_grade: "research", per_page: 0 })),
  ]);

  // Unisci i candidati per taxon.id mantenendo il conteggio migliore
  const perId = new Map();
  for (const lista of [generale.results || [], faunaVertebrati.results || [], funghi.results || []]) {
    for (const r of lista) {
      const t = r?.taxon;
      if (!t || !t.id || !t.name) continue;
      if (ESCLUSE.has(t.name)) continue;
      const gruppo = mappaGruppo(t.iconic_taxon_name);
      if (!gruppo) continue;
      const foto = t.default_photo;
      const lic = foto?.license_code ? String(foto.license_code).trim().toLowerCase() : "";
      if (!lic || !LICENZA_CC_RE.test(lic)) continue;
      const fotoUrl = foto.medium_url || foto.square_url || "";
      if (!fotoUrl) continue;
      const esistente = perId.get(t.id);
      if (!esistente || r.count > esistente.osservazioni) {
        perId.set(t.id, {
          id: Number(t.id),
          nomeComune: capitalizza(t.preferred_common_name) || t.name,
          nomeScientifico: t.name,
          gruppo,
          iconic: t.iconic_taxon_name,
          osservazioni: Number(r.count) || 0,
          zona: zona.id,
          fotoUrl,
          attribuzione: String(foto.attribution || "iNaturalist (CC)").trim(),
          licenza: lic,
          link: `https://www.inaturalist.org/taxa/${t.id}`,
        });
      }
    }
  }

  // Seleziona un mix equilibrato: fino a 7 Flora, 6 Fauna, 2 Funghi -> ~14-15 specie per zona
  const tutti = [...perId.values()];
  const ordina = (a, b) => {
    const aIt = a.nomeComune !== a.nomeScientifico ? 1 : 0;
    const bIt = b.nomeComune !== b.nomeScientifico ? 1 : 0;
    if (bIt !== aIt) return bIt - aIt;
    return b.osservazioni - a.osservazioni;
  };

  const fauna = tutti.filter((s) => s.gruppo === "Fauna").sort((a, b) => {
    const vert = (x) => (["Mammalia", "Aves", "Amphibia", "Reptilia"].includes(x.iconic) ? 1 : 0);
    if (vert(b) !== vert(a)) return vert(b) - vert(a);
    return ordina(a, b);
  });
  const flora = tutti.filter((s) => s.gruppo === "Flora").sort(ordina);
  const funghiLista = tutti.filter((s) => s.gruppo === "Funghi").sort(ordina);

  const scelti = [
    ...fauna.slice(0, 6),
    ...flora.slice(0, 7),
    ...funghiLista.slice(0, 2),
  ];

  // Verifica HTTP 200 su ogni foto
  const verificati = [];
  for (const s of scelti) {
    const ok = await verificaImmagine(s.fotoUrl);
    if (ok) {
      const { iconic: _rimosso, ...pulito } = s;
      verificati.push(pulito);
    }
  }

  return {
    meta: {
      etichetta: zona.etichetta,
      quota: zona.quota,
      osservazioniTotali: Number(totaleObs.total_results) || 0,
      specieTotali: Number(generale.total_results) || 0,
    },
    specie: verificati,
  };
}

async function main() {
  const risultati = await Promise.all(ZONE.map(raccogliZona));
  const zoneMeta = {};
  const specie = [];
  let osservazioniTotali = 0;
  let specieTotali = 0;

  for (let i = 0; i < ZONE.length; i++) {
    const z = ZONE[i];
    const r = risultati[i];
    zoneMeta[z.id] = r.meta;
    osservazioniTotali += r.meta.osservazioniTotali;
    specieTotali += r.meta.specieTotali;
    specie.push(...r.specie);
  }

  const oggi = new Date().toISOString().slice(0, 10);
  const payload = {
    aggiornatoIl: oggi,
    fonte: "iNaturalist · osservazioni verificate",
    fonteUrl: "https://www.inaturalist.org/",
    osservazioniTotali,
    specieTotali,
    zone: zoneMeta,
    specie,
  };

  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Salvato ${path.relative(ROOT, OUT)}: ${specie.length} specie curate, ${osservazioniTotali} osservazioni totali, ${specieTotali} specie rilevate.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
