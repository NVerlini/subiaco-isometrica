/**
 * Miniature SVG in stile diorama dipinto (ispirate a Mondo Isometrico / Roma Isometrica):
 * - Palette calda e naturale, ombre direzionali morbide, nessun alone adesivo bianco.
 * - Autobus Cotral blu proiettato in 3D isometrico continuo (12,0 m × 2,55 m × 3,25 m)
 *   con camera identica alle tile dipinte (pitch 45°), ISS (109 m) e satelliti (16 m).
 * Copyright (c) 2026 NVerlini
 */

const SQRT1_2 = Math.SQRT1_2;

// Dimensioni fisiche reali di un pullman extraurbano Cotral (metri)
const BUS_L = 12.0;
const BUS_W = 2.55;
const BUS_H_BASE = 0.36;
const BUS_H_TETTO = 3.16;
const BUS_H_CLIMA = 3.50;

// ViewBox 64×64 centrato sul punto di contatto a terra (0,0,0) -> (32,32), scala 4 unità/metro (copre 16 m × 16 m)
const VB = 64;
const CX = 32;
const CY = 32;
const SCALA_M = 4.0;

// Direzione del sole nello spazio camera (caldo da alto-sinistra-fronte, coerente con le tile di Subiaco)
const SOLE = [-0.52, -0.32, 0.79];

/**
 * Converte la rotta geografica del bus (0° = N, 90° = E) e l'heading della camera
 * in uno dei 6 orientamenti isometrici discreti (mantenuto per compatibilità).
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

function mixRgb(c1, c2, t) {
  const f = Math.max(0, Math.min(1, t));
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * f);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * f);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * f);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function coloreBluCotral(nx, ny) {
  const lum = nx * SOLE[0] + ny * SOLE[1]; // circa in [-0.62, +0.62]
  const t = (lum + 0.62) / 1.24;
  return mixRgb([15, 71, 133], [43, 118, 184], t);
}

function puntiSvg(lista) {
  return lista.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

/**
 * Genera in tempo reale un pullman Cotral 3D proiettato isometricamente per qualsiasi angolo
 * continuo `angoloRadianti` relativo alla camera (0 = via dalla camera/alto, π/2 = destra,
 * π = verso la camera/basso, 3π/2 = sinistra).
 *
 * Il centro del viewBox (32, 32) corrisponde esattamente al punto di appoggio delle ruote
 * sull'asfalto (0, 0, 0), così `translate(-50%, -50%)` ancora il bus sulla carreggiata.
 * `larghezzaPx` è la lunghezza fisica su schermo del bus (12 m reali).
 */
