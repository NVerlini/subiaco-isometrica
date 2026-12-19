/**
 * Miniature SVG in stile diorama dipinto (ispirate a Mondo Isometrico / Roma Isometrica):
 * - Palette calda e naturale, ombre direzionali morbide, nessun alone adesivo bianco.
 * - Autobus Cotral blu (12 m reali), ISS (109 m) e satelliti (16 m) scalabili 1:1 con lo zoom.
 * Copyright (c) 2026 NVerlini
 */

/**
 * Converte la rotta geografica del bus (0° = N, 90° = E) e l'heading della camera
 * in uno dei 4 orientamenti isometrici su schermo: "ne", "se", "so", "no".
 */
export function orientamentoBusIsometrico(rottaDeg, headingDeg = 0) {
  const r = Number.isFinite(rottaDeg) ? rottaDeg : 90;
  const ang = (((r - headingDeg) % 360) + 360) % 360;
  if (ang >= 335 || ang < 25) return "n";
  if (ang < 95) return "ne";
  if (ang < 155) return "se";
  if (ang < 205) return "s";
  if (ang < 275) return "so";
  return "no";
}

/**
 * Autobus Cotral in miniatura isometrica dipinta (proporzioni reali 12 m × 2,55 m × 3,3 m).
 * larghezzaPx controlla la dimensione reale su schermo in base allo zoom della mappa.
 */
