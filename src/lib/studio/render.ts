/**
 * Rendu des visuels de marque (post 4:5, carrousel 4:5, story 9:16) en HTML → PNG,
 * pour Instagram, LinkedIn et X.
 * 100 % déterministe : le texte est composé par le navigateur (zéro faute, zéro
 * hallucination), la mise en page suit la marque (brand.md), le profil de style
 * déduit des visuels d'inspiration, et le style éditorial choisi dans le studio.
 * Si une clé image est présente (OPENAI_API_KEY → GPT Image 2.5, sinon GEMINI_API_KEY),
 * un fond image (sans texte) est généré à partir des inspirations pour le post /
 * la couverture / la 1re story ; sinon fond palette.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { launchBrowser } from "./browser";
import type { Brand } from "./brand";
import type { StyleProfile } from "./inspirations";
import { listInspirations, readInspirationFile } from "./inspirations";
import { styleById, type EditorialStyle } from "./styles";
import type { Slide, Format, Platform } from "./generate";
import { putVisual } from "./storage";
import { generateImage, isNanoBananaConfigured } from "./nanoBanana";
import { generateImageOpenAI, openAIImageModel, openAIImageModelBatch, OPENAI_SIZES } from "./openaiImage";
import { aiBackgroundProvider } from "./providers";
export { aiBackgroundProvider };

// aiBackgroundProvider vit désormais dans ./providers (module léger).

export const SIZES: Record<string, { w: number; h: number }> = { "4:5": { w: 1080, h: 1350 }, "9:16": { w: 1080, h: 1920 } };
export const ratioFor = (format: Format): "4:5" | "9:16" => (format === "story" ? "9:16" : "4:5");

/* ---------- couleurs ---------- */
const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/**
 * Typographie française : espace insécable avant « : », espace fine insécable avant ? ! ; et dans les guillemets,
 * pour qu'un « ? » ne parte jamais seul à la ligne. Le texte reste inchangé ailleurs.
 */
const typo = (s: string) => String(s ?? "")
  .replace(/[ \u00A0\u202F]+:/g, "\u00A0:")
  .replace(/[ \u00A0]+([?!;»])/g, "\u202F$1")
  .replace(/«[ \u00A0]+/g, "«\u202F");
