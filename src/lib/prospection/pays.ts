/**
 * Pays d'un lieu (code ISO renvoyé par Google Maps via Apify) → indicatif
 * téléphonique, règle du 0 national et langue du premier message.
 *
 * Partagé entre le navigateur (lien WhatsApp) et le serveur (langue du message).
 */

interface InfoPays { nom: string; indicatif: string; langue: string; garderZero?: boolean }

// garderZero : pays où le 0 initial fait partie du numéro international
// (Bénin depuis 2024, Côte d'Ivoire depuis 2021, Italie).
const PAYS: Record<string, InfoPays> = {
  // Antilles, Guyane, océan Indien, Pacifique français
  MQ: { nom: "Martinique", indicatif: "596", langue: "français" },
  GP: { nom: "Guadeloupe", indicatif: "590", langue: "français" },
  BL: { nom: "Saint-Barthélemy", indicatif: "590", langue: "français" },
  MF: { nom: "Saint-Martin", indicatif: "590", langue: "français" },
  GF: { nom: "Guyane", indicatif: "594", langue: "français" },
  RE: { nom: "La Réunion", indicatif: "262", langue: "français" },
  YT: { nom: "Mayotte", indicatif: "262", langue: "français" },
  NC: { nom: "Nouvelle-Calédonie", indicatif: "687", langue: "français" },
  PF: { nom: "Polynésie française", indicatif: "689", langue: "français" },
  PM: { nom: "Saint-Pierre-et-Miquelon", indicatif: "508", langue: "français" },
  // Caraïbes
  HT: { nom: "Haïti", indicatif: "509", langue: "français" },
  DO: { nom: "République dominicaine", indicatif: "1", langue: "espagnol" },
  CU: { nom: "Cuba", indicatif: "53", langue: "espagnol" },
  PR: { nom: "Porto Rico", indicatif: "1", langue: "espagnol" },
  JM: { nom: "Jamaïque", indicatif: "1", langue: "anglais" },
  TT: { nom: "Trinité-et-Tobago", indicatif: "1", langue: "anglais" },
  BB: { nom: "Barbade", indicatif: "1", langue: "anglais" },
  LC: { nom: "Sainte-Lucie", indicatif: "1", langue: "anglais" },
  DM: { nom: "Dominique", indicatif: "1", langue: "anglais" },
  GD: { nom: "Grenade", indicatif: "1", langue: "anglais" },
  VC: { nom: "Saint-Vincent", indicatif: "1", langue: "anglais" },
  AG: { nom: "Antigua-et-Barbuda", indicatif: "1", langue: "anglais" },
  KN: { nom: "Saint-Kitts-et-Nevis", indicatif: "1", langue: "anglais" },
  BS: { nom: "Bahamas", indicatif: "1", langue: "anglais" },
  KY: { nom: "Îles Caïmans", indicatif: "1", langue: "anglais" },
  VG: { nom: "Îles Vierges britanniques", indicatif: "1", langue: "anglais" },
  VI: { nom: "Îles Vierges américaines", indicatif: "1", langue: "anglais" },
  SR: { nom: "Suriname", indicatif: "597", langue: "néerlandais" },
  CW: { nom: "Curaçao", indicatif: "599", langue: "néerlandais" },
  AW: { nom: "Aruba", indicatif: "297", langue: "néerlandais" },
  // Afrique
  BJ: { nom: "Bénin", indicatif: "229", langue: "français", garderZero: true },
  CI: { nom: "Côte d'Ivoire", indicatif: "225", langue: "français", garderZero: true },
  TG: { nom: "Togo", indicatif: "228", langue: "français" },
  SN: { nom: "Sénégal", indicatif: "221", langue: "français" },
  CM: { nom: "Cameroun", indicatif: "237", langue: "français" },
  GA: { nom: "Gabon", indicatif: "241", langue: "français" },
  CG: { nom: "Congo", indicatif: "242", langue: "français" },
  CD: { nom: "RD Congo", indicatif: "243", langue: "français" },
  ML: { nom: "Mali", indicatif: "223", langue: "français" },
  BF: { nom: "Burkina Faso", indicatif: "226", langue: "français" },
  NE: { nom: "Niger", indicatif: "227", langue: "français" },
  GN: { nom: "Guinée", indicatif: "224", langue: "français" },
  MG: { nom: "Madagascar", indicatif: "261", langue: "français" },
  MA: { nom: "Maroc", indicatif: "212", langue: "français" },
  DZ: { nom: "Algérie", indicatif: "213", langue: "français" },
  TN: { nom: "Tunisie", indicatif: "216", langue: "français" },
  GH: { nom: "Ghana", indicatif: "233", langue: "anglais" },
  NG: { nom: "Nigeria", indicatif: "234", langue: "anglais" },
  KE: { nom: "Kenya", indicatif: "254", langue: "anglais" },
  ZA: { nom: "Afrique du Sud", indicatif: "27", langue: "anglais" },
  CV: { nom: "Cap-Vert", indicatif: "238", langue: "portugais" },
  AO: { nom: "Angola", indicatif: "244", langue: "portugais" },
  // Europe et Amériques
  FR: { nom: "France", indicatif: "33", langue: "français" },
  BE: { nom: "Belgique", indicatif: "32", langue: "français" },
  CH: { nom: "Suisse", indicatif: "41", langue: "français" },
  LU: { nom: "Luxembourg", indicatif: "352", langue: "français" },
  MC: { nom: "Monaco", indicatif: "377", langue: "français" },
  GB: { nom: "Royaume-Uni", indicatif: "44", langue: "anglais" },
  IE: { nom: "Irlande", indicatif: "353", langue: "anglais" },
  ES: { nom: "Espagne", indicatif: "34", langue: "espagnol" },
  PT: { nom: "Portugal", indicatif: "351", langue: "portugais" },
  IT: { nom: "Italie", indicatif: "39", langue: "italien", garderZero: true },
  DE: { nom: "Allemagne", indicatif: "49", langue: "allemand" },
  NL: { nom: "Pays-Bas", indicatif: "31", langue: "néerlandais" },
  US: { nom: "États-Unis", indicatif: "1", langue: "anglais" },
  CA: { nom: "Canada", indicatif: "1", langue: "anglais" },
  BR: { nom: "Brésil", indicatif: "55", langue: "portugais" },
  MX: { nom: "Mexique", indicatif: "52", langue: "espagnol" },
  CO: { nom: "Colombie", indicatif: "57", langue: "espagnol" },
};

