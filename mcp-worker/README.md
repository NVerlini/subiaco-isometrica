# Subiaco Isometrica · Server MCP (sola lettura)

Server **Model Context Protocol** (Streamable HTTP, JSON-RPC 2.0, protocollo `2025-03-26`) per Cloudflare Workers, piano gratuito. Nessuna dipendenza, nessun secret, solo dati pubblici in sola lettura. Gli agenti IA possono interrogare la mappa [Subiaco Isometrica](https://nverlini.github.io/subiaco-isometrica/) (guida per agenti: [llms.txt](https://nverlini.github.io/subiaco-isometrica/llms.txt)).

## Endpoint

| Metodo | Percorso | Cosa fa |
|---|---|---|
| `POST` | `/mcp` | Endpoint MCP (JSON-RPC 2.0) |
| `GET` | `/`, `/health` | Metadati del server in JSON |
| `GET` | `/api/aerei` | Aerei in volo ora entro 35 miglia nautiche da Subiaco e dai Monti Simbruini (ADS-B aperto: adsb.lol, riserva adsb.fi, seconda riserva OpenSky Network), JSON in cache per 15 s |
| `OPTIONS` | qualsiasi | Preflight CORS |

Il server è online su `https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp` (stato: `https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/health`, aerei: `https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/api/aerei`).

## I 6 tool

Tutti hanno `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`.

1. **`cerca_luoghi`**: cerca luoghi pubblici (anche senza accenti). Parametri: `query`, `categoria`, `zona` (`subiaco` | `monte-livata`), `limite` (predefinito 10, massimo 30).
2. **`dettaglio_luogo`**: scheda per `id` o `nome`. Per i sentieri aggiunge le metriche dal DEM Copernicus: lunghezza, dislivello D+/D−, quote minima e massima, tempo stimato.
3. **`meteo_e_aria`**: meteo attuale, qualità dell'aria CAMS (EAQI, PM2.5, PM10, NO₂, O₃), indice UV (attuale e massimo del giorno) e pollini europei da Open-Meteo. `zona`: `subiaco` | `monte-livata` | `entrambe` (predefinito).
4. **`bus_cotral_live`**: bus Cotral in movimento ora nell'area di Subiaco e Valle dell'Aniene (GTFS-RT via BusOne), con linea, direzione, posizione, distanza da Subiaco e orario. Se non ci sono bus in corsa restituisce una lista vuota.
5. **`biodiversita_e_area_protetta`**: specie curate dei Monti Simbruini (filtri `zona` e `gruppo` `flora` | `fauna` | `funghi`) e informazioni su Habitat prioritario UE 9210*, ZPS IT6050008 e contatti istituzionali (Parco Naturale Regionale dei Monti Simbruini, Carabinieri Forestali 1515, Regione Lazio Natura 2000). `sezione`: `specie` | `area-protetta` | `tutto`. **Per tutelare le specie non vengono mai fornite coordinate.**

6. **`aerei_live`**: aerei in volo ora entro 35 miglia nautiche da Subiaco e dai Monti Simbruini (ADS-B aperto), con nominativo, tipo, quota in metri, velocità, rotta e distanza da Subiaco, dal più vicino. Parametro `limite` (predefinito 20, massimo 40).

Ogni risposta include le intestazioni di sicurezza `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` e `Permissions-Policy: geolocation=(), camera=(), microphone=`. Le richieste POST su `/mcp` oltre 64 KiB ricevono HTTP 413. Se le fonti ADS-B non rispondono, `/api/aerei` restituisce HTTP 502 con un JSON di errore e la lista degli aerei vuota.

Cache: 15 min per i dati statici, 5 min per Open-Meteo, 30 s per i bus, 15 s per gli aerei. Timeout di 8 s verso ogni fonte. Se una fonte live non risponde, il tool restituisce `isError: true` con un messaggio chiaro.

## Esempi curl

```bash
URL=https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp

curl -s $URL -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'

curl -s $URL -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

curl -s $URL -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"cerca_luoghi","arguments":{"query":"monastero","zona":"subiaco"}}}'

curl -s $URL -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"meteo_e_aria","arguments":{"zona":"monte-livata"}}}'
```

## Collegarlo a un client MCP

**Cursor** (`~/.cursor/mcp.json`) o qualsiasi client che supporti HTTP remoto:

```json
{ "mcpServers": { "subiaco-isometrica": { "url": "https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp" } } }
```

**Claude**: Impostazioni → Connettori → *Aggiungi connettore personalizzato* e incolla l'URL `/mcp`. Per Claude Desktop con soli server locali: `npx mcp-remote https://subiaco-isometrica-mcp.nicolaverlini.workers.dev/mcp`.

## Sviluppo e deploy

```bash
node --test mcp-worker/test/*.test.mjs    # test (MCP_LIVE=0 salta lo smoke test in rete)
cd mcp-worker && npx wrangler dev          # prova in locale
cd mcp-worker && npx wrangler deploy       # pubblica su Cloudflare (piano gratuito)
```