export function svgBusIsometrico(angoloRadianti = Math.PI * 0.75, larghezzaPx = 48) {
  const theta = Number.isFinite(angoloRadianti) ? angoloRadianti : Math.PI * 0.75;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const busPx = Math.max(3, Number(larghezzaPx) || 48);
  // Il viewBox copre 16 m (64 unità a 4 u/m), mentre il bus è lungo 12 m -> scala 16/12
  const svgDim = Number((busPx * (16 / BUS_L)).toFixed(2));

  // Proiezione esatta della camera isometrica (pitch 45°):
  // l = lungo l'asse del bus (+avanti), w = destra (+dritta), h = altezza (+su)
  const proj = (l, w, h) => {
    const X = l * sinT + w * cosT;
    const Y = l * cosT - w * sinT;
    const sx = CX + X * SCALA_M;
    const sy = CY - (Y + h) * SQRT1_2 * SCALA_M;
    return [sx, sy];
  };

  const quad = (p0, p1, p2, p3) => puntiSvg([proj(...p0), proj(...p1), proj(...p2), proj(...p3)]);

  const hl = BUS_L / 2;   // 6.0 m
  const hw = BUS_W / 2;   // 1.275 m
  const hlTop = hl - 0.22; // leggero profilo aerodinamico del muso in alto
  const hlBackTop = -hl + 0.08;

  const parti = [];

  // 1. Ombra morbida proiettata sull'asfalto (direzione opposta al sole)
  const ombraOffX = 0.68;
  const ombraOffY = 0.52;
  const projOmbra = (l, w) => {
    const X = l * sinT + w * cosT + ombraOffX;
    const Y = l * cosT - w * sinT + ombraOffY;
    return [CX + X * SCALA_M, CY - Y * SQRT1_2 * SCALA_M];
  };
  const ombraPts = puntiSvg([
    projOmbra(-hl - 0.15, -hw - 0.1),
    projOmbra(hl + 0.15, -hw - 0.1),
    projOmbra(hl + 0.15, hw + 0.1),
    projOmbra(-hl - 0.15, hw + 0.1),
  ]);
  parti.push(`<polygon points="${ombraPts}" fill="rgba(28,22,16,0.34)"/>`);

  // Contatto scuro sotto il telaio per ancorare visivamente il mezzo all'asfalto
  const basePts = quad([-hl + 0.2, -hw + 0.1, 0.05], [hl - 0.2, -hw + 0.1, 0.05], [hl - 0.2, hw - 0.1, 0.05], [-hl + 0.2, hw - 0.1, 0.05]);
  parti.push(`<polygon points="${basePts}" fill="rgba(18,22,26,0.42)"/>`);

  // 2. Fiancata visibile (destra se sinT > 0, sinistra se sinT < 0)
  // Normale destra R = (cosT, -sinT), visibile verso camera (-Y) quando -sinT < 0 -> sinT > 0
  // Normale sinistra -R = (-cosT, sinT), visibile quando sinT < 0
  if (Math.abs(sinT) > 1e-3) {
    const lato = sinT > 0 ? 1 : -1;
    const wLato = lato * hw;
    const nx = lato * cosT;
    const ny = -lato * sinT;
    const fillFiancata = coloreBluCotral(nx, ny);

    // Scocca principale
    parti.push(`<polygon data-parte="fiancata" points="${quad(
      [-hl, wLato, BUS_H_BASE],
      [hl, wLato, BUS_H_BASE],
      [hlTop, wLato, BUS_H_TETTO],
      [hlBackTop, wLato, BUS_H_TETTO],
    )}" fill="${fillFiancata}" stroke="#0e3254" stroke-width="0.6" stroke-linejoin="round"/>`);

    // Fascia avorio e azzurro Cotral lungo la fiancata
    parti.push(`<polygon points="${quad(
      [-hl + 0.15, wLato, 1.14],
      [hl - 0.12, wLato, 1.14],
      [hl - 0.15, wLato, 1.38],
      [-hl + 0.15, wLato, 1.38],
    )}" fill="#ede6d8" opacity="0.9"/>`);
    parti.push(`<polygon points="${quad(
      [-hl + 0.15, wLato, 1.38],
      [hl - 0.15, wLato, 1.38],
      [hl - 0.18, wLato, 1.56],
      [-hl + 0.15, wLato, 1.56],
    )}" fill="#6cb2e4" opacity="0.92"/>`);

    // Fascia finestrini scuri passeggeri + montanti + riflessi cielo
    parti.push(`<polygon points="${quad(
      [-5.35, wLato, 1.72],
      [5.05, wLato, 1.72],
      [4.95, wLato, 2.74],
      [-5.30, wLato, 2.74],
    )}" fill="#1b2d3e"/>`);

    for (const xm of [-3.2, -1.1, 1.0, 3.1]) {
      const a = proj(xm, wLato, 1.72);
      const b = proj(xm, wLato, 2.74);
      parti.push(`<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="#101d29" stroke-width="0.65"/>`);
    }
    // Riflessi chiari morbidi sui vetri
    parti.push(`<polygon points="${quad(
      [-4.8, wLato, 1.85], [-3.7, wLato, 1.85], [-4.1, wLato, 2.62], [-5.0, wLato, 2.62],
    )}" fill="#97ccf0" opacity="0.22"/>`);
    parti.push(`<polygon points="${quad(
      [1.4, wLato, 1.85], [2.6, wLato, 1.85], [2.2, wLato, 2.62], [1.2, wLato, 2.62],
    )}" fill="#97ccf0" opacity="0.22"/>`);

    // Ruote (anteriore e posteriore) sul lato visibile
    for (const xr of [-3.55, 3.55]) {
      const [rx, ry] = proj(xr, wLato * 0.98, 0.44);
      const rRx = Math.max(1.1, 2.2 * Math.abs(sinT) + 0.75);
      const rRy = 2.05;
      parti.push(`<ellipse cx="${rx.toFixed(2)}" cy="${ry.toFixed(2)}" rx="${rRx.toFixed(2)}" ry="${rRy.toFixed(2)}" fill="#1b1f24"/>`);
      parti.push(`<ellipse cx="${rx.toFixed(2)}" cy="${ry.toFixed(2)}" rx="${(rRx * 0.42).toFixed(2)}" ry="${(rRy * 0.44).toFixed(2)}" fill="#93a0ac"/>`);
    }
  }

  // 3. Frontale (visibile quando cosT < 0, cioè il muso punta verso la camera)
  //    oppure Posteriore (visibile quando cosT > 0, cioè il bus si allontana)
  if (cosT < -1e-3) {
    const fillFronte = coloreBluCotral(sinT, cosT);
    parti.push(`<polygon data-parte="frontale" points="${quad(
      [hl, -hw, BUS_H_BASE],
      [hl, hw, BUS_H_BASE],
      [hlTop, hw, BUS_H_TETTO],
      [hlTop, -hw, BUS_H_TETTO],
    )}" fill="${fillFronte}" stroke="#0e3254" stroke-width="0.6" stroke-linejoin="round"/>`);

    // Parabrezza panoramico scuro + riflesso
    const lMidB = hl - 0.08;
    const lMidT = hlTop + 0.04;
    parti.push(`<polygon data-parte="parabrezza" points="${quad(
      [lMidB, -1.08, 1.46],
      [lMidB, 1.08, 1.46],
      [lMidT, 1.04, 2.60],
      [lMidT, -1.04, 2.60],
    )}" fill="#1c3247"/>`);
    parti.push(`<polygon points="${quad(
      [lMidB, -0.94, 1.58],
      [lMidB, -0.15, 1.58],
      [lMidT, -0.42, 2.50],
      [lMidT, -0.96, 2.50],
    )}" fill="#a7d4f2" opacity="0.26"/>`);

    // Display LED destinazione caldo sopra il parabrezza
    parti.push(`<polygon points="${quad(
      [lMidT, -0.90, 2.66],
      [lMidT, 0.90, 2.66],
      [hlTop, 0.88, 2.96],
      [hlTop, -0.88, 2.96],
    )}" fill="#182430"/>`);
    parti.push(`<polygon data-parte="display" points="${quad(
      [lMidT, -0.78, 2.72],
      [lMidT, 0.78, 2.72],
      [hlTop, 0.76, 2.90],
      [hlTop, -0.76, 2.90],
    )}" fill="#f8e7af"/>`);

    // Calandra e due fari anteriori luminosi
    parti.push(`<polygon points="${quad(
      [hl, -0.56, 0.56], [hl, 0.56, 0.56], [hl, 0.56, 0.92], [hl, -0.56, 0.92],
    )}" fill="#12273c"/>`);
    parti.push(`<polygon data-parte="faro" points="${quad(
      [hl, -1.08, 0.64], [hl, -0.68, 0.64], [hl, -0.68, 0.94], [hl, -1.08, 0.94],
    )}" fill="#fff4c8"/>`);
    parti.push(`<polygon data-parte="faro" points="${quad(
      [hl, 0.68, 0.64], [hl, 1.08, 0.64], [hl, 1.08, 0.94], [hl, 0.68, 0.94],
    )}" fill="#fff4c8"/>`);
  } else if (cosT > 1e-3) {
    const fillRetro = coloreBluCotral(-sinT, -cosT);
    parti.push(`<polygon data-parte="posteriore" points="${quad(
      [-hl, -hw, BUS_H_BASE],
      [-hl, hw, BUS_H_BASE],
      [hlBackTop, hw, BUS_H_TETTO],
      [hlBackTop, -hw, BUS_H_TETTO],
    )}" fill="${fillRetro}" stroke="#0e3254" stroke-width="0.6" stroke-linejoin="round"/>`);

    // Lunotto posteriore e griglia motore
    parti.push(`<polygon points="${quad(
      [hlBackTop, -1.00, 1.96],
      [hlBackTop, 1.00, 1.96],
      [hlBackTop, 0.98, 2.74],
      [hlBackTop, -0.98, 2.74],
    )}" fill="#1b2d3e"/>`);
    parti.push(`<polygon points="${quad(
      [-hl, -0.78, 0.64], [-hl, 0.78, 0.64], [-hl, 0.78, 1.18], [-hl, -0.78, 1.18],
    )}" fill="#102940"/>`);

    // Due fanali posteriori rossi
    parti.push(`<polygon data-parte="fanale" points="${quad(
      [-hl, -1.08, 0.74], [-hl, -0.70, 0.74], [-hl, -0.70, 1.04], [-hl, -1.08, 1.04],
    )}" fill="#de4335"/>`);
    parti.push(`<polygon data-parte="fanale" points="${quad(
      [-hl, 0.70, 0.74], [-hl, 1.08, 0.74], [-hl, 1.08, 1.04], [-hl, 0.70, 1.04],
    )}" fill="#de4335"/>`);
  }

  // 4. Tetto sunlit (sempre visibile dall'alto)
  parti.push(`<polygon data-parte="tetto" points="${quad(
    [hlBackTop, -hw, BUS_H_TETTO],
    [hlTop, -hw, BUS_H_TETTO],
    [hlTop, hw, BUS_H_TETTO],
    [hlBackTop, hw, BUS_H_TETTO],
  )}" fill="#5295cc" stroke="#184770" stroke-width="0.55" stroke-linejoin="round"/>`);

  // Unità clima 3D sul tetto (leggermente arretrata rispetto al muso per distinguere subito fronte/retro)
  const acL0 = -2.4, acL1 = 1.6, acW = 0.72;
  if (Math.abs(sinT) > 1e-3) {
    const latoAc = sinT > 0 ? acW : -acW;
    parti.push(`<polygon points="${quad(
      [acL0, latoAc, BUS_H_TETTO], [acL1, latoAc, BUS_H_TETTO],
      [acL1, latoAc, BUS_H_CLIMA], [acL0, latoAc, BUS_H_CLIMA],
    )}" fill="#c8c3b8" stroke="#6f8496" stroke-width="0.35"/>`);
  }
  if (cosT < -1e-3) {
    parti.push(`<polygon points="${quad(
      [acL1, -acW, BUS_H_TETTO], [acL1, acW, BUS_H_TETTO],
      [acL1, acW, BUS_H_CLIMA], [acL1, -acW, BUS_H_CLIMA],
    )}" fill="#d5d0c6" stroke="#6f8496" stroke-width="0.35"/>`);
  } else if (cosT > 1e-3) {
    parti.push(`<polygon points="${quad(
      [acL0, -acW, BUS_H_TETTO], [acL0, acW, BUS_H_TETTO],
      [acL0, acW, BUS_H_CLIMA], [acL0, -acW, BUS_H_CLIMA],
    )}" fill="#bab5aa" stroke="#6f8496" stroke-width="0.35"/>`);
  }
  parti.push(`<polygon data-parte="clima" points="${quad(
    [acL0, -acW, BUS_H_CLIMA], [acL1, -acW, BUS_H_CLIMA],
    [acL1, acW, BUS_H_CLIMA], [acL0, acW, BUS_H_CLIMA],
  )}" fill="#eae5dc" stroke="#6f8496" stroke-width="0.45" stroke-linejoin="round"/>`);

  return `<svg class="iso-bus-svg" viewBox="0 0 ${VB} ${VB}" width="${svgDim}" height="${svgDim}" aria-hidden="true">${parti.join("")}</svg>`;
}

