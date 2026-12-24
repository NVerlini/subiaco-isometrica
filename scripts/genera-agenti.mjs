#!/usr/bin/env node
// Genera i file statici per agenti IA: web/public/llms.txt, llms-full.txt, dati/agenti.json
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUB = path.join(ROOT, "web/public");
const BASE = "https://nverlini.github.io/subiaco-isometrica/";
export const MCP_URL = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp";
export const MCP_HEALTH_URL = "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/health";
export const MCP_TOOLS = ["cerca_luoghi", "dettaglio_luogo", "meteo_e_aria", "bus_cotral_live", "biodiversita_e_area_protetta", "aerei_live", "neve_livata_live", "impianti_livata_live", "clima_storico"];
const leggi = (f) => JSON.parse(readFileSync(path.join(PUB, "dati", f), "utf8"));

// Esclusi: attività commerciali private
const ESCLUSI_SOTTO = new Set(["Distributore di carburante", "Banca"]);

const CONTATTI = [
  { nome: "Parco Naturale Regionale dei Monti Simbruini", url: "https://www.parcomontisimbruini.it/", telefono: "0774 827221" },
  { nome: "Carabinieri Forestali (emergenze ambientali)", telefono: "1515" },
  { nome: "Regione Lazio · Rete Natura 2000", url: "https://www.regione.lazio.it/cittadini/tutela-ambientale-difesa-suolo/parchi-rete-natura-2000/rete-europea-natura-2000" },
  { nome: "Global Forest Watch · Italia", url: "https://www.globalforestwatch.org/dashboards/country/ITA/" },
];

export function costruisciCatalogo() {
  const info = leggi("info.json"), livata = leggi("info-livata.json"), bio = leggi("biodiversita.json");
  const luoghi = [];
  const idsHot = new Set();
  for (const h of info.hotspot) {
    if (ESCLUSI_SOTTO.has(h.sotto)) continue;
    idsHot.add(h.id);
    const s = info.schede?.[h.id] ?? {};
    const e = info.extra.find((x) => x.id === h.id);
    luoghi.push({ id: h.id, regione: "subiaco", nome: h.nome, categoria: h.categoria,
      descrizione: e?.sottotitolo ?? h.sotto ?? s.descrizione ?? "", deepLink: BASE });
  }
  for (const e of info.extra) {
    if (idsHot.has(e.id)) continue;
    luoghi.push({ id: e.id, regione: "subiaco", nome: e.nome, categoria: e.categoria, descrizione: e.sottotitolo ?? "", deepLink: BASE });
  }
  for (const h of livata.hotspot) {
    const s = livata.schede?.[h.id] ?? {};
    luoghi.push({ id: h.id, regione: "monte-livata", nome: h.nome, categoria: h.categoria,
      descrizione: s.sottotitolo ?? h.sotto ?? s.descrizione ?? "", deepLink: BASE + "?regione=monte-livata" });
  }
  const conta = (r) => luoghi.filter((l) => l.regione === r).length;
  const specie = bio.specie.map((s) => ({ id: s.id, nomeComune: s.nomeComune, nomeScientifico: s.nomeScientifico,
    gruppo: s.gruppo, zona: s.zona, osservazioni: s.osservazioni, licenza: s.licenza, attribuzione: s.attribuzione, link: s.link }));
  return {
    schemaVersion: "1.0",
    progetto: {
      nome: "Subiaco Isometrica", url: BASE,
      descrizione: "Mappa isometrica interattiva dipinta a mano e guida civica aperta di Subiaco (RM), Valle dell'Aniene, Monte Livata e Parco Naturale Regionale dei Monti Simbruini.",
      territorio: ["Subiaco (RM)", "Valle dell'Aniene", "Monte Livata", "Parco Naturale Regionale dei Monti Simbruini"],
      lingue: ["it"],
      licenza: "Dati aperti in sola lettura; ogni fonte mantiene la propria licenza (OpenStreetMap ODbL, Wikidata CC0, Wikimedia Commons e iNaturalist con licenza per file).",
      aggiornatoIl: [info.generato, livata.generato, bio.aggiornatoIl].sort().at(-1),
      guide: { llms: BASE + "llms.txt", llmsFull: BASE + "llms-full.txt" },
      mcp: {
        url: MCP_URL, health: MCP_HEALTH_URL, trasporto: "Streamable HTTP", protocollo: "JSON-RPC 2.0",
        solaLettura: true, tools: MCP_TOOLS,
      },
      mcpPlannedTools: MCP_TOOLS,
    },
    regioni: [
      { id: "subiaco", nome: "Subiaco e Valle dell'Aniene", url: BASE, luoghi: conta("subiaco") },
      { id: "monte-livata", nome: "Monte Livata e Monti Simbruini", url: BASE + "?regione=monte-livata", luoghi: conta("monte-livata") },
    ],
    luoghi,
    biodiversita: {
      fonte: bio.fonte, fonteUrl: bio.fonteUrl, aggiornatoIl: bio.aggiornatoIl,
      osservazioniTotali: bio.osservazioniTotali, specieTotali: bio.specieTotali,
      zone: bio.zone, specieCurate: specie.length, specie,
      nota: "Nessuna coordinata geografica è pubblicata per le specie.",
    },
    areaProtetta: {
      parco: "Parco Naturale Regionale dei Monti Simbruini",
      zps: { codice: "IT6050008", nome: "Monti Simbruini ed Ernici", ettari: 52099, url: "https://www.parcomontisimbruini.it/IT6050008.php" },
      habitat: { codice: "9210*", nome: "Faggeti degli Appennini con Taxus e Ilex", prioritario: true },
      contatti: CONTATTI,
    },
    fontiLive: [
      { id: "meteo", descrizione: "Meteo attuale e previsioni", fonte: "Open-Meteo (CC BY 4.0)", url: "https://open-meteo.com/" },
      { id: "aria", descrizione: "Qualità dell'aria e indice UV", fonte: "Open-Meteo Air Quality / CAMS (CC BY 4.0)", url: "https://open-meteo.com/en/docs/air-quality-api" },
      { id: "bus", descrizione: "Autobus Cotral in tempo reale sulle linee per Subiaco", fonte: "Cotral (dati aperti)", url: "https://www.cotralspa.it/" },
      { id: "satelliti", descrizione: "Posizione in tempo reale della Stazione Spaziale Internazionale (ISS)", fonte: "WhereTheISS.at", url: "https://wheretheiss.at/" },
      { id: "aerei", descrizione: "Aerei in volo in tempo reale sopra Subiaco e i Monti Simbruini", fonte: "adsb.lol / adsb.fi (ADS-B aperto)", url: "https://adsb.lol/" },
    ],
  };
}

