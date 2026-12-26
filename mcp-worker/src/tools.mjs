import { SITO, ZONE, POLLINI, TTL } from "./config.mjs";
import { fetchJson, ErroreUpstream } from "./upstream.mjs";
import { datiAereiCondivisi, ErroreAerei, MAX_AEREI } from "./aerei.mjs";
import { datiNeveCondivisi, ErroreNeve } from "./neve.mjs";
import { datiClimaCondivisi, ErroreClima } from "./clima.mjs";
import { datiBusCondivisi, ErroreBus } from "./bus.mjs";
import { datiImpiantiCondivisi, ErroreImpianti } from "./impianti.mjs";

export class ErroreParametri extends Error {}

const ANN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const CAMPI_GPS = new Set(["lat", "lon", "lng", "latitude", "longitude", "coords", "coordinate", "coordinates", "geometry", "posizione", "location"]);

export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const regioneZona = (z) => (z === "livata" ? "monte-livata" : z);

export const TOOLS = [
  {
    name: "cerca_luoghi",
    title: "Cerca luoghi",
    description: "Cerca luoghi pubblici di Subiaco e Monte Livata (storia, chiese, monasteri, sentieri, natura, servizi pubblici). Ricerca senza accenti su nome, categoria e descrizione.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      query: { type: "string", maxLength: 100, description: "Testo da cercare (es. 'monastero', 'faggeta')" },
      categoria: { type: "string", maxLength: 60, description: "Categoria (es. Storia, Chiese, Sentieri, Natura)" },
      zona: { type: "string", enum: ["subiaco", "monte-livata"] },
      limite: { type: "integer", minimum: 1, maximum: 30, default: 10 },
    } },
    annotations: ANN,
  },
  {
    name: "dettaglio_luogo",
    title: "Dettaglio luogo",
    description: "Scheda di un luogo per id o nome; per i sentieri aggiunge le metriche reali dal DEM Copernicus (lunghezza, dislivello, quote, tempo stimato).",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      id: { type: "string", maxLength: 80 },
      nome: { type: "string", maxLength: 120 },
    } },
    annotations: ANN,
  },
  {
    name: "meteo_e_aria",
    title: "Meteo e qualità dell'aria",
    description: "Meteo attuale, qualità dell'aria CAMS (EAQI, PM2.5, PM10, NO2, O3), indice UV (attuale e massimo) e pollini europei da Open-Meteo.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      zona: { type: "string", enum: ["subiaco", "monte-livata", "entrambe"], default: "entrambe" },
    } },
    annotations: { ...ANN, idempotentHint: true },
  },
  {
    name: "bus_cotral_live",
    title: "Bus Cotral in tempo reale",
    description: "Bus Cotral in movimento ora nell'area di Subiaco e Valle dell'Aniene (GTFS-RT via BusOne), con linea, direzione, posizione e distanza dal centro di Subiaco.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      limite: { type: "integer", minimum: 1, maximum: 50, default: 20 },
    } },
    annotations: ANN,
  },
  {
    name: "biodiversita_e_area_protetta",
    title: "Biodiversità e area protetta",
    description: "Specie curate dei Monti Simbruini (senza coordinate, a tutela delle specie) e informazioni su Habitat prioritario UE 9210*, ZPS IT6050008 e contatti istituzionali.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      sezione: { type: "string", enum: ["specie", "area-protetta", "tutto"], default: "tutto" },
      zona: { type: "string", enum: ["subiaco", "monte-livata"] },
      gruppo: { type: "string", enum: ["flora", "fauna", "funghi"] },
    } },
    annotations: ANN,
  },
  {
    name: "aerei_live",
    title: "Aerei in volo",
    description: "Aerei in volo ora entro 35 miglia nautiche da Subiaco e dai Monti Simbruini (ADS-B aperto: adsb.lol, riserva adsb.fi), con nominativo, tipo, quota in metri, velocità, rotta e distanza da Subiaco, dal più vicino.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      limite: { type: "integer", minimum: 1, maximum: 40, default: 20 },
    } },
    annotations: ANN,
  },
  {
    name: "neve_livata_live",
    title: "Neve satellitare a Monte Livata",
    description: "Copertura nevosa reale su Monte Livata, Campo dell'Osso e Monna dell'Orso da immagini satellitari NASA GIBS VIIRS (riserva NOAA IMS 1 km e Open-Meteo).",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    annotations: ANN,
  },
  {
    name: "impianti_livata_live",
    title: "Impianti di Monte Livata",
    description: "Stato reale (aperto/chiuso), numero di impianti aperti e altezza neve a Monte Livata dal bollettino neve, con link a livata.it.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    annotations: ANN,
  },
  {
    name: "clima_storico",
    title: "Clima storico ERA5 (12 mesi)",
    description: "Medie mensili reali di temperature (media, minima, massima) e precipitazioni degli ultimi 12 mesi completi per Subiaco o Monte Livata (Open-Meteo ERA5, CC BY 4.0).",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      zona: { type: "string", enum: ["subiaco", "monte-livata"], default: "subiaco" },
    } },
    annotations: ANN,
  },
];