function rgb(hex: string): [number, number, number] { const h = hex.replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]; }
function lum(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
function alpha(hex: string, a: number): string { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; }

export interface Theme {
  bg: string; fg: string; accent: string; accent2: string; muted: string;
  displayFont: string; bodyFont: string; dark: boolean; style: EditorialStyle; brandName: string; handle: string;
}

/** Fusion marque + profil d'inspiration + style éditorial → thème de rendu. */
export function buildTheme(brand: Brand, profile: StyleProfile | null, styleId?: string | null): Theme {
  const style = styleById(styleId);
  const fonts = profile?.fonts ?? brand.fonts;
  // Le fond est TOUJOURS celui de la marque, sur toutes les slides : ni le style
  // éditorial ni la palette des inspirations ne l'écrasent. Les autres couleurs
  // viennent de la marque d'abord, des inspirations ensuite, et doivent rester lisibles.
  const bp = brand.palette, ip = profile?.palette;
  const bg = bp.bg;
  const pick = (cands: (string | undefined)[], min: number, fallback: string) =>
    cands.find((c): c is string => !!c && c.toLowerCase() !== bg.toLowerCase() && contrast(bg, c) >= min) ?? fallback;
  const fg = pick([bp.fg, ip?.fg], 4.5, lum(bg) < 0.35 ? "#faf8fb" : "#111111");
  const accent = pick([bp.accent, bp.accent2, ip?.accent, ip?.accent2, bp.muted], 3, fg);
  const accent2 = pick([bp.accent2, ip?.accent2, bp.muted, bp.accent].filter((c) => c !== accent), 2.5, fg);
  const muted = pick([bp.muted, ip?.muted], 3, alpha(fg, 0.62));
  const serifWanted = style.visual.display === "serif";
  const displayFont = serifWanted ? fonts.display : fonts.body;
  return { bg, fg, accent, accent2, muted, displayFont, bodyFont: fonts.body, dark: lum(bg) < 0.35, style, brandName: brand.name, handle: brand.handle };
}

/* ---------- typographie ---------- */
function titleSize(t: string, ratio: "4:5" | "9:16", cover: boolean): number {
  const n = t.length;
  const base = ratio === "9:16" ? 8 : 0;
  if (cover) return (n <= 28 ? 104 : n <= 48 ? 88 : n <= 72 ? 74 : n <= 100 ? 62 : 52) + base;
  return (n <= 28 ? 84 : n <= 48 ? 72 : n <= 72 ? 62 : n <= 100 ? 54 : 46) + base;
}
function bodySize(t: string, ratio: "4:5" | "9:16"): number {
  const n = t.length; const base = ratio === "9:16" ? 4 : 0;
  return (n <= 60 ? 40 : n <= 120 ? 36 : n <= 200 ? 32 : 28) + base;
}
function titleHTML(t: string, th: Theme): string {
  const txt = typo(th.style.visual.upper ? t.toUpperCase() : t);
  if (!th.style.visual.accentItalic) {
    // mot final en couleur accent (sans italique) pour les styles sans/bold
    const w = esc(txt).split(" "); if (w.length < 3) return esc(txt);
    const last = w.pop(); return `${w.join(" ")} <span class="acc">${last}</span>`;
  }
  const w = esc(txt).split(" "); if (w.length < 2) return `<em class="acc">${w.join(" ")}</em>`;
  const last = w.pop(); return `${w.join(" ")} <em class="acc">${last}</em>`;
}

/* ---------- décors ---------- */
function decor(th: Theme): string {
  const d = th.style.visual.decor;
  if (d === "lines") return `<div class="deco-line"></div><div class="deco-vline"></div>`;
  if (d === "blocks") return `<div class="deco-block"></div>`;
  if (d === "grid") return `<div class="deco-grid"></div><div class="deco-frame"></div>`;
  return "";
}

/* ---------- page ---------- */
interface Frame { slide: Slide; i: number; total: number; kind: "cover" | "content" | "cta" | "post" | "story"; cta?: string; bgImage?: string }

/** Axes disponibles sur Google Fonts (une requête invalide = 400 = AUCUNE police chargée). */
const FONT_AXES: Record<string, { ital: boolean; weights: number[] }> = {
  "Playfair Display": { ital: true, weights: [400, 700, 900] }, Inter: { ital: false, weights: [400, 500, 600, 700, 800] },
  "DM Serif Display": { ital: true, weights: [400] }, "Space Grotesk": { ital: false, weights: [400, 500, 700] },
  "Cormorant Garamond": { ital: true, weights: [400, 600, 700] }, Montserrat: { ital: true, weights: [400, 600, 800, 900] },
  "Bebas Neue": { ital: false, weights: [400] }, Fraunces: { ital: true, weights: [400, 700, 900] },
  Manrope: { ital: false, weights: [400, 600, 800] }, Lora: { ital: true, weights: [400, 700] },
  Lato: { ital: true, weights: [400, 700, 900] },
  "Archivo Black": { ital: false, weights: [400] }, Poppins: { ital: true, weights: [400, 600, 800, 900] },
};
function fontLink(name: string): string {
  const ax = FONT_AXES[name] ?? { ital: false, weights: [400, 700] };
  const fam = name.trim().replace(/\s+/g, "+");
  const spec = ax.ital ? `ital,wght@${ax.weights.map((w) => `0,${w}`).join(";")};${ax.weights.map((w) => `1,${w}`).join(";")}` : `wght@${ax.weights.join(";")}`;
  return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${fam}:${spec}&display=swap">`;
}
export function fontLinks(th: Theme): string {
  const fams = [...new Set([th.displayFont, th.bodyFont])];
  return `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>${fams.map(fontLink).join("")}`;
}

function css(th: Theme, ratio: "4:5" | "9:16"): string {
  const { w, h } = SIZES[ratio];
  const pad = ratio === "9:16" ? 96 : 88;
  const safeTop = ratio === "9:16" ? 220 : 0, safeBot = ratio === "9:16" ? 260 : 0;
  const airy = th.style.visual.density === "airy";
  const center = th.style.visual.align === "center";
  const serif = th.style.visual.display === "serif";
  const dispStack = `'${th.displayFont}',${serif ? "Georgia,serif" : "system-ui,sans-serif"}`;
  // Sur fond image : texte blanc + ombre locale, l'image reste à pleine intensité.
  const imgAccent = [th.accent, th.accent2].find((c) => c.startsWith("#") && contrast(c, "#141414") >= 4) ?? "#ffffff";
  return `*{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${w}px;height:${h}px;overflow:hidden;background:${th.bg}}
  .slide{position:relative;width:${w}px;height:${h}px;background:${th.bg};color:${th.fg};font-family:'${th.bodyFont}',system-ui,sans-serif;padding:${pad + safeTop}px ${pad}px ${pad + safeBot}px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}
  .slide.hasimg{background:${th.bg}}
  .bgimg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;filter:saturate(1.12) contrast(1.06)}
  .scrim{position:absolute;inset:0;z-index:1;background:linear-gradient(180deg,rgba(0,0,0,.42) 0%,rgba(0,0,0,0) 16%,rgba(0,0,0,0) 42%,rgba(0,0,0,.66) 78%,rgba(0,0,0,.82) 100%)}
  .slide.hasimg{color:#ffffff}
  .hasimg .title .acc{color:${imgAccent}}
  .hasimg .body{color:rgba(255,255,255,.9)}
  .hasimg .title,.hasimg .body{text-shadow:0 2px 18px rgba(0,0,0,.55),0 1px 3px rgba(0,0,0,.5)}
  .mid{position:relative;z-index:2}
  .mid{flex:1;display:flex;flex-direction:column;justify-content:${center || ratio === "9:16" ? "center" : "flex-end"};align-items:${center ? "center" : "flex-start"};text-align:${center ? "center" : "left"};padding:${airy ? 60 : 36}px 0}
  /* Sur photo, le texte va dans la zone basse assombrie (le prompt d'image la garde calme) :
     centré verticalement, il tombait sur la personne, là où le voile est transparent. */
  .hasimg .mid{justify-content:flex-end}
  .title{font-family:${dispStack};font-weight:${th.style.visual.display === "serif" ? 700 : 800};line-height:${th.style.visual.upper ? 1.0 : 1.06};letter-spacing:${th.style.visual.upper ? ".01em" : "-.015em"};max-width:${center ? "100%" : "96%"};text-wrap:balance}
  .title .acc{color:${th.accent};font-style:${th.style.visual.accentItalic ? "italic" : "normal"}}
  .body{margin-top:${airy ? 34 : 26}px;line-height:1.32;text-wrap:pretty;color:${th.muted};font-weight:500;max-width:${center ? "92%" : "90%"}}
  .deco-line{position:absolute;left:${pad - 30}px;right:${pad}px;top:${pad + safeTop + 64}px;height:2px;background:${alpha(th.accent, 0.55)};z-index:1}
  .deco-vline{position:absolute;left:${pad - 30}px;top:${pad + safeTop + 64}px;bottom:${pad + safeBot + 60}px;width:2px;background:${alpha(th.accent, 0.25)};z-index:1}
  .deco-block{position:absolute;left:0;top:0;bottom:0;width:26px;background:${th.accent};z-index:1}
  .deco-grid{position:absolute;inset:0;z-index:1;background-image:linear-gradient(${alpha(th.fg, 0.06)} 1px,transparent 1px),linear-gradient(90deg,${alpha(th.fg, 0.06)} 1px,transparent 1px);background-size:72px 72px}
  .deco-frame{position:absolute;inset:${Math.round(pad * 0.5)}px;border:2px solid ${alpha(th.accent, 0.6)};z-index:1;pointer-events:none}`;
}

function frameHTML(f: Frame, th: Theme, ratio: "4:5" | "9:16"): string {
  const { slide, i, kind } = f;
  const cover = kind === "cover" || kind === "post" || (kind === "story" && i === 0);
  const tSize = titleSize(slide.title, ratio, cover);
  const bSize = bodySize(slide.body ?? "", ratio);
  return `<div class="slide ${f.bgImage ? "hasimg" : ""}">
    ${f.bgImage ? `<img class="bgimg" src="${f.bgImage}"/><div class="scrim"></div>` : decor(th)}
    <div class="mid">
      <div class="title" style="font-size:${tSize}px">${titleHTML(slide.title, th)}</div>
      ${slide.body ? `<div class="body" style="font-size:${bSize}px">${esc(typo(slide.body))}</div>` : ""}
    </div>
  </div>`;
}

/* ---------- fond IA optionnel (OpenAI GPT Image 2.5, sinon Gemini) ---------- */
type Ref = { buf: Buffer; mime: string; name: string };
interface BgImage { uri: string; ref: Ref }

/** Images d'inspiration de la marque (4 max), lues une seule fois par rendu. */
async function inspirationRefs(brand: Brand): Promise<Ref[]> {
  const refs: Ref[] = [];
  try {
    for (const f of (await listInspirations(brand)).slice(0, 4)) {
      const r = await readInspirationFile(brand, f.name);
      if (r) refs.push({ buf: r.buf, mime: r.mime, name: f.name });
    }
  } catch (err) {
    console.warn("[render] inspirations illisibles :", err instanceof Error ? err.message : err);
  }
  return refs;
}

/**
 * Un fond IA. `slide` + `cover` = fond d'une slide intérieure de carrousel : même
 * univers que la couverture (passée en référence), cadrage et sujet propres à la slide.
 */
async function aiBackground(
  brand: Brand, profile: StyleProfile | null, th: Theme, idea: string, ratio: "4:5" | "9:16", fast: boolean,
  baseRefs: Ref[], opts: { slide?: Slide; cover?: Ref; position?: string } = {},
): Promise<BgImage | null> {
  const provider = aiBackgroundProvider(fast);
  if (!provider) return null;
  try {
    // La couverture passe en tête : c'est elle qui fixe l'univers de toute la série.
    const refs: Ref[] = opts.cover ? [opts.cover, ...baseRefs.slice(0, 3)] : baseRefs;
    const serie = opts.slide && opts.cover ? [
      `Ce fond fait partie d'un CARROUSEL (${opts.position}) : la PREMIÈRE image de référence est la couverture de cette série.`,
      `Garde exactement son univers : même palette, même lumière, même traitement photo, même style. Change le cadrage et l'angle pour que la slide ne soit pas une copie.`,
      `Cette slide parle de : « ${opts.slide.title}${opts.slide.body ? ` : ${opts.slide.body}` : ""} ». Illustre ce moment précis, sans écrire le texte.`,
    ] : [];
    const prompt = [
      `Crée un FOND VISUEL photographique ou graphique pour un visuel de réseau social ${ratio === "9:16" ? "story vertical 9:16" : "portrait 4:5"}, inspiré des images de référence (sujet, textures, ambiance : ${profile?.summary ?? "premium, éditorial"}).`,
      `Palette dominante ${th.bg} / ${th.accent}, poussée à pleine intensité.`,
      `Sujet suggéré : « ${idea} ».`,
      ...serie,
      `RENDU OBLIGATOIRE : couleurs vives et saturées, contraste fort, noirs profonds et hautes lumières franches, image nette et piquée sur toute la surface, contours précis, éclairage directionnel marqué.`,
      `INTERDIT : effet fondu, délavé, pastel, voile, brume, flou, flou artistique, bokeh, lumière diffuse laiteuse, rendu mat ou désaturé, dégradés estompés, vignettage doux, grain de film.`,
      `Si les images de référence sont plus douces ou délavées, garde leur sujet et leur composition mais PAS leur traitement des couleurs.`,
      `Composition : laisse une zone moins chargée en bas pour poser du texte, sans la rendre floue ni la fondre.`,
      // Pas de paramètre « negative prompt » chez OpenAI : les exclusions vivent dans le texte.
      // « aucune personne identifiable » poussait le modèle à cacher/flouter/tordre les visages :
      // on demande plutôt des personnes fictives, entières et anatomiquement justes.
      `PERSONNES : seulement si le sujet l'exige ; sinon, pas d'humain. S'il y en a : 1 ou 2 personnes fictives au maximum (pas de célébrité ni de personne réelle), photographiées comme par un photographe professionnel, poses naturelles et détendues, corps entiers dans le cadre ou cadrage propre (jamais coupé aux articulations).`,
      `ANATOMIE OBLIGATOIRE : proportions humaines réalistes, visage symétrique et net avec deux yeux alignés, peau naturelle avec sa texture, exactement cinq doigts par main, bras et jambes en nombre normal et correctement attachés, mains posées ou en action de façon crédible.`,
      // Les modèles d'image ratent surtout les membres qui se touchent (main sur un pied,
      // jambe repliée) : on garde le geste demandé, avec des consignes de lecture nette.
      `CONTACTS ENTRE MEMBRES : si une main touche un pied, une jambe ou le visage, chaque main reste entière et lisible avec cinq doigts distincts, chaque pied entier avec cinq orteils, et la limite entre la main et ce qu'elle touche est nette. Une jambe repliée ou croisée garde un genou, une cheville et un pied à leur place anatomique.`,
      `PIEDS : exactement cinq orteils par pied, orteils de taille décroissante, pieds de taille et de forme normales, voûte et talon visibles.`,
      `INTERDIT POUR LES HUMAINS : doigts ou orteils en trop ou fusionnés, mains ou pieds déformés, membres supplémentaires ou manquants, corps qui fusionnent entre eux ou avec le décor, visage déformé, flouté ou asymétrique, yeux qui louchent, dents irréalistes, peau plastique ou cireuse, cou ou torse étiré, posture impossible.`,
      // Negative prompt : aucun des deux fournisseurs n'a de champ dédié, il vit dans le texte.
      `NEGATIVE PROMPT (à éviter absolument) : mains déformées, doigts en trop, doigts manquants, doigts fusionnés, doigts trop longs, pouce mal placé, mains qui fusionnent avec le pied ou la jambe, pieds déformés, orteils en trop, orteils manquants, orteils fusionnés, pied tordu, pied retourné, cheville cassée, genou inversé, jambe en trop, bras en trop, membre coupé ou flottant, articulation impossible, membres emmêlés, proportions faussées, visage déformé, yeux asymétriques, peau cireuse ou plastique.`,
      ...(brand.visuel ? [`DIRECTION VISUELLE DE LA MARQUE (prioritaire sur les images de référence, pour les personnes, les tenues et le décor) : ${brand.visuel}`] : []),
      `AUCUN texte, aucune lettre, aucun logo, aucun filigrane.`,
    ].join(" ");
    const r = provider.id === "openai"
      ? await generateImageOpenAI(prompt, { slug: opts.slide ? "bg-slide" : "bg", size: OPENAI_SIZES[ratio], model: fast ? openAIImageModelBatch() : openAIImageModel(), quality: fast ? (process.env.OPENAI_IMAGE_QUALITY_BATCH?.trim() || "medium") : undefined, references: refs.map((x) => ({ data: x.buf, mimeType: x.mime, name: x.name })) })
      : await generateImage(prompt, { slug: opts.slide ? "bg-slide" : "bg", references: refs.map((x) => ({ data: x.buf.toString("base64"), mimeType: x.mime })) });
    // data URI : Chrome (Puppeteer) refuse les file:// depuis une page composée en mémoire
    const buf = await fs.readFile(r.absPath);
    const mime = r.absPath.endsWith(".jpg") ? "image/jpeg" : "image/png";
    return { uri: `data:${mime};base64,${buf.toString("base64")}`, ref: { buf, mime, name: `cover.${mime === "image/jpeg" ? "jpg" : "png"}` } };
  } catch (err) {
    console.warn("[render] fond IA ignoré :", err instanceof Error ? err.message : err);
    return null;
  }
}

/* ---------- pipeline ---------- */
/** Temps max consacré aux fonds IA d'un rendu (la route est limitée à 300 s, il faut garder la capture). */
const BG_BUDGET_MS = 220_000;
/** `p`, ou null passé `ms`. Le minuteur est annulé dès que `p` répond (sinon il garde la fonction en vie). */
function withDeadline<T>(p: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((r) => { timer = setTimeout(() => r(null), ms); });
  return Promise.race([p, deadline]).finally(() => clearTimeout(timer));
}

export interface RenderInput {
  postId: string; platform?: Platform; format: Format; idea: string;
  slides: Slide[]; cta?: string;
  brand: Brand; profile: StyleProfile | null; styleId?: string | null;
  aiBackground?: boolean; // par défaut : oui si une clé image (OpenAI / Gemini) est configurée
  fast?: boolean;         // mode « Série » : modèle rapide (OPENAI_IMAGE_MODEL_BATCH, défaut gpt-image-2.5-flare)
}

/** Rend les visuels d'un post (tous réseaux). `image` (LinkedIn / X) se compose comme un post : une accroche, un visuel. */
export async function renderVisuals(inp: RenderInput): Promise<string[]> {
  const ratio = ratioFor(inp.format);
  const { w, h } = SIZES[ratio];
  const th = buildTheme(inp.brand, inp.profile, inp.styleId);
  const total = inp.slides.length;
  const frames: Frame[] = inp.slides.map((slide, i) => ({
    slide, i, total, cta: inp.cta,
    kind: inp.format === "post" || inp.format === "image" ? "post" : inp.format === "story" ? "story" : i === 0 ? "cover" : i === total - 1 ? "cta" : "content",
  }));
  if (inp.aiBackground !== false && frames.length) {
    const started = Date.now();
    const refs = await inspirationRefs(inp.brand);
    const cover = await aiBackground(inp.brand, inp.profile, th, inp.idea, ratio, !!inp.fast, refs);
    if (cover) {
      frames[0].bgImage = cover.uri; // post / couverture / 1re story
      // Carrousel : un fond par slide, tous lancés en même temps, la couverture en référence.
      // Budget temps : la route a 300 s. Une slide qui échoue ou dépasse le budget
      // reprend le fond de couverture : jamais de slide « fond uni » au milieu d'une série.
      if (inp.format === "carousel" && frames.length > 1) {
        const budget = Math.max(30_000, BG_BUDGET_MS - (Date.now() - started));
        const rest = frames.slice(1);
        const bgs = await Promise.all(rest.map((f) => withDeadline(
          aiBackground(inp.brand, inp.profile, th, inp.idea, ratio, !!inp.fast, refs,
            { slide: f.slide, cover: cover.ref, position: `slide ${f.i + 1} sur ${total}` }),
          budget,
        )));
        rest.forEach((f, k) => { f.bgImage = bgs[k]?.uri ?? cover.uri; });
        const ko = bgs.filter((x) => !x).length;
        if (ko) console.warn(`[render] ${ko}/${rest.length} fond(s) de slide repris de la couverture (échec ou délai).`);
      }
    }
  }

  const browser = await launchBrowser();
  const urls: string[] = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    const style = css(th, ratio);
    for (const f of frames) {
      const html = `<!doctype html><html><head><meta charset="utf-8">${fontLinks(th)}<style>${style}</style></head><body>${frameHTML(f, th, ratio)}</body></html>`;
      // "load" attend la feuille Google Fonts : avec "domcontentloaded", les @font-face
      // n'existaient pas encore, fonts.ready répondait tout de suite et la 1re slide
      // partait avec la police de secours.
      await page.setContent(html, { waitUntil: "load", timeout: 30000 }).catch(() => {});
      // On force le chargement des deux familles (titres en gras, texte courant), cap 6 s.
      await Promise.race([
        page.evaluate(async (fams: string[]) => {
          const d = document as Document & { fonts: FontFaceSet };
          await Promise.all(fams.flatMap((f) => [d.fonts.load(`700 48px "${f}"`), d.fonts.load(`400 24px "${f}"`)]));
          await d.fonts.ready;
          return true;
        }, [...new Set([th.displayFont, th.bodyFont])]),
        new Promise((r) => setTimeout(r, 6000)),
      ]).catch(() => {});
      await new Promise((r) => setTimeout(r, 250));
      const shot = Buffer.from(await page.screenshot({ type: "png" }));
      urls.push(await putVisual(`${inp.postId}-${f.i}.png`, shot));
    }
  } finally { await browser.close(); }
  return urls;
}