const md = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

export function llmsTxt(c) {
  return [
    "# Subiaco Isometrica", "",
    "> " + c.progetto.descrizione + " Dati aperti in sola lettura, in italiano.", "",
    "## Mappa e guide",
    "- [Mappa interattiva](" + BASE + "): Subiaco e Valle dell'Aniene",
    "- [Mappa di Monte Livata](" + BASE + "?regione=monte-livata): Monte Livata e Monti Simbruini",
    "- [Guida completa](" + BASE + "llms-full.txt): tutti i luoghi, biodiversità e area protetta in Markdown",
    "- [Catalogo JSON per agenti IA](" + BASE + "dati/agenti.json): catalogo strutturato (schemaVersion " + c.schemaVersion + ")", "",
    "## Server MCP",
    "- [Endpoint MCP](" + MCP_URL + "): server Model Context Protocol in sola lettura (Streamable HTTP, POST JSON-RPC 2.0)",
    "- [Stato del server](" + MCP_HEALTH_URL + "): metadati e strumenti disponibili",
    "- Strumenti: " + MCP_TOOLS.join(", "), "",
    "## Dati aperti",
    "- [Biodiversità](" + BASE + "dati/biodiversita.json): " + c.biodiversita.specieCurate + " specie curate da iNaturalist",
    "- [Luoghi di Subiaco](" + BASE + "dati/info.json): schede, fonti e foto con licenza",
    "- [Luoghi di Monte Livata](" + BASE + "dati/info-livata.json): piste, sentieri, cime e servizi", "",
    "## Riferimenti istituzionali",
    "- [Parco Naturale Regionale dei Monti Simbruini](https://www.parcomontisimbruini.it/): tel. 0774 827221",
    "- [ZPS IT6050008](https://www.parcomontisimbruini.it/IT6050008.php) e habitat prioritario 9210* (Faggeti degli Appennini con Taxus e Ilex)",
    "- Carabinieri Forestali: 1515",
    "- [Regione Lazio · Rete Natura 2000](https://www.regione.lazio.it/cittadini/tutela-ambientale-difesa-suolo/parchi-rete-natura-2000/rete-europea-natura-2000)",
    "- [Global Forest Watch · Italia](https://www.globalforestwatch.org/dashboards/country/ITA/)", "",
    "## Uso",
    "- Dati aperti in sola lettura; citare le fonti indicate in ogni scheda.",
    "- Foto delle specie con licenza Creative Commons e attribuzione all'autore.",
    "- Nessuna coordinata GPS per le specie, in particolare quelle protette o sensibili.",
    "- Nessuna attività commerciale privata.", "",
  ].join("\n");
}

