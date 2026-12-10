"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/access";
import { decoderEntites } from "@/lib/prospection/texte";
import { T, C, RGB, UI, B, r } from "@/config/tenant";

/**
 * Imani — prospection et partenariats, en plein écran.
 *
 * Quatre étapes par fiche : trouvé (Google Maps) → profilé (site visité) →
 * prêt (messages écrits) → contacté. Le contact part du téléphone ou de la
 * messagerie de la personne : WhatsApp ou email pré-remplis, elle relit, elle
 * envoie. Rien ne part tout seul.
 */

type Status = "detecte" | "enrichi" | "pret" | "contacte";

interface Lead {
  id: string;
  name: string;
  niche: string;
  ville: string;
  category?: string;
  address?: string;
  phone?: string;
  website?: string;
  mapsUrl?: string;
  rating?: number;
  reviewsCount?: number;
  emails?: string[];
  emailVerified?: boolean;
  socials?: string[];
  insights?: string;
  status: Status;
  outreach?: { subject: string; email: string; whatsapp: string; generatedAt: string };
  contactedVia?: "whatsapp" | "email";
  createdAt: string;
  contactedAt?: string;
}

interface Settings { signature: string; villeDefaut: string; indicatif: string; niches: string[] }

interface AgentProps { prenom: string; title: string; emoji: string; color: string }

const LIBELLE: Record<Status, string> = { detecte: "Trouvé", enrichi: "Profilé", pret: "Prêt", contacte: "Contacté" };
const ETAPES: Status[] = ["detecte", "enrichi", "pret", "contacte"];
const CLE_FORM = "imani.recherche";
const POLL_MS = 6000;
const DUREE_MAX_MS = 8 * 60_000;

/**
 * Numéro au format WhatsApp (chiffres seuls, indicatif compris).
 * Au Bénin, le 0 de tête fait partie du numéro depuis 2024 (01 XX XX XX XX) :
 * on ne le retire pas, on ajoute seulement l'indicatif quand il manque.
 */
export function numeroWhatsApp(phone: string | undefined, indicatif: string): string | null {
  if (!phone) return null;
  const brut = phone.trim();
  let chiffres = brut.replace(/\D/g, "");
  if (!chiffres) return null;
  if (brut.startsWith("+")) return chiffres;
  if (chiffres.startsWith("00")) return chiffres.slice(2);
  if (!indicatif || chiffres.startsWith(indicatif)) return chiffres;
  // Le Bénin garde le 0 initial depuis 2024 (01 XX XX XX XX). Ailleurs, le 0 national saute.
  if (indicatif !== "229") chiffres = chiffres.replace(/^0/, "");
  return indicatif + chiffres;
}

async function lireJson(res: Response): Promise<any> {
  try { return await res.json(); } catch { return {}; }
}

