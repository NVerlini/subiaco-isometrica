/**
 * Scena geometrica: edifici estrusi, suolo, acqua, strade, alberi, landmark, impianti.
 * L'estrusione dal suolo aperto (e non dal DSM) segue l'impostazione di scene.ts del riferimento.
 * Copyright (c) 2026 NVerlini
 * Il suolo e la camera condividono la nota MIT in geo.mjs e ground.mjs.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import earcut from "earcut";
import polygonClipping from "polygon-clipping";
import {
  RAW,
  aiutoStadio,
  areaPerId,
  caricaEnv,
  cartellaDerived,
  leggiAltezze,
  leggiAree,
  leggiPipeline,
  opzioni,
  richiediNode24,
} from "./config.mjs";
import {
  pistaPrevista,
  scegliAltezza,
  statoAerialway,
  tipologia,
} from "./altezze.mjs";
import { areaM2, bboxInterseca, centroide, creaQuadro, distanzaAnello, nelPoligono } from "./geo.mjs";
import { ePiantaTorre, separaTorre } from "./torri.mjs";
import { solidiPonte } from "./ponte.mjs";
import { classeVegetazione, avvisiGeometria, testoAvvisi } from "./vegetazione.mjs";
import { meshVuoto, scriviGlb } from "./glb.mjs";
import { ErrorePrevisto } from "./overpass.mjs";
import { edificiDi, eEdificio, idOsm, lineaDi, puntoDi } from "./osm.mjs";
import { COLORI, coloreClasse, linea, riempi, scriviPng, tela, testo } from "./png.mjs";

const LARGHEZZA = {
  motorway: 12, trunk: 10, primary: 8, secondary: 7, tertiary: 6.5,
  unclassified: 5, residential: 5, living_street: 4.5, service: 3.5,
  pedestrian: 5, footway: 1.8, path: 1.4, steps: 2.2, track: 3.2,
  cycleway: 2, bridleway: 2, corridor: 2,
};

function larghezza(tags) {
  const classe = String(tags.highway ?? "").replace(/_link$/, "");
  return LARGHEZZA[classe] ?? LARGHEZZA[tags.highway] ?? 4;
}

function leggi(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function esisteJson(file) {
  if (!existsSync(file)) return null;
  return leggi(file);
}

function campiona(griglia, nx, ny, x0, y0, passo, e, n) {
  const fx = (e - x0) / passo;
  const fy = (n - y0) / passo;
  if (fx < 0 || fy < 0 || fx > nx - 1 || fy > ny - 1) return null;
  const ix = Math.min(nx - 2, Math.floor(fx));
  const iy = Math.min(ny - 2, Math.floor(fy));
  const ax = fx - ix;
  const ay = fy - iy;
  const v = (x, y) => griglia[y * nx + x];
  return (v(ix, iy) * (1 - ax) + v(ix + 1, iy) * ax) * (1 - ay)
    + (v(ix, iy + 1) * (1 - ax) + v(ix + 1, iy + 1) * ax) * ay;
}

function grondaDi(elemento) {
  const quote = [];
  for (const anello of elemento.anelli ?? []) {
    for (const p of anello) {
      if (p[2] != null && p[2] > 200 && p[2] < 2500) quote.push(p[2]);
    }
  }
  if (quote.length < 3) return null;
  return {
    gronda: Math.min(...quote),
    colmo: Math.max(...quote),
    centro: centroide(elemento.anelli[0].map((p) => [p[0], p[1]])),
  };
}

function aggiungiTetto(mesh, anello, basi, tetti, colore) {
  const aperti = anello.slice(0, -1);
  if (aperti.length < 3) return;
  const flat = [];
  for (const p of aperti) flat.push(p[0], p[1]);
  const idx = earcut(flat);
  if (!idx?.length) return;
  const verts = aperti.map((p, i) => [p[0], tetti[i], -p[1]]);
  mesh.aggiungi(verts, colore, idx);
  const muri = [];
  const verticiMuro = [];
  for (let i = 0; i < aperti.length; i++) {
    const j = (i + 1) % aperti.length;
    const a = aperti[i];
    const b = aperti[j];
    const base = verticiMuro.length;
    verticiMuro.push(
      [a[0], basi[i], -a[1]],
      [b[0], basi[j], -b[1]],
      [b[0], tetti[j], -b[1]],
      [a[0], tetti[i], -a[1]],
    );
    muri.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  mesh.aggiungi(verticiMuro, colore, muri);
}

function cono(mesh, e, n, z0, altezza, raggio, colore) {
  const lati = 6;
  const verts = [[e, z0 + altezza, -n]];
  for (let i = 0; i < lati; i++) {
    const a = (i / lati) * Math.PI * 2;
    verts.push([e + Math.cos(a) * raggio, z0, -(n + Math.sin(a) * raggio)]);
  }
  const idx = [];
  for (let i = 0; i < lati; i++) idx.push(0, 1 + i, 1 + ((i + 1) % lati));
  mesh.aggiungi(verts, colore, idx);
}

function scenaArea(area, config, pipeline, altezze) {
  console.log(`scene ${area.id}`);
  const regione = pipeline.regione;
  const quadro = creaQuadro(regione);
  const raw = path.join(RAW, area.id);
  const groundDir = cartellaDerived(area.id, "ground");
  const meta = leggi(path.join(groundDir, "meta.json"));
  const suolo = leggiFloat32(path.join(groundDir, "height.bin"));
  const cover = leggiByte(path.join(groundDir, "landcover.bin"));
  const osm = leggi(path.join(raw, "osm.json"));
  const ctr = leggi(path.join(raw, "ctrn.json"));
  const unvol = esisteJson(path.join(raw, "unvol.json"));
  const unvol2020 = esisteJson(path.join(raw, "unvol-2020.json"));
  const { nx, ny, x0, y0, passoM } = meta;

  const dtm = (e, n) => campiona(suolo, nx, ny, x0, y0, passoM, e, n);

  const landmarkPerOsm = new Map();
  for (const lm of config.landmark) landmarkPerOsm.set(lm.osm, lm);
  const coperture = (ctr.stato === "ok" ? ctr.elementi : []).map(grondaDi).filter(Boolean);
  const volumi2014 = (unvol?.stato === "ok" ? unvol.elementi : []).map((v) => ({ ...v, fonte: v.fonte ?? "dbgt-2014" }));
  const volumi2020 = (unvol2020?.stato === "ok" ? unvol2020.elementi : []).map((v) => ({ ...v, fonte: "dbgt-2020" }));
  const volumi = volumi2014.concat(volumi2020);
  const volumiPerCella = indicizza(volumi);

  const edifici = [];
  const visti = new Set();
  for (const el of osm.elements ?? []) {
    const oid = idOsm(el);
    const lm = landmarkPerOsm.get(oid);
    const volumi = edificiDi(el);
    if (!volumi.length) continue;
    if (!eEdificio(el.tags) && !lm) continue;
    if (lm?.id === "ponte-san-francesco") continue;
    for (const volume of volumi) {
      const anello = volume.anello;
      if (!bboxInterseca(anello, area.bbox)) continue;
      const superficie = areaM2(anello, quadro.piano);
      if (superficie < 12 && !lm) continue;
      const centro = centroide(anello);
      const [ce, cn] = quadro.piano(centro[0], centro[1]);
      const suoloM = dtm(ce, cn);
      const agganciati = volumiEdificio(anello, volumiPerCella, quadro, superficie);
      const perSplit = pesiSullImpronta(anello, agganciati.volumi, quadro);
      for (const vol of perSplit) {
        if (Number.isFinite(vol._e) || !vol.centro) continue;
        const [e, n] = quadro.piano(vol.centro[0], vol.centro[1]);
        vol._e = e;
        vol._n = n;
      }
      const split = separaTorre(perSplit, superficie);
      const unitaM = split.corpo?.h ?? null;
      const fonteVolume = split.corpo?.fonte ?? null;
      const aggancio = agganciati.aggancio;
      let ctrM = null;
      let quotaGronda = null;
      let quotaColmo = null;
      if (unitaM == null) {
        for (const cop of coperture) {
          if (!nelPoligono(cop.centro, anello)) continue;
          if (suoloM == null) continue;
          const h = cop.gronda - suoloM;
          if (ctrM == null || h > ctrM) {
            ctrM = h;
            quotaGronda = cop.gronda;
            quotaColmo = cop.colmo;
          }
        }
      }
      const scelta = scegliAltezza({ tags: el.tags ?? {}, unitaM, ctrM, landmarkId: lm?.id ?? null, altezze });
      const chiave = `${oid}:${centro[0].toFixed(5)}:${centro[1].toFixed(5)}`;
      if (visti.has(chiave)) continue;
      visti.add(chiave);
      edifici.push({
        id: oid,
        nome: el.tags?.name ?? lm?.nome ?? null,
        landmark: lm?.id ?? null,
        tipologia: tipologia(el.tags ?? {}),
        anello,
        buchi: volume.buchi ?? [],
        superficieM2: Math.round(superficie),
        suoloM: suoloM == null ? null : Math.round(suoloM * 10) / 10,
        altezzaM: scelta.altezzaM,
        fonteAltezza: scelta.fonteAltezza,
        fonteVolume: scelta.fonteAltezza === "ctr-unita" ? fonteVolume : null,
        aggancio,
        parti: partiEdificio({ anello, buchi: volume.buchi ?? [], scelta, split, superficie, quadro }),
        quotaGrondaM: quotaGronda,
        quotaColmoM: quotaColmo,
        livelli: el.tags?.["building:levels"] ?? null,
      });
    }
  }

  const integrazione = integraVolumiOrfani(volumi2014, volumi2020, edifici, quadro);
  for (const ed of integrazione.edifici) {
    const centro = centroide(ed.anello);
    const [ce, cn] = quadro.piano(centro[0], centro[1]);
    const suoloM = dtm(ce, cn);
    ed.suoloM = suoloM == null ? null : Math.round(suoloM * 10) / 10;
    edifici.push(ed);
  }

  const strade = [];
  const piste = [];
  const impianti = [];
  const poi = [];
  const alberi = [];
  const ponti = [];
  for (const el of osm.elements ?? []) {
    const tags = el.tags ?? {};
    const oid = idOsm(el);
    const linea = lineaDi(el);
    if (tags.highway && linea && bboxInterseca(linea, area.bbox)) {
      const voce = {
        id: oid,
        nome: tags.name ?? null,
        classe: tags.highway,
        ponte: tags.bridge === "yes",
        larghezzaM: larghezza(tags),
        linea,
        landmark: landmarkPerOsm.get(oid)?.id ?? null,
      };
      strade.push(voce);
      if (voce.landmark === "ponte-san-francesco" || (tags.bridge === "yes" && tags.name)) {
        ponti.push({
          ...voce,
          spessoreM: altezze.ponteSpessoreM,
          nota: voce.landmark === "ponte-san-francesco"
            ? "Arco singolo sulle spalle della spezzata OSM. Il piano non segue il fondovalle. Spessore e freccia non sono misure."
            : voce.landmark ? altezze.notaPonte : null,
        });
      }
    }
    if (tags["piste:type"] && linea && bboxInterseca(linea, area.bbox)) {
      piste.push({
        id: oid,
        nome: tags.name ?? null,
        tipo: tags["piste:type"],
        linea,
      });
    }
    const DISMESSI_LIVATA = new Set(["way/681313709", "way/681313710", "way/903843778", "node/6380223397"]);
    if (tags.aerialway && !DISMESSI_LIVATA.has(oid)) {
      const geometria = linea ?? (puntoDi(el) ? [puntoDi(el)] : null);
      if (geometria && bboxInterseca(geometria, area.bbox)) {
        impianti.push({
          id: oid,
          nome: tags.name ?? null,
          aerialway: tags.aerialway,
          stato: statoAerialway(oid, config.monteLivata),
          geometria,
        });
      }
    }
    if ((tags.amenity || tags.tourism || tags.historic) && tags.name) {
      const punto = puntoDi(el);
      if (punto && punto[1] >= area.bbox[0] && punto[1] <= area.bbox[2] && punto[0] >= area.bbox[1] && punto[0] <= area.bbox[3]) {
        poi.push({
          id: oid,
          nome: tags.name,
          amenity: tags.amenity ?? null,
          tourism: tags.tourism ?? null,
          historic: tags.historic ?? null,
          punto,
        });
      }
    }
    if (tags.natural === "tree" && el.type === "node") {
      const punto = puntoDi(el);
      if (!punto || !bboxInterseca([punto], area.bbox)) continue;
      const [e, n] = quadro.piano(punto[0], punto[1]);
      const suoloM = dtm(e, n);
      if (suoloM == null) continue;
      const hTag = Number(tags.height);
      const suoloArrot = Math.round(suoloM * 10) / 10;
      alberi.push({
        lon: punto[0],
        lat: punto[1],
        altezzaM: Number.isFinite(hTag) && hTag > 0 ? hTag : altezze.alberoDefaultM,
        fonte: Number.isFinite(hTag) && hTag > 0 ? "osm" : "default",
        leafType: tags.leaf_type ?? null,
        classeVegetazione: classeVegetazione({
          worldcover: 0,
          leafType: tags.leaf_type,
          quotaOrtometrica: suoloArrot,
        }),
        raggioM: 2.2,
        suoloM: suoloArrot,
      });
    }
  }

  const boschi = [];
  for (const el of osm.elements ?? []) {
    const tags = el.tags ?? {};
    if (tags.natural !== "wood" && tags.landuse !== "forest") continue;
    if (el.type !== "way" && el.type !== "relation") continue;
    for (const item of edificiDi(el)) {
      if (!item.anello || item.anello.length < 4) continue;
      const c = centroide(item.anello);
      const [e, n] = quadro.piano(c[0], c[1]);
      const suoloGrezzo = dtm(e, n);
      const suoloM = suoloGrezzo == null ? null : Math.round(suoloGrezzo * 10) / 10;
      boschi.push({
        id: idOsm(el),
        leafType: tags.leaf_type ?? null,
        anello: item.anello,
        suoloM,
        classeVegetazione: classeVegetazione({
          worldcover: 10,
          leafType: tags.leaf_type,
          quotaOrtometrica: suoloM,
        }),
      });
    }
  }

  const occupato = new Uint8Array(nx * ny);
  for (const ed of edifici) {
    const parti = ed.parti?.length ? ed.parti : [{ anello: ed.anello }];
    for (const parte of parti) {
      const piano = parte.anello.map(([lon, lat]) => quadro.piano(lon, lat));
      marcaPoligono(occupato, nx, ny, x0, y0, passoM, piano);
    }
  }
  for (const strada of strade) {
    if (["footway", "path", "steps", "cycleway"].includes(strada.classe)) continue;
    const pts = strada.linea.map(([lon, lat]) => quadro.piano(lon, lat));
    const mezzo = Math.max(2, strada.larghezzaM / 2);
    for (let k = 1; k < pts.length; k++) {
      const ax = pts[k - 1][0];
      const ay = pts[k - 1][1];
      const bx = pts[k][0];
      const by = pts[k][1];
      const ix0 = Math.max(0, Math.floor((Math.min(ax, bx) - mezzo - x0) / passoM));
      const ix1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + mezzo - x0) / passoM));
      const iy0 = Math.max(0, Math.floor((Math.min(ay, by) - mezzo - y0) / passoM));
      const iy1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + mezzo - y0) / passoM));
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy || 1;
      for (let iy = iy0; iy <= iy1; iy++) {
        const nord = y0 + iy * passoM;
        for (let ix = ix0; ix <= ix1; ix++) {
          if (occupato[iy * nx + ix]) continue;
          const e = x0 + ix * passoM;
          let t = ((e - ax) * dx + (nord - ay) * dy) / l2;
          t = Math.max(0, Math.min(1, t));
          if (Math.hypot(e - (ax + t * dx), nord - (ay + t * dy)) <= mezzo) occupato[iy * nx + ix] = 2;
        }
      }
    }
  }

  let forestali = 0;
  for (let iy = 1; iy < ny - 1; iy++) {
    for (let ix = 1; ix < nx - 1; ix++) {
      const i = iy * nx + ix;
      const codice = cover[i];
      if (codice !== 10 && codice !== 20) continue;
      if (occupato[i]) continue;
      const e = x0 + ix * passoM;
      const nord = y0 + iy * passoM;
      const suoloM = suolo[i];
      const suoloArrot = Math.round(suoloM * 10) / 10;
      alberi.push({
        lon: null,
        lat: null,
        e,
        n: nord,
        altezzaM: codice === 10 ? altezze.chiomaForestaM : altezze.arbustoM,
        fonte: codice === 10 ? "worldcover-alberi" : "worldcover-arbusti",
        leafType: null,
        classeVegetazione: classeVegetazione({
          worldcover: codice,
          leafType: null,
          quotaOrtometrica: suoloArrot,
        }),
        raggioM: codice === 10 ? 3.2 : 1.4,
        suoloM: suoloArrot,
      });
      forestali++;
    }
  }

  const elementiPrevisti = area.id === "monte-livata" ? [pistaPrevista(config.monteLivata)].filter(Boolean) : [];
  const fonti = { "ctr-unita": 0, "ctr-gronda": 0, "building:levels": 0, "default-tipologia": 0 };
  for (const ed of edifici) fonti[ed.fonteAltezza] = (fonti[ed.fonteAltezza] ?? 0) + 1;
  const torri = edifici.flatMap((ed) => (ed.parti ?? []).filter((p) => p.ruolo === "torre").map((p) => ({
    id: ed.id,
    nome: ed.nome,
    altezzaM: p.altezzaM,
    corpoM: ed.altezzaM,
  })));
  for (const ed of edifici) ed.altezzaVisibileM = altezzaVisibile(ed);
  const da2020 = edifici.filter((ed) => ed.fonteVolume === "dbgt-2020").length;
  const dbgt2014 = edifici.filter((ed) => ed.fonte === "dbgt-2014").length;
  const dbgt2020 = edifici.filter((ed) => ed.fonte === "dbgt-2020").length;

  const landmark = config.landmark.map((lm) => {
    const disegnato = edifici.find((ed) => ed.landmark === lm.id) ?? ponti.find((p) => p.landmark === lm.id);
    const nelBbox = lm.area === area.id || Boolean(disegnato);
    let stato = "fuori-bbox";
    if (disegnato) stato = "disegnato";
    else if (lm.area === area.id) stato = "mancante";
    return {
      id: lm.id,
      nome: lm.nome,
      osm: lm.osm,
      area: lm.area,
      stato,
      altezzaM: disegnato ? altezzaVisibile(disegnato) : null,
      altezzaVisibileM: disegnato ? altezzaVisibile(disegnato) : null,
      altezzaCorpoM: disegnato?.altezzaM ?? null,
      fonteAltezza: disegnato?.fonteAltezza ?? null,
      nelBbox,
    };
  });

  const out = cartellaDerived(area.id, "scene");
  const documento = {
    area: area.id,
    nome: area.nome,
    bbox: area.bbox,
    generato: new Date().toISOString(),
    attribuzioni: [
      "© contributori OpenStreetMap, ODbL",
      "© Regione Lazio, DBGT, CC BY 4.0",
      "Copernicus Sentinel-2, CC BY 4.0, via Geoportale Regione Lazio",
      "Ortofoto AGEA 2023, CC BY 4.0, via Geoportale Regione Lazio",
      "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
      "Copernicus DEM GLO-30 © DLR e Airbus, programma Copernicus dell'Unione Europea",
    ],
    ctr: {
      wfs: { stato: ctr.stato, elementi: ctr.elementi?.length ?? 0, errore: ctr.errore ?? null },
      unita: { stato: unvol?.stato ?? "assente", elementi: volumi2014.length, schema: unvol?.schema ?? null, errore: unvol?.errore ?? null },
      unita2020: { stato: unvol2020?.stato ?? "assente", elementi: volumi2020.length, errore: unvol2020?.errore ?? null },
    },
    conteggi: {
      edifici: edifici.length,
      altezze: fonti,
      torri: torri.length,
      volumi2020: da2020,
      edificiOsm: edifici.length - dbgt2014 - dbgt2020,
      edificiDbgt: dbgt2014 + dbgt2020,
      edificiDbgt2014: dbgt2014,
      edificiDbgt2020: dbgt2020,
      volumiOrfani: integrazione.orfani,
      volumiScartatiPiccoli: integrazione.scartatiPiccoli,
      volumiScartati: integrazione.volumiScartati,
      partiAggiunte: integrazione.partiAggiunte,
      partiDbgt2014: integrazione.partiDbgt2014,
      partiDbgt2020: integrazione.partiDbgt2020,
      edificiConParti: integrazione.edificiConParti,
      corpiAlzati: integrazione.corpiAlzati,
      sogliaVolumiOrfani: SOGLIA_VOLUMI_ORFANI,
      strade: strade.length,
      alberiOsm: alberi.filter((a) => a.fonte === "osm" || a.fonte === "default").length,
      alberiWorldcover: forestali,
      faggeta: alberi.filter((a) => a.classeVegetazione === "faggeta").length + boschi.filter((b) => b.classeVegetazione === "faggeta").length,
      boschi: boschi.length,
      poi: poi.length,
      piste: piste.length,
      impianti: impianti.length,
      ponti: ponti.length,
    },
    edifici,
    strade,
    ponti,
    piste,
    impianti,
    poi,
    boschi,
    alberi: alberi.map((a) => ({
      lat: a.lat,
      lon: a.lon,
      e: a.e ?? null,
      n: a.n ?? null,
      altezzaM: a.altezzaM,
      raggioM: a.raggioM,
      fonte: a.fonte,
      leafType: a.leafType ?? null,
      classeVegetazione: a.classeVegetazione ?? null,
      suoloM: a.suoloM,
    })),
    elementiPrevisti,
    landmark,
  };
  writeFileSync(path.join(out, "scene.json"), JSON.stringify(documento));

  const mesh = meshVuoto();
  aggiungiTerreno(mesh, { nx, ny, x0, y0, passoM, suolo, cover, quadro });
  for (const ed of edifici) {
    for (const parte of ed.parti ?? [{ ruolo: "corpo", anello: ed.anello, altezzaM: ed.altezzaM, buchi: ed.buchi }]) {
      const anello = parte.anello.map(([lon, lat]) => quadro.piano(lon, lat));
      const basi = [];
      const tetti = [];
      for (const [e, n] of anello) {
        const q = dtm(e, n) ?? ed.suoloM ?? meta.quotaMin;
        const z = quadro.suOrtometrico(e, n, q);
        basi.push(z);
        tetti.push(z + parte.altezzaM);
      }
      const colore = parte.ruolo === "torre"
        ? [0.55, 0.32, 0.28]
        : ed.landmark
          ? [0.72, 0.22, 0.18]
          : [0.62, 0.38, 0.3];
      aggiungiTetto(mesh, anello, basi, tetti, colore);
    }
  }
  for (const ponte of ponti) {
    const pts = ponte.linea.map(([lon, lat]) => quadro.piano(lon, lat));
    if (ponte.landmark === "ponte-san-francesco" && pts.length >= 2) {
      const quote = pts.map(([e, n]) => {
        const q = dtm(e, n);
        return q == null ? null : quadro.suOrtometrico(e, n, q);
      });
      if (quote.every((q) => q != null)) {
        const solido = solidiPonte(pts, quote, {
          larghezzaM: ponte.larghezzaM ?? altezze.ponteLarghezzaM,
          spessoreM: ponte.spessoreM ?? altezze.ponteSpessoreM,
          frecciaMaxM: 9,
        });
        for (const faccia of solido.facce) {
          mesh.aggiungi(
            faccia.verts.map(([e, n, z]) => [e, z, -n]),
            faccia.colore,
            [0, 1, 2, 0, 2, 3],
          );
        }
        continue;
      }
    }
    const mezzo = (ponte.larghezzaM ?? altezze.ponteLarghezzaM) / 2;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const px = (-dy / len) * mezzo;
      const py = (dx / len) * mezzo;
      const qa = dtm(ax, ay) ?? meta.quotaMin;
      const qb = dtm(bx, by) ?? meta.quotaMin;
      const za = quadro.suOrtometrico(ax, ay, qa) + altezze.ponteSpessoreM;
      const zb = quadro.suOrtometrico(bx, by, qb) + altezze.ponteSpessoreM;
      const anello = [
        [ax + px, ay + py],
        [bx + px, by + py],
        [bx - px, by - py],
        [ax - px, ay - py],
        [ax + px, ay + py],
      ];
      aggiungiTetto(mesh, anello, [za, zb, zb, za, za], [za + 0.4, zb + 0.4, zb + 0.4, za + 0.4, za + 0.4], [0.25, 0.38, 0.55]);
    }
  }
  const alberiMesh = alberi.length > 6000 ? alberi.filter((_, i) => i % 2 === 0) : alberi;
  for (const albero of alberiMesh) {
    const e = albero.e ?? quadro.piano(albero.lon, albero.lat)[0];
    const n = albero.n ?? quadro.piano(albero.lon, albero.lat)[1];
    const q = dtm(e, n) ?? albero.suoloM;
    if (q == null) continue;
    const z = quadro.suOrtometrico(e, n, q);
    const colore = albero.fonte === "worldcover-arbusti" ? [0.45, 0.58, 0.28] : [0.18, 0.42, 0.22];
    cono(mesh, e, n, z, albero.altezzaM, albero.raggioM, colore);
  }
  const congelato = mesh.congela();
  if (congelato.indici.length > 0) scriviGlb(path.join(out, "scena.glb"), congelato);

  scriviPiano(path.join(out, "anteprima.png"), {
    area, meta, cover, suolo, quadro, edifici, strade, ponti, lineeAcqua: leggi(path.join(groundDir, "features.json")),
  });
  scriviIso(path.join(out, "anteprima-isometrica.png"), {
    meta, suolo, cover, quadro, regione, edifici, dtm,
  });

  const avvisi = avvisiGeometria({ edifici });
  avvisi.volumiOrfani = integrazione.orfani;
  avvisi.sogliaVolumiOrfani = SOGLIA_VOLUMI_ORFANI;
  avvisi.avvisoVolumiOrfani = avvisoVolumiOrfani(integrazione.orfani);
  const report = {
    area: area.id,
    conteggi: documento.conteggi,
    landmark,
    ctr: documento.ctr,
    impianti: impianti.map((i) => ({ id: i.id, nome: i.nome, stato: i.stato, aerialway: i.aerialway })),
    piste: piste.map((p) => ({ id: p.id, nome: p.nome, tipo: p.tipo })),
    elementiPrevisti,
    torri,
    volumi2020: da2020,
    avvisi,
    output: ["scene.json", "anteprima.png", "anteprima-isometrica.png", "scena.glb"],
  };
  writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
  for (const riga of testoAvvisi(avvisi)) console.log(`  ${riga}`);
  console.log(`  edifici ${edifici.length} (OSM ${documento.conteggi.edificiOsm}, DBGT ${dbgt2014 + dbgt2020} di cui 2014 ${dbgt2014} e 2020 ${dbgt2020}; CTR unità ${fonti["ctr-unita"]}, gronda ${fonti["ctr-gronda"]}, livelli ${fonti["building:levels"]}, default ${fonti["default-tipologia"]})`);
  console.log(`  volumi DBGT orfani ${integrazione.orfani}, scartati sotto 12 m² ${integrazione.scartatiPiccoli}`);
  console.log(`  torri staccate dal corpo: ${torri.length}`);
  for (const torre of torri) console.log(`    ${torre.nome ?? torre.id}: corpo ${torre.corpoM} m, torre ${torre.altezzaM} m`);
  console.log(`  alberi OSM ${documento.conteggi.alberiOsm}, WorldCover ${forestali}, strade ${strade.length}`);
  for (const lm of landmark) {
    console.log(`  landmark ${lm.nome}: ${lm.stato}${lm.fonteAltezza ? ` (${lm.fonteAltezza}, ${lm.altezzaM} m)` : ""}`);
  }
  for (const imp of impianti) console.log(`  aerialway ${imp.nome ?? imp.id}: ${imp.stato}`);
  for (const prev of elementiPrevisti) console.log(`  previsto ${prev.nome}: geometria ${prev.geometria}, stato ${prev.stato}`);
  console.log(`  scritto ${out}`);
  return report;
}

function marcaPoligono(mask, nx, ny, x0, y0, passo, piano) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of piano) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  const iy0 = Math.max(0, Math.floor((minY - y0) / passo));
  const iy1 = Math.min(ny - 1, Math.ceil((maxY - y0) / passo));
  for (let iy = iy0; iy <= iy1; iy++) {
    const y = y0 + iy * passo;
    const xs = [];
    for (let i = 0, j = piano.length - 1; i < piano.length; j = i++) {
      const [x1, y1] = piano[i];
      const [x2, y2] = piano[j];
      if ((y1 > y) === (y2 > y)) continue;
      xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const ix0 = Math.max(0, Math.ceil((xs[k] - x0) / passo));
      const ix1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / passo));
      for (let ix = ix0; ix <= ix1; ix++) mask[iy * nx + ix] = 1;
    }
  }
}

function aggiungiTerreno(mesh, ctx) {
  const passo = ctx.passoM * 2;
  const colonne = Math.ceil(((ctx.nx - 1) * ctx.passoM) / passo);
  const righe = Math.ceil(((ctx.ny - 1) * ctx.passoM) / passo);
  const verts = [];
  const quote = [];
  for (let iy = 0; iy <= righe; iy++) {
    for (let ix = 0; ix <= colonne; ix++) {
      const e = ctx.x0 + Math.min(ctx.nx - 1, (ix * passo) / ctx.passoM) * ctx.passoM;
      const n = ctx.y0 + Math.min(ctx.ny - 1, (iy * passo) / ctx.passoM) * ctx.passoM;
      const q = campiona(ctx.suolo, ctx.nx, ctx.ny, ctx.x0, ctx.y0, ctx.passoM, e, n) ?? 0;
      const z = ctx.quadro.suOrtometrico(e, n, q);
      verts.push([e, z, -n]);
      quote.push(q);
    }
  }
  const idx = [];
  const colori = [];
  const stride = colonne + 1;
  for (let iy = 0; iy < righe; iy++) {
    for (let ix = 0; ix < colonne; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (const q of quote) {
    min = Math.min(min, q);
    max = Math.max(max, q);
  }
  const span = Math.max(1, max - min);
  for (const q of quote) {
    const t = (q - min) / span;
    colori.push(0.45 + t * 0.25, 0.55 + (1 - t) * 0.15, 0.32);
  }
  const base = mesh.posizioni.length / 3;
  for (let i = 0; i < verts.length; i++) {
    mesh.posizioni.push(...verts[i]);
    mesh.colori.push(colori[i * 3], colori[i * 3 + 1], colori[i * 3 + 2]);
  }
  for (const id of idx) mesh.indici.push(base + id);
}

function scriviPiano(file, ctx) {
  const { nx, ny, x0, y0, passoM } = ctx.meta;
  const scala = Math.max(2, Math.min(5, Math.floor(1400 / nx)));
  const w = nx * scala;
  const h = ny * scala;
  const t = tela(w, h, COLORI.fondo);
  const cover = ctx.cover;
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const colore = coloreClasse(cover[iy * nx + ix]);
      const yImg = (ny - 1 - iy) * scala;
      for (let dy = 0; dy < scala; dy++) {
        for (let dx = 0; dx < scala; dx++) t.pixel(ix * scala + dx, yImg + dy, colore);
      }
    }
  }
  const aPx = (lon, lat) => {
    const [e, n] = ctx.quadro.piano(lon, lat);
    return [((e - x0) / passoM) * scala, (ny - 1 - (n - y0) / passoM) * scala];
  };
  for (const fiume of ctx.lineeAcqua.acquaLinee ?? []) {
    const pts = fiume.linea.map(([lon, lat]) => aPx(lon, lat));
    for (let i = 1; i < pts.length; i++) linea(t, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], COLORI.acqua, 2);
    if (fiume.nome && pts.length) testo(t, pts[0][0] + 4, pts[0][1] + 4, fiume.nome, COLORI.ponte, 2);
  }
  for (const strada of ctx.strade) {
    if (strada.landmark) continue;
    const pts = strada.linea.map(([lon, lat]) => aPx(lon, lat));
    const spesso = Math.max(1, Math.round(strada.larghezzaM / 4));
    for (let i = 1; i < pts.length; i++) linea(t, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], COLORI.strada, spesso);
  }
  for (const ed of ctx.edifici) {
    const parti = ed.parti?.length ? ed.parti : [{ ruolo: "corpo", anello: ed.anello }];
    for (const parte of parti) {
      const pts = parte.anello.map(([lon, lat]) => aPx(lon, lat));
      const colore = parte.ruolo === "torre" ? [120, 64, 52] : ed.landmark ? COLORI.landmark : COLORI.edificio;
      riempi(t, pts, colore);
    }
    if (ed.landmark && ed.nome) {
      const c = centroide(ed.anello);
      const [x, y] = aPx(c[0], c[1]);
      testo(t, x + 4, y - 16, ed.nome, COLORI.testo, 2);
    }
  }
  for (const ponte of ctx.ponti) {
    const pts = ponte.linea.map(([lon, lat]) => aPx(lon, lat));
    for (let i = 1; i < pts.length; i++) linea(t, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], COLORI.ponte, 3);
    if (ponte.nome && pts.length) testo(t, pts[0][0] + 4, pts[Math.floor(pts.length / 2)][1] - 14, ponte.nome, COLORI.ponte, 2);
  }
  testo(t, 12, 12, ctx.area.id.replaceAll("-", " "), COLORI.testo, 3);
  testo(t, 12, h - 28, "N", COLORI.testo, 3);
  linea(t, 28, h - 36, 28, h - 70, COLORI.testo, 1);
  scriviPng(file, w, h, t.rgb);
}

function scriviIso(file, ctx) {
  const { nx, ny, x0, y0, passoM } = ctx.meta;
  const punti = [];
  const celle = [];
  for (let iy = 0; iy < ny - 2; iy += 2) {
    for (let ix = 0; ix < nx - 2; ix += 2) {
      const e = x0 + ix * passoM;
      const n = y0 + iy * passoM;
      const q = ctx.suolo[iy * nx + ix];
      const z = ctx.quadro.suOrtometrico(e, n, q);
      const px = ctx.quadro.pixel(e, n, z);
      punti.push(px);
      celle.push({ e, n, q, px, classe: ctx.cover[iy * nx + ix] });
    }
  }
  for (const ed of ctx.edifici) {
    for (const parte of ed.parti ?? [{ anello: ed.anello, altezzaM: ed.altezzaM }]) {
      const c = centroide(parte.anello);
      const [e, n] = ctx.quadro.piano(c[0], c[1]);
      const q = ctx.dtm(e, n) ?? ed.suoloM ?? 0;
      const z = ctx.quadro.suOrtometrico(e, n, q) + parte.altezzaM;
      punti.push(ctx.quadro.pixel(e, n, z));
    }
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of punti) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const margine = 36;
  const scala = Math.min(1400 / Math.max(1, maxX - minX), 1000 / Math.max(1, maxY - minY));
  const w = Math.max(64, Math.ceil((maxX - minX) * scala) + margine * 2);
  const h = Math.max(64, Math.ceil((maxY - minY) * scala) + margine * 2);
  const t = tela(w, h, [214, 220, 226]);
  const proietta = (e, n, z) => {
    const [x, y] = ctx.quadro.pixel(e, n, z);
    return [(x - minX) * scala + margine, (y - minY) * scala + margine];
  };
  const heading = (ctx.regione.headingDeg * Math.PI) / 180;
  celle.sort((a, b) => (a.e * Math.sin(heading) + a.n * Math.cos(heading)) - (b.e * Math.sin(heading) + b.n * Math.cos(heading)));
  for (const cella of celle) {
    const z = ctx.quadro.suOrtometrico(cella.e, cella.n, cella.q);
    const p = proietta(cella.e, cella.n, z);
    t.disco(p[0], p[1], Math.max(2, scala * 8), coloreClasse(cella.classe));
  }
  const edifici = ctx.edifici.slice().sort((a, b) => {
    const ca = centroide(a.anello);
    const cb = centroide(b.anello);
    const pa = ctx.quadro.piano(ca[0], ca[1]);
    const pb = ctx.quadro.piano(cb[0], cb[1]);
    return (pa[0] * Math.sin(heading) + pa[1] * Math.cos(heading)) - (pb[0] * Math.sin(heading) + pb[1] * Math.cos(heading));
  });
  for (const ed of edifici) {
    const parti = ed.parti?.length ? ed.parti : [{ ruolo: "corpo", anello: ed.anello, altezzaM: ed.altezzaM }];
    for (const parte of parti) {
      const anello = parte.anello.map(([lon, lat]) => ctx.quadro.piano(lon, lat));
      const tetto = anello.map(([e, n]) => {
        const q = ctx.dtm(e, n) ?? ed.suoloM ?? 0;
        return proietta(e, n, ctx.quadro.suOrtometrico(e, n, q) + parte.altezzaM);
      });
      const piede = anello.map(([e, n]) => {
        const q = ctx.dtm(e, n) ?? ed.suoloM ?? 0;
        return proietta(e, n, ctx.quadro.suOrtometrico(e, n, q));
      });
      const muro = parte.ruolo === "torre" ? [110, 58, 48] : ed.landmark ? [120, 36, 32] : [140, 78, 62];
      const colmo = parte.ruolo === "torre" ? [168, 96, 78] : ed.landmark ? COLORI.landmark : [196, 122, 96];
      for (let i = 0; i < anello.length - 1; i++) {
        riempi(t, [piede[i], piede[i + 1], tetto[i + 1], tetto[i]], muro);
      }
      riempi(t, tetto, colmo);
    }
  }
  testo(t, 12, 12, "ISOMETRICA", COLORI.testo, 3);
  scriviPng(file, w, h, t.rgb);
}

export async function esegui(argv) {
  richiediNode24();
  caricaEnv();
  const config = leggiAree();
  const pipeline = leggiPipeline();
  const altezze = leggiAltezze();
  const opt = opzioni(argv, config.aree);
  if (opt.help) {
    aiutoStadio("scene");
    return;
  }
  console.log("Subiaco Isometrica — scene");
  for (const id of opt.ids) scenaArea(areaPerId(config, id), config, pipeline, altezze);
  console.log("scene completata. Output in data/derived/<area>/scene/.");
}

export function partiEdificio({ anello, buchi, scelta, split, superficie, quadro }) {
  const corpo = {
    ruolo: "corpo",
    anello,
    buchi,
    altezzaM: scelta.altezzaM,
    fonteAltezza: scelta.fonteAltezza,
    areaM2: Number.isFinite(superficie) ? Math.round(superficie) : null,
  };
  const torri = [];
  for (const vol of split.torri ?? []) {
    const pezzi = quadro ? ritagliaSuImpronta(vol.anello, [anello], quadro) : [{
      anello: vol.anello,
      areaM2: vol.areaM2 ?? null,
    }];
    for (const pezzo of pezzi) {
      torri.push({
        ruolo: "torre",
        anello: pezzo.anello,
        buchi: [],
        altezzaM: Math.round(vol.h * 10) / 10,
        fonteAltezza: "ctr-unita",
        fonteVolume: vol.fonte ?? "dbgt-2014",
        areaM2: pezzo.areaM2,
      });
    }
  }
  return [corpo, ...torri];
}

export function altezzaVisibile(ed) {
  const quote = [ed?.altezzaM, ...(ed?.parti ?? []).map((p) => p.altezzaM)].filter((h) => Number.isFinite(h));
  if (!quote.length) return null;
  return Math.round(Math.max(...quote) * 10) / 10;
}

function pesiSullImpronta(anello, volumi, quadro) {
  const piano = pianoDi(anelloAperto(anello), quadro);
  const area = Math.abs(areaSegnata(piano));
  const chiave = (vol) => `${vol.h}:${vol.centro?.[0]}:${vol.centro?.[1]}:${vol.fonte ?? ""}`;
  const gia = new Set((volumi ?? []).map(chiave));
  const misurati = [];
  const visti = new Set();
  for (const vol of volumi ?? []) {
    if (!vol?.anello) continue;
    const vp = pianoDi(anelloAperto(vol.anello), quadro);
    const peso = area > 0 && vp.length >= 3 ? areaIntersezione(vp, piano) : 0;
    const copia = { ...vol, peso };
    misurati.push(copia);
    visti.add(chiave(vol));
  }
  return misurati.filter((vol) => gia.has(chiave(vol)) || (area > 0 && vol.peso / area >= 0.2));
}

function volumiEdificio(anello, celle, quadro, superficie) {
  const piano = anello.map(([lon, lat]) => quadro.piano(lon, lat));
  const stretti = { "dbgt-2014": [], "dbgt-2020": [] };
  const rilassati = { "dbgt-2014": [], "dbgt-2020": [] };
  for (const vol of vicini(celle, anello)) {
    const fonte = vol.fonte === "dbgt-2020" ? "dbgt-2020" : "dbgt-2014";
    if (nelPoligono(vol.centro, anello)) {
      stretti[fonte].push(vol);
      continue;
    }
    const [e, n] = quadro.piano(vol.centro[0], vol.centro[1]);
    const dist = distanzaAnello([e, n], piano);
    const areaOk = !vol.areaM2 || vol.areaM2 < Math.max(80, superficie * 1.6);
    const verticeDentro = vol.anello?.some((p) => nelPoligono(p, anello));
    if (areaOk && (dist <= 6 || verticeDentro)) rilassati[fonte].push(vol);
  }
  let volumi = [];
  let aggancio = null;
  if (stretti["dbgt-2014"].length) { volumi = stretti["dbgt-2014"]; aggancio = "centroide-2014"; }
  else if (stretti["dbgt-2020"].length) { volumi = stretti["dbgt-2020"]; aggancio = "centroide-2020"; }
  else if (rilassati["dbgt-2014"].length) { volumi = rilassati["dbgt-2014"]; aggancio = "vicino-2014"; }
  else if (rilassati["dbgt-2020"].length) { volumi = rilassati["dbgt-2020"]; aggancio = "vicino-2020"; }
  const pianoM = pianoDi(anelloAperto(anello), quadro);
  const area = Math.abs(areaSegnata(pianoM));
  const gia = new Set(volumi);
  if (area > 0) {
    for (const vol of vicini(celle, anello)) {
      if (gia.has(vol) || !vol.anello) continue;
      const vp = pianoDi(anelloAperto(vol.anello), quadro);
      if (vp.length < 3) continue;
      const inter = areaIntersezione(vp, pianoM);
      if (inter / area >= 0.2) volumi.push(vol);
    }
  }
  return { volumi, aggancio };
}

function indicizza(volumi) {
  const celle = new Map();
  for (const vol of volumi) {
    const k = `${Math.floor(vol.centro[0] * 400)}:${Math.floor(vol.centro[1] * 400)}`;
    if (!celle.has(k)) celle.set(k, []);
    celle.get(k).push(vol);
  }
  return celle;
}

function vicini(celle, anello) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of anello) {
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  const fuori = [];
  for (let x = Math.floor(minLon * 400); x <= Math.floor(maxLon * 400); x++) {
    for (let y = Math.floor(minLat * 400); y <= Math.floor(maxLat * 400); y++) {
      const lista = celle.get(`${x}:${y}`);
      if (lista) fuori.push(...lista);
    }
  }
  return fuori;
}

function leggiFloat32(file) {
  const buf = readFileSync(file);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function leggiByte(file) {
  const buf = readFileSync(file);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/** Stessa soglia di superficie delle impronte OSM e della porzione scoperta che diventa una parte. */
