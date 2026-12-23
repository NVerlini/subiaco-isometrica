import { SITO, ZONE, POLLINI, TTL, URL_COTRAL_LIVE, HEADER_BUSONE } from "./config.mjs";
import { fetchJson, ErroreUpstream } from "./upstream.mjs";
import { datiAereiCondivisi, ErroreAerei, MAX_AEREI } from "./aerei.mjs";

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

const distanzaKm = (a1, o1, a2, o2) => {
  const r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};
const azimut = (a1, o1, a2, o2) => {
  const r = Math.PI / 180, y = Math.sin((o2 - o1) * r) * Math.cos(a2 * r);
  const x = Math.cos(a1 * r) * Math.sin(a2 * r) - Math.sin(a1 * r) * Math.cos(a2 * r) * Math.cos((o2 - o1) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
};
const CARD = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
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
  const luoghiPubblici = async () => (await agenti()).luoghi.filter((l) => !l.privato && !/privat/i.test(l.categoria ?? ""));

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
      const [feed, lookup] = await Promise.all([
        cache.ottieni("bus", TTL.bus, () => fetchJson(fetchFn, URL_COTRAL_LIVE, { headers: HEADER_BUSONE, fonte: "Cotral GTFS-RT (BusOne)" })),
        statico("dati/cotral-subiaco.json").catch(() => ({})),
      ]);
      const linee = lookup?.linee ?? {}, fermate = lookup?.fermate ?? {};
      const S = ZONE.subiaco, bus = [];
      for (const e of Array.isArray(feed?.entity) ? feed.entity : []) {
        const v = e?.vehicle, lat = Number(v?.position?.latitude), lon = Number(v?.position?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const routeId = v?.trip?.route_id != null ? String(v.trip.route_id) : "";
        const linea = routeId ? linee[routeId] ?? null : null;
        const d = distanzaKm(S.lat, S.lon, lat, lon);
        if (!(linea ? d <= 85 : d <= 35)) continue;
        const az = azimut(S.lat, S.lon, lat, lon), ts = Number(v?.timestamp ?? feed?.header?.timestamp ?? 0);
        const rotta = Number(v?.position?.bearing), vel = Number(v?.position?.speed), stop = v?.stop_id != null ? String(v.stop_id) : "";
        bus.push({
          id: String(v?.vehicle?.id ?? e?.id ?? routeId), routeId, codiceLinea: linea?.c ?? "",
          linea: linea?.n ?? (routeId ? `Linea ${routeId}` : "Corsa Cotral"), lineaSubiaco: Boolean(linea),
          lat: +lat.toFixed(5), lon: +lon.toFixed(5),
          direzioneGradi: v?.position?.bearing != null && Number.isFinite(rotta) ? rotta : null,
          velocitaKmh: Number.isFinite(vel) && vel > 0 ? Math.round(vel) : null,
          fermata: stop && fermate[stop] ? fermate[stop].n : null,
          distanzaDaSubiacoKm: +d.toFixed(1), posizioneRispettoSubiaco: CARD[Math.round(az / 45) % 8],
          timestamp: ts || null, ora: ts ? new Date(ts * 1000).toISOString() : null,
        });
      }
      bus.sort((x, y) => (x.lineaSubiaco !== y.lineaSubiaco ? (x.lineaSubiaco ? -1 : 1) : x.distanzaDaSubiacoKm - y.distanzaDaSubiacoKm));
      return {
        fonte: "Cotral GTFS-RT via BusOne", aggiornato: new Date().toISOString(), totaleFeed: feed?.entity?.length ?? 0,
        conteggio: bus.length, bus: bus.slice(0, limite),
        nota: bus.length ? undefined : "Nessun bus Cotral in movimento nell'area in questo momento.",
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
