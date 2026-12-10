/**
 * Recherche de lieux sur Google Maps via Apify (acteur compass/crawler-google-places).
 *
 * Un scraping prend 1 à 5 minutes : trop long pour une seule requête Vercel.
 * On sépare donc en trois temps : démarrer le run, demander son statut, lire
 * ses résultats. Le navigateur fait le va-et-vient.
 *
 * APIFY_TOKEN : variable d'environnement du projet Vercel. Le token passe en
 * en-tête, jamais dans l'URL (il finirait dans les journaux).
 */

const BASE = "https://api.apify.com/v2";
const ACTEUR_MAPS = "compass~crawler-google-places";

export function apifyConfigured(): boolean {
  return Boolean(process.env.APIFY_TOKEN?.trim());
}

async function api<R>(chemin: string, init?: RequestInit): Promise<R> {
  const token = process.env.APIFY_TOKEN?.trim();
  if (!token) throw new Error("APIFY_TOKEN absent : ajoute-le dans les variables d'environnement du projet Vercel, puis redéploie.");
  const res = await fetch(`${BASE}${chemin}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const texte = await res.text();
  if (res.status === 401 || res.status === 403) throw new Error("Apify refuse le token : vérifie APIFY_TOKEN dans Vercel.");
  if (res.status === 402) throw new Error("Crédit Apify épuisé pour ce mois : recharge le compte ou attends le mois prochain.");
  if (!res.ok) throw new Error(`Apify ${chemin.split("?")[0]} → ${res.status} : ${texte.slice(0, 200)}`);
  return JSON.parse(texte) as R;
}

export interface GmapsPlace {
  title?: string;
  address?: string;
  /** Code pays ISO (ex. MQ, BJ, FR). */
  countryCode?: string;
  phone?: string;
  phoneUnformatted?: string;
  website?: string;
  totalScore?: number;
  reviewsCount?: number;
  categoryName?: string;
  url?: string;
  emails?: string[];
  instagrams?: string[];
  facebooks?: string[];
  linkedIns?: string[];
  permanentlyClosed?: boolean;
}

/** Démarre la recherche « {niche} {ville} ». Renvoie l'id du run. */
export async function startSearch(p: { niche: string; ville: string; max: number }): Promise<string> {
  const input = {
    searchStringsArray: [`${p.niche} ${p.ville}`],
    maxCrawledPlacesPerSearch: Math.max(1, Math.min(p.max, 100)),
    language: "fr",
    skipClosedPlaces: true,
    // emails et réseaux depuis le site des fiches
    scrapeContacts: true,
  };
  const run = await api<{ data: { id: string } }>(`/acts/${ACTEUR_MAPS}/runs`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return run.data.id;
}

export type RunStatus = "running" | "succeeded" | "failed";

export async function runStatus(runId: string): Promise<{ status: RunStatus; datasetId: string; detail: string }> {
  const r = await api<{ data: { status: string; defaultDatasetId: string } }>(`/actor-runs/${encodeURIComponent(runId)}`);
  const s = r.data.status;
  const status: RunStatus = s === "SUCCEEDED" ? "succeeded" : ["FAILED", "ABORTED", "TIMED-OUT"].includes(s) ? "failed" : "running";
  return { status, datasetId: r.data.defaultDatasetId, detail: s };
}

export async function runItems(datasetId: string): Promise<GmapsPlace[]> {
  return api<GmapsPlace[]>(`/datasets/${encodeURIComponent(datasetId)}/items?clean=true&limit=100`);
}

export async function abortRun(runId: string): Promise<void> {
  await api(`/actor-runs/${encodeURIComponent(runId)}/abort`, { method: "POST" }).catch(() => undefined);
}