export const AREA_MIN_VOLUME_M2 = 12;
/** Due volumi dello stesso rilievo si uniscono se le piante distano al massimo così. */
export const ADIACENZA_VOLUME_M = 1.5;
/** Sopra questo numero di volumi orfani il report avvisa: la copertura OSM non basta. */
export const SOGLIA_VOLUMI_ORFANI = 50;
/** Sopra questa frazione dell'area del volume la pianta è già coperta e non si duplica. */
export const SOVRAPPOSIZIONE_MAX = 0.2;
/** Il corpo intero si alza solo se il volume copre almeno questa quota dell'impronta. */
export const COPERTURA_CORPO = 0.8;
/** Una parte o una torre si aggiunge solo se supera il corpo di almeno così. */
export const SOPRA_CORPO_PARTE_M = 1.5;

export function avvisoVolumiOrfani(orfani, soglia = SOGLIA_VOLUMI_ORFANI) {
  if (!(orfani > soglia)) return null;
  return `attenzione: ${orfani} volumi DBGT non coperti da un edificio già tenuto (soglia ${soglia}). Entrano in scena come edifici dbgt-2014 o dbgt-2020.`;
}

function pianoDi(anello, quadro) {
  return anello.map(([lon, lat]) => quadro.piano(lon, lat));
}

