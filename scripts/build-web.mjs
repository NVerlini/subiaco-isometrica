/**
 * Build statico del viewer in web/dist.
 * TILES_PUBLIC_URL vuoto: le tile sono sulla stessa origine (percorsi relativi).
 * BASE_PATH è il prefisso di GitHub Pages, per esempio /subiaco-isometrica.
 * ANALYTICS_SCRIPT_URL (opzionale, disattivato per default): script esterno senza cookie (es. GoatCounter/Umami).
 * npm run dev non usa queste variabili: in locale le tile restano in data/.
 * Copyright (c) 2026 NVerlini
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import { ROOT, caricaEnv, richiediNode24 } from "../pipeline/src/config.mjs";
import { ErrorePrevisto } from "../pipeline/src/overpass.mjs";
import { normalizzaUrlPubblico } from "./publish-tiles.mjs";
import { aggiornaDaData, controllaLimite, copiaPiramide, copiaRegioniExtra, preparaPiramide } from "./tile-sito.mjs";

export function normalizzaBasePath(valore) {
  if (valore == null) return "";
  let testo = String(valore).trim();
  if (!testo || testo === "/") return "";
  if (!testo.startsWith("/")) {
    throw new ErrorePrevisto("BASE_PATH deve essere un percorso che inizia con /.");
  }
  testo = testo.replace(/\/+$/, "");
  if (!/^\/[A-Za-z0-9._/-]+$/.test(testo) || testo.includes("..") || testo.includes("//")) {
    throw new ErrorePrevisto(`BASE_PATH non ammesso: ${valore}`);
  }
  return testo;
}

/** Valida un URL HTTPS opzionale per analytics senza cookie; vuoto se assente. */
export function normalizzaAnalyticsUrl(valore) {
  if (valore == null) return "";
  const testo = String(valore).trim();
  if (!testo) return "";
  let parsed;
  try {
    parsed = new URL(testo);
  } catch {
    throw new ErrorePrevisto(`ANALYTICS_SCRIPT_URL non valido: ${valore}`);
  }
  if (parsed.protocol !== "https:") {
    throw new ErrorePrevisto("ANALYTICS_SCRIPT_URL deve usare https://.");
  }
  return parsed.href;
}

/** Impronta breve (SHA-256, 8 caratteri esadecimali) per forzare il rinnovo della cache a ogni deploy. */
export function impronta(contenuto) {
  return createHash("sha256").update(contenuto).digest("hex").slice(0, 8);
}

/** Aggiunge ?v=<impronta> a stile.css e app.js nell'HTML costruito. */
export function htmlConVersioni(html, versioni = {}) {
  let out = html;
  if (versioni.css) out = out.replaceAll('href="stile.css"', 'href="stile.css?v=' + versioni.css + '"');
  if (versioni.js) out = out.replaceAll('src="app.js"', 'src="app.js?v=' + versioni.js + '"');
  return out;
}

/** Inserisce lo script analytics opzionale (omesso completamente se vuoto). */
export function htmlConAnalytics(html, analyticsUrl) {
  if (!analyticsUrl) return html;
  const escaped = analyticsUrl.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return html.replace("</head>", `  <script defer src="${escaped}"></script>\n</head>`);
}

export function htmlConBase(html, basePath) {
  const href = basePath ? `${basePath}/` : "/";
  let out = html
    .replaceAll('href="/stile.css"', 'href="stile.css"')
    .replaceAll('src="/app.js"', 'src="app.js"');
  if (!out.includes("<base ")) {
    out = out.replace("<head>", `<head>\n  <base href="${href}">`);
  }
  return out;
}

