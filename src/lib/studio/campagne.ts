import { ENABLED_PLATFORMS } from "./platforms";

export const FORMATS: Record<"instagram" | "linkedin" | "twitter", string[]> = {
  instagram: ["post", "carousel", "story"],
  linkedin: ["image", "carousel", "post"],
  twitter: ["image", "tweet", "thread"],
};
/**
 * Une idée = une ligne dans le mode Série du studio. Le studio découpe sur les
 * retours à la ligne et retire chiffres et puces en début de ligne : on aplatit
 * et on protège un éventuel chiffre de tête (« 3 gestes… » perdrait son « 3 »).
 */
export function enLigne(idee: string): string {
  const t = idee.replace(/\s*\n+\s*/g, " · ").replace(/\s{2,}/g, " ").trim();
  return /^[-•\d.)]/.test(t) ? `Post : ${t}` : t;
}

/** Réseau cité dans le brief de campagne, s'il est proposé dans ce studio. */
export function reseauDuBrief(plateformes: string): (typeof ENABLED_PLATFORMS)[number] | null {
  const p = plateformes.toLowerCase();
  const trouve = ENABLED_PLATFORMS.filter((r) =>
    r === "instagram" ? p.includes("instagram") : r === "linkedin" ? p.includes("linkedin") : /\bx\b|twitter/.test(p));
  return trouve[0] ?? null;
}