function areaVolume(vol, quadro) {
  if (Number.isFinite(vol.areaM2)) return vol.areaM2;
  if (!vol.anello) return 0;
  return areaM2(vol.anello, quadro.piano);
}

function pianteVicine(a, b, adiacenzaM) {
  for (const p of a) {
    if (distanzaAnello(p, b) <= adiacenzaM) return true;
  }
  for (const p of b) {
    if (distanzaAnello(p, a) <= adiacenzaM) return true;
  }
  return false;
}

export function raggruppaVolumi(volumi, quadro, adiacenzaM = ADIACENZA_VOLUME_M) {
  const n = volumi.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const trova = (i) => {
    let x = i;
    while (parent[x] !== x) x = parent[x];
    parent[i] = x;
    return x;
  };
  const piani = volumi.map((vol) => pianoDi(vol.anello, quadro));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (pianteVicine(piani[i], piani[j], adiacenzaM)) parent[trova(i)] = trova(j);
    }
  }
  const gruppi = new Map();
  for (let i = 0; i < n; i++) {
    const radice = trova(i);
    if (!gruppi.has(radice)) gruppi.set(radice, []);
    gruppi.get(radice).push(volumi[i]);
  }
  return [...gruppi.values()];
}

function edificioDbgt(gruppo, fonte, indice) {
  const principale = gruppo.reduce((a, b) => ((b.areaM2 ?? 0) > (a.areaM2 ?? 0) ? b : a));
  const parti = gruppo.map((vol) => ({
    ruolo: "corpo",
    anello: vol.anello,
    buchi: [],
    altezzaM: Math.round(vol.h * 10) / 10,
    fonteAltezza: "ctr-unita",
    fonteVolume: fonte,
    areaM2: vol.areaM2 ?? null,
  }));
  return {
    id: `${fonte}:${indice}`,
    nome: null,
    landmark: null,
    tipologia: "dbgt",
    anello: principale.anello,
    buchi: [],
    superficieM2: gruppo.reduce((s, vol) => s + (vol.areaM2 ?? 0), 0),
    suoloM: null,
    altezzaM: Math.round(Math.max(...gruppo.map((vol) => vol.h)) * 10) / 10,
    fonteAltezza: "ctr-unita",
    fonteVolume: fonte,
    fonte,
    aggancio: gruppo.length > 1 ? "agglomerato" : "orfano",
    parti,
    quotaGrondaM: null,
    quotaColmoM: null,
    livelli: null,
  };
}