export function infoPays(code?: string): InfoPays | null {
  return code ? PAYS[code.toUpperCase()] ?? null : null;
}

/** Langue du premier message. Le Québec écrit en français. Inconnu → français. */
export function langueDuLieu(pays?: string, adresse?: string): string {
  if (pays?.toUpperCase() === "CA" && /\b(QC|Québec|Quebec|Montréal|Montreal)\b/i.test(adresse ?? "")) return "français";
  return infoPays(pays)?.langue ?? "français";
}

/**
 * Numéro au format WhatsApp (chiffres seuls, indicatif compris).
 * Ordre de confiance : numéro déjà international (+ ou 00), puis pays de la fiche,
 * puis indicatif par défaut du client (fiches enregistrées avant le pays).
 */
export function numeroWhatsApp(phone: string | undefined, pays?: string, indicatifDefaut = ""): string | null {
  if (!phone) return null;
  const brut = phone.trim();
  let chiffres = brut.replace(/\D/g, "");
  if (!chiffres) return null;
  if (brut.startsWith("+")) return chiffres;
  if (chiffres.startsWith("00")) return chiffres.slice(2);
  const info = infoPays(pays);
  const indicatif = info?.indicatif ?? indicatifDefaut;
  if (!indicatif) return chiffres;
  // Un numéro national commence par 0 ; sans 0, il peut déjà porter l'indicatif.
  if (!chiffres.startsWith("0") && chiffres.startsWith(indicatif)) return chiffres;
  const garderZero = info ? !!info.garderZero : indicatif === "229" || indicatif === "225" || indicatif === "39";
  if (!garderZero) chiffres = chiffres.replace(/^0/, "");
  return indicatif + chiffres;
}
