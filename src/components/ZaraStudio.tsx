"use client";
import { useEffect, useState } from "react";
import { ContentStudio, type Handoff } from "./StudioContent";
import { ZaraChat, WELCOME, type Msg } from "./ZaraChat";
import { apiFetch } from "@/lib/access";
import { isPlatformEnabled } from "@/lib/studio/platforms";
import { briefFromMessage } from "@/lib/studio/briefFallback";
import { T, C, RGB, UI } from "@/config/tenant";

/**
 * Zara (B.BOLD Core) :
 *  • onglet Discussion : chat avec Zara (idées, angles, accroches) ;
 *  • onglet Studio : posts, carrousels, stories, inspirations, styles, export ZIP, mode Série.
 * Affiché en plein écran par-dessus l'interface B.BOLD.
 *
 * Les deux onglets restent MONTÉS en permanence (l'inactif est simplement masqué) :
 * changer d'onglet ne fait perdre ni la conversation, ni le contenu en cours dans le Studio.
 */
/** Livrables d'une campagne envoyés au studio : posts de Lola, travail visuel de Zara. */
export interface DepuisCampagne { contenu?: string; visuels?: string; plateformes?: string; client?: string }

export default function ZaraStudio({ onClose, campagne = null }: { onClose: () => void; campagne?: DepuisCampagne | null }) {
  const [tab, setTab] = useState<"chat" | "studio">(campagne ? "studio" : "chat");
  const [messages, setMessages] = useState<Msg[]>([WELCOME]);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Le bandeau confirme le dépôt du brief, puis s'efface : resté affiché, il mentirait dès le contenu suivant.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 15000);
    return () => clearTimeout(t);
  }, [notice]);

  // Arrivée depuis une campagne : chaque post devient une idée du mode Série.
  const [importCampagne, setImportCampagne] = useState<"idle" | "busy" | "error">(campagne ? "busy" : "idle");
  useEffect(() => {
    if (!campagne) return;
    let annule = false;
    (async () => {
      try {
        const brand = (() => { try { return localStorage.getItem("zara.activeBrand") || undefined; } catch { return undefined; } })();
        const r = await apiFetch("/api/studio/campagne", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...campagne, brand }) });
        const j = await r.json().catch(() => ({}));
        if (annule) return;
        if (!r.ok || !Array.isArray(j.items) || !j.items.length) throw new Error(j.error || `Erreur ${r.status}`);
        const items = j.items as { idea: string; format: string }[];
        // Le mode Série applique les mêmes formats à toutes les idées : on prend le plus fréquent.
        const compte = new Map<string, number>();
        items.forEach((it) => compte.set(it.format, (compte.get(it.format) ?? 0) + 1));
        const format = [...compte.entries()].sort((a, b) => b[1] - a[1])[0][0] as Handoff["format"];
        const platform = isPlatformEnabled(j.platform) ? j.platform : null;
        setHandoff({ idea: items[0].idea, ideas: items.map((it) => it.idea), platform, format, nonce: Date.now() });
        setNotice(items.length > 1
          ? `Les ${items.length} posts de la campagne${campagne.client ? ` ${campagne.client}` : ""} sont dans le mode Série, un par ligne. Relis, ajuste, puis lance la série.`
          : `Le post de la campagne${campagne.client ? ` ${campagne.client}` : ""} est dans « Ton idée de contenu ». Relis-le, ajuste, puis génère.`);
        setImportCampagne("idle");
      } catch {
        if (annule) return;
        // Secours : le livrable brut, nettoyé, dans le champ idée. Rien n'est perdu.
        const brut = briefFromMessage(campagne.visuels || campagne.contenu || "");
        if (brut) setHandoff({ idea: brut, nonce: Date.now() });
        setNotice("La préparation automatique n'a pas abouti : le livrable brut est dans « Ton idée de contenu ». Garde un seul post avant de générer.");
        setImportCampagne("error");
      }
    })();
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Condense la conversation en un brief et le dépose dans le Studio. */
  async function goStudio() {
    if (preparing) return;
    const said = messages.filter((m) => m.content.trim() && m !== WELCOME);
    // Rien n'a été échangé : simple changement d'onglet, on ne touche pas au Studio.
    if (!said.some((m) => m.role === "user")) { setTab("studio"); return; }
    setPreparing(true); setNotice(null);
    let idea = "", platform: Handoff["platform"] = null, format: Handoff["format"] = null, viaZara = false;
    try {
      const brand = (() => { try { return localStorage.getItem("zara.activeBrand") || undefined; } catch { return undefined; } })();
      const r = await apiFetch("/api/studio/chat/brief", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: said, brand }) });
      const j = await r.json();
      if (r.ok && typeof j.idea === "string") {
        idea = j.idea.trim(); viaZara = j.source === "zara";
        // un réseau non proposé dans ce studio est ignoré, et son format avec lui (il n'existerait pas ailleurs)
        if (isPlatformEnabled(j.platform)) { platform = j.platform; format = j.format ?? null; }
      }
    } catch { /* réseau : on retombe sur le dernier échange ci-dessous */ }
    if (!idea) {
      // Secours : la dernière proposition de Zara, à défaut la dernière demande.
      const lastZara = [...said].reverse().find((m) => m.role === "assistant");
      const lastUser = [...said].reverse().find((m) => m.role === "user");
      idea = briefFromMessage(lastZara?.content ?? lastUser?.content ?? "");
    }
    setPreparing(false);
    if (idea) {
      setHandoff({ idea, platform, format, nonce: Date.now() });
      setNotice(viaZara ? "Brief de ta discussion déposé dans « Ton idée de contenu ». Relis-le, ajuste, puis génère." : "Ton dernier échange avec Zara est déposé dans « Ton idée de contenu » (le résumé automatique n'a pas abouti). Relis-le avant de générer.");
    }
    setTab("studio");
  }

  return (
    <div className="zara-studio" style={{ position: "fixed", inset: 0, zIndex: 1000, background: `${C.bg}`, overflowY: "auto" }}>
      {/* En-tête + onglets */}
      <div style={{ position: "sticky", top: 0, zIndex: 5, background: `linear-gradient(180deg,${C.bgAlt},${C.bg})`, borderBottom: `1px solid rgba(${RGB.accent},0.25)` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "13px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 22 }}>🎨</span>
            <div>
              <div style={{ fontFamily: UI.fontTitle, fontSize: 17, fontWeight: 900, color: `${C.text}`, lineHeight: 1 }}>Zara</div>
              <div style={{ fontSize: 11, color: `${C.accent}`, fontWeight: 600, letterSpacing: "0.08em", marginTop: 3 }}>{T.name} · discussion & studio de contenu</div>
            </div>
          </div>
          <button onClick={onClose} style={{ padding: "9px 18px", background: `rgba(${RGB.text},0.06)`, border: `1px solid rgba(${RGB.text},0.15)`, borderRadius: 12, color: `${C.text}`, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            ← Retour aux agents
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, padding: "0 24px 0" }}>
          {([["chat", "💬 Discussion"], ["studio", "🎨 Studio"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              padding: "10px 20px", border: 0, cursor: "pointer", fontSize: 13.5, fontWeight: 800,
              background: "transparent", color: tab === k ? `${C.accent}` : `rgba(${RGB.text},0.55)`,
              borderBottom: tab === k ? `2px solid ${C.accent}` : "2px solid transparent",
            }}>{label}</button>
          ))}
        </div>
      </div>

      {/* Contenu */}
      <div style={{ maxWidth: 1480, margin: "18px auto 40px", padding: "24px 28px", borderRadius: 20, background: "#ffffff", color: "#0A0A0A", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
        <div style={{ display: tab === "chat" ? "block" : "none" }}>
          <ZaraChat messages={messages} setMessages={setMessages} onGoStudio={goStudio} preparing={preparing} />
        </div>
        <div style={{ display: tab === "studio" ? "block" : "none" }}>
          {importCampagne === "busy" && (
            <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 12, border: `1px solid ${C.accent}`, background: "#fdf8ea", color: "#6b5413", fontSize: 12.5, fontWeight: 600 }}>
              ⏳ Zara prépare les posts de la campagne pour le studio…
            </div>
          )}
          {notice && (
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14, padding: "10px 14px", borderRadius: 12, border: `1px solid ${C.accent}`, background: "#fdf8ea", color: "#6b5413", fontSize: 12.5, fontWeight: 600 }}>
              <span>✨ {notice}</span>
              <button onClick={() => setNotice(null)} aria-label="Fermer" style={{ border: 0, background: "transparent", color: "#6b5413", cursor: "pointer", fontSize: 14, fontWeight: 800, lineHeight: 1 }}>×</button>
            </div>
          )}
          <ContentStudio handoff={handoff} onHandoffDone={() => setHandoff(null)} />
        </div>
      </div>
    </div>
  );
}