function anelloAperto(anello) {
  if (!anello?.length) return [];
  const a = anello[0];
  const b = anello[anello.length - 1];
  if (anello.length > 1 && a[0] === b[0] && a[1] === b[1]) return anello.slice(0, -1);
  return anello;
}

function areaSegnata(punti) {
  const base = anelloAperto(punti);
  let a = 0;
  for (let i = 0; i < base.length; i++) {
    const p = base[i];
    const q = base[(i + 1) % base.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function anelloMetri(anello, quadro) {
  const piano = pianoDi(anelloAperto(anello), quadro);
  if (piano.length < 3) return null;
  const ring = piano.map((p) => [p[0], p[1]]);
  const a = ring[0];
  const b = ring[ring.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
  return ring;
}

function poligoniDi(multipoligono) {
  const pezzi = [];
  for (const poly of multipoligono ?? []) {
    const outer = poly?.[0];
    if (!outer || outer.length < 4) continue;
    const area = Math.abs(areaSegnata(outer));
    if (area < 0.5) continue;
    pezzi.push({ metri: outer, area });
  }
  return pezzi;
}

function intersezionePoligoni(anelliA, anelliB, quadro) {
  const primi = anelliA.map((a) => anelloMetri(a, quadro)).filter(Boolean);
  const secondi = anelliB.map((a) => anelloMetri(a, quadro)).filter(Boolean);
  if (!primi.length || !secondi.length) return [];
  try {
    let sinistra = [[primi[0]]];
    for (const ring of primi.slice(1)) sinistra = polygonClipping.union(sinistra, [[ring]]);
    let destra = [[secondi[0]]];
    for (const ring of secondi.slice(1)) destra = polygonClipping.union(destra, [[ring]]);
    return poligoniDi(polygonClipping.intersection(sinistra, destra));
  } catch {
    return [];
  }
}

function areaIntersezione(soggetto, clip) {
  if (!soggetto || soggetto.length < 3 || !clip || clip.length < 3) return 0;
  const chiudi = (punti) => {
    const ring = punti.map((p) => [p[0], p[1]]);
    const a = ring[0];
    const b = ring[ring.length - 1];
    if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
    return ring;
  };
  try {
    return poligoniDi(polygonClipping.intersection([[chiudi(soggetto)]], [[chiudi(clip)]]))
      .reduce((s, p) => s + p.area, 0);
  } catch {
    return 0;
  }
}

/** Ritaglio sull'impronta dell'edificio assegnato. Vale anche se i due poligoni non sono convessi. */
export function ritagliaSuImpronta(anello, impronte, quadro) {
  const pezzi = intersezionePoligoni([anello], impronte, quadro);
  return pezzi.map((pezzo) => {
    const anelloLon = pezzo.metri.map(([e, n]) => quadro.daPiano(e, n));
    anelloLon.push(anelloLon[0]);
    return { anello: anelloLon, areaM2: Math.round(pezzo.area * 10) / 10 };
  }).filter((p) => p.areaM2 >= 1);
}

export function frazioneSovrapposizione(anelloVol, anelloAltro, quadro) {
  const a = pianoDi(anelloAperto(anelloVol), quadro);
  const b = pianoDi(anelloAperto(anelloAltro), quadro);
  const propria = Math.abs(areaSegnata(a));
  if (!(propria > 0)) return 0;
  return areaIntersezione(a, b) / propria;
}

function bboxPiano(punti) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of punti) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  return [minX, minY, maxX, maxY];
}

function chiaveAnello(anello) {
  const aperti = anelloAperto(anello);
  let s = "";
  for (const p of aperti) s += `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)};`;
  return s;
}

function anelliEdificio(ed) {
  const lista = [];
  const visti = new Set();
  const aggiungi = (anello) => {
    if (!anello || anello.length < 4) return;
    const chiave = chiaveAnello(anello);
    if (visti.has(chiave)) return;
    visti.add(chiave);
    lista.push(anello);
  };
  aggiungi(ed?.anello);
  for (const parte of ed?.parti ?? []) aggiungi(parte.anello);
  return lista;
}

function indiceEdifici(edifici, quadro) {
  const cella = 48;
  const buckets = new Map();
  for (const ed of edifici) {
    for (const anello of anelliEdificio(ed)) {
      const piano = pianoDi(anelloAperto(anello), quadro);
      if (piano.length < 3) continue;
      const box = bboxPiano(piano);
      const scheda = {
        ed,
        anello,
        piano,
        box,
        principale: anello === ed.anello,
        area: anello === ed.anello
          ? (Math.abs(areaSegnata(piano)) || ed.superficieM2 || 0)
          : Math.abs(areaSegnata(piano)),
      };
      const x0 = Math.floor(box[0] / cella);
      const x1 = Math.floor(box[2] / cella);
      const y0 = Math.floor(box[1] / cella);
      const y1 = Math.floor(box[3] / cella);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const k = `${x}:${y}`;
          const lista = buckets.get(k);
          if (lista) lista.push(scheda);
          else buckets.set(k, [scheda]);
        }
      }
    }
  }
  return { buckets, cella };
}

