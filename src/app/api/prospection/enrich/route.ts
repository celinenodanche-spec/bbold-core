import { prospectionActive, readLeads, refusInactive, updateLead } from "@/lib/prospection/store";
import { cleanEmails, verifyEmails } from "@/lib/prospection/verify";
import { decoderEntites } from "@/lib/prospection/texte";

export const runtime = "nodejs";
export const maxDuration = 30;

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const SOCIAL_RE = /https?:\/\/(?:www\.)?(?:instagram\.com|facebook\.com|linkedin\.com|tiktok\.com)\/[^\s"'<>)]+/g;

/** Seules les adresses web publiques sont visitées (pas de réseau interne). */
function urlPublique(brut: string): URL | null {
  try {
    const u = new URL(brut);
    if (!["http:", "https:"].includes(u.protocol)) return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return null;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h) || h.includes(":")) return null; // IP brute
    return u;
  } catch {
    return null;
  }
}

/**
 * POST /api/prospection/enrich  { leadId }
 * Visite la page d'accueil du lieu : emails, réseaux, description.
 */
export async function POST(req: Request) {
  if (!prospectionActive()) return refusInactive();
  try {
    const { leadId } = await req.json();
    const lead = (await readLeads()).find((l) => l.id === leadId);
    if (!lead) return Response.json({ error: "Fiche introuvable." }, { status: 404 });

    const avis = lead.reviewsCount ? `${lead.reviewsCount} avis Google (${lead.rating ?? "?"}/5)` : null;
    const site = lead.website ? urlPublique(lead.website) : null;

    if (!site) {
      const updated = await updateLead(leadId, {
        status: "enrichi",
        enrichedAt: new Date().toISOString(),
        insights: [`Pas de site web.`, avis, lead.phone ? `Joignable par téléphone ou WhatsApp.` : null].filter(Boolean).join(" · "),
      });
      return Response.json({ success: true, lead: updated });
    }

    const emails = new Set(lead.emails ?? []);
    const socials = new Set(lead.socials ?? []);
    let description = "";
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 10_000);
      const res = await fetch(site, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; StudioProspection/1.0)" } });
      clearTimeout(t);
      const html = (await res.text()).slice(0, 800_000);
      for (const m of html.match(EMAIL_RE) ?? []) emails.add(m);
      for (const m of html.match(SOCIAL_RE) ?? []) socials.add(m);
      const meta =
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1];
      const titre = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
      description = [titre && decoderEntites(titre), meta && decoderEntites(meta)].filter(Boolean).join(" — ").slice(0, 400);
    } catch {
      // site injoignable : on garde ce qu'on a
    }

    const liste = cleanEmails([...emails]);
    const updated = await updateLead(leadId, {
      status: "enrichi",
      enrichedAt: new Date().toISOString(),
      emails: liste,
      emailVerified: liste.length ? await verifyEmails(liste) : false,
      socials: [...socials].slice(0, 5),
      insights: [description || null, avis, liste.length ? `${liste.length} email(s) trouvé(s)` : "aucun email public trouvé"].filter(Boolean).join(" · "),
    });
    return Response.json({ success: true, lead: updated });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erreur inconnue" }, { status: 500 });
  }
}
