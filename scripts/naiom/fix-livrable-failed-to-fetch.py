#!/usr/bin/env python3
"""
Correctif « Failed to fetch » sur le bouton « Approuver & créer le livrable »
de l'app naiom-platform (app.bboldagency.fr, VPS Hostinger).

Le bug
------
POST /api/agents/create faisait écrire le livrable à Claude (jusqu'à 8000
tokens, 2 à 4 minutes) AVANT de répondre. Pendant tout ce temps la connexion
restait muette : le téléphone (veille, réseau faible) ou un relais la coupait,
et le navigateur affichait « Failed to fetch ». Le serveur, lui, finissait le
travail et enregistrait le fichier : d'où des livrables en double.

Le correctif
------------
1. Route : POST lance la création en arrière-plan et répond tout de suite
   { jobId } (202). GET /api/agents/create?job=<id> donne l'état :
   running / done (+ résultat, même format qu'avant) / error.
2. Bouton : approveCreate interroge cet état toutes les 3 s. Une coupure
   réseau passagère (écran en veille, tunnel, 4G) n'interrompt plus rien :
   la boucle reprend dès que le téléphone se réveille.

Sécurité
--------
- Toutes les vérifications passent AVANT d'écrire quoi que ce soit.
- Copie de sauvegarde .bak-<date> à côté de chaque fichier modifié.
- Relancer le script sur un code déjà corrigé ne change rien.

Usage
-----
    python3 fix-livrable-failed-to-fetch.py [/chemin/vers/naiom-platform]
    python3 fix-livrable-failed-to-fetch.py --restore [/chemin]   # annule
"""

import re
import shutil
import sys
import time
from pathlib import Path

MARK = "FIX-FAILED-TO-FETCH"
DEFAULT_ROOT = "/proc/115494/root/app/naiom-platform"
ROUTE_REL = "src/app/api/agents/create/route.ts"
CHAT_REL = "src/components/AgentChat.tsx"


def die(msg: str) -> None:
    print(f"\n❌ {msg}\nAucun fichier n'a été modifié.")
    sys.exit(1)


# --------------------------------------------------------------------------
# Route serveur
# --------------------------------------------------------------------------

JOBS_BLOCK = f"""// {MARK} : la création tourne en arrière-plan, le navigateur interroge l'état.
// Avant, la requête restait muette 2 à 4 min et le téléphone la coupait.
type CreateJob = {{ status: "running" | "done" | "error"; result?: unknown; error?: string; at: number }};
const jobStore = globalThis as unknown as {{ __naiomCreateJobs?: Map<string, CreateJob> }};
const JOBS: Map<string, CreateJob> = (jobStore.__naiomCreateJobs ??= new Map());
const JOB_TTL_MS = 60 * 60 * 1000;

function purgeOldJobs() {{
  const now = Date.now();
  for (const [id, job] of JOBS) if (now - job.at > JOB_TTL_MS) JOBS.delete(id);
}}

/** GET /api/agents/create?job=<id> → état de la création lancée par POST. */
export async function GET(req: Request) {{
  const noStore = {{ "Cache-Control": "no-store" }};
  const id = new URL(req.url).searchParams.get("job") ?? "";
  const job = JOBS.get(id);
  if (!job) {{
    return Response.json(
      {{ status: "error", error: "Création introuvable (le serveur a peut-être redémarré). Relance l'approbation." }},
      {{ status: 404, headers: noStore }}
    );
  }}
  if (job.status === "running") return Response.json({{ status: "running" }}, {{ headers: noStore }});
  if (job.status === "error") return Response.json({{ status: "error", error: job.error }}, {{ headers: noStore }});
  return Response.json({{ status: "done", result: job.result }}, {{ headers: noStore }});
}}

"""

RUN_START = "    const run = async (): Promise<Record<string, unknown>> => {\n"

RUN_END = """    };

    purgeOldJobs();
    const jobId = crypto.randomUUID();
    JOBS.set(jobId, { status: "running", at: Date.now() });
    run()
      .then((result) => JOBS.set(jobId, { status: "done", result, at: Date.now() }))
      .catch((e) =>
        JOBS.set(jobId, { status: "error", error: e instanceof Error ? e.message : "Erreur", at: Date.now() })
      );
    return Response.json({ jobId }, { status: 202 });
"""


def patch_route(src: str) -> str:
    if MARK in src:
        return src
    if re.search(r"export\s+(async\s+)?function\s+GET\b|export\s+const\s+GET\b", src):
        die("route.ts exporte déjà un GET : correctif à adapter à la main.")

    post_sig = "export async function POST(req: Request) {"
    if src.count(post_sig) != 1:
        die("route.ts : signature POST introuvable ou en double.")
    # Le bloc jobs se place juste avant le commentaire /** ... */ du POST s'il existe.
    post_idx = src.index(post_sig)
    doc_idx = src.rfind("/**", 0, post_idx)
    insert_at = doc_idx if doc_idx != -1 and "*/" in src[doc_idx:post_idx] and src[doc_idx:post_idx].rstrip().endswith("*/") else post_idx

    # Début du travail long : le premier embranchement après les validations.
    start = re.search(r"\n([ \t]*)// -+ Maya", src) or re.search(r'\n([ \t]*)if \(agentSlug === "proposition"\)', src)
    if not start:
        die("route.ts : bloc « Maya / proposition » introuvable.")
    start_idx = start.start() + 1

    catches = list(re.finditer(r"\n[ \t]*\} catch \(err\) \{", src))
    if not catches:
        die("route.ts : bloc catch final introuvable.")
    end_idx = catches[-1].start() + 1
    if not (post_idx < start_idx < end_idx):
        die("route.ts : structure inattendue (ordre des blocs).")

    body = src[start_idx:end_idx]
    if "generateText(" not in body:
        die("route.ts : appel generateText introuvable dans le bloc de création.")

    # Les erreurs métier deviennent des exceptions (récupérées par le job).
    body, n_err = re.subn(
        r'return Response\.json\(\{ error: ("(?:[^"\\]|\\.)*") \}, \{ status: \d+ \}\);',
        r"throw new Error(\1);",
        body,
    )
    # Les réponses deviennent des valeurs de retour du job : même format qu'avant.
    body, n_ok = re.subn(r"return Response\.json\(", "return (", body)
    if n_ok < 2:
        die(f"route.ts : {n_ok} réponse(s) trouvée(s) dans le bloc de création, 3 attendues.")
    if "Response.json" in body or "new Response" in body:
        die("route.ts : réponse non convertible dans le bloc de création.")

    out = (
        src[:insert_at]
        + JOBS_BLOCK
        + src[insert_at:start_idx]
        + RUN_START
        + body
        + RUN_END
        + src[end_idx:]
    )
    print(f"   route.ts : {n_ok} réponses converties, {n_err} erreur(s) métier, GET ajouté.")
    return out


