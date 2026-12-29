# Commande /start-session

Demarrage de session : lecture de la memoire projet et creation de la team de travail.

## Argument recu

$ARGUMENTS

## Instructions

### Etape 1 — Verification des mises a jour du template

**Premiere action, avant tout le reste.**

Si `TEMPLATE_claude/.template-source.json` existe :

```bash
TEMPLATE_REPO=$(cat TEMPLATE_claude/.template-source.json | jq -r '.repo')
KNOWN_COMMIT=$(cat TEMPLATE_claude/.template-source.json | jq -r '.commit // ""')
KNOWN_TAG=$(cat TEMPLATE_claude/.template-source.json | jq -r '.tag // ""')
SYNCED_AT=$(cat TEMPLATE_claude/.template-source.json | jq -r '.synced_at // ""')

# Meme reference que /init-project (« Fetch du Template depuis GitHub ») : le DERNIER TAG, jamais le HEAD de la
# branche — /init-project deploie un tag ; comparer au HEAD redemanderait la mise a jour des qu'un commit
# suit le dernier tag sur la branche.
LATEST_TAG=$(gh api repos/$TEMPLATE_REPO/tags --jq '.[0].name // empty' 2>/dev/null || echo "")
LATEST_COMMIT=$(gh api repos/$TEMPLATE_REPO/tags --jq '.[0].commit.sha // empty' 2>/dev/null || echo "")
```

| Resultat | Action |
|----------|--------|
| `LATEST_COMMIT` vide (pas de reseau / gh non auth) | Continuer silencieusement |
| `LATEST_COMMIT` = `KNOWN_COMMIT` | Template a jour — continuer |
| `LATEST_COMMIT` ≠ `KNOWN_COMMIT` | **Avertir et demander confirmation** (via `AskUserQuestion`) |

Si mise a jour disponible, afficher **avant de continuer** :

```
⚠️  Mise a jour du template disponible

   Template  : $TEMPLATE_REPO
   Sync local : $KNOWN_TAG — $SYNCED_AT ($KNOWN_COMMIT)
   Disponible : $LATEST_TAG ($LATEST_COMMIT)

   Il est recommande de synchroniser avant de demarrer la session.
   Lancez /init-project (option d) pour mettre a jour commandes et agents.

```

Puis poser la question via `AskUserQuestion` (jamais en texte) :
`"Mise a jour du template disponible ($KNOWN_TAG → $LATEST_TAG) — comment proceder ?"` — options : **Continuer quand meme** /
**Stopper et lancer /init-project** (Recommande).

- Si **stopper** → stopper ici, l'utilisateur lance `/init-project`
- Si **continuer** → continuer avec les etapes suivantes

### Etape 2 — Détection d'un workflow interrompu, puis purge

**Jamais de purge avant cette détection** : un terminal tué (crash, coupure, fermeture) laisse un workflow en cours
dont l'avancement vit dans `.claude/workflow-state.json`, `.claude/workflow/` et `_work/`.

```bash
STATE=.claude/workflow-state.json
# status absent (etat anterieur a ce champ) : termine si toutes les phases sont completed/skipped
DONE_Q='(.status // (if ([.phases[]?.status] | length > 0 and all(. == "completed" or . == "skipped"))
          then "completed" else "in_progress" end)) | IN("completed","abandoned")'
INTERRUPTED=""
if [ -f "$STATE" ] && ! jq -e "$DONE_Q" "$STATE" >/dev/null; then
  INTERRUPTED=1
  # Filet : `status` reste a in_progress alors que la PROD est livree (etat final non ecrit avant le RETEX) → termine de fait.
  # Livre = tag vX.Y.Z present ET branche de travail supprimee (local + origin : fin de deploiement PROD reussi, deploy Etape 6).
  # Publication et marketing sont des actions complementaires : elles ne conditionnent pas la fin du workflow.
  # Rien n'est reecrit ni merge (fichier tracke, PROD = zero modification).
  VER=$(jq -r '.version // empty' "$STATE"); BR=$(jq -r '.branch // empty' "$STATE"); BR=${BR:-milestone/v$VER}
  if [ -n "$VER" ] && [ "$VER" != "X.Y.Z" ] \
     && { git rev-parse -q --verify "refs/tags/v$VER" >/dev/null || git ls-remote --exit-code --tags origin "refs/tags/v$VER" >/dev/null 2>&1; } \
     && ! git rev-parse -q --verify "refs/heads/$BR" >/dev/null \
     && ! git ls-remote --exit-code --heads origin "$BR" >/dev/null 2>&1; then
    INTERRUPTED=""; DELIVERED="$VER"
  fi
fi
```