function valida(tool, args) {
  if (args == null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) throw new ErroreParametri("arguments deve essere un oggetto");
  const props = tool.inputSchema.properties;
  for (const [k, v] of Object.entries(args)) {
    const s = props[k];
    if (!s) throw new ErroreParametri(`Parametro non previsto: ${k}`);
    if (v === undefined || v === null) continue;
    if (s.type === "string") {
      if (typeof v !== "string") throw new ErroreParametri(`${k} deve essere una stringa`);
      if (s.maxLength && v.length > s.maxLength) throw new ErroreParametri(`${k} troppo lungo`);
      if (s.enum && !s.enum.includes(v)) throw new ErroreParametri(`${k} deve essere uno tra: ${s.enum.join(", ")}`);
    } else if (s.type === "integer") {
      if (!Number.isInteger(v) || v < s.minimum || v > s.maximum) throw new ErroreParametri(`${k} deve essere un intero tra ${s.minimum} e ${s.maximum}`);
    }
  }
  return args;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Rimuove ricorsivamente qualsiasi campo GPS (guardia di conservazione). */
export function senzaGps(x) {
  if (Array.isArray(x)) return x.map(senzaGps);
  if (x && typeof x === "object") {
    const o = {};
    for (const [k, v] of Object.entries(x)) if (!CAMPI_GPS.has(k.toLowerCase())) o[k] = senzaGps(v);
    return o;
  }
  return x;
}

export function creaTools({ fetchFn = fetch, cache, base = SITO }) {
  const url = (p) => new URL(p, base).href;
  const statico = (p) => cache.ottieni("s:" + p, TTL.statico, () => fetchJson(fetchFn, url(p), { fonte: "dati/" + p.split("/").pop() }));
  const agenti = () => statico("dati/agenti.json");
  /** Link diretto alla scheda del singolo luogo: ?luogo=<id> (e ?regione=monte-livata per Monte Livata). */
  const conDeepLink = (l) => ({
    ...l,
    deepLink: base.replace(/\/+$/, "") + "/?" + (l.regione === "monte-livata" ? "regione=monte-livata&" : "") + "luogo=" + encodeURIComponent(l.id),
  });
  const luoghiPubblici = async () => (await agenti()).luoghi.filter((l) => !l.privato && !/privat/i.test(l.categoria ?? "")).map(conDeepLink);

  const impl = {
    async cerca_luoghi({ query, categoria, zona, limite = 10 }) {
      const q = norm(query), c = norm(categoria);
      let ris = (await luoghiPubblici()).filter((l) =>
        (!zona || l.regione === zona) &&
        (!c || norm(l.categoria).includes(c)) &&
        (!q || norm(`${l.nome} ${l.categoria} ${l.descrizione}`).includes(q)));
      const totale = ris.length;
      return { totale, restituiti: Math.min(totale, limite), luoghi: ris.slice(0, limite) };
    },
    async dettaglio_luogo({ id, nome }) {
      if (!id && !nome) throw new ErroreParametri("Serve almeno uno tra id e nome");
      const luoghi = await luoghiPubblici();
      let l = id ? luoghi.find((x) => x.id === id) : null;
      if (!l && nome) {
        const n = norm(nome);
        l = luoghi.find((x) => norm(x.nome) === n)
          ?? luoghi.find((x) => norm(x.nome).startsWith(n))
          ?? luoghi.find((x) => norm(x.nome).includes(n))
          ?? luoghi.find((x) => n.split(" ").filter((t) => t.length > 2).every((t) => norm(x.nome).includes(t)));
      }
      if (!l) return { trovato: false, messaggio: "Nessun luogo trovato. Prova cerca_luoghi." };
      const out = { trovato: true, luogo: { ...l } };
      if (/^sentiero-/.test(l.id)) {
        const dem = await statico("dati/sentieri-dem.json");
        const s = dem.sentieri?.[l.regione]?.[l.id] ?? Object.values(dem.sentieri ?? {}).map((r) => r[l.id]).find(Boolean);
        if (s) out.metricheDem = {
          lunghezzaKm: s.lunghezzaKm, dislivelloPosM: s.dislivelloPosM, dislivelloNegM: s.dislivelloNegM,
          quotaMinM: s.quotaMinM, quotaMaxM: s.quotaMaxM, tempoMin: s.tempoMin, fonte: dem.fonte, metodo: dem.metodo,
        };
      }
      return out;
    },
    async meteo_e_aria({ zona = "entrambe" }) {
      const punti = zona === "entrambe" ? Object.values(ZONE) : [ZONE[zona]];
      const lat = punti.map((p) => p.lat).join(","), lon = punti.map((p) => p.lon).join(",");
      const ele = punti.map((p) => p.quotaM).join(",");
      const uM = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&elevation=${ele}`
        + "&current=temperature_2m,weather_code,wind_speed_10m&daily=sunrise,sunset&timezone=Europe%2FRome&forecast_days=1";
      const campi = ["european_aqi", "pm10", "pm2_5", "nitrogen_dioxide", "ozone", "uv_index", ...POLLINI.map(([k]) => k)].join(",");
      const uA = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=${campi}`
        + "&hourly=uv_index&daily=uv_index_max&forecast_days=1&timezone=Europe%2FRome";
      const [m, a] = await Promise.all([
        cache.ottieni(uM, TTL.meteo, () => fetchJson(fetchFn, uM, { fonte: "Open-Meteo meteo" })),
        cache.ottieni(uA, TTL.meteo, () => fetchJson(fetchFn, uA, { fonte: "Open-Meteo qualità dell'aria" })),
      ]);
      const lm = Array.isArray(m) ? m : [m], la = Array.isArray(a) ? a : [a];
      return {
        fonte: "Open-Meteo (CC BY 4.0) · CAMS European Air Quality",
        zone: punti.map((p, i) => {
          const c = lm[i]?.current ?? {}, q = la[i]?.current ?? {};
          const pollini = POLLINI.map(([k, n]) => ({ tipo: n, granuliM3: num(q[k]) })).filter((x) => x.granuliM3 !== null);
          return {
            zona: p.id, nome: p.nome, ora: c.time ?? q.time ?? null,
            meteo: { temperaturaC: c.temperature_2m ?? null, codiceMeteo: c.weather_code ?? null, ventoKmh: c.wind_speed_10m ?? null,
              alba: lm[i]?.daily?.sunrise?.[0] ?? null, tramonto: lm[i]?.daily?.sunset?.[0] ?? null },
            aria: { eaqi: num(q.european_aqi), pm2_5: num(q.pm2_5), pm10: num(q.pm10), no2: num(q.nitrogen_dioxide), o3: num(q.ozone), unita: "µg/m³" },
            uv: { attuale: num(q.uv_index), massimoOggi: num(la[i]?.daily?.uv_index_max?.[0]) },
            pollini: { disponibili: pollini.length > 0, valori: pollini, nota: pollini.length ? undefined : "Nessun dato pollini in questa stagione" },
          };
        }),
      };
    },
    async bus_cotral_live({ limite = 20 }) {
      let d;
      try { d = await datiBusCondivisi({ fetchFn, cache, base }); } catch (e) {
        if (e instanceof ErroreBus) throw new ErroreUpstream(e.message, "Cotral GTFS-RT");
        throw e;
      }
      const bus = d.bus.slice(0, limite);
      return {
        fonte: d.fonte, aggiornato: d.aggiornato, totaleFeed: d.totaleFeed,
        conteggio: d.bus.length, bus,
        nota: d.bus.length ? undefined : "Nessun bus Cotral in movimento nell'area in questo momento.",
      };
    },
    async aerei_live({ limite = 20 }) {
      let d;
      try { d = await datiAereiCondivisi({ fetchFn, cache }); } catch (e) {
        if (e instanceof ErroreAerei) throw new ErroreUpstream(e.message, "ADS-B");
        throw e;
      }
      const aerei = d.aerei.slice(0, Math.min(limite, MAX_AEREI));
      return {
        fonte: d.fonte, aggiornato: d.aggiornato, raggioMigliaNautiche: 35, conteggio: aerei.length, aerei,
        nota: aerei.length ? undefined : "Nessun aereo rilevato nell'area in questo momento.",
      };
    },
    async neve_livata_live() {
      try { return await datiNeveCondivisi({ fetchFn, cache }); } catch (e) {
        if (e instanceof ErroreNeve) throw new ErroreUpstream(e.message, "Neve satellitare");
        throw e;
      }
    },
    async impianti_livata_live() {
      try { return await datiImpiantiCondivisi({ fetchFn, cache, base }); } catch (e) {
        if (e instanceof ErroreImpianti) throw new ErroreUpstream(e.message, "Impianti Monte Livata");
        throw e;
      }
    },
    async clima_storico({ zona = "subiaco" }) {
      try { return await datiClimaCondivisi(zona, { fetchFn, cache }); } catch (e) {
        if (e instanceof ErroreClima) throw new ErroreUpstream(e.message, "Open-Meteo ERA5");
        throw e;
      }
    },
    async biodiversita_e_area_protetta({ sezione = "tutto", zona, gruppo }) {
      const a = await agenti(), out = {};
      if (sezione !== "area-protetta") {
        const b = a.biodiversita ?? {};
        const specie = (b.specie ?? []).filter((s) =>
          (!zona || regioneZona(s.zona) === zona) && (!gruppo || norm(s.gruppo) === gruppo));
        out.biodiversita = senzaGps({
          fonte: b.fonte, aggiornatoIl: b.aggiornatoIl, osservazioniTotali: b.osservazioniTotali, specieTotali: b.specieTotali,
          tutela: "Per proteggere le specie non vengono mai fornite coordinate o posizioni.",
          conteggio: specie.length,
          specie: specie.map((s) => ({ ...s, zona: regioneZona(s.zona) })),
        });
      }
      if (sezione !== "specie") out.areaProtetta = senzaGps(a.areaProtetta ?? {});
      return out;
    },
  };

  return {
    async chiama(nome, args) {
      const tool = TOOLS.find((t) => t.name === nome);
      if (!tool) return null;
      return impl[nome](valida(tool, args));
    },
  };
}
