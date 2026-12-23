export const SITO = "https://nverlini.github.io/subiaco-isometrica/";
export const PROTOCOLLI = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const PROTOCOLLO_DEFAULT = "2025-03-26";
export const SERVER_INFO = { name: "subiaco-isometrica-mcp", title: "Subiaco Isometrica MCP", version: "1.0.0" };
export const URL_COTRAL_LIVE = "https://proxy.busone.app/cotral/gtfs-rt/vehicle-positions.json";
export const HEADER_BUSONE = { "X-BusOne-Client": "subiaco-isometrica", "X-BusOne-Use": "nonprofit" };
export const TTL = { statico: 15 * 60_000, meteo: 5 * 60_000, bus: 30_000 };
export const TIMEOUT_MS = 8000;
export const ZONE = {
  subiaco: { id: "subiaco", nome: "Subiaco", lat: 41.926, lon: 13.095, quotaM: 408 },
  "monte-livata": { id: "monte-livata", nome: "Monte Livata", lat: 41.946, lon: 13.168, quotaM: 1400 },
};
export const POLLINI = [
  ["alder_pollen", "Ontano"], ["birch_pollen", "Betulla"], ["grass_pollen", "Graminacee"],
  ["mugwort_pollen", "Artemisia"], ["olive_pollen", "Olivo"], ["ragweed_pollen", "Ambrosia"],
];
