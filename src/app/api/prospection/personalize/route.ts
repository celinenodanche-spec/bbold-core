import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { T } from "@/config/tenant";
import { prospectionActive, readLeads, refusInactive, updateLead } from "@/lib/prospection/store";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Extrait le premier objet JSON d'une réponse, même entourée de texte ou de ```json. */
function premierJson(texte: string): Record<string, unknown> {
  const t = texte.replace(/```json|```/g, "");
  const debut = t.indexOf("{");
  const fin = t.lastIndexOf("}");
  if (debut < 0 || fin <= debut) throw new Error("Réponse illisible, relance la rédaction.");
  return JSON.parse(t.slice(debut, fin + 1));
}

/**
 * POST /api/prospection/personalize  { leadId }
 * Imani rédige l'approche : email (objet + texte) et message WhatsApp.
 */
export async function POST(req: Request) {
  if (!prospectionActive()) return refusInactive();
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "ANTHROPIC_API_KEY absente sur le serveur." }, { status: 412 });
  }
  try {
    const { leadId } = await req.json();
    const lead = (await readLeads()).find((l) => l.id === leadId);
    if (!lead) return Response.json({ error: "Fiche introuvable." }, { status: 404 });

    const cfg = T.agents.prospection;
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const { text } = await generateText({
      model: anthropic("claude-sonnet-5"),
      maxOutputTokens: 1500,
      prompt: `Tu es Imani, chargée des partenariats de ${T.name}. ${T.name} est une marque de bien-être vendue en ligne : rituels courts de soin de soi (dont un rituel du soir de vingt minutes) et ateliers bien-être, en ligne ou sur place. Elle s'adresse aux femmes de 30 à 65 ans aux journées pénibles et aux mamans après la grossesse.

Rédige une première prise de contact pour ce lieu :
- Nom : ${lead.name}
- Activité : ${lead.category ?? lead.niche} à ${lead.ville}
- Site : ${lead.website ?? "aucun"}
- Réputation : ${lead.reviewsCount ?? 0} avis Google, note ${lead.rating ?? "?"}/5
- Ce qu'on sait : ${lead.insights ?? "rien de plus"}

Choisis la proposition la plus logique pour ce type de lieu, une seule :
- employeur (clinique, hôtel, centre d'appels, banque…) : un atelier bien-être pour ses équipes, sur place ou en ligne ;
- professionnelle de la maternité (sage-femme, maternité) : un partenariat pour les mamans après la grossesse ;
- lieu de bien-être ou de sport (salle, studio de yoga, institut, spa) : un atelier commun ou une recommandation croisée.

Règles STRICTES :
- Email : objet de 8 mots maximum, texte de 110 mots maximum, vouvoiement. Première phrase = un fait précis sur eux (activité, ville, avis), pas de flatterie générique. Un seul bénéfice concret. Invitation douce : un échange de 15 minutes ou une question ouverte. Signature : « ${cfg?.signature ?? T.orchestrator} — ${T.name} ».
- WhatsApp : 350 caractères maximum, vouvoiement, chaleureux, se présenter en une phrase, une seule question à la fin. Signé « ${cfg?.signature ?? T.orchestrator} ».
- Aucune allégation de santé, aucune promesse de résultat (pas de « réduit le stress », « soigne »). On parle de moments, de gestes, de pause.
- Aucun chiffre inventé, aucun jargon.

Réponds UNIQUEMENT en JSON valide :
{"subject": "...", "email": "...", "whatsapp": "..."}`,
    });

    const j = premierJson(text);
    const subject = String(j.subject ?? "").trim();
    const email = String(j.email ?? "").trim();
    const whatsapp = String(j.whatsapp ?? "").trim();
    if (!subject || !email || !whatsapp) throw new Error("Message incomplet, relance la rédaction.");

    const updated = await updateLead(leadId, {
      status: "pret",
      outreach: { subject, email, whatsapp, generatedAt: new Date().toISOString() },
    });
    return Response.json({ success: true, lead: updated });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erreur inconnue" }, { status: 500 });
  }
}
