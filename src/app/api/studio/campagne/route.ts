import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import { z } from "zod";
import { loadBrand } from "@/lib/studio/brand";
import { ENABLED_PLATFORMS } from "@/lib/studio/platforms";
import { MODELES } from "@/config/modeles";
import { enLigne, reseauDuBrief, FORMATS } from "@/lib/studio/campagne";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IDEES = 8;

/**
 * POST /api/studio/campagne { contenu?, visuels?, plateformes?, brand? }
 * → { platform, items: [{ idea, format }] }
 *
 * Transforme les livrables d'une campagne (posts de Lola, direction visuelle de
 * Zara) en idées prêtes pour le mode Série du studio : une idée par post, avec
 * l'accroche, le message, l'appel à l'action et la scène à illustrer.
 */
export async function POST(req: Request) {
  let body: { contenu?: unknown; visuels?: unknown; plateformes?: unknown; brand?: unknown };
  try { body = await req.json(); } catch { return Response.json({ error: "Requête illisible" }, { status: 400 }); }
  const contenu = typeof body.contenu === "string" ? body.contenu.slice(0, 20000) : "";
  const visuels = typeof body.visuels === "string" ? body.visuels.slice(0, 20000) : "";
  const plateformes = typeof body.plateformes === "string" ? body.plateformes : "";
  if (!contenu.trim() && !visuels.trim()) return Response.json({ error: "Aucun livrable à envoyer" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "Clé Anthropic absente" }, { status: 503 });

  const platform = reseauDuBrief(plateformes) ?? ENABLED_PLATFORMS[0];
  const brand = await loadBrand(typeof body.brand === "string" ? body.brand : undefined).catch(() => null);

  const system = `Tu prépares la production d'une campagne${brand ? ` pour ${brand.name}` : ""} dans un studio qui génère, à partir d'une idée, le texte final et les visuels d'un post ${platform}.
On te donne les posts rédigés par Lola et, s'il existe, le travail visuel de Zara (prompts d'images, mises en page).

Pour CHAQUE post (au plus ${MAX_IDEES}), écris une idée de production :
- en français, en texte brut, sans markdown, en un seul paragraphe ;
- elle reprend mot pour mot l'accroche du post, puis le message clé, puis l'appel à l'action ;
- si Zara a décrit un visuel pour ce post, termine par « Visuel : » suivi de la scène en français (personnes, tenue, lieu, lumière, ambiance). Laisse de côté les paramètres techniques (--ar, --v, versions de modèles, résolution) : le studio s'en charge ;
- n'invente rien qui ne figure pas dans les livrables ;
- 900 caractères maximum.

Pour chaque idée, choisis le format (${FORMATS[platform].join(", ")}) : carousel si le post déroule plusieurs points ou étapes, sinon ${FORMATS[platform][0]}.`;

  const prompt = [
    contenu.trim() && `POSTS DE LOLA :\n${contenu}`,
    visuels.trim() && `TRAVAIL VISUEL DE ZARA :\n${visuels}`,
  ].filter(Boolean).join("\n\n---\n\n");

  try {
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const { output } = await generateText({
      model: anthropic(MODELES.studio),
      system,
      prompt: `${prompt}\n\nPrépare les idées maintenant.`,
      output: Output.object({
        schema: z.object({
          items: z.array(z.object({ idea: z.string(), format: z.string() })),
        }),
      }),
      maxOutputTokens: 6000,
    });
    const items = output.items
      .map((it) => ({
        idea: enLigne(it.idea).slice(0, 1200),
        // un format inconnu sur ce réseau retombe sur le format par défaut
        format: FORMATS[platform].includes(it.format) ? it.format : FORMATS[platform][0],
      }))
      .filter((it) => it.idea.length > 0)
      .slice(0, MAX_IDEES);
    if (!items.length) return Response.json({ error: "Aucune idée extraite des livrables" }, { status: 502 });
    return Response.json({ platform, items });
  } catch (err) {
    console.warn("[studio/campagne] préparation impossible :", err instanceof Error ? err.message : err);
    return Response.json({ error: "Préparation impossible" }, { status: 502 });
  }
}