export function svgBusCotral(orientamento = "se", larghezzaPx = 48) {
  const w = Math.max(6, Number(larghezzaPx) || 48);
  const h = Number((w * (32 / 52)).toFixed(2));
  const wStr = Number(w.toFixed(2));
  const specchia = orientamento === "so" || orientamento === "no";
  const anteriore = orientamento === "se" || orientamento === "so";
  const trasf = specchia ? ' transform="translate(52 0) scale(-1 1)"' : "";

  if (orientamento === "s" || orientamento === "n") {
    // Vista isometrica quasi verticale per strade orientate alto-basso sullo schermo
    const versoGiu = orientamento === "s";
    const hVert = Number((w * 0.92).toFixed(2));
    const wVert = Number((w * 0.48).toFixed(2));
    if (versoGiu) {
      return `<svg class="iso-bus-svg" viewBox="0 0 26 48" width="${wVert}" height="${hVert}" aria-hidden="true">
        <ellipse cx="14" cy="27" rx="9" ry="18.5" fill="rgba(34,26,18,0.32)"/>
        <!-- Fiancata destra in ombra -->
        <path d="M18.5 7 L21 10 L21 41 L18.5 43.5 Z" fill="#134675"/>
        <!-- Tetto lungo sunlit + clima avorio -->
        <rect x="6.5" y="5" width="12" height="31" rx="2.6" fill="#4f90c6" stroke="#184770" stroke-width="0.65"/>
        <rect x="8.8" y="13" width="7.4" height="12" rx="1.4" fill="#e5e1d8" stroke="#6f879c" stroke-width="0.5"/>
        <!-- Frontale rivolto in basso con parabrezza e fari -->
        <path d="M6.5 34.5 L18.5 34.5 L19.2 43.2 Q12.5 45.2 5.8 43.2 Z" fill="#2b72b0" stroke="#103659" stroke-width="0.65"/>
        <path d="M7.6 35.6 L17.4 35.6 L17.8 40.0 L7.2 40.0 Z" fill="#1d2d3d"/>
        <path d="M8.4 36.2 L12 36.2 L11 39.2 L8.0 39.2 Z" fill="#a8d4f2" opacity="0.28"/>
        <rect x="7.4" y="41.4" width="2.5" height="1.2" rx="0.4" fill="#f7e8b5"/>
        <rect x="15.1" y="41.4" width="2.5" height="1.2" rx="0.4" fill="#f7e8b5"/>
      </svg>`;
    }
    return `<svg class="iso-bus-svg" viewBox="0 0 26 48" width="${wVert}" height="${hVert}" aria-hidden="true">
      <ellipse cx="14" cy="25" rx="9" ry="18.5" fill="rgba(34,26,18,0.32)"/>
      <path d="M18.5 7 L21 10 L21 41 L18.5 43.5 Z" fill="#134675"/>
      <!-- Tetto lungo sunlit + clima -->
      <rect x="6.5" y="5" width="12" height="31" rx="2.6" fill="#4f90c6" stroke="#184770" stroke-width="0.65"/>
      <rect x="8.8" y="13" width="7.4" height="12" rx="1.4" fill="#e5e1d8" stroke="#6f879c" stroke-width="0.5"/>
      <!-- Posteriore rivolto in basso con lunotto e fanali rossi -->
      <path d="M6.5 34.5 L18.5 34.5 L18.8 42.8 L6.2 42.8 Z" fill="#1a5e9a" stroke="#103659" stroke-width="0.65"/>
      <rect x="7.8" y="35.6" width="9.4" height="3.2" rx="0.5" fill="#1d2d3d"/>
      <rect x="7.4" y="40.2" width="2.4" height="1.2" rx="0.4" fill="#c94032"/>
      <rect x="15.2" y="40.2" width="2.4" height="1.2" rx="0.4" fill="#c94032"/>
    </svg>`;
  }

  if (anteriore) {
    return `<svg class="iso-bus-svg" viewBox="0 0 52 32" width="${wStr}" height="${h}" aria-hidden="true">
      <g${trasf}>
        <!-- Ombra direzionale morbida sul manto stradale -->
        <path d="M5 19.8 L35 28.6 L46.5 24.4 L16.5 15.8 Z" fill="rgba(34,26,18,0.34)"/>
        <!-- Ruote scure -->
        <ellipse cx="16.5" cy="23.4" rx="3.1" ry="3.3" fill="#1d2024"/>
        <ellipse cx="16.5" cy="23.4" rx="1.2" ry="1.4" fill="#9ea8b2"/>
        <ellipse cx="33.2" cy="27.4" rx="3.2" ry="3.4" fill="#1d2024"/>
        <ellipse cx="33.2" cy="27.4" rx="1.2" ry="1.4" fill="#9ea8b2"/>
        <!-- Fiancata blu Cotral naturale (toni pittorici) -->
        <path d="M7.5 11.2 L35.5 18.4 L35.5 27.2 L7.5 19.8 Z" fill="#1a5e9a" stroke="#103659" stroke-width="0.65" stroke-linejoin="round"/>
        <!-- Fascia azzurro tenue e avorio -->
        <path d="M7.8 17.0 L35.2 24.1 L35.2 25.5 L7.8 18.4 Z" fill="#ebe4d7" opacity="0.88"/>
        <path d="M7.8 16.0 L35.2 23.1 L35.2 24.1 L7.8 17.0 Z" fill="#6aaee0"/>
        <!-- Frontale illuminato -->
        <path d="M35.5 18.4 L44.2 15.3 L44.2 24.0 L35.5 27.2 Z" fill="#2b72b0" stroke="#103659" stroke-width="0.65" stroke-linejoin="round"/>
        <!-- Tetto sunlit + unita clima avorio -->
        <path d="M7.5 11.2 L16.2 8.2 L44.2 15.3 L35.5 18.4 Z" fill="#4f90c6" stroke="#184770" stroke-width="0.6" stroke-linejoin="round"/>
        <path d="M18.6 11.1 L23.0 9.6 L33.2 12.2 L28.8 13.7 Z" fill="#e5e1d8" stroke="#6f879c" stroke-width="0.5" stroke-linejoin="round"/>
        <!-- Finestrini scuri con riflessi morbidi -->
        <path d="M9.4 12.5 L33.8 18.8 L33.8 22.4 L9.4 16.1 Z" fill="#1d2d3d"/>
        <path d="M14.8 13.9 V17.5 M20.6 15.4 V19.0 M26.4 16.9 V20.5 M31.2 18.1 V21.7" stroke="#111d29" stroke-width="0.8"/>
        <path d="M10.8 13.4 L13.8 14.2 L12.6 16.4 L10.0 15.7 Z M22.0 16.3 L25.2 17.1 L24.0 19.3 L21.4 18.6 Z" fill="#8bc2ea" opacity="0.24"/>
        <!-- Parabrezza -->
        <path d="M36.5 18.9 L43.3 16.5 L43.3 20.9 L36.5 23.3 Z" fill="#20364b"/>
        <path d="M37.3 19.4 L40.3 18.3 L39.0 21.8 L37.0 22.5 Z" fill="#a8d4f2" opacity="0.28"/>
        <!-- Fari caldi -->
        <ellipse cx="37.9" cy="24.8" rx="1.1" ry="0.8" fill="#f7e8b5"/>
        <ellipse cx="42.8" cy="23.1" rx="1.0" ry="0.75" fill="#f7e8b5"/>
      </g>
    </svg>`;
  }

  return `<svg class="iso-bus-svg" viewBox="0 0 52 32" width="${wStr}" height="${h}" aria-hidden="true">
    <g${trasf}>
      <path d="M5.5 24.4 L17 28.6 L47 19.8 L35.5 15.8 Z" fill="rgba(34,26,18,0.34)"/>
      <ellipse cx="21.5" cy="26.4" rx="3.2" ry="3.4" fill="#1d2024"/>
      <ellipse cx="21.5" cy="26.4" rx="1.2" ry="1.4" fill="#9ea8b2"/>
      <ellipse cx="37.2" cy="22.1" rx="3.0" ry="3.2" fill="#1d2024"/>
      <ellipse cx="37.2" cy="22.1" rx="1.1" ry="1.3" fill="#9ea8b2"/>
      <path d="M16.5 18.4 L44.5 11.2 L44.5 19.8 L16.5 27.2 Z" fill="#1a5e9a" stroke="#103659" stroke-width="0.65" stroke-linejoin="round"/>
      <path d="M16.8 24.1 L44.2 17.0 L44.2 18.4 L16.8 25.5 Z" fill="#ebe4d7" opacity="0.88"/>
      <path d="M16.8 23.1 L44.2 16.0 L44.2 17.0 L16.8 24.1 Z" fill="#6aaee0"/>
      <path d="M7.8 15.3 L16.5 18.4 L16.5 27.2 L7.8 24.0 Z" fill="#134675" stroke="#103659" stroke-width="0.65" stroke-linejoin="round"/>
      <path d="M7.8 15.3 L35.8 8.2 L44.5 11.2 L16.5 18.4 Z" fill="#4f90c6" stroke="#184770" stroke-width="0.6" stroke-linejoin="round"/>
      <path d="M19.0 12.2 L29.2 9.6 L33.6 11.1 L23.4 13.7 Z" fill="#e5e1d8" stroke="#6f879c" stroke-width="0.5" stroke-linejoin="round"/>
      <path d="M18.2 18.8 L42.6 12.5 L42.6 16.1 L18.2 22.4 Z" fill="#1d2d3d"/>
      <path d="M23.4 17.4 V21.0 M29.2 15.9 V19.5 M35.0 14.4 V18.0 M39.8 13.2 V16.8" stroke="#111d29" stroke-width="0.8"/>
      <path d="M9.0 16.8 L15.2 19.0 L15.2 21.6 L9.0 19.4 Z" fill="#1d2d3d"/>
      <rect x="8.8" y="21.7" width="1.9" height="1.2" rx="0.4" fill="#c94032"/>
      <rect x="13.4" y="23.3" width="1.9" height="1.2" rx="0.4" fill="#c94032"/>
    </g>
  </svg>`;
}