function schedeVicine(indice, box) {
  const x0 = Math.floor(box[0] / indice.cella);
  const x1 = Math.floor(box[2] / indice.cella);
  const y0 = Math.floor(box[1] / indice.cella);
  const y1 = Math.floor(box[3] / indice.cella);
  const visti = new Set();
  const fuori = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const lista = indice.buckets.get(`${x}:${y}`);
      if (!lista) continue;
      for (const s of lista) {
        if (visti.has(s)) continue;
        if (s.box[2] < box[0] || box[2] < s.box[0] || s.box[3] < box[1] || box[3] < s.box[1]) continue;
        visti.add(s);
        fuori.push(s);
      }
    }
  }
  return fuori;
}

function preparaVolume(vol, quadro) {
  const centro = centroide(vol.anello);
  const piano = pianoDi(anelloAperto(vol.anello), quadro);
  const areaPiano = Math.abs(areaSegnata(piano));
  return {
    ...vol,
    centro,
    piano,
    box: bboxPiano(piano),
    areaPiano,
    areaM2: vol.areaM2 ?? Math.round(areaPiano),
  };
}

/** Una sola misura per volume. Ogni parte degli edifici vicini entra nel confronto. */
function coperturaVolume(vol, indice) {
  const perEd = new Map();
  for (const s of schedeVicine(indice, vol.box)) {
    const inter = vol.areaPiano > 0 ? areaIntersezione(vol.piano, s.piano) : 0;
    const dentro = nelPoligono(vol.centro, s.anello);
    if (inter <= 0 && !dentro) continue;
    let rec = perEd.get(s.ed);
    if (!rec) {
      rec = {
        ed: s.ed,
        inter: 0,
        dentro: false,
        interPrincipale: 0,
        areaPrincipale: 0,
        pianoMigliore: s.piano,
        interMigliore: -1,
      };
      perEd.set(s.ed, rec);
    }
    rec.inter += inter;
    if (dentro) rec.dentro = true;
    if (s.principale) {
      rec.interPrincipale = inter;
      rec.areaPrincipale = s.area;
    }
    if (inter > rec.interMigliore) {
      rec.interMigliore = inter;
      rec.pianoMigliore = s.piano;
    }
  }
  let best = null;
  let seconda = 0;
  for (const rec of perEd.values()) {
    const frazione = vol.areaPiano > 0 ? rec.inter / vol.areaPiano : 0;
    const coperturaEdificio = rec.areaPrincipale > 0 ? rec.interPrincipale / rec.areaPrincipale : 0;
    if (!rec.dentro && !(frazione > SOVRAPPOSIZIONE_MAX)) continue;
    if (!best || rec.inter > best.inter) {
      if (best) seconda = Math.max(seconda, best.frazione);
      best = {
        ed: rec.ed,
        frazione,
        inter: rec.inter,
        coperturaEdificio,
        dentro: rec.dentro,
        pianoMigliore: rec.pianoMigliore,
      };
    } else {
      seconda = Math.max(seconda, frazione);
    }
  }
  if (!best) return null;
  best.condiviso = seconda > SOVRAPPOSIZIONE_MAX;
  return best;
}

