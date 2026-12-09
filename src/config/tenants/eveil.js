/**
 * Éveil & Harmonie : « Le studio de la Fée », orchestré par Éliane.
 *
 * Couleurs de la marque : #FAF2EE (crème), #4F3E64 (prune), #1C7A3C (vert), #7D6306 (or).
 * - Les VISUELS du Studio utilisent ces couleurs exactes (fond crème, texte prune).
 * - L'INTERFACE est sombre (contrainte de l'app) : fond prune très foncé, texte crème,
 *   et un or éclairci, car #7D6306 sur fond sombre serait illisible.
 *
 * Marché : vente en ligne, fuseau du Bénin. Pas de territoire : les fragments de
 * `market` portent le secteur (bien-être, soin de soi) et ses règles (aucune
 * allégation de santé ni promesse de résultat).
 */
const eveil = {
  id: 'eveil',

  // ─── Noms ──────────────────────────────────────────────────────────────────
  name: 'Éveil & Harmonie',
  agency: 'Éveil & Harmonie',
  product: 'Le studio de la Fée',
  productFull: 'Le studio de la Fée',
  orchestrator: 'Éliane',
  title: 'Le studio de la Fée — Éveil & Harmonie',
  description: 'Plateforme multi-agents Éveil & Harmonie',

  // ─── Visuel ────────────────────────────────────────────────────────────────
  // Emblème détouré (mains, colonne, étoile). Logo complet : /tenants/eveil/logo-complet.png
  logo: '/tenants/eveil/logo.png',
  colors: {
    primary: '#4F3E64',     // prune (couleur de marque)
    secondary: '#7a5f99',   // prune éclairci : halos et dégradés
    accent: '#d1aa45',      // or de marque, éclairci pour rester lisible sur fond sombre
    accentLight: '#ead08a', // or clair
    soft: '#cdbde0',        // lilas tiré de la prune
    softAlt: '#7fc795',     // vert de marque éclairci (accent des agents)
    bg: '#120d18',          // fond principal : prune presque noire
    bgAlt: '#1b1424',       // fond des panneaux
    bgDeep: '#0e0a13',      // fond de dégradé
    text: '#FAF2EE',        // crème de marque
  },

  // ─── Marché ────────────────────────────────────────────────────────────────
  market: {
    timeZone: 'Africa/Porto-Novo',
    timeZoneLabel: 'Bénin (UTC+1)',

    maevaUI: ' pour les marques de bien-être et de soin de soi vendues en ligne. Tu connais les règles de la communication bien-être : aucune allégation de santé, aucune promesse de résultat sur le corps',
    maevaApi: ' pour les marques de bien-être et de soin de soi vendues en ligne',
    pourZone: ' pour les marques de bien-être vendues en ligne',
    brandVoice: ', spécialisé dans les marques de bien-être et de soin de soi vendues en ligne',
    marronniers: ' Tu intègres les temps forts du soin de soi si pertinent (rentrée, fête des mères, fin d\'année, changements de saison).',
    veilleRegle: '\n- Pour le bien-être en ligne : appuie-toi sur des marques et créatrices réelles du secteur, et signale toute allégation de santé ou promesse de résultat à ne pas reproduire',
    veilleSection: '\n\n## 🌿 FOCUS BIEN-ÊTRE EN LIGNE\nTendances du soin de soi, formats qui convertissent, plateformes dominantes, allégations à éviter.',
    veilleCible: ' travaillant sur le bien-être et le soin de soi vendus en ligne',
    influence: ' pour les marques de bien-être vendues en ligne. Tu privilégies les micro-créatrices crédibles, proches de leur audience, et tu écartes toute promesse de résultat sur le corps',
    offre: '',
    seoCible: ' du bien-être et du soin de soi',
    seoMarche: '\n\nTu connais les contraintes SEO du bien-être : requêtes du quotidien ("rituel du soir", "automassage détente", "moment pour soi après le travail"), concurrence forte des grandes marques, et interdiction des allégations thérapeutiques dans les contenus.',

    territoireDefaut: 'Francophonie (en ligne)',
    territoiresVeille: ['Francophonie (en ligne)', 'France', 'Afrique de l\'Ouest', 'Bénin', 'Global'],
    territoiresInfluence: ['Francophonie (en ligne)', 'France', 'Afrique de l\'Ouest', 'Bénin', 'Global'],
  },

  // ─── Ton maison ────────────────────────────────────────────────────────────
  voice: {
    maison: 'doux, concret, sincère, jamais de promesse de résultat',
    zara: 'concrète, douce et sincère',
    emailPour: ' pour une marque de bien-être qui parle à ses clientes',
  },

  // ─── Exemples affichés dans les champs vides ───────────────────────────────
  examples: {
    lieu: 'en ligne',
    hashtag: '#momentpoursoi',
    marque: 'Ex: Éveil & Harmonie, rituels du soir, femmes 30-65 ans aux journées pénibles',
    secteurVeille: 'Ex: Bien-être, soin de soi, automassage...',
    seoSujet: 'Ex: Comment créer un rituel du soir de vingt minutes',
    seoMotCle: 'Ex: rituel du soir bien-être',
    seoSecondaires: 'Ex: automassage, moment pour soi, détente après le travail',
    studioMarque: 'Ex. Ton doux et concret. Cible : femmes de 30 à 65 ans aux journées pénibles. Aucune promesse de résultat.',
    client: 'Ex: Éveil & Harmonie',
    projet: 'Ex: Lancement du rituel du soir. Objectif : faire essayer le geste de vingt minutes via Instagram et Facebook...',
    audience: 'Ex: Femmes de 30 à 65 ans au travail pénible, mamans après la grossesse',
    brandSpecifs: 'Ex: Ton doux et concret, aucune promesse de résultat, entrée par le corps',
    handle: '@eveiletharmonie',
  },

  // ─── Studio de Zara ────────────────────────────────────────────────────────
  studio: {
    // Ne JAMAIS changer une fois l'installation lancée.
    storagePrefix: 'eveil-studio',
    defaultBrand: {
      slug: 'eveil-harmonie',
      name: 'Éveil & Harmonie',
      handle: '@eveiletharmonie', // à confirmer, modifiable dans le Studio (réglages de la marque)
      palette: { bg: '#FAF2EE', fg: '#4F3E64', accent: '#7D6306', accent2: '#1C7A3C', muted: '#6f6280' },
      fonts: { display: 'Cormorant Garamond', body: 'Lato' },
      markdown: `# Éveil & Harmonie — contexte de marque

## Positionnement
Tout le monde promet des résultats. Presque personne ne vend le fait de s'asseoir
vingt minutes et de s'occuper de soi.

Le marché du bien-être vend des résultats sur le corps : moins de centimètres, une
meilleure circulation, des toxines éliminées. Ces promesses sont invérifiables, souvent
illégales, et surtout toutes identiques. Une femme qui a déjà essayé trois crèmes et
deux compléments ne croit plus personne.

Éveil & Harmonie vend autre chose : un moment, un geste, et le fait de s'en occuper
soi-même. C'est moins excitant à écrire sur une page de vente. C'est ce qui reste
crédible quand tout le reste a été essayé.

Signature : « Prenez soin de vous naturellement ».

## Cible
Des femmes de 30 à 65 ans dont le travail est pénible, qui veulent améliorer leur
confort et augmenter leur bien-être. Et des mamans après leur grossesse.

Ce qui les réunit n'est ni l'âge ni le métier, c'est la soirée. Le corps encaisse la
journée, et le soir se paie. Une infirmière de 34 ans et une commerçante de 58 ans
ont la même fin de journée.

## Ton de voix
Doux, concret, sincère. On parle du geste, du moment, de la sensation du soir même.
Pas de superlatifs, pas d'urgence artificielle. Phrases simples, vocabulaire du
quotidien.

## Interdictions
- Pas de traitement : aucune allégation de santé (guérir, soigner, drainer, éliminer
  les toxines, améliorer la circulation).
- Pas de promesse esthétique : pas de centimètres, de minceur, d'avant/après.
- Pas d'entrée en spiritualité : l'entrée dans la marque se fait par le corps, par le
  concret, par un geste qui se sent le soir même.
- Pas de chiffres de résultat invérifiables.`,
    },
  },
}

export default eveil
