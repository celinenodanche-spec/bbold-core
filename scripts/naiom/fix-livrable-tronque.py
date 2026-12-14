#!/usr/bin/env python3
"""
Correctif « livrable tronqué » pour naiom-platform (app.bboldagency.fr).

Le bug
------
POST /api/agents/create plafonnait le livrable à maxOutputTokens: 8000.
Un brief complet de Maeva dépasse ce plafond : Claude s'arrêtait net au
milieu d'une phrase et le fichier enregistré était coupé.

Le correctif
------------
1. Plafond relevé à 32 000 tokens par passe. La création tourne en
   arrière-plan (correctif FIX-FAILED-TO-FETCH), le temps n'est plus une limite.
2. Filet de sécurité : si Claude atteint quand même le plafond
   (finishReason === "length"), on lui demande de reprendre exactement où il
   s'est arrêté, jusqu'à 3 reprises. Le livrable est toujours complet.

À lancer APRÈS fix-livrable-failed-to-fetch.py.

Usage
-----
    python3 fix-livrable-tronque.py [/chemin/vers/naiom-platform]
    python3 fix-livrable-tronque.py --restore [/chemin]   # annule
"""

import re
import shutil
import sys
import time
from pathlib import Path

MARK = "FIX-LIVRABLE-TRONQUE"
PREV_MARK = "FIX-FAILED-TO-FETCH"
DEFAULT_ROOT = "/home/celinemdsbbold/bbold/naiom-platform"
ROUTE_REL = "src/app/api/agents/create/route.ts"
MAX_TOKENS = 32000

HELPER = f"""// {MARK} : plus de plafond à 8000 tokens. Si Claude atteint malgré tout la
// limite, on lui fait reprendre exactement où il s'est arrêté (3 reprises max).
type FullGenOpts = {{
  model: Parameters<typeof generateText>[0]["model"];
  maxOutputTokens: number;
  system?: string;
  prompt: string;
}};
async function generateFull(opts: FullGenOpts): Promise<{{ text: string }}> {{
  let text = "";
  for (let round = 0; round < 4; round++) {{
    const r =
      round === 0
        ? await generateText(opts)
        : await generateText({{
            model: opts.model,
            maxOutputTokens: opts.maxOutputTokens,
            system: opts.system,
            messages: [
              {{ role: "user", content: opts.prompt }},
              {{ role: "assistant", content: text.trimEnd() }},
              {{
                role: "user",
                content:
                  "Ta réponse a été coupée par la limite de longueur. Continue EXACTEMENT là où tu t'es arrêté, " +
                  "sans rien répéter, sans préambule ni commentaire : uniquement la suite du livrable.",
              }},
            ],
          }});
    // Collage brut : Claude reprend au caractère près (mot coupé compris).
    text += r.text;
    if (r.finishReason !== "length") break;
  }}
  return {{ text }};
}}

"""


def die(msg: str) -> None:
    print(f"\n❌ {msg}\nAucun fichier n'a été modifié.")
    sys.exit(1)


def patch(src: str) -> str:
    if MARK in src:
        return src
    if PREV_MARK not in src:
        die("Lance d'abord fix-livrable-failed-to-fetch.py (création en arrière-plan).")

    calls = re.findall(r"const \{ text \} = await generateText\(\{", src)
    if len(calls) != 1:
        die(f"{len(calls)} appel(s) « const {{ text }} = await generateText » trouvé(s), 1 attendu.")
    src = src.replace("const { text } = await generateText({", "const { text } = await generateFull({", 1)

    src, n = re.subn(r"maxOutputTokens:\s*\d+\s*,", f"maxOutputTokens: {MAX_TOKENS},", src)
    if n != 1:
        die(f"{n} réglage(s) maxOutputTokens trouvé(s), 1 attendu.")

    anchor = "/** GET /api/agents/create?job=<id>"
    if src.count(anchor) != 1:
        die("Bloc GET du correctif précédent introuvable.")
    src = src.replace(anchor, HELPER + anchor, 1)
    print(f"   route.ts : plafond {MAX_TOKENS} tokens + reprise automatique si coupure.")
    return src


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    route = Path(args[0] if args else DEFAULT_ROOT) / ROUTE_REL
    if not route.is_file():
        die(f"Fichier introuvable : {route}")

    if "--restore" in sys.argv:
        baks = sorted(route.parent.glob(route.name + ".bak-tronque-*"))
        if not baks:
            die("Aucune sauvegarde de ce correctif.")
        shutil.copy2(baks[0], route)
        print(f"↩️  route.ts restauré depuis {baks[0].name}\n✅ Reconstruis l'app pour l'appliquer.")
        return

    print("🔍 Vérification du code…")
    old = route.read_text("utf-8")
    new = patch(old)
    if new == old:
        print("\n✅ Correctif déjà en place. Rien à faire.")
        return
    stamp = time.strftime("%Y%m%d-%H%M%S")
    shutil.copy2(route, route.with_name(f"{route.name}.bak-tronque-{stamp}"))
    route.write_text(new, "utf-8")
    print(f"💾 route.ts corrigé (sauvegarde : {route.name}.bak-tronque-{stamp})")
    print("\n✅ Correctif appliqué dans le code. Reconstruis l'app pour l'activer.")


if __name__ == "__main__":
    main()
