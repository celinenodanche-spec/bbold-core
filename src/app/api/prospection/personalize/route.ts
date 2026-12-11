import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import { z } from "zod";
import { T } from "@/config/tenant";
import { decoderEntites } from "@/lib/prospection/texte";
import { infoPays, langueDuLieu } from "@/lib/prospection/pays";
import { prospectionActive, readLeads, refusInactive, updateLead } from "@/lib/prospection/store";
import { MODELES } from "@/config/modeles";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Extrait le premier objet JSON d'une réponse, même entourée de texte ou de ```json. */
/** Ce que Claude doit rendre : sortie structurée, validée par le SDK (plus de JSON à extraire du texte). */
const MESSAGE = z.object({
  subject: z.string().min(1).describe("Objet de l'email, 8 mots maximum"),
  email: z.string().min(1).describe("Texte de l'email, signature comprise, retours à la ligne autorisés"),
  whatsapp: z.string().min(1).describe("Message WhatsApp, 350 caractères maximum"),
});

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
    const signataire = cfg?.signature ?? T.orchestrator;
    const role: string | undefined = cfg?.role;
    const langue = langueDuLieu(lead.pays, lead.address);
    const lieu = [lead.ville, infoPays(lead.pays)?.nom].filter(Boolean).join(", ");
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const prompt = `Tu prépares, pour ${signataire}${role ? `, ${role} de ${T.name}` : ""}, un premier message à un lieu. Tu écris À SA PLACE, à la première personne : c'est ${signataire} qui parle et qui signe. ${T.name} est une marque de bien-être vendue en ligne : rituels courts de soin de soi (dont un rituel du soir de vingt minutes) et ateliers bien-être, en ligne ou sur place. Elle s'adresse aux femmes afro-caribéennes de 35 à 65 ans aux journées pénibles et aux mamans après la grossesse.

Rédige une première prise de contact pour ce lieu :
- Nom : ${lead.name}
- Activité : ${lead.category ?? lead.niche} à ${lieu}${lead.address ? ` (${lead.address})` : ""}
- Site : ${lead.website ?? "aucun"}
- Réputation (contexte seulement, ne pas citer) : ${lead.reviewsCount ?? 0} avis Google, note ${lead.rating ?? "?"}/5
- Ce qu'on sait : ${lead.insights ? decoderEntites(lead.insights) : "rien de plus"}

Choisis la proposition la plus logique pour ce type de lieu, une seule :
- employeur (clinique, hôtel, centre d'appels, banque…) : un atelier bien-être pour ses équipes, sur place ou en ligne ;
- maternité ou cabinet de sage-femme : un partenariat pour les mamans après la grossesse ;
- lieu de bien-être ou de sport (salle, studio de yoga, institut, spa) : un atelier commun ou une recommandation croisée.

Règles STRICTES :
- Email : objet de 8 mots maximum, texte de 110 mots maximum, vouvoiement. Première phrase = un fait précis sur ce qu'ils proposent (activité, soins, lieu), pas de flatterie générique. Un seul bénéfice concret. Invitation douce : un échange de 15 minutes ou une question ouverte. Signature : « ${signataire} — ${T.name} ».
- WhatsApp : 350 caractères maximum, vouvoiement, chaleureux, se présenter en une phrase, une seule question à la fin. Signé « ${signataire} ».
- Aucune allégation de santé, aucune promesse de résultat (pas de « réduit le stress », « soigne »). On parle de moments, de gestes, de pause.
- Aucun chiffre inventé, aucun jargon.
- Ne cite jamais la note ni le nombre d'avis Google : ça sonne automatique.
- Ne suppose jamais le genre de la personne qui lira : pas de « intéressée », « ravie », « chère ». Tournures neutres (« Un échange vous tenterait-il ? »).
- ${signataire} se présente${role ? ` comme ${role} de ${T.name}` : ""}, jamais avec un autre titre.

LANGUE : écris l'objet, l'email et le WhatsApp en ${langue}${langue === "français" ? "" : ", avec le registre poli et professionnel d'usage dans cette langue (équivalent du vouvoiement)"}.`;

    // Sortie structurée : le SDK valide les trois champs. Une seconde tentative si le
    // modèle rend un objet incomplet (rare), avant d'afficher une erreur.
    let message: z.infer<typeof MESSAGE> | null = null;
    for (let essai = 0; essai < 2 && !message; essai++) {
      try {
        const { output } = await generateText({
          model: anthropic(MODELES.studio),
          maxOutputTokens: 1500,
          output: Output.object({ schema: MESSAGE }),
          prompt,
        });
        message = output;
      } catch (err) {
        if (essai === 1) throw new Error(`Rédaction impossible pour l'instant (${err instanceof Error ? err.message.slice(0, 120) : "erreur"}). Relance dans un moment.`);
      }
    }
    const subject = message!.subject.trim();
    const email = message!.email.trim();
    const whatsapp = message!.whatsapp.trim();

    const updated = await updateLead(leadId, {
      status: "pret",
      outreach: { subject, email, whatsapp, generatedAt: new Date().toISOString() },
    });
    return Response.json({ success: true, lead: updated });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erreur inconnue" }, { status: 500 });
  }
}