| Résultat | Action |
|----------|--------|
| `INTERRUPTED` vide | Purge complète : `rm -rf _work/` — continuer. Si `DELIVERED` est posé : afficher une ligne « Workflow v<DELIVERED> livré (PROD publiée, branche de travail supprimée) — `status` résiduel ignoré » et **signaler** `⚠ workflow-state.json non finalisé avant le RETEX` (défaut de la session précédente, sans impact) ; ne **jamais** proposer de reprendre |
| `INTERRUPTED=1` | Afficher le résumé ci-dessous, puis demander via `AskUserQuestion` |

Résumé (lu depuis `$STATE`) :

```
⚠️  Workflow interrompu détecté
   Type / version : <type> — <version> (branche <branch>)
   Phase          : <phase en cours>   Cycle : <cycles>
   Lots           : <lots.current> en <phase du lot> — terminés : <liste> — restants : <liste>   (si lots)
   Plan validé    : <plan>   (absent → « plan perdu, re-planification nécessaire »)
   Dernière maj   : <updated_at>
```

Question : `"Workflow <type> <version> interrompu en phase <phase> — reprendre ?"` — options :
**Reprendre le workflow** (Recommandé) : purge sélective, reprise à l'étape 4bis /
**Abandonner et repartir de zéro** : `$STATE` passe à `status: "abandoned"`, purge complète. Les commits, la branche,
les labels GitHub et le plan copié dans `.claude/workflow/` sont conservés.

- **Reprendre** → purge sélective (seuls les fichiers temporaires et les ordres déjà consommés) :
  ```bash
  rm -rf _work/tmp/ _work/tasks/
  ```
  `_work/reports/`, `_work/handoff/`, `_work/tests-ledger.md` et `_work/mockup/` sont conservés. Mémoriser
  `RESUME=1` pour l'étape 4bis.
- **Abandonner** → `rm -rf _work/`.

> `_work/` est gitignored : la purge complète est sans risque une fois l'état du workflow écarté.

### Etape 3 — Lecture de la memoire projet

Lire `.claude/memory/MEMORY.md` (source de verite unique).

Extraire :
- Version courante et environnements
- Travail en cours (branche, phase, issues actives)
- Regles critiques du projet
- Corrections de comportement a appliquer

### Etape 3bis — Modele et effort du teamleader

Resoudre les valeurs attendues (`MODEL_EFFORT.md` section 7) : frontmatter de `.claude/agents/teamleader.md`
s'il existe, sinon de `.claude/agents/teamleader.template.md`. Les comparer a `.claude/settings.json`
(`model`, `effortLevel`) et au modele de la session courante :

- `settings.json` differe des valeurs resolues → afficher une ligne « settings.json en retard — relancer
  `/init-project` (mises a jour) » et continuer ;
