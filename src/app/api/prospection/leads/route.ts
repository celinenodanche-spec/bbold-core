import { T } from "@/config/tenant";
import { apifyConfigured } from "@/lib/prospection/apify";
import { cleanEmails } from "@/lib/prospection/verify";
import { deleteLead, prospectionActive, readLeads, refusInactive, updateLead, type Lead } from "@/lib/prospection/store";

export const runtime = "nodejs";

const erreur = (e: unknown) => Response.json({ error: e instanceof Error ? e.message : "Erreur inconnue" }, { status: 500 });

/** GET → { leads, configured, settings } */
export async function GET() {
  if (!prospectionActive()) return refusInactive();
  try {
    // Les fiches enregistrées avant le filtre des plateformes peuvent porter un email
    // de Fresha ou de Wix : on le retire à la lecture, sans réécrire le stockage.
    const leads = (await readLeads()).map((l) => {
      if (!l.emails?.length) return l;
      const emails = cleanEmails(l.emails);
      return emails.length === l.emails.length ? l : { ...l, emails, emailVerified: emails.length ? l.emailVerified : false };
    });
    return Response.json({ leads, configured: apifyConfigured(), settings: T.agents.prospection });
  } catch (e) {
    return erreur(e);
  }
}

/**
 * PATCH { leadId, status?, contactedVia?, outreach? }
 * Marquer un contact comme fait, revenir en arrière, ou retoucher le message.
 * Seuls ces champs sont modifiables depuis le navigateur.
 */
export async function PATCH(req: Request) {
  if (!prospectionActive()) return refusInactive();
  try {
    const { leadId, status, contactedVia, outreach } = await req.json();
    const patch: Partial<Lead> = {};
    if (status) {
      if (!["detecte", "enrichi", "pret", "contacte"].includes(status)) return Response.json({ error: "Statut inconnu." }, { status: 400 });
      patch.status = status;
      if (status === "contacte") patch.contactedAt = new Date().toISOString();
    }
    if (contactedVia === "whatsapp" || contactedVia === "email") patch.contactedVia = contactedVia;
    if (outreach && typeof outreach === "object") {
      patch.outreach = {
        subject: String(outreach.subject ?? ""),
        email: String(outreach.email ?? ""),
        whatsapp: String(outreach.whatsapp ?? ""),
        generatedAt: new Date().toISOString(),
      };
    }
    const lead = await updateLead(String(leadId), patch);
    if (!lead) return Response.json({ error: "Fiche introuvable." }, { status: 404 });
    return Response.json({ success: true, lead });
  } catch (e) {
    return erreur(e);
  }
}

/** DELETE { leadId } */
export async function DELETE(req: Request) {
  if (!prospectionActive()) return refusInactive();
  try {
    const { leadId } = await req.json();
    if (!leadId) return Response.json({ error: "leadId requis." }, { status: 400 });
    if (!(await deleteLead(String(leadId)))) return Response.json({ error: "Fiche introuvable." }, { status: 404 });
    return Response.json({ success: true });
  } catch (e) {
    return erreur(e);
  }
}