# --------------------------------------------------------------------------
# Bouton (client)
# --------------------------------------------------------------------------

CHAT_OLD = re.compile(
    r"(?P<i>[ \t]*)const j = await res\.json\(\);\s*\n"
    r"[ \t]*if \(!res\.ok\) throw new Error\(j\.error \|\| `Erreur \$\{res\.status\}`\);\s*\n"
    r"[ \t]*setCreated\(j\);"
)

CHAT_NEW = """{i}// {mark} : POST répond tout de suite { jobId }, on interroge l'état jusqu'au livrable.
{i}// Une coupure réseau passagère (veille, 4G) ne casse plus rien : on réessaie.
{i}const first = await res.json().catch(() => ({}));
{i}if (!res.ok) throw new Error(first.error || `Erreur ${res.status}`);
{i}let j = first;
{i}if (first.jobId) {
{i}  const startedAt = Date.now();
{i}  let fails = 0;
{i}  for (;;) {
{i}    await new Promise((r) => setTimeout(r, 3000));
{i}    if (Date.now() - startedAt > 20 * 60 * 1000) throw new Error("La création prend trop longtemps. Réessaie.");
{i}    let poll: Response;
{i}    try {
{i}      poll = await fetch(`/api/agents/create?job=${encodeURIComponent(first.jobId)}`, { cache: "no-store" });
{i}    } catch {
{i}      if (++fails > 40) throw new Error("Connexion perdue. Vérifie ton réseau puis recharge la page.");
{i}      continue;
{i}    }
{i}    const s = await poll.json().catch(() => null);
{i}    if (poll.status === 404) throw new Error(s?.error || "Création introuvable. Relance l'approbation.");
{i}    if (!poll.ok || !s) {
{i}      if (++fails > 40) throw new Error(s?.error || `Erreur ${poll.status}`);
{i}      continue;
{i}    }
{i}    fails = 0;
{i}    if (s.status === "running") continue;
{i}    if (s.status === "error") throw new Error(s.error || "Erreur pendant la création.");
{i}    j = s.result;
{i}    break;
{i}  }
{i}}
{i}setCreated(j);"""


def patch_chat(src: str) -> str:
    if MARK in src:
        return src
    matches = list(CHAT_OLD.finditer(src))
    if len(matches) != 1:
        die(f"AgentChat.tsx : {len(matches)} bloc(s) « approveCreate » reconnu(s), 1 attendu.")
    m = matches[0]
    if 'fetch("/api/agents/create"' not in src[max(0, m.start() - 600):m.start()]:
        die("AgentChat.tsx : le bloc reconnu n'appelle pas /api/agents/create.")
    new = CHAT_NEW.replace("{i}", m.group("i")).replace("{mark}", MARK)
    print("   AgentChat.tsx : approveCreate interroge maintenant l'état de la création.")
    return src[: m.start()] + new + src[m.end():]


# --------------------------------------------------------------------------

def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    restore = "--restore" in sys.argv
    root = Path(args[0] if args else DEFAULT_ROOT)
    route, chat = root / ROUTE_REL, root / CHAT_REL

    for f in (route, chat):
        if not f.is_file():
            die(f"Fichier introuvable : {f}")

    if restore:
        for f in (route, chat):
            baks = sorted(f.parent.glob(f.name + ".bak-*"))
            if not baks:
                die(f"Aucune sauvegarde pour {f.name}.")
            shutil.copy2(baks[0], f)
            print(f"↩️  {f.name} restauré depuis {baks[0].name}")
        print("\n✅ Code d'origine remis. Reconstruis l'app pour l'appliquer.")
        return

    print("🔍 Vérification du code…")
    old_route, old_chat = route.read_text("utf-8"), chat.read_text("utf-8")
    new_route, new_chat = patch_route(old_route), patch_chat(old_chat)

    if new_route == old_route and new_chat == old_chat:
        print("\n✅ Correctif déjà en place. Rien à faire.")
        return

    stamp = time.strftime("%Y%m%d-%H%M%S")
    for f, old, new in ((route, old_route, new_route), (chat, old_chat, new_chat)):
        if new != old:
            shutil.copy2(f, f.with_name(f"{f.name}.bak-{stamp}"))
            f.write_text(new, "utf-8")
            print(f"💾 {f.name} corrigé (sauvegarde : {f.name}.bak-{stamp})")

    print("\n✅ Correctif appliqué dans le code.")
    print("⚠️  L'app en ligne utilise encore l'ancienne version tant qu'elle n'est pas reconstruite.")


if __name__ == "__main__":
    main()