const ANGOLI_ORIENTAMENTO = {
  n: 0,
  ne: Math.PI * 0.25,
  se: Math.PI * 0.75,
  s: Math.PI,
  so: Math.PI * 1.25,
  no: Math.PI * 1.75,
};

/**
 * Wrapper retrocompatibile: genera lo stesso autobus Cotral 3D isometrico
 * a partire da un orientamento discreto ("n", "ne", "se", "s", "so", "no").
 */
export function svgBusCotral(orientamento = "se", larghezzaPx = 48) {
  const ang = ANGOLI_ORIENTAMENTO[orientamento] ?? ANGOLI_ORIENTAMENTO.se;
  return svgBusIsometrico(ang, larghezzaPx);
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

/** Apertura alare tipica di un aereo di linea (m), per la scala sulla mappa. */
export const APERTURA_AEREO_M = 36;

/**
 * Aereo di linea visto dall'alto, muso verso l'alto a 0°, ruotato di angoloSchermo gradi in senso orario
 * (angolo relativo alla camera: rotta geografica − heading). Colori coerenti con il diorama dipinto.
 */
export function svgAereo(angoloSchermo = 0, dimensionePx = 26) {
  const ang = Number.isFinite(angoloSchermo) ? angoloSchermo : 0;
  const dim = Math.max(12, Number(dimensionePx) || 26);
  return '<svg class="iso-aereo-svg" viewBox="0 0 64 64" width="' + dim.toFixed(1) + '" height="' + dim.toFixed(1) + '" aria-hidden="true" focusable="false">'
    + '<g transform="rotate(' + ang.toFixed(1) + ' 32 32)">'
    + '<ellipse cx="33.5" cy="35" rx="22" ry="15" fill="rgba(20,16,12,0.18)"/>'
    + '<path d="M32 4 C34.6 4 36 8.5 36 14 L36 25 L58 37.5 L58 42 L36 35.5 L36 49 L43 54.5 L43 57.5 L32 54.8 L21 57.5 L21 54.5 L28 49 L28 35.5 L6 42 L6 37.5 L28 25 L28 14 C28 8.5 29.4 4 32 4 Z" fill="#f4efe4" stroke="#3b4a5a" stroke-width="1.6" stroke-linejoin="round"/>'
    + '<path d="M32 6.5 C33.6 6.5 34.4 9.5 34.4 13.5 L29.6 13.5 C29.6 9.5 30.4 6.5 32 6.5 Z" fill="#5b8fc4"/>'
    + '<path d="M30.4 17 L30.4 50" stroke="#c9bfae" stroke-width="0.9"/>'
    + '<circle cx="22.5" cy="34.6" r="1.9" fill="#8a2f2f"/><circle cx="41.5" cy="34.6" r="1.9" fill="#8a2f2f"/>'
    + '</g></svg>';
}