export async function costruisci(opt = {}) {
  if (!opt.env) caricaEnv();
  const env = opt.env ?? process.env;
  const url = normalizzaUrlPubblico(opt.tilesUrl ?? env.TILES_PUBLIC_URL, { obbligatorio: false });
  const basePath = normalizzaBasePath(opt.basePath ?? env.BASE_PATH);
  const analyticsUrl = normalizzaAnalyticsUrl(opt.analyticsUrl ?? env.ANALYTICS_SCRIPT_URL);
  const root = opt.root ?? ROOT;
  const out = opt.out ?? path.join(root, "web", "dist");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  await esbuild.build({
    absWorkingDir: root,
    entryPoints: [path.join(root, "web/src/client.mjs")],
    bundle: true,
    format: "esm",
    target: "es2022",
    outfile: path.join(out, "app.js"),
    banner: { js: `globalThis.__TILES_PUBLIC_URL__ = ${JSON.stringify(url)};` },
    plugins: [{
      name: "satellite-js-pure",
      setup(b) {
        b.onResolve({ filter: /^#wasm-(single|multi)-thread$/ }, (a) => ({ path: a.path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default function(){}", loader: "js" }));
      },
    }],
    logLevel: "silent",
  });
  const cssBuf = readFileSync(path.join(root, "web/public/stile.css"));
  const jsBuf = readFileSync(path.join(out, "app.js"));
  const cssHash = impronta(cssBuf);
  const jsHash = impronta(jsBuf);
  const html = htmlConAnalytics(
    htmlConVersioni(htmlConBase(readFileSync(path.join(root, "web/public/index.html"), "utf8"), basePath), {
      css: cssHash,
      js: jsHash,
    }),
    analyticsUrl,
  );
  const buildHash = impronta(cssHash + jsHash + html);
  writeFileSync(path.join(out, "index.html"), html);
  writeFileSync(path.join(out, "404.html"), html);
  cpSync(path.join(root, "web/public/stile.css"), path.join(out, "stile.css"));
  for (const nome of ["cornice.webp", "cornice-livata.webp", "luci-notte.webp", "og-image.jpg", "manifest.webmanifest", "icona.svg", "icone", "llms.txt", "llms-full.txt", "robots.txt", "sitemap.xml", "dati"]) {
    const src = path.join(root, "web/public", nome);
    if (existsSync(src)) cpSync(src, path.join(out, nome), { recursive: true });
  }
  const swSrc = path.join(root, "web/public/sw.js");
  if (existsSync(swSrc)) {
    const swOut = readFileSync(swSrc, "utf8").replaceAll("__BUILD_HASH__", buildHash);
    writeFileSync(path.join(out, "sw.js"), swOut);
  }
  writeFileSync(path.join(out, ".nojekyll"), "");
  return { out, url, basePath, buildHash };
}

export async function completaSito(opt = {}) {
  if (opt.aggiornaTile) await aggiornaDaData({ root: opt.root ?? ROOT });
  const fatto = await costruisci(opt);
  if (opt.conTile === false) return fatto;
  const piramide = await preparaPiramide({ root: opt.root ?? ROOT });
  copiaPiramide(piramide.dir, fatto.out);
  const extra = copiaRegioniExtra(opt.root ?? ROOT, fatto.out);
  const byteTotali = controllaLimite(piramide.byte + extra.byteExtra);
  return { ...fatto, piramide: { ...piramide, byte: byteTotali, regioniExtra: extra.copiate } };
}

async function main() {
  richiediNode24();
  const aggiornaTile = process.argv.includes("--aggiorna-tile");
  const { out, url, basePath, piramide } = await completaSito({ aggiornaTile });
  console.log(`Build del viewer in ${path.relative(ROOT, out) || out}`);
  if (basePath) console.log(`Base path: ${basePath}`);
  else console.log("Base path vuoto: il sito è alla radice dell'origine.");
  if (url) console.log(`Tile: ${url}`);
  else console.log("TILES_PUBLIC_URL è vuoto: le tile sono sulla stessa origine del sito.");
  const mb = (piramide.byte / (1024 * 1024)).toFixed(2);
  console.log(`Piramide ${piramide.fonte}: ${mb} MB (${piramide.byte} byte).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err instanceof ErrorePrevisto ? err.message : err.stack || err.message);
    process.exit(1);
  });
}
