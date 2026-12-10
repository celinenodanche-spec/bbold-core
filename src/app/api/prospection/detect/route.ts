import { apifyConfigured, abortRun, runItems, runStatus, startSearch } from "@/lib/prospection/apify";
import { addLeads, prospectionActive, refusInactive, type Lead } from "@/lib/prospection/store";
import { cleanEmails, verifyEmails } from "@/lib/prospection/verify";

export const runtime = "nodejs";
export const maxDuration = 60;

const pasConfigure = () =>
  Response.json(
    { error: "Apify n'est pas branché : ajoute APIFY_TOKEN dans les variables d'environnement du projet Vercel, puis redéploie.", needsConfig: true },
    { status: 412 },
  );

const erreur = (e: unknown, status = 500) =>
  Response.json({ error: e instanceof Error ? e.message : "Erreur inconnue" }, { status });

/**
 * POST /api/prospection/detect  { niche, ville, max? } → { runId }
 * Démarre la recherche Google Maps. Le navigateur suit ensuite le statut.
 */
export async function POST(req: Request) {
  if (!prospectionActive()) return refusInactive();
  if (!apifyConfigured()) return pasConfigure();
  try {
    const { niche, ville, max } = await req.json();
    if (!String(niche ?? "").trim() || !String(ville ?? "").trim()) {
      return Response.json({ error: "Indique un type de lieu et une ville." }, { status: 400 });
    }
    const runId = await startSearch({ niche: String(niche).trim(), ville: String(ville).trim(), max: Number(max) || 15 });
    return Response.json({ runId });
  } catch (e) {
    return erreur(e);
  }
}

/**
 * GET /api/prospection/detect?runId=…&niche=…&ville=…
 * → { status: "running" } tant que la recherche tourne,
 * → { status: "succeeded", added, total } une fois les fiches importées,
 * → { status: "failed", error }.
 * Rappeler après le succès ne crée pas de doublons : l'import dédoublonne.
 */
export async function GET(req: Request) {
  if (!prospectionActive()) return refusInactive();
  if (!apifyConfigured()) return pasConfigure();
  const u = new URL(req.url);
  const runId = u.searchParams.get("runId") ?? "";
  const niche = (u.searchParams.get("niche") ?? "").trim();
  const ville = (u.searchParams.get("ville") ?? "").trim();
  if (!runId) return Response.json({ error: "runId manquant." }, { status: 400 });
  try {
    const st = await runStatus(runId);
    if (st.status === "running") return Response.json({ status: "running" });
    if (st.status === "failed") return Response.json({ status: "failed", error: `La recherche a échoué (${st.detail}).` });

    const places = (await runItems(st.datasetId)).filter((p) => p.title && !p.permanentlyClosed);
    const now = new Date().toISOString();
    const leads: Lead[] = await Promise.all(
      places.map(async (p, i) => {
        const emails = cleanEmails(p.emails ?? []);
        const socials = [...(p.instagrams ?? []), ...(p.facebooks ?? []), ...(p.linkedIns ?? [])].slice(0, 5);
        return {
          id: `lead-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          name: p.title!,
          niche,
          ville,
          category: p.categoryName,
          address: p.address,
          pays: p.countryCode?.toUpperCase(),
          phone: p.phoneUnformatted || p.phone,
          website: p.website,
          mapsUrl: p.url,
          rating: p.totalScore,
          reviewsCount: p.reviewsCount,
          emails,
          emailVerified: emails.length ? await verifyEmails(emails) : false,
          socials,
          status: "detecte",
          createdAt: now,
        };
      }),
    );
    const ajoutes = await addLeads(leads);
    return Response.json({ status: "succeeded", added: ajoutes.length, total: leads.length });
  } catch (e) {
    return erreur(e);
  }
}

/** DELETE /api/prospection/detect  { runId } : arrête une recherche en cours (pour ne pas consommer de crédit). */
export async function DELETE(req: Request) {
  if (!prospectionActive()) return refusInactive();
  try {
    const { runId } = await req.json();
    if (runId) await abortRun(String(runId));
    return Response.json({ success: true });
  } catch (e) {
    return erreur(e);
  }
}
