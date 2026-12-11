// ─── Modèles Claude utilisés par la plateforme ──────────────────────────────
// Un seul endroit pour les identifiants. Anthropic retire régulièrement les
// anciens modèles : quand l'un d'eux disparaît, chaque appel renvoie une 404
// et l'agent concerné ne répond plus. On change la valeur ici, c'est tout.
//
// fort   : stratégie, analyse, orchestration, analyses longues.
// rapide : rédaction courante (emails, posts, scripts, déclinaisons).
// studio : routes qui passent par le SDK `ai` (Zara, Imani).
export const MODELES = {
  fort: 'claude-opus-5-5',
  rapide: 'claude-sonnet-5-5',
  studio: 'claude-sonnet-5',
}

// Les modèles actuels réfléchissent avant d'écrire, et cette réflexion est
// comptée dans max_tokens. Sans marge, un livrable calibré à 6 000 tokens
// s'arrêterait au milieu.
export const MARGE_REFLEXION = 16000

// Niveau de réflexion : `medium` suffit pour de la rédaction et garde des
// temps de réponse raisonnables.
const EFFORT = 'medium'

// Paramètres communs d'un appel : modèle, plafond (avec la marge), effort.
export function reglages(model, maxTokens = 8000) {
  return {
    model,
    max_tokens: maxTokens + MARGE_REFLEXION,
    output_config: { effort: EFFORT },
  }
}

// Affiché quand le modèle décline la demande : sans ça, l'agent rend un
// texte vide et on croit à une panne.
export const AVIS_REFUS = `\n\n---\n⚠ DEMANDE DÉCLINÉE — le modèle a refusé de traiter cette demande.\nReformule-la (par exemple sans promesse de résultat médical) et relance.`