/**
 * Stazione Spaziale Internazionale (ISS) illustrata in tono pittorico caldo,
 * scalata proporzionalmente alla mappa (apertura reale 109 m).
 */
export function svgIss(angoloSchermo = 0, dimensionePx = 56) {
  const rot = Number.isFinite(angoloSchermo) ? Math.round(angoloSchermo) : 0;
  const dim = Number(Math.max(12, Number(dimensionePx) || 56).toFixed(1));
  return `<svg class="iso-iss-svg" viewBox="0 0 68 68" width="${dim}" height="${dim}" aria-hidden="true">
    <defs>
      <radialGradient id="iss-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fff6df" stop-opacity="0.45"/>
        <stop offset="65%" stop-color="#e3be7a" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="#e3be7a" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="iss-scia" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#fff4d6" stop-opacity="0"/>
        <stop offset="100%" stop-color="#fff4d6" stop-opacity="0.65"/>
      </linearGradient>
    </defs>
    <circle cx="34" cy="34" r="22" fill="url(#iss-glow)"/>
    <g transform="rotate(${rot} 34 34)">
      <line x1="34" y1="39" x2="34" y2="65" stroke="url(#iss-scia)" stroke-width="1.4" stroke-dasharray="3 3" stroke-linecap="round"/>
      <g fill="#c68f48" stroke="#5e3d17" stroke-width="0.7">
        <rect x="8" y="19" width="5.5" height="12.5" rx="0.8"/>
        <rect x="8" y="34.5" width="5.5" height="12.5" rx="0.8"/>
        <rect x="15.5" y="19" width="5.5" height="12.5" rx="0.8"/>
        <rect x="15.5" y="34.5" width="5.5" height="12.5" rx="0.8"/>
        <rect x="47" y="19" width="5.5" height="12.5" rx="0.8"/>
        <rect x="47" y="34.5" width="5.5" height="12.5" rx="0.8"/>
        <rect x="54.5" y="19" width="5.5" height="12.5" rx="0.8"/>
        <rect x="54.5" y="34.5" width="5.5" height="12.5" rx="0.8"/>
      </g>
      <rect x="7" y="31.7" width="54" height="2.6" rx="1" fill="#d8d4cb" stroke="#475059" stroke-width="0.65"/>
      <rect x="31.3" y="23.5" width="5.4" height="19" rx="2.4" fill="#f1ede3" stroke="#475059" stroke-width="0.75"/>
      <rect x="26.5" y="29.5" width="15" height="6.8" rx="2.2" fill="#e2ddd2" stroke="#475059" stroke-width="0.7"/>
      <circle cx="34" cy="33" r="1.6" fill="#7aa6ce" stroke="#364654" stroke-width="0.5"/>
    </g>
  </svg>`;
}