function pezziSuEdificio(vol, ed, quadro) {
  return ritagliaSuImpronta(vol.anello, anelliEdificio(ed), quadro);
}

function alzaCorpo(ed, h, fonte) {
  const altezza = Math.round(h * 10) / 10;
  if (!(altezza > (ed.altezzaM ?? 0) + 0.05)) return false;
  ed.altezzaM = altezza;
  ed.fonteAltezza = "ctr-unita";
  ed.fonteVolume = fonte ?? ed.fonteVolume;
  if (!Array.isArray(ed.parti)) ed.parti = [];
  let corpo = ed.parti.find((p) => p.ruolo === "corpo" && p.anello === ed.anello)
    ?? ed.parti.find((p) => p.ruolo === "corpo");
  if (!corpo && ed.anello) {
    corpo = {
      ruolo: "corpo",
      anello: ed.anello,
      buchi: ed.buchi ?? [],
      altezzaM: altezza,
      fonteAltezza: "ctr-unita",
      fonteVolume: fonte ?? null,
      areaM2: ed.superficieM2 ?? null,
    };
    ed.parti.unshift(corpo);
  } else if (corpo) {
    corpo.altezzaM = altezza;
    corpo.fonteAltezza = "ctr-unita";
    corpo.fonteVolume = fonte ?? corpo.fonteVolume;
  }
  return true;
}