- la session ne tourne pas avec le modele/effort attendus (ou ne peut pas le verifier pour l'effort) → afficher une
  seule fois les commandes a taper : `/model <modele>` et `/effort <effort>`, puis continuer. Ne jamais tenter de
  changer soi-meme le modele.

### Etape 4 — Creation de la TEAM et spawn du socle (+ team du milestone en cours)

**Sans demander confirmation** :

1. **TeamCreate** avec le nom `{TEAM_NAME}` (defini dans CLAUDE.md)

2. **Resoudre modele et effort de chaque teammate** (`MODEL_EFFORT.md` section 7) : frontmatter du compagnon
   `.claude/agents/<nom>.md` (instance generique : `generic.<nom>.md` puis `generic.md`) s'il en a un, sinon
   frontmatter de `.claude/agents/<nom>.template.md`. Les passer **explicitement** au spawn — sans cela le teammate
   herite du modele et de l'effort de la session du teamleader.

3. **Spawner en parallèle** (types de spawn : `agents/context/MILESTONE_CADRAGE.md` 4.1) — table « Agents Disponibles »
   de CLAUDE.md, colonne `Spawn` :
   - tous les agents `socle` (valeur historique `permanent` = `socle`) ;
   - **si un workflow est en cours** (étape 2 : `RESUME=1`, ou état non terminé) : en plus, les agents de
     `cadrage.team` de `.claude/workflow-state.json`. `cadrage` absent : si `plan` est renseigné (GATE 2 passé —
     workflow démarré en v3), tous les agents `milestone` ; sinon (interrompu avant le GATE 2) rien de plus, la team
     sera spawnée à la validation du cadrage ;
   - jamais les agents `milestone` hors team ni les `ponctuel` — ils sont spawnés au GATE 2 du prochain milestone
     ou à la demande.

```
Pour chaque agent retenu :
Task({
  name: "<nom-canonique>",
  subagent_type: "<nom-canonique>",
  model: <modele resolu>,
  effort: <effort resolu>,
  prompt: "Lis .claude/agents/context/TEAMMATES_PROTOCOL.template.md puis .claude/agents/<nom>.template.md
           (et .claude/agents/<nom>.md s'il existe — adaptations projet).
           Tu fais partie de {TEAM_NAME} sur {PROJECT_NAME}.
           Mets-toi en IDLE après avoir envoyé ACTIF — le teamleader t'enverra ta tâche."
})
```

Pour une **instance générique** (fichier = `generic.template.md` + `generic.<nom>.md`) :

```
Task({
  name: "<nom>",
  subagent_type: "generic",
  model: <modele resolu>,
  effort: <effort resolu>,
  prompt: "Lis .claude/agents/context/TEAMMATES_PROTOCOL.template.md, puis .claude/agents/generic.template.md
           puis ta spécification .claude/agents/generic.<nom>.md (obligatoire).
           Tu es l'instance `<nom>` et fais partie de {TEAM_NAME} sur {PROJECT_NAME}.
           Mets-toi en IDLE après avoir envoyé ACTIF — le teamleader t'enverra ta tâche."
})
```

> Les agents `ponctuel` (ex: `security`, `infra`, `marketing`) sont spawnés à la demande par leur commande ou leur phase ;
> les agents `milestone` le sont à l'application du cadrage (GATE 2) — ne pas les inclure ici hors milestone en cours.

4. **Attendre les ACTIF de tous les teammates** avant de continuer.

> Après cette étape, le teamleader n'utilise plus que `SendMessage` — aucun nouveau spawn pendant la session, sauf
> la team d'un milestone à l'application de son cadrage (GATE 2), les agents `ponctuel` (à la demande) et le respawn
> d'un effectif perdu ou incomplet (`agents/context/MILESTONE_CADRAGE.md` 4.2).
>
> **Même effectif sans `/start-session`** : quand Claude Code annonce lui-même la reprise (« tes teammates ont été
> perdus… relance les teammates nécessaires »), le teamleader applique les points 2 à 4 ci-dessus (socle + team du
> milestone en cours, pas seulement les agents des tâches non terminées), puis l'étape 4bis.

### Etape 4bis — Reprise du workflow interrompu (si `RESUME=1`)

Les teammates viennent d'être respawnés : ils n'ont **aucun** souvenir du workflow. Un champ `template_update` en
`pending` (mise à jour du template demandée entre deux lots, `agents/cdp.md` « Verrou de démarrage d'un lot ») : template
désormais à jour → l'effacer et rouvrir le verrou normalement ; pas à jour → l'étape 1 a déjà reposé la question. Le teamleader reconstitue l'état
avant tout ordre, puis reprend comme `/<type> resume <phase>` (`context/CDP_WORKFLOWS.md` §12 « Reprise après
interruption ») :

1. **Rapprocher les trois sources** — en cas de désaccord, git et GitHub priment sur le fichier d'état :
   - `$STATE` : phase, lot courant, SHA enregistrés, chemins de rapports/handoffs ;
   - git (ordre à `deployer`) : branche courante = `branch` de l'état, commits depuis le dernier SHA enregistré,
     `git status --short` (travail non commité des teammates tués) ;
   - GitHub (ordre à `deployer`) : labels des issues du milestone — toute la machine d'états (`context/GITHUB.md` §9) :
     phase `PLANNING` / `PLAN A VALIDER` / `PRET` / `EN COURS` / `EN REVIEW` / `EN QA` / `LOT A VALIDER` / `VALIDE` /
     `A PUBLIER` / `DONE`, plus `BLOQUE`, `VALID-HUMAINE` et `QA-AGENT` (superposés à la phase), et le lot (`LOT-N`) de chaque issue.
2. **Travail non commité** (arbre sale) : présenter le diff résumé (fichiers + agent probable), puis
   `AskUserQuestion` : `"Modifications non commitées laissées par l'interruption — que faire ?"` — options :
   **Commiter en WIP** (Recommandé) : commit `wip(<scope>): reprise après interruption` par `deployer` /
   **Stasher** / **Jeter** (`git restore`/`git clean` par `deployer`, après confirmation).
3. **Plan absent** (`plan` nul ou fichier manquant — ex. workflow lancé avant ce mécanisme) : utiliser
   `phases.plan.report` s'il existe encore dans `_work/reports/` (et le copier dans `.claude/workflow/`) ; sinon
   reprise à la phase PLAN — le planner repart des issues, de leurs labels de lot et des commits existants, le lot
   courant et les lots terminés lui sont indiqués.
4. **Reprendre la phase interrompue depuis son début** : une phase `in_progress` est rejouée entièrement (le travail
   d'un teammate tué n'est fiable que s'il a été commité ; chaque ordre indique les commits déjà présents). Les phases
   et les lots `completed` ne sont jamais rejoués ; `_work/tests-ledger.md` évite de relancer un scope de tests déjà
   VALIDATED sur le même code (`context/TEST_PLAN.md` 15.6).
5. **Sous-agents orphelins** : aucun `sub-planner-*` / `sub-reviewer-*` / `sub-qa-*` ne survit au terminal ; les
   délégations en cours sont relancées avec la phase.

Afficher la ligne de reprise dans la confirmation (étape 6) : `**Reprise** : <type> <version> — <lot> en <phase>`.

### Etape 5 — Etat du backlog GitHub

Executer les deux requetes en parallele :

**Milestone en cours** (`open` AVEC `due_on` — un `open` sans `due_on` est « planifié », jamais pris pour l'actif, `context/GITHUB.md` 3.0 ; plusieurs en cours → le plus ancien) :
```bash
gh api repos/{owner}/{repo}/milestones \
  --jq '[.[] | select(.state=="open" and .due_on != null)] | sort_by(.due_on) | .[0] | {title, open_issues, closed_issues, due_on}'
```
Calculer : `progress = closed_issues / (open_issues + closed_issues) * 100`
Si aucun milestone en cours → ne pas afficher le bloc milestone (les milestones planifiés ne sont pas affichés ici).

**Issues ouvertes :**
```bash
gh issue list --state open --limit 50 \
  --json number,title,labels,milestone,assignees,updatedAt \
  --jq 'sort_by(.milestone.title, .number) | .[] | [.number, .title, ([.labels[].name] | join(",")), (.milestone.title // "—"), ([.assignees[].login] | join(",") | if . == "" then "-" else . end), .updatedAt[:10]] | @tsv'
```

### Etape 5bis — Branches residuelles (lecture seule)

Ordre à `deployer` (le teamleader n'exécute pas de `Bash` git) : `"BRANCHES CLASSIFY : exécute le script de
end-session.md étape 4bis (lecture seule)"` — source unique, ne pas le dupliquer ici ; **rien n'est supprimé**.
En parallèle de l'étape 5. Afficher dans la confirmation (étape 6) une ligne par branche `SURE` ou `A_ARBITRER` ; les
`PROTEGEE` ne s'affichent pas. Aucune branche à signaler → omettre le bloc. Le nettoyage se fait au `/end-session`
(ou au prochain `/deploy prod`) — un démarrage de session ne supprime jamais de branche.

### Etape 6 — Confirmation a l'utilisateur



```markdown
## Session demarree — {PROJECT_NAME}

**Team** : {TEAM_NAME}
**Version** : [lue depuis MEMORY.md]
**Branche** : [lue depuis MEMORY.md]
**Travail en cours** : [lu depuis MEMORY.md]
**Reprise** : [type version — lot en phase, si workflow repris a l'etape 4bis ; ligne omise sinon]

---

**Milestone en cours** : <version>  ████████░░  <X>%  (<closed>/<total> issues)
**En cours depuis** : <due_on, date de demarrage du dev>

### Backlog — Issues ouvertes

| # | Titre | Labels | Milestone | Assignee | Maj |
|---|-------|--------|-----------|----------|-----|
| 42 | ... | feature | v1.2.0 | - | 2026-01-10 |
| 38 | ... | bug | v1.2.0 | @user | 2026-01-08 |
| 35 | ... | refactor | — | - | 2026-01-05 |

_(Si aucune issue ouverte : "Aucune issue ouverte.")_

**Branches residuelles** _(bloc omis si aucune — étape 5bis)_ :
- `milestone/v1.3.0` — sure (tout est dans main) → nettoyage proposé au `/end-session`
- `fix/old-login` — ⚠ 3 commits hors main (PR CLOSED) → à arbitrer

---

**Team** : socle en IDLE (`planner`, `deployer`) [+ team du milestone en cours : <liste>] — la team d'un nouveau milestone est spawnée à la validation de son cadrage (GATE 2)

**Commandes disponibles** :
- `/feature <description>` — Nouvelle feature complete
- `/bugfix <description>` — Correction de bug
- `/backlog [description]` — Consulter ou traiter les GitHub Issues
- `/milestone status` — Progression du milestone actif
- `/review [scope] [mode]` — Revue de code
- `/secu [scope]` — Audit securite
- `/build`, `/publish qualif|prod`, `/deploy qualif|prod` — Deployer
- `/context-audit [scope]` — Audit doc projet (doublons, refs cassées, optimisation contexte agents)
- `/team-status` — État de la team et fermeture des agents inactifs
- `/end-session` — Cloturer la session
```

## Regles

- La MEMORY projet est la **seule source de verite** au demarrage — sauf pour un workflow interrompu, dont l'etat
  vient de `.claude/workflow-state.json` rapproche de git et GitHub (etape 4bis)
- **Jamais de purge de `_work/` sans avoir verifie l'absence de workflow interrompu** (etape 2)
- La TEAM est **toujours creee** sans demander confirmation
- Le nom de la TEAM est **toujours** `{TEAM_NAME}` (defini dans CLAUDE.md)
- Les agents `socle` (et la team d'un milestone en cours) sont spawnés au démarrage et passent en IDLE
- Pendant la session : **uniquement SendMessage** — aucun nouveau spawn, sauf team du milestone (GATE 2), agents `ponctuel` à la demande et respawn d'un effectif perdu ou incomplet (MILESTONE_CADRAGE.md 4.2)
- Les teammates attendent un ordre explicite du teamleader via SendMessage
