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

/** Nettoie une liste d'emails trouvés dans une page : minuscules, sans doublons ni faux positifs. */
export function cleanEmails(brut: string[]): string[] {
  return [...new Set(brut.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@") && !FAUX_POSITIFS.test(e)))].slice(0, 5);
}
