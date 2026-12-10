/**
 * Décode les entités HTML d'un texte extrait d'une page (titre, meta description) :
 * nommées courantes, décimales (&#39;) et hexadécimales (&#x27;). Les espaces
 * multiples sont ramenés à un seul.
 */
const NOMMEES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  laquo: "«", raquo: "»", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  hellip: "…", ndash: "–", mdash: "—", eacute: "é", egrave: "è", ecirc: "ê",
  agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù",
  icirc: "î", iuml: "ï", euml: "ë", Eacute: "É", Egrave: "È", Agrave: "À", Ccedil: "Ç",
};

function point(code: number): string {
  return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
}

export function decoderEntites(texte: string): string {
  // Deux passes : certains sites encodent deux fois (&amp;#x27;).
  let s = texte;
  for (let i = 0; i < 2; i++) {
    s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (brut, e: string) => {
      if (e[0] === "#") return point(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) || brut;
      return NOMMEES[e] ?? brut;
    });
  }
  return s.replace(/\s+/g, " ").trim();
}