function aggiungiParte(ed, vol, ruolo) {
  if (!Array.isArray(ed.parti)) ed.parti = [];
  const altezza = Math.round(vol.h * 10) / 10;
  const gia = ed.parti.find((p) => p.anello === vol.anello || (
    p.ruolo === ruolo
    && p.areaM2 != null
    && vol.areaM2 != null
    && Math.abs(p.areaM2 - vol.areaM2) <= 1
    && Math.abs(p.altezzaM - altezza) <= 0.2
  ));
  if (gia) {
    if (altezza > gia.altezzaM) {
      gia.altezzaM = altezza;
      gia.fonteAltezza = "ctr-unita";
      gia.fonteVolume = vol.fonte ?? gia.fonteVolume;
    }
    return;
  }
  ed.parti.push({
    ruolo,
    anello: vol.anello,
    buchi: [],
    altezzaM: altezza,
    fonteAltezza: "ctr-unita",
    fonteVolume: vol.fonte ?? "dbgt-2014",
    areaM2: vol.areaM2 ?? null,
  });
}

function parteGiaPresente(ed, vol, quadro) {
  for (const parte of ed.parti ?? []) {
    if (!parte.anello || parte.anello === ed.anello) continue;
    if (!(parte.fonteVolume || parte.ruolo === "torre")) continue;
    if (frazioneSovrapposizione(vol.anello, parte.anello, quadro) <= SOVRAPPOSIZIONE_MAX) continue;
    if (vol.h > parte.altezzaM + SOPRA_CORPO_PARTE_M) {
      parte.altezzaM = Math.round(vol.h * 10) / 10;
      parte.fonteAltezza = "ctr-unita";
      parte.fonteVolume = vol.fonte ?? parte.fonteVolume;
    }
    return true;
  }
  return false;
}