/**
 * Satellite illustrato in tono pittorico naturale, scalato proporzionalmente alla mappa (~16 m reali).
 */
export function svgSatellite(angoloSchermo = 0, dimensionePx = 22, mini = false) {
  const rot = Number.isFinite(angoloSchermo) ? Math.round(angoloSchermo) : 0;
  if (mini) {
    return `<svg class="iso-sat-mini" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <g transform="rotate(-30 10 10)">
        <rect x="1.5" y="7.5" width="6" height="5" rx="0.7" fill="#2c6096" stroke="#163554" stroke-width="0.8"/>
        <rect x="12.5" y="7.5" width="6" height="5" rx="0.7" fill="#2c6096" stroke="#163554" stroke-width="0.8"/>
        <rect x="7.8" y="6.8" width="4.4" height="6.4" rx="1" fill="#c89a4e" stroke="#634517" stroke-width="0.8"/>
      </g>
    </svg>`;
  }
  const dim = Number(Math.max(7, Number(dimensionePx) || 22).toFixed(1));
  return `<svg class="iso-sat-svg" viewBox="0 0 48 48" width="${dim}" height="${dim}" aria-hidden="true">
    <defs>
      <radialGradient id="sat-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#f2f6fa" stop-opacity="0.45"/>
        <stop offset="65%" stop-color="#9cbce0" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="#9cbce0" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="sat-scia" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#edf3fa" stop-opacity="0"/>
        <stop offset="100%" stop-color="#edf3fa" stop-opacity="0.6"/>
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="15" fill="url(#sat-glow)"/>
    <g transform="rotate(${rot} 24 24)">
      <line x1="24" y1="28" x2="24" y2="45" stroke="url(#sat-scia)" stroke-width="1.3" stroke-dasharray="2.5 2.5" stroke-linecap="round"/>
      <rect x="5" y="19.5" width="13.5" height="8" rx="1" fill="#2c6096" stroke="#153252" stroke-width="0.8"/>
      <rect x="29.5" y="19.5" width="13.5" height="8" rx="1" fill="#2c6096" stroke="#153252" stroke-width="0.8"/>
      <path d="M9.5 19.8 V27.2 M14 19.8 V27.2 M5.3 23.5 H18.2 M34 19.8 V27.2 M38.5 19.8 V27.2 M29.8 23.5 H42.7" stroke="#85b2de" stroke-width="0.5" opacity="0.65"/>
      <line x1="18.5" y1="23.5" x2="29.5" y2="23.5" stroke="#c8ced4" stroke-width="1.5"/>
      <rect x="20.4" y="18.8" width="7.2" height="9.4" rx="1.4" fill="#c89a4e" stroke="#614217" stroke-width="0.8"/>
      <path d="M21.8 18.2 Q24 14.8 26.2 18.2" fill="none" stroke="#ece8df" stroke-width="1" stroke-linecap="round"/>
      <circle cx="24" cy="15.9" r="0.9" fill="#f7f4ec"/>
    </g>
  </svg>`;
}
