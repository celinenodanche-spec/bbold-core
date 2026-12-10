/**
 * Pipeline de prospection d'Imani : un fichier JSON dans le stockage du studio
 * (R2/S3 en production, disque en local).
 *
 * Statuts : detecte (trouvé) → enrichi (profilé) → pret (message écrit) → contacte.
 *
 * Le stockage public de R2 sert tout objet dont on connaît la clé. Une liste de
 * prospects ne doit pas être lisible par simple devinette : la clé contient une
 * empreinte dérivée d'un secret serveur, jamais exposée au navigateur.
 */

import { createHash } from "node:crypto";
import { getData, putData } from "@/lib/studio/storage";
import { T } from "@/config/tenant";

export type LeadStatus = "detecte" | "enrichi" | "pret" | "contacte";

export interface Lead {
  id: string;
  name: string;
  niche: string;
  ville: string;
  category?: string;
  address?: string;
  /** Code pays ISO du lieu (Google Maps) : indicatif WhatsApp et langue du message. */
  pays?: string;
  phone?: string;
  website?: string;
  mapsUrl?: string;
  rating?: number;
  reviewsCount?: number;
  emails?: string[];
  /** Vrai si au moins un domaine d'email reçoit du courrier (enregistrement MX). */
  emailVerified?: boolean;
  socials?: string[];
  /** Ce qu'on sait du lieu (description du site, avis). */
  insights?: string;
  status: LeadStatus;
  outreach?: { subject: string; email: string; whatsapp: string; generatedAt: string };
  /** Canal utilisé au moment du contact. */
  contactedVia?: "whatsapp" | "email";
  createdAt: string;
  enrichedAt?: string;
  contactedAt?: string;
}

function storeKey(): string {
  const secret = process.env.S3_SECRET_ACCESS_KEY || process.env.BLOB_READ_WRITE_TOKEN || "local";
  const empreinte = createHash("sha256").update(`prospection:${T.id}:${secret}`).digest("hex").slice(0, 32);
  return `prospection/${T.id}-${empreinte}.json`;
}

export async function readLeads(): Promise<Lead[]> {
  const buf = await getData(storeKey());
  if (!buf) return [];
  try {
    return (JSON.parse(buf.toString("utf-8")) as { leads?: Lead[] }).leads ?? [];
  } catch {
    return [];
  }
}

async function writeLeads(leads: Lead[]): Promise<void> {
  await putData(storeKey(), Buffer.from(JSON.stringify({ leads }, null, 2), "utf-8"), "application/json");
}

/**
 * Écritures en série dans une même instance : deux enrichissements lancés
 * ensemble ne s'écrasent pas. (Deux instances Vercel peuvent encore se croiser ;
 * au pire une mise à jour est à refaire, aucune fiche n'est perdue à l'import
 * car le dédoublonnage repasse à chaque fois.)
 */
let verrou: Promise<unknown> = Promise.resolve();
function mutate<R>(fn: (leads: Lead[]) => { leads: Lead[]; result: R }): Promise<R> {
  const run = verrou.then(async () => {
    const { leads, result } = fn(await readLeads());
    await writeLeads(leads);
    return result;
  });
  verrou = run.catch(() => undefined);
  return run;
}

const cle = (l: Pick<Lead, "name" | "ville">) => `${l.name.trim().toLowerCase()}::${l.ville.trim().toLowerCase()}`;

/** Ajoute les nouveaux prospects, ignore ceux déjà présents (même nom, même ville). */
export function addLeads(nouveaux: Lead[]): Promise<Lead[]> {
  return mutate((leads) => {
    const vus = new Set(leads.map(cle));
    const frais: Lead[] = [];
    for (const l of nouveaux) {
      if (vus.has(cle(l))) continue;
      vus.add(cle(l));
      frais.push(l);
    }
    return { leads: [...frais, ...leads], result: frais };
  });
}

export function updateLead(id: string, patch: Partial<Lead>): Promise<Lead | null> {
  return mutate((leads) => {
    const i = leads.findIndex((l) => l.id === id);
    if (i < 0) return { leads, result: null };
    leads[i] = { ...leads[i], ...patch, id: leads[i].id };
    return { leads, result: leads[i] };
  });
}

export function deleteLead(id: string): Promise<boolean> {
  return mutate((leads) => {
    const reste = leads.filter((l) => l.id !== id);
    return { leads: reste, result: reste.length < leads.length };
  });
}

/** Imani n'existe que si l'installation l'active. */
export function prospectionActive(): boolean {
  return Boolean(T.agents.prospection) && T.agents.core.includes("prospection");
}

export function refusInactive(): Response {
  return Response.json({ error: "La prospection n'est pas activée sur cette installation." }, { status: 404 });
}