function applicaVolumiCoperti(volumi, quadro, stats) {
  for (const vol of volumi) {
    const copertura = vol.copertura;
    if (!copertura) continue;
    const ed = copertura.ed;
    const fonte = vol.fonte === "dbgt-2020" ? "dbgt-2020" : "dbgt-2014";
    const corpo = ed.altezzaM ?? 0;
    if (copertura.coperturaEdificio >= COPERTURA_CORPO && alzaCorpo(ed, vol.h, fonte)) {
      stats.corpiAlzati += 1;
    }
    if (!(vol.h > (ed.altezzaM ?? corpo) + SOPRA_CORPO_PARTE_M)) continue;
    if (parteGiaPresente(ed, vol, quadro)) continue;
    const prima = ed.parti?.length ?? 0;
    const ruolo = ePiantaTorre(vol, ed.superficieM2) ? "torre" : "corpo";
    for (const pezzo of pezziSuEdificio(vol, ed, quadro)) {
      aggiungiParte(ed, { ...vol, anello: pezzo.anello, areaM2: pezzo.areaM2 }, ruolo);
    }
    if ((ed.parti?.length ?? 0) > prima) {
      stats.partiAggiunte += 1;
      if (fonte === "dbgt-2020") stats.partiDbgt2020 += 1;
      else stats.partiDbgt2014 += 1;
      stats.edificiConParti.add(ed);
    }
  }
}

function classificaVolumi(volumi, indice, quadro) {
  const orfani = [];
  const coperti = [];
  let scartatiPiccoli = 0;
  for (const vol of volumi) {
    if (!vol?.anello || !(vol.h > 0)) continue;
    const area = areaVolume(vol, quadro);
    if (area < AREA_MIN_VOLUME_M2) {
      scartatiPiccoli += 1;
      continue;
    }
    const pronto = preparaVolume(vol, quadro);
    const copertura = coperturaVolume(pronto, indice);
    if (copertura) coperti.push({ ...pronto, copertura });
    else orfani.push(pronto);
  }
  return { orfani, coperti, scartatiPiccoli };
}

function statisticheVuote() {
  return {
    partiAggiunte: 0,
    partiDbgt2014: 0,
    partiDbgt2020: 0,
    edificiConParti: new Set(),
    corpiAlzati: 0,
  };
}

/**
 * Edifici OSM già tenuti conservano la pianta. Un volume si assegna al solo
 * edificio con cui si sovrappone di più. Il corpo intero si alza solo se il
 * volume ne copre almeno l'80%. Una parte si aggiunge solo se è più alta del
 * corpo di oltre 1,5 m. Il 2020 non duplica una parte 2014 già presente.
 * Un edificio DBGT che copre più del 20% di uno già tenuto, o ne è coperto
 * per più del 20%, non entra: si tiene il 2020, a parità di fonte il più grande.
 */
function areaAnelli(anelli, quadro) {
  let area = 0;
  for (const anello of anelli) {
    const metri = anelloMetri(anello, quadro);
    if (metri) area += Math.abs(areaSegnata(metri));
  }
  return area;
}

function frazioneReciproca(a, b, quadro) {
  const anelliA = anelliEdificio(a);
  const anelliB = anelliEdificio(b);
  const inter = intersezionePoligoni(anelliA, anelliB, quadro).reduce((s, p) => s + p.area, 0);
  const areaA = areaAnelli(anelliA, quadro);
  const areaB = areaAnelli(anelliB, quadro);
  if (!(areaA > 0) || !(areaB > 0) || !(inter > 0)) return 0;
  return Math.max(inter / areaA, inter / areaB);
}

function bboxGradi(ed) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const anello of anelliEdificio(ed)) {
    for (const p of anello) {
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  return [minX, minY, maxX, maxY];
}

function dedupDbgt(candidati, osm, quadro) {
  const tenuti = osm.map((ed) => ({ ed, box: bboxGradi(ed) }));
  const ordinati = candidati.slice().sort((a, b) => {
    const recenteA = a.fonte === "dbgt-2020" ? 0 : 1;
    const recenteB = b.fonte === "dbgt-2020" ? 0 : 1;
    if (recenteA !== recenteB) return recenteA - recenteB;
    return (b.superficieM2 ?? 0) - (a.superficieM2 ?? 0);
  });
  const scelti = [];
  for (const ed of ordinati) {
    const box = bboxGradi(ed);
    const collide = tenuti.some((altro) => {
      const [ax0, ay0, ax1, ay1] = altro.box;
      if (box[2] < ax0 || ax1 < box[0] || box[3] < ay0 || ay1 < box[1]) return false;
      return frazioneReciproca(ed, altro.ed, quadro) > SOVRAPPOSIZIONE_MAX;
    });
    if (collide) continue;
    scelti.push(ed);
    tenuti.push({ ed, box });
  }
  return scelti;
}

function scartaContenuti(nuovi, esistenti, quadro) {
  const tenuti = [...esistenti];
  const fuori = [];
  for (const ed of nuovi) {
    const centro = centroide(ed.anello);
    const dentro = tenuti.some((altro) => (altro.superficieM2 ?? 0) + 1 >= (ed.superficieM2 ?? 0)
      && anelliEdificio(altro).some((ring) => nelPoligono(centro, ring)
        && frazioneSovrapposizione(ed.anello, ring, quadro) > 0.8));
    if (dentro) continue;
    fuori.push(ed);
    tenuti.push(ed);
  }
  return fuori;
}

export function integraVolumiOrfani(volumi2014, volumi2020, edificiOsm, quadro) {
  const stats = statisticheVuote();
  const prima = classificaVolumi(volumi2014, indiceEdifici(edificiOsm, quadro), quadro);
  applicaVolumiCoperti(prima.coperti, quadro, stats);
  const gruppi2014 = raggruppaVolumi(prima.orfani, quadro);
  const edifici2014 = scartaContenuti(
    gruppi2014.map((gruppo, i) => edificioDbgt(gruppo, "dbgt-2014", i + 1)),
    edificiOsm,
    quadro,
  );
  const dopo = classificaVolumi(
    volumi2020,
    indiceEdifici(edificiOsm.concat(edifici2014), quadro),
    quadro,
  );
  applicaVolumiCoperti(dopo.coperti, quadro, stats);
  const gruppi2020 = raggruppaVolumi(dopo.orfani, quadro);
  const edifici2020 = gruppi2020.map((gruppo, i) => edificioDbgt(gruppo, "dbgt-2020", i + 1));
  const deduplicati = dedupDbgt(edifici2014.concat(edifici2020), edificiOsm, quadro);
  const tenuti2014 = deduplicati.filter((ed) => ed.fonte !== "dbgt-2020");
  const tenuti2020 = deduplicati.filter((ed) => ed.fonte === "dbgt-2020");
  const orfani = prima.orfani.length + dopo.orfani.length;
  const scartatiPiccoli = prima.scartatiPiccoli + dopo.scartatiPiccoli;
  return {
    edifici: tenuti2014.concat(tenuti2020),
    orfani,
    scartatiPiccoli,
    volumiScartati: scartatiPiccoli,
    partiAggiunte: stats.partiAggiunte,
    partiDbgt2014: stats.partiDbgt2014,
    partiDbgt2020: stats.partiDbgt2020,
    edificiConParti: stats.edificiConParti.size,
    corpiAlzati: stats.corpiAlzati,
    avviso: avvisoVolumiOrfani(orfani),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  esegui(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof ErrorePrevisto ? err.message : err.stack || err.message);
    process.exit(1);
  });
}