export default function ProspectionStudio({ agent, onClose }: { agent: AgentProps; onClose: () => void }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [configured, setConfigured] = useState(true);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [niche, setNiche] = useState("");
  const [ville, setVille] = useState("");
  const [max, setMax] = useState(15);

  const [recherche, setRecherche] = useState<{ runId: string; debut: number } | null>(null);
  const [ecoule, setEcoule] = useState(0);
  const [filtre, setFiltre] = useState<Status | "tous">("tous");
  const [occupe, setOccupe] = useState<Record<string, string>>({});
  const [lot, setLot] = useState<string | null>(null);
  const annule = useRef(false);

  async function charger() {
    try {
      const res = await apiFetch("/api/prospection/leads");
      const j = await lireJson(res);
      if (!res.ok) throw new Error(j.error || `Erreur ${res.status}`);
      setLeads(j.leads || []);
      setConfigured(Boolean(j.configured));
      setSettings(j.settings || null);
      return j.settings as Settings | null;
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Chargement impossible.");
      return null;
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    (async () => {
      const s = await charger();
      let memo: { niche?: string; ville?: string; max?: number } = {};
      try { memo = JSON.parse(localStorage.getItem(CLE_FORM) || "{}"); } catch { /* stockage indisponible */ }
      setNiche(memo.niche || s?.niches?.[0] || "");
      setVille(memo.ville || s?.villeDefaut || "");
      if (memo.max) setMax(memo.max);
    })();
    return () => { annule.current = true; };
  }, []);

  // Chronomètre de la recherche en cours
  useEffect(() => {
    if (!recherche) return;
    const t = setInterval(() => setEcoule(Date.now() - recherche.debut), 1000);
    return () => clearInterval(t);
  }, [recherche]);

  // Suivi de la recherche : on demande le statut jusqu'à la fin
  useEffect(() => {
    if (!recherche) return;
    let fini = false;
    const tick = async () => {
      if (fini || annule.current) return;
      if (Date.now() - recherche.debut > DUREE_MAX_MS) {
        fini = true;
        await apiFetch("/api/prospection/detect", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId: recherche.runId }) }).catch(() => undefined);
        setRecherche(null);
        setErreur("La recherche a pris trop de temps et a été arrêtée. Réessaie avec moins de résultats.");
        return;
      }
      try {
        const q = new URLSearchParams({ runId: recherche.runId, niche, ville });
        const res = await apiFetch(`/api/prospection/detect?${q}`);
        const j = await lireJson(res);
        if (!res.ok) throw new Error(j.error || `Erreur ${res.status}`);
        if (j.status === "running") { setTimeout(tick, POLL_MS); return; }
        fini = true;
        setRecherche(null);
        if (j.status === "failed") { setErreur(j.error || "La recherche a échoué."); return; }
        setInfo(j.total === 0
          ? `Aucun lieu trouvé pour « ${niche} » à ${ville}. Essaie un autre mot ou une autre ville.`
          : `${j.added} nouveau${j.added > 1 ? "x" : ""} lieu${j.added > 1 ? "x" : ""} ajouté${j.added > 1 ? "s" : ""} sur ${j.total} trouvé${j.total > 1 ? "s" : ""}${j.total > j.added ? " (les autres étaient déjà dans ta liste)" : ""}.`);
        setFiltre("detecte");
        await charger();
      } catch (e) {
        fini = true;
        setRecherche(null);
        setErreur(e instanceof Error ? e.message : "Suivi de la recherche impossible.");
      }
    };
    const t = setTimeout(tick, POLL_MS);
    return () => { fini = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recherche]);

  async function lancer() {
    if (recherche || !niche.trim() || !ville.trim()) return;
    setErreur(null); setInfo(null);
    try { localStorage.setItem(CLE_FORM, JSON.stringify({ niche, ville, max })); } catch { /* stockage indisponible */ }
    try {
      const res = await apiFetch("/api/prospection/detect", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ niche: niche.trim(), ville: ville.trim(), max }),
      });
      const j = await lireJson(res);
      if (!res.ok) { if (j.needsConfig) setConfigured(false); throw new Error(j.error || `Erreur ${res.status}`); }
      setEcoule(0);
      setRecherche({ runId: j.runId, debut: Date.now() });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Lancement impossible.");
    }
  }

  async function arreter() {
    if (!recherche) return;
    await apiFetch("/api/prospection/detect", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId: recherche.runId }) }).catch(() => undefined);
    setRecherche(null);
    setInfo("Recherche arrêtée.");
  }

  function remplacer(l: Lead) {
    setLeads((ls) => ls.map((x) => (x.id === l.id ? l : x)));
  }

  async function action(lead: Lead, quoi: "enrich" | "personalize"): Promise<boolean> {
    setOccupe((o) => ({ ...o, [lead.id]: quoi }));
    try {
      const res = await apiFetch(`/api/prospection/${quoi}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId: lead.id }),
      });
      const j = await lireJson(res);
      if (!res.ok) throw new Error(j.error || `Erreur ${res.status}`);
      remplacer(j.lead);
      return true;
    } catch (e) {
      setErreur(`${lead.name} : ${e instanceof Error ? e.message : "échec"}`);
      return false;
    } finally {
      setOccupe((o) => { const n = { ...o }; delete n[lead.id]; return n; });
    }
  }

  async function patch(lead: Lead, body: Record<string, unknown>) {
    const res = await apiFetch("/api/prospection/leads", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId: lead.id, ...body }),
    });
    const j = await lireJson(res);
    if (!res.ok) { setErreur(j.error || `Erreur ${res.status}`); return; }
    remplacer(j.lead);
  }

  async function supprimer(lead: Lead) {
    if (!confirm(`Retirer « ${lead.name} » de ta liste ?`)) return;
    const res = await apiFetch("/api/prospection/leads", {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId: lead.id }),
    });
    if (res.ok) setLeads((ls) => ls.filter((x) => x.id !== lead.id));
    else setErreur((await lireJson(res)).error || "Suppression impossible.");
  }

  /** Fait avancer toutes les fiches d'une étape, une par une. */
  async function avancerTout(de: "detecte" | "enrichi") {
    if (lot) return;
    const cibles = leads.filter((l) => l.status === de);
    if (!cibles.length) return;
    setLot(de); setErreur(null);
    let ok = 0;
    for (const l of cibles) {
      if (annule.current) break;
      if (await action(l, de === "detecte" ? "enrich" : "personalize")) ok++;
    }
    setLot(null);
    setInfo(`${ok} fiche${ok > 1 ? "s" : ""} sur ${cibles.length} ${de === "detecte" ? "profilée" : "prête"}${ok > 1 ? "s" : ""}.`);
  }

  const compte = useMemo(() => Object.fromEntries(ETAPES.map((s) => [s, leads.filter((l) => l.status === s).length])) as Record<Status, number>, [leads]);
  const visibles = filtre === "tous" ? leads : leads.filter((l) => l.status === filtre);
  const indicatif = settings?.indicatif || "";

  const champ: React.CSSProperties = {
    width: "100%", padding: "11px 14px", borderRadius: r(10), border: `1px solid rgba(${RGB.accent},0.3)`,
    background: B.field ?? `rgba(${RGB.primary},0.15)`, color: C.text, fontSize: 14, outline: "none",
  };
  const bouton = (plein: boolean, couleur = C.primary): React.CSSProperties => ({
    padding: "9px 16px", borderRadius: r(10), fontSize: 13, fontWeight: 700, cursor: "pointer",
    border: `1px solid ${couleur}${plein ? "" : "55"}`, background: plein ? couleur : "transparent",
    color: plein ? B.onFill : couleur, whiteSpace: "nowrap",
  });

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: C.bg, overflowY: "auto", color: C.text, fontFamily: UI.fontText }}>
      {/* En-tête */}
      <div style={{ position: "sticky", top: 0, zIndex: 5, background: `linear-gradient(180deg,${C.bgAlt},${C.bg})`, borderBottom: `1px solid rgba(${RGB.accent},0.25)` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "13px 24px", maxWidth: 1180, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <img src={`${UI.avatarDir}/imani.png`} alt={agent.prenom} width={44} height={44}
              style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", objectPosition: "top", border: `2px solid ${agent.color}55` }} />
            <div>
              <div style={{ fontFamily: UI.fontTitle, fontSize: 18, fontWeight: 900, lineHeight: 1 }}>{agent.prenom}</div>
              <div style={{ fontSize: 11, color: C.accent, fontWeight: 600, letterSpacing: "0.08em", marginTop: 3 }}>{T.name} · {agent.title}</div>
            </div>
          </div>
          <button onClick={onClose} style={{ ...bouton(false, C.text), background: `rgba(${RGB.text},0.06)` }}>← Retour aux agents</button>
        </div>
      </div>

      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "24px" }}>
        {!configured && (
          <div style={{ padding: 18, borderRadius: r(14), border: `1px solid ${UI.status.danger}55`, background: `${UI.status.danger}0d`, marginBottom: 20, fontSize: 14, lineHeight: 1.6 }}>
            <strong>La recherche n'est pas branchée.</strong> Il manque le token Apify sur le serveur (variable <code>APIFY_TOKEN</code> du projet Vercel). Tu peux quand même travailler les fiches déjà présentes.
          </div>
        )}

        {/* Recherche */}
        <div style={{ background: B.surface, borderRadius: r(16), padding: 20, boxShadow: UI.cardShadow, border: `1px solid ${B.border}`, marginBottom: 20 }}>
          <div style={{ fontFamily: UI.fontTitle, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Trouver des lieux à contacter</div>
          <div style={{ fontSize: 13, color: `rgba(${RGB.text},0.6)`, marginBottom: 16 }}>
            Employeurs pour des ateliers, maternités et sages-femmes pour les mamans, lieux de bien-être pour des partenariats.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(180px,2fr) minmax(140px,1.4fr) minmax(110px,0.8fr) auto", gap: 10, alignItems: "end" }}>
            <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.accent }}>
              Type de lieu
              <input list="imani-niches" value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="Ex: clinique" disabled={!!recherche} style={{ ...champ, marginTop: 6 }} />
              <datalist id="imani-niches">{(settings?.niches || []).map((n) => <option key={n} value={n} />)}</datalist>
            </label>
            <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.accent }}>
              Ville
              <input value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Ex: Cotonou" disabled={!!recherche} style={{ ...champ, marginTop: 6 }} />
            </label>
            <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.accent }}>
              Nombre
              <select value={max} onChange={(e) => setMax(Number(e.target.value))} disabled={!!recherche} style={{ ...champ, marginTop: 6 }}>
                {[5, 10, 15, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            {recherche
              ? <button onClick={arreter} style={{ ...bouton(false, UI.status.danger), padding: "11px 18px" }}>Arrêter</button>
              : <button onClick={lancer} disabled={!configured || !niche.trim() || !ville.trim()}
                  style={{ ...bouton(true, C.secondary), padding: "11px 22px", opacity: !configured || !niche.trim() || !ville.trim() ? 0.5 : 1 }}>Trouver →</button>}
          </div>
          {recherche && (
            <div style={{ marginTop: 14, fontSize: 13, color: C.secondary, fontWeight: 600 }}>
              Recherche sur Google Maps en cours… {Math.floor(ecoule / 60000)}:{String(Math.floor(ecoule / 1000) % 60).padStart(2, "0")} · compte 1 à 4 minutes. Tu peux continuer à travailler tes fiches.
            </div>
          )}
        </div>

        {erreur && (
          <div onClick={() => setErreur(null)} style={{ padding: "12px 16px", borderRadius: r(12), background: `${UI.status.danger}10`, border: `1px solid ${UI.status.danger}44`, color: UI.status.danger, fontSize: 13, marginBottom: 14, cursor: "pointer" }}>
            ⚠ {erreur} <span style={{ opacity: 0.6 }}>(clique pour fermer)</span>
          </div>
        )}
        {info && (
          <div onClick={() => setInfo(null)} style={{ padding: "12px 16px", borderRadius: r(12), background: `${C.secondary}10`, border: `1px solid ${C.secondary}44`, color: C.secondary, fontSize: 13, marginBottom: 14, cursor: "pointer" }}>
            ✓ {info}
          </div>
        )}

        {/* Filtres + actions groupées */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 16 }}>
          {(["tous", ...ETAPES] as const).map((s) => {
            const actif = filtre === s;
            const n = s === "tous" ? leads.length : compte[s];
            return (
              <button key={s} onClick={() => setFiltre(s)} style={{
                padding: "7px 14px", borderRadius: r(20), fontSize: 12, fontWeight: 700, cursor: "pointer",
                border: `1px solid ${actif ? C.primary : `rgba(${RGB.text},0.15)`}`, background: actif ? C.primary : "transparent",
                color: actif ? B.onFill : C.text,
              }}>{s === "tous" ? "Tous" : LIBELLE[s]} · {n}</button>
            );
          })}
          <div style={{ flex: 1 }} />
          {compte.detecte > 0 && <button onClick={() => avancerTout("detecte")} disabled={!!lot} style={{ ...bouton(false, C.primary), opacity: lot ? 0.5 : 1 }}>{lot === "detecte" ? "Profilage…" : compte.detecte === 1 ? "Profiler le lieu trouvé" : `Profiler les ${compte.detecte} lieux trouvés`}</button>}
          {compte.enrichi > 0 && <button onClick={() => avancerTout("enrichi")} disabled={!!lot} style={{ ...bouton(false, C.accent), opacity: lot ? 0.5 : 1 }}>{lot === "enrichi" ? "Rédaction…" : compte.enrichi === 1 ? "Écrire le message" : `Écrire les ${compte.enrichi} messages`}</button>}
        </div>

        {chargement ? (
          <div style={{ padding: 40, textAlign: "center", color: `rgba(${RGB.text},0.5)` }}>Chargement…</div>
        ) : visibles.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: `rgba(${RGB.text},0.55)`, fontSize: 14, background: B.surface, borderRadius: r(16), border: `1px dashed rgba(${RGB.accent},0.35)` }}>
            {leads.length === 0 ? "Ta liste est vide. Lance une première recherche ci-dessus." : "Aucune fiche à cette étape."}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(340px,1fr))", gap: 14 }}>
            {visibles.map((l) => (
              <Fiche key={l.id} lead={l} indicatif={indicatif} occupe={occupe[l.id]} champ={champ} bouton={bouton}
                onEnrich={() => action(l, "enrich")} onWrite={() => action(l, "personalize")}
                onPatch={(b) => patch(l, b)} onDelete={() => supprimer(l)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Fiche({ lead: l, indicatif, occupe, champ, bouton, onEnrich, onWrite, onPatch, onDelete }: {
  lead: Lead; indicatif: string; occupe?: string; champ: React.CSSProperties;
  bouton: (plein: boolean, couleur?: string) => React.CSSProperties;
  onEnrich: () => void; onWrite: () => void; onPatch: (b: Record<string, unknown>) => void; onDelete: () => void;
}) {
  const [brouillon, setBrouillon] = useState(l.outreach);
  const [copie, setCopie] = useState<string | null>(null);
  useEffect(() => { setBrouillon(l.outreach); }, [l.outreach]);

  const modifie = Boolean(brouillon && l.outreach && (brouillon.subject !== l.outreach.subject || brouillon.email !== l.outreach.email || brouillon.whatsapp !== l.outreach.whatsapp));
  const wa = numeroWhatsApp(l.phone, indicatif);
  const email = l.emails?.[0];
  const couleur: Record<Status, string> = { detecte: `rgba(${RGB.text},0.45)`, enrichi: C.primary, pret: C.accent, contacte: C.secondary };

  async function copier(cle: string, texte: string) {
    try { await navigator.clipboard.writeText(texte); setCopie(cle); setTimeout(() => setCopie(null), 1800); } catch { /* presse-papiers bloqué */ }
  }

  function ouvrir(via: "whatsapp" | "email") {
    const o = brouillon ?? l.outreach;
    if (!o) return;
    const url = via === "whatsapp"
      ? `https://wa.me/${wa}?text=${encodeURIComponent(o.whatsapp)}`
      : `mailto:${encodeURIComponent(email ?? "")}?subject=${encodeURIComponent(o.subject)}&body=${encodeURIComponent(o.email)}`;
    window.open(url, "_blank", "noopener");
    // Ouvrir ne veut pas dire envoyer : on demande confirmation avant de marquer.
    setTimeout(() => {
      if (confirm(`Message envoyé à « ${l.name} » ? Si oui, la fiche passe en « Contacté ».`)) onPatch({ status: "contacte", contactedVia: via });
    }, 600);
  }

  return (
    <div style={{ background: B.surface, borderRadius: r(16), padding: 18, boxShadow: UI.cardShadow, border: `1px solid ${B.border}`, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: UI.fontTitle, fontSize: 16, fontWeight: 800, lineHeight: 1.25 }}>{l.name}</div>
          <div style={{ fontSize: 12, color: `rgba(${RGB.text},0.6)`, marginTop: 2 }}>
            {l.category || l.niche} · {l.ville}{l.rating ? ` · ★ ${l.rating} (${l.reviewsCount ?? 0})` : ""}
          </div>
        </div>
        <span style={{ padding: "3px 10px", borderRadius: r(20), fontSize: 10, fontWeight: 800, letterSpacing: "0.06em", color: couleur[l.status], border: `1px solid ${couleur[l.status]}`, whiteSpace: "nowrap" }}>
          {LIBELLE[l.status].toUpperCase()}
        </span>
      </div>

      <div style={{ fontSize: 12.5, lineHeight: 1.7, color: `rgba(${RGB.text},0.8)` }}>
        {l.phone && <div>📞 {l.phone}{wa ? "" : " (numéro illisible pour WhatsApp)"}</div>}
        {l.emails?.length ? <div>✉️ {l.emails.join(", ")} {l.emailVerified ? <span style={{ color: C.secondary, fontWeight: 700 }}>· domaine valide</span> : <span style={{ opacity: 0.6 }}>· non vérifié</span>}</div> : null}
        {l.website && <div>🌐 <a href={l.website} target="_blank" rel="noopener noreferrer" style={{ color: C.primary }}>{l.website.replace(/^https?:\/\//, "").slice(0, 40)}</a></div>}
        {l.mapsUrl && <div>📍 <a href={l.mapsUrl} target="_blank" rel="noopener noreferrer" style={{ color: C.primary }}>Voir sur Google Maps</a></div>}
        {l.insights && <div style={{ marginTop: 4, fontStyle: "italic", color: `rgba(${RGB.text},0.65)` }}>{decoderEntites(l.insights)}</div>}
      </div>

      {(l.status === "pret" || l.status === "contacte") && brouillon && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: `1px solid ${B.border}`, paddingTop: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: C.accent }}>MESSAGE WHATSAPP</div>
          <textarea value={brouillon.whatsapp} rows={4} onChange={(e) => setBrouillon({ ...brouillon, whatsapp: e.target.value })} style={{ ...champ, fontSize: 13, resize: "vertical" }} />
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: C.accent, marginTop: 4 }}>EMAIL</div>
          <input value={brouillon.subject} onChange={(e) => setBrouillon({ ...brouillon, subject: e.target.value })} style={{ ...champ, fontSize: 13, fontWeight: 700 }} />
          <textarea value={brouillon.email} rows={6} onChange={(e) => setBrouillon({ ...brouillon, email: e.target.value })} style={{ ...champ, fontSize: 13, resize: "vertical" }} />
          {modifie && <button onClick={() => onPatch({ outreach: brouillon })} style={bouton(true, C.primary)}>Enregistrer mes retouches</button>}
        </div>
      )}

      {l.status === "contacte" && (
        <div style={{ fontSize: 12, color: C.secondary, fontWeight: 700 }}>
          ✓ Contacté{l.contactedVia ? ` par ${l.contactedVia === "whatsapp" ? "WhatsApp" : "email"}` : ""}{l.contactedAt ? ` le ${new Date(l.contactedAt).toLocaleDateString("fr-FR")}` : ""}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: "auto", paddingTop: 4 }}>
        {occupe ? (
          <span style={{ fontSize: 13, color: C.accent, fontWeight: 700 }}>{occupe === "enrich" ? "Visite du site…" : "Imani écrit…"}</span>
        ) : (
          <>
            {l.status === "detecte" && <button onClick={onEnrich} style={bouton(true, C.primary)}>Profiler</button>}
            {l.status === "enrichi" && <button onClick={onWrite} style={bouton(true, C.accent)}>Écrire le message</button>}
            {l.status === "pret" && (
              <>
                <button onClick={() => ouvrir("whatsapp")} disabled={!wa} title={wa ? "" : "Pas de numéro exploitable"} style={{ ...bouton(true, C.secondary), opacity: wa ? 1 : 0.4 }}>WhatsApp</button>
                <button onClick={() => ouvrir("email")} disabled={!email} title={email ? "" : "Pas d'email trouvé"} style={{ ...bouton(false, C.primary), opacity: email ? 1 : 0.4 }}>Email</button>
                <button onClick={() => copier("wa", brouillon?.whatsapp ?? "")} style={bouton(false, C.text)}>{copie === "wa" ? "✓ Copié" : "Copier"}</button>
                <button onClick={onWrite} style={bouton(false, C.accent)}>Réécrire</button>
              </>
            )}
            {l.status === "contacte" && <button onClick={() => onPatch({ status: "pret" })} style={bouton(false, C.text)}>Remettre en « Prêt »</button>}
            <div style={{ flex: 1 }} />
            <button onClick={onDelete} title="Retirer de la liste" style={{ ...bouton(false, UI.status.danger), padding: "9px 12px" }}>✕</button>
          </>
        )}
      </div>
    </div>
  );
}
