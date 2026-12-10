import { resolveMx } from "node:dns/promises";

/**
 * Un email est plausiblement délivrable si son domaine a un serveur de mails
 * (enregistrement MX). Ce n'est pas un envoi de test, mais ça écarte les
 * fautes de frappe et les domaines morts.
 */
export async function verifyEmails(emails: string[]): Promise<boolean> {
  const domaines = [...new Set(emails.map((e) => e.split("@")[1]?.toLowerCase().trim()).filter((d): d is string => Boolean(d)))];
  for (const d of domaines) {
    try {
      if ((await resolveMx(d)).length > 0) return true;
    } catch {
      // domaine sans MX : on essaie le suivant
    }
  }
  return false;
}

const FAUX_POSITIFS = /\.(png|jpe?g|svg|webp|gif|css|js)$|sentry|wixpress|example\.|@2x/i;

/**
 * Plateformes de réservation, de création de site et réseaux : quand le « site » d'un lieu
 * est sa page chez eux, les emails trouvés sont ceux de la plateforme, pas du lieu.
 */
const PLATEFORMES = /(^|\.)(fresha|planity|treatwell|booksy|vagaro|mindbodyonline|mindbody|setmore|simplybook|calendly|acuityscheduling|squareup|square|wix|wixsite|squarespace|godaddy|weebly|jimdo|webnode|shopify|facebook|instagram|linktr|linktree|google|tripadvisor|booking|airbnb|pagesjaunes|yelp)\.[a-z.]+$/i;
/** Adresses qui ne lisent pas les propositions : recrutement, robots, juridique. */
const ROLES_EXCLUS = /^(jobs?|careers?|recrutement|recruitment|rh|hr|no-?reply|ne-?pas-?repondre|donotreply|mailer-daemon|postmaster|privacy|dpo|rgpd|gdpr|legal|abuse|security|billing|invoices?)@/i;

/** Garde un email s'il peut appartenir au lieu lui-même. */
export function emailDuLieu(e: string): boolean {
  const domaine = e.split("@")[1] ?? "";
  return e.includes("@") && !FAUX_POSITIFS.test(e) && !ROLES_EXCLUS.test(e) && !PLATEFORMES.test(domaine);
}

/** Nettoie une liste d'emails trouvés dans une page : minuscules, sans doublons, sans faux positifs ni adresses de plateforme. */
export function cleanEmails(brut: string[]): string[] {
  return [...new Set(brut.map((e) => e.trim().toLowerCase()).filter(emailDuLieu))].slice(0, 5);
}