export function llmsFullTxt(c) {
  const out = ["# Subiaco Isometrica · guida completa", "", "> " + c.progetto.descrizione, "",
    "Mappa: " + BASE + " · Catalogo JSON: " + BASE + "dati/agenti.json · Aggiornato il " + c.progetto.aggiornatoIl, "",
    "## Server MCP", "",
    "- Endpoint MCP (sola lettura, Streamable HTTP): " + MCP_URL,
    "- Stato del server: " + MCP_HEALTH_URL,
    "- Strumenti: " + MCP_TOOLS.join(", "), ""];
  for (const r of c.regioni) {
    out.push("## Luoghi · " + r.nome + " (" + r.luoghi + ")", "", "Apri la mappa: " + r.url, "");
    const perCat = new Map();
    for (const l of c.luoghi.filter((x) => x.regione === r.id)) {
      if (!perCat.has(l.categoria)) perCat.set(l.categoria, []);
      perCat.get(l.categoria).push(l);
    }
    for (const [cat, ls] of [...perCat].sort((a, b) => a[0].localeCompare(b[0], "it"))) {
      out.push("### " + cat, "");
      for (const l of ls) out.push("- **" + md(l.nome) + "**" + (l.descrizione && l.descrizione !== l.nome ? ": " + md(l.descrizione) : ""));
      out.push("");
    }
  }
  const b = c.biodiversita;
  out.push("## Biodiversità dei Monti Simbruini", "",
    b.osservazioniTotali + " osservazioni verificate e " + b.specieTotali + " specie rilevate (" + b.fonte + ", aggiornato il " + b.aggiornatoIl + "). Nessuna coordinata pubblicata.", "");
  for (const [z, info] of Object.entries(b.zone)) {
    out.push("### " + info.etichetta + " (" + info.quota + ")", "");
    for (const g of ["Flora", "Fauna", "Funghi"]) {
      const ss = b.specie.filter((s) => s.zona === z && s.gruppo === g);
      if (!ss.length) continue;
      out.push("**" + g + "**", "");
      for (const s of ss) out.push("- " + s.nomeComune + " (*" + s.nomeScientifico + "*): " + s.osservazioni + " osservazioni · [iNaturalist](" + s.link + ") · foto " + s.licenza);
      out.push("");
    }
  }
  const a = c.areaProtetta;
  out.push("## Area protetta", "",
    "- " + a.parco,
    "- ZPS " + a.zps.codice + " " + a.zps.nome + " (" + a.zps.ettari.toLocaleString("it-IT") + " ha)",
    "- Habitat prioritario " + a.habitat.codice + ": " + a.habitat.nome, "", "### Tutela e contatti ufficiali", "");
  for (const k of a.contatti) out.push("- " + (k.url ? "[" + k.nome + "](" + k.url + ")" : k.nome) + (k.telefono ? ": " + k.telefono : ""));
  out.push("", "## Dati dal vivo", "");
  for (const f of c.fontiLive) out.push("- " + f.descrizione + " · fonte: [" + f.fonte + "](" + f.url + ")");
  out.push("", "## Uso", "", "Dati aperti in sola lettura. Foto con licenza Creative Commons e attribuzione. Nessuna coordinata GPS per le specie. Nessuna attività commerciale privata.", "");
  return out.join("\n");
}

export function genera() {
  const c = costruisciCatalogo();
  writeFileSync(path.join(PUB, "dati/agenti.json"), JSON.stringify(c, null, 2) + "\n");
  writeFileSync(path.join(PUB, "llms.txt"), llmsTxt(c));
  writeFileSync(path.join(PUB, "llms-full.txt"), llmsFullTxt(c));
  return c;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const c = genera();
  console.log("agenti: " + c.luoghi.length + " luoghi, " + c.biodiversita.specie.length + " specie");
}
