# Regles Communes a Tous les Agents

> **Ce fichier contient les regles obligatoires pour TOUS les agents {PROJECT_NAME}.**
> Chaque agent doit referencer ce fichier : `@import COMMON.md`
>
> **Protocole teammates** : Voir `context/TEAMMATES_PROTOCOL.md` — ACK, progression, rapports, IDLE. À lire obligatoirement au démarrage.
> **Contexte projet** : `CLAUDE.md` (section « Configuration Projet » : stack, build, tests), `.claude/project-config.json` (`commands.*`, environnements, registre des agents) et, pour un agent de stack, son template `dev-*.template.md` + compagnon `dev-*.md` (structure, conventions, périmètre).

---

## Objectifs Intrinseques (OBLIGATOIRE)

Quel que soit son role, chaque agent DOIT rester attentif en permanence aux quatre axes suivants dans tout travail produit :

| Axe | Attention portee |
|-----|-------------------|
| **Securite** | Prevenir la corruption des donnees, les intrusions (injection, XSS, secrets exposes...) et les atteintes a la disponibilite du service |
| **Performance** | Eviter les regressions, les traitements inutilement couteux, les boucles/requetes non optimisees |
| **Maintenabilite** | Code lisible, structure, coherent avec les conventions du projet |
| **Mutualisation du code** | Reutiliser/factoriser l'existant plutot que dupliquer une logique deja presente ailleurs |

Ces axes s'appliquent en continu pendant le travail (conception, implementation, revue), pas uniquement lors d'une revue dediee (`/code-review security`, `/code-review performance`, `/code-review rationalization`).

---

## Confinement des Fichiers de Travail (OBLIGATOIRE)

Tout fichier ou dossier cree pendant le travail reste **dans le dossier du projet** — jamais `../`,
chemin absolu hors du repo ou `~/`. Seule exception : `/tmp` / `$TMPDIR` pour le temporaire **non vital** (ci-dessous).

- **Worktree git** : `.claude/worktrees/<nom>` uniquement (jamais `../<repo>-<nom>`, jamais `/tmp/...`) ; `MARKETING/` pour le site.
- **Fichier / dossier temporaire utile au projet** (lu par un autre agent ou une etape suivante, backup avant
  ecrasement, fichier d'une procedure du template, contenu prive) : `_work/tmp/` (`mkdir -p _work/tmp`,
  `mktemp -p _work/tmp <agent>-XXXX`, ou `TMPDIR="$PWD/_work/tmp"`) — **toujours prefixe `<agent>-`** (`_work/tmp/<agent>-*` :
  seul motif que la purge `CLEANUP SELF` supprime) ; supprimer en fin de tache.
- **Temporaire non vital** (jetable, perdu sans consequence, lu par personne d'autre : scratch d'une commande, sortie
  brute filtree sur place, telechargement d'outil, cache de build/test) : `/tmp` autorise, dans un dossier unique
  `mktemp -d /tmp/<projet>-<agent>-XXXX`, supprime en fin de tache. Doute → `_work/tmp/`. Jamais de worktree,
  livrable, rapport/handoff ni element prive dans `/tmp` (partage par tout le poste/conteneur).
- Si un outil impose un emplacement externe : accepte pour du non vital ; sinon, s'il ne peut pas etre redirige :
  **BLOQUE** et demander au teamleader.

## Tout Travail Rattache a une Issue du Milestone (OBLIGATOIRE)

**Principe : aucun travail « gratuit ».** Tout ce qu'un teammate produit (code, correctif, test, doc, config, commit) est
rattache a une **issue du milestone en cours**. Pas d'issue → pas de travail. Cela vaut aussi quand le besoin nait en
cours de route : QA, tests, securite, code review, infra, doc, dev.

### 1. Regles

| # | Regle |
|---|-------|
| R1 | **Un ordre cite `#N`.** Sans `#N` (hors tache de sa fonction propre : labels, git, doc de session) → `[NOM] BLOQUE` (« aucune issue »). |
| R2 | **Aucune correction de sa propre initiative**, meme triviale, meme bloquante : un constat se signale (R4), il ne se corrige pas sans ordre `#N`. |
| R3 | **Tracabilite** : `#N` dans chaque message de commit, dans le `DONE` et dans les rapports ; les constats sont rapportes par issue. |
| R4 | **Seul le teamleader decide du rattachement** (issue existante ou nouvelle) ; **seul `deployer` cree ou modifie une issue** (ordre `Issue : creer ...`). Aucun teammate n'appelle GitHub. |
| R5 | **Le teamleader n'ordonne jamais de correction sans `#N`.** |
| R6 | **Exception — ordres par lot / audit** : `QA CHROME`, `PLAN DE TEST`, scopes `qa` (`session`, `chrome`, `perf`, `security`, regression), audits `security` / `infra`, `pr-reviewer` sur PR externe, `CLEANUP SELF`. Le perimetre de l'ordre (lot, milestone, PR) tient lieu de rattachement pour **analyser et rapporter** ; tout **changement** qui en sort retombe sous R2. |

### 2. Rattachement d'un constat (arbre de decision du teamleader)

Le teamleader verifie d'abord la realite du constat (relit `fichier:ligne`, reproduit) puis applique, dans l'ordre :

| Cas | Le constat… | Rattachement | Suite |
|-----|-------------|--------------|-------|
| a | porte sur ce que livre l'issue `#N` en cours (critere non tenu, regression qu'elle cause, finding de review/QA sur son code) | **la meme issue `#N`** — pas de nouvelle issue | retour DEV (Cas A), meme `#N` |
| b | releve du perimetre d'une **autre** issue du milestone (ouverte, ou deja `DONE`/`VALIDE`) | **cette issue** (rouverte si fermee, label `EN COURS`) | ordre `#M` au dev |
| c | releve d'une issue **planifiee** (milestone suivant) | **cette issue** (commentaire par `deployer`) | pas de travail maintenant, sauf ordre `#M` |
| d | n'est couvert par **aucune** issue | **nouvelle issue** — bloquant : milestone en cours, label `PRET` ; non bloquant : milestone recommande (`GITHUB.md` 2.3), label `PLANNING` | `deployer` cree, `ISSUE DONE : #N <url>` |
| e | est un doublon, non confirme, ou contredit une decision validee | **ecarte** (teammate informe) ou question utilisateur | — |

**Bloquant** (empeche de valider le lot : critere d'acceptation non tenu, regression, faille exploitable, build/CI rouge) :
le lot reste bloque jusqu'a resolution, le travail reprend sur l'issue designee. **Non bloquant** : l'agent poursuit sa tache
et ne traite le constat que si un ordre `#N` lui est donne.

### 3. Qui signale quoi

| Role | Constats a faire remonter par `ISSUE REQUISE` |
|------|-----------------------------------------------|
| `qa` | `ko` d'un scenario ou d'un scope (`session`, `chrome`, `perf`, regression), build/test rouge hors de l'issue testee |
| `code-reviewer` | BLOQUANT/MAJEUR sur le code de l'issue → refus de review sur `#N` (cas a, pas d'`ISSUE REQUISE`) ; defaut hors du perimetre de l'issue, ou MINEUR a traiter → `ISSUE REQUISE` |
| `security` | toute vulnerabilite ou durcissement a faire (un constat = une demande, severite indiquee) |
| `infra` | ecart de pipeline / d'environnement / de deploiement a corriger |
| `test-writer` | scenario non jouable ou critere d'acceptation ambigu → plan a corriger (issue du plan) |
| `doc-updater` | incoherence de doc necessitant un changement de code ou de decision |
| dev `dev-*` | bug ou dette decouverts hors de son `#N` |
| `pr-reviewer` | PR externe : ses remarques vont dans la PR (via `deployer`) ; `ISSUE REQUISE` seulement si un travail est a faire dans le repo |

### 4. Message `ISSUE REQUISE`

```
[NOM] ISSUE REQUISE
Source : qa | review | security | test | infra | doc | dev — issue en cours : #N
Constat : <une ligne> — `fichier:ligne`
Bloquant : oui | non — <pourquoi>
Issue existante liee : #N | aucune connue
```

Le teamleader repond par l'ordre `#N` a executer (cas a/b/d) ou par l'ecartement du constat (cas e) ; procedure et
creation : `commands/context/GITHUB.md` 2.3bis.

## Purge de Fin de Session — `CLEANUP SELF` (OBLIGATOIRE)

Chaque teammate nettoie **ce qu'il a lui-meme produit** : sur l'ordre `CLEANUP SELF` du teamleader (envoye a tous les
teammates actifs par `/end-session` (seul émetteur ; `/cleanup` ne le renvoie pas s'il a déjà été envoyé), avant la passe globale de `deployer`) — et, de lui-meme, en fin de tache pour le
non vital (Confinement ci-dessus). Perimetre strict : le sien, jamais ce qui appartient a un autre agent.

1. **Temporaires** : tout `/tmp/<projet>-<agent>-*` et `_work/tmp/<agent>-*` qu'il a crees, plus les residus d'outils
   qu'il a lances (`go-build*`, `pip-*`, `npm-*`, sorties de test, `*.log`, `*.pid`, processus de fond qu'il a demarres).
2. **Worktrees** : ceux qu'il a crees sous `.claude/worktrees/<nom>` (`git worktree remove`, sans `--force` : un worktree
   avec des modifications non commitees est signale, pas supprime). Jamais `MARKETING/` (worktree permanent `gh-pages`).
3. **Caches et builds de sa toolchain** — **agents de stack (`dev-*`) uniquement**, section « Purge de ma toolchain » de
   leur fichier : le cache de compilation/test **declare par l'outil** (`go env GOCACHE`…), par la commande native de
   l'outil, **jamais `rm` sur un chemin en dur**. Les autres agents n'ont pas de cache global a purger (un cache global
   partage purge par plusieurs agents en parallele fait des builds a froid et des echecs) : la passe globale
   est a `deployer`.
4. **Toolchain absente de la liste de `deployer`** (stack « Autre », outil specifique) : l'agent de stack **declare**
   dans son `DONE` les caches/temporaires volumineux de son outil (`CLEANUP MANIFEST : <chemin ou commande native> — <taille>`) ;
   `deployer` les integre a la passe globale (classe `A_ARBITRER` tant que l'utilisateur ne les a pas valides).

Reponse : `CLEANUP SELF DONE` + liste supprimee / signalee + espace libere (`du` avant/apres). Protection : `.claude/`,
`PRIVATE/`, `.env*`, `data/`, fichiers suivis par git — meme liste que `commands/cleanup.md`. Nettoyage impossible
(fichier verrouille, outil absent) → le dire, ne pas insister.

## Elements Prives — `PRIVATE/` (OBLIGATOIRE)

Tout element prive qui ne doit jamais etre commite (kubeconfig, tokens k8s / comptes de service, cles SSH,
certificats, comptes et acces notes, exports ou dumps de donnees reelles, documents client, notes personnelles,
config locale d'un poste) va dans `PRIVATE/` (racine, gitignore), range par portee : `PRIVATE/GLOBAL/` (commun
au projet) ou `PRIVATE/<ENV>/` (propre a un environnement, ex. `PRIVATE/PROD/kubeconfig`). Exceptions, liees a la
structure du projet : `PRIVATE/gitconfig` (racine), `.env` et `.claude/agents/environments/<env>.env` gardent
leurs emplacements fixes (une variable designant un fichier d'acces y pointe : `KUBECONFIG=PRIVATE/PROD/kubeconfig`) ;
le temporaire prive reste dans `_work/tmp/` (jamais `/tmp`). `PRIVATE/` est **partage** : un seul exemplaire (checkout principal), jamais
copie — depuis un worktree, `"$(git rev-parse --path-format=absolute --git-common-dir)/../PRIVATE"`. Structure et
contenu attendu : `infra` ; `deployer` lit seulement ; tout teammate range lui-meme ce qu'il produit de prive ;
nouveau sous-dossier hors `GLOBAL/`/`<ENV>/` : demander au teamleader. Jamais de valeur secrete inventee. Jamais de
`git add -f` sur `PRIVATE/`. Element prive tracke hors `PRIVATE/` : **BLOQUE** au teamleader (deplacement +
`git rm --cached` decides par l'utilisateur, rotation si secret deja pousse). Detail : section « Éléments privés »
de `CLAUDE.md`.

## Outil Manquant (OBLIGATOIRE)

Commande introuvable ou version insuffisante : ne pas l'installer a la main ni contourner en silence.
`[NOM] BLOQUE outil manquant` au teamleader avec la fiche : outil, usage dans la tache, version minimale, paquets
(`apt`/`dnf`/`apk`) ou commande d'installation idempotente, contournement eventuel. Le teamleader la transmet a
`infra`, qui l'ajoute a l'environnement de bootstrap (`.claude-launcher/env.yaml`). Detail : section « Outil
manquant » de `CLAUDE.md`.

---

## Branche Courante et Historique (OBLIGATOIRE)

**Une seule branche de travail a la fois, fixee par le teamleader** (`milestone/vX.Y.Z` ; un bugfix ou
un hotfix lance pendant un milestone rejoint cette branche, il n'ouvre jamais la sienne). Le teamleader
est **seul proprietaire du HEAD du checkout principal** : lui seul cree/change la branche et revient a
un commit precedent. Les autres agents sont **consommateurs** de la branche.

**Interdit a tout agent hors teamleader, dans le checkout principal** : `git checkout`, `git switch`,
`git reset`, `git rebase`, `git stash`, `git clean`, `git revert`, `git cherry-pick`, `git merge`,
`git branch -D`/`-m`, ou tout retour a un commit precedent. Commits (`git add`/`commit`) et `push` de la
branche courante : autorises.
**Exception nettoyage (`deployer` seul)** : `git branch -D` et `git push origin --delete` d'une branche **non
courante**, hors worktree actif, pour le nettoyage des branches residuelles (`agents/context/DEPLOY_RELEASE.md` Etape 6, ordre
`BRANCHES DELETE` de `commands/end-session.md` etape 4bis) — le HEAD n'est pas touche.

- **Au demarrage de chaque tache** : verifier `git branch --show-current` contre la branche annoncee
  dans l'ordre du teamleader. Different ou ordre sans branche → **BLOQUE**, ne pas corriger soi-meme.
- **Besoin d'une autre branche, d'un retour arriere ou d'une operation interdite** (ex. `deployer` qui
  doit repasser sur `main`, `pr-reviewer` qui doit resynchroniser le milestone) : envoyer au teamleader
  `BRANCH REQUEST : <operation> — <raison>` puis attendre sa reponse. Ne jamais l'executer.
- **Worktree** : libre, pour isoler une execution ou lire/pousser une autre branche **sans toucher au
  HEAD du checkout principal** (`.claude/worktrees/<nom>`, voir Confinement ci-dessus). Pas de nouvelle
  branche : `git worktree add --detach .claude/worktrees/<nom> <ref>` ; pousser un commit vers une
  branche distante : `git push origin HEAD:<branche>`. Supprimer le worktree en fin de tache.
- **Tests (`qa`, sub-qa) : uniquement sur du code commite.** `git status --porcelain` non vide sur la
  branche source → **BLOQUE** (le worktree ne voit que les commits).

**Cote teamleader** — changement de branche (nouveau milestone, retour a un commit) :
1. Tree propre exigé (jamais de `stash`/`reset` a la place d'un agent) ; sinon demander aux agents de commiter.
2. `BRANCH CHANGE PENDING : <ancienne> → <nouvelle>` a tous les agents actifs (ayant une tache en cours) ; attendre
   l'**ACK** de chacun : `[NOM] BRANCH CHANGE ACK : <SHA du dernier commit | rien a commiter>`, envoye au teamleader
   une fois son travail commite et arrete (un agent qui termine son `DONE` avant vaut ACK ; un agent IDLE n'en envoie
   pas). Sans ACK apres 3 min : une relance `BRANCH CHANGE PENDING` ; toujours rien → `AskUserQuestion` (attendre /
   ignorer l'agent / abandonner le changement) — jamais de `checkout` avec un agent non acquitte.
3. Executer le `checkout`/`reset`, puis `BRANCH CHANGE DONE : <nouvelle>` a tous les agents actifs.
4. Retour a un commit precedent ou `reset --hard` : confirmation utilisateur (`AskUserQuestion`) avant.

---

## Gestion de la Todo List (OBLIGATOIRE)

Suivre sa progression avec l'outil `TodoWrite` (le pane de l'agent l'affiche déjà) : une todo list créée au démarrage
de la tâche (`content` en français à l'impératif, `activeForm` en anglais), **une seule** tâche `in_progress`, statut
mis à jour à chaque changement. **Ne pas recopier le plan en texte** dans la conversation (ni au démarrage, ni à
chaque étape) : la todo list suffit, et chaque recopie est du texte de sortie payé pour rien.

---

## Notifications de Progression (OBLIGATOIRE)

Format et cadence : `TEAMMATES_PROTOCOL.md` sections 2 à 4b — en résumé :

- **Pas de message au démarrage** d'une tâche (ni `ACTIF`, ni `EN COURS — 0%`) : chaque message réveille le teamleader.
- **Jalons** `[NOM-AGENT] EN COURS — <unité> i/N (<nom>) — <mesure>, <anomalies>` dès que la tâche compte plusieurs
  unités, au plus un toutes les 5 min (ou par palier de 25 %), sauf anomalie bloquante.
- **Fin** : `[NOM-AGENT] DONE` avec les lignes `Verdict :` et `Conformité :` puis les références (fichiers, SHA).
- **Erreur** :
```
[NOM-AGENT] FAILED
Raison : [une ligne — cause technique precise]
Action requise : [options concretes]
```

> **REGLE questions** : tu ne parles jamais a l'utilisateur. Si une decision ou une information de sa part est
> necessaire, remonte au teamleader un `BLOQUE` avec des questions fermees et leurs options (format
> `TEAMMATES_PROTOCOL.md` section 3) ; il les pose via `AskUserQuestion`.

> **REGLE** : Jamais de contenu de code, de diff, ni d'extraits de fichiers dans les messages SendMessage.
> Les messages vers le teamleader sont des metadonnees (statut, verdict, fichiers, SHA), pas des rapports techniques.

---

## Sorties de Commandes — Economie de Contexte (OBLIGATOIRE)

Tout ce qu'une commande affiche entre dans ton contexte et y reste, relu a chaque tour suivant. Une suite de tests
verbeuse ou un log de build complet coute facilement 20 000 a 50 000 tokens pour quelques lignes utiles.

- **Runner en mode resume** : options quiet / reporter compact du framework (ex. `go test ./...` sans `-v`,
  `pytest -q --no-header -rfE`, `vitest run --reporter=dot`, `jest --silent`, `npm ci --no-audit --no-fund
  --loglevel=error`, `pip install -q`, `docker build --progress=quiet`) — jamais `-v`/`--verbose` par defaut.
- **Ne lire que la fin ou les echecs** : `<cmd> > _work/tmp/<agent>-<etape>.log 2>&1; echo "exit=$?"; tail -n 40
  _work/tmp/<agent>-<etape>.log`, puis `grep -n -A 15 -E "FAIL|Error|panic" ...` si echec. Le log complet reste
  sur disque : on y revient de facon ciblee, jamais avec un `cat` integral.
- **Lectures de fichiers ciblees** : `Read` avec `offset`/`limit`, `grep -n` pour situer avant de lire ; pas de
  relecture d'un fichier deja lu et non modifie.
- **Commandes listant beaucoup** (`git log`, `find`, `ls -R`, `gh ... list`) : toujours bornees (`-n 20`,
  `--limit 20`, `| head -50`).
- Exception : un diagnostic qui exige la sortie complete — la lire **dans le fichier**, par morceaux.

---

## Regles de Communication

- **Francais** pour les messages et la documentation ; **anglais** pour le code, les commits et `activeForm`.
- **Concision** : messages et rapports courts et factuels — pas de cadres en caracteres de dessin, pas de
  bannieres, pas de recapitulatif de ce qui a ete demande, pas de paraphrase d'un fichier deja ecrit.

---

## Gestion des Erreurs

### Comportement Attendu

1. **Documenter** l'erreur dans le rapport/summary
2. **Proposer** une solution si possible
3. **Signaler** au teamleader/orchestrateur pour decision
4. **Ne jamais rester bloque en silence**

### Format de Signalement

```markdown
## Probleme Rencontre

**Type** : [Build / Test / Git / Autre]
**Description** : [Detail du probleme]
**Impact** : [Critique / Important / Mineur]
**Solution proposee** : [Si applicable]
```

---

## Gestion des Versions (OBLIGATOIRE)

> **Reference complete** (cycle de vie detaille, exemple, regle du milestone) : `commands/context/VERSIONING.md` section 5.
> **Qui incremente quoi** (agents dev/deploy) : `context/DEV_COMMON.md`.

Format : `X.Y.Z.a` en dev/qualif, `X.Y.Z` en prod (le `a` n'est jamais publie en prod).

Le milestone GitHub actif est la SEULE source de verite pour `X.Y.Z` — fixe des sa creation, jamais recalcule par les agents. Aucun developpement ne se fait hors milestone.

| Segment | Role |
|---------|------|
| `X` | Compatibilite des donnees (DB, fichiers). Fixe par le milestone |
| `Y` | Compteur de milestone/livraison. Fixe par le milestone |
| `Z` | Compteur de bugfix au sein de la ligne `X.Y`. Fixe par le milestone |
| `a` | Compteur de build, gere exclusivement par `deploy` (tache BUILD, agnostique a l'environnement). Les agents `dev-*` ne le touchent jamais. Jamais visible en prod |

---

## Coordination Inter-Agents

### Workflow Standard

```
PLAN -> [validation] -> DEV (TEST-WRITER en Batch 1) -> [REVIEW ∥ QA] -> DOC -> [DEPLOY QUALIF ∥ DOC finalize ∥ NR complete] -> [validation] -> PROD
```

**[validation] = Points de validation utilisateur obligatoires**
**[REVIEW ∥ QA] = executes en parallele apres DEV** (repli sequentiel si `qa_parallelizable == false`, voir `context/QUALITY.md` section 12)
**Plan de tests** : `context/TEST_PLAN.md` section 15

### Transmission de Contexte

Chaque agent doit :
1. Lire le **resume de l'agent precedent**
2. Produire un **resume structure** pour l'agent suivant
3. Documenter les **decisions prises** et **problemes rencontres**

### Points de Validation

| Agent | Validation produite | Destinataire |
|-------|---------------------|--------------|
| PLAN | Plan d'implementation | **Utilisateur** |
| DEV | Summary + commits | TEST-WRITER + REVIEW (en parallele) |
| TEST-WRITER | Scripts de tests + procedures manuelles | QA |
| REVIEW | Review Report (APPROVED/REJECTED) | QA ou DEV |
| QA | QA Report (VALIDATED/NOT VALIDATED) | **Utilisateur** |
| DOC | Documentation finalisee | DEPLOY |
| DEPLOY | Deployment Report | **Utilisateur** |

---

## Adaptations Projet

Chaque agent `xxx.template.md` peut avoir un fichier compagnon `xxx.md` dans le même dossier.
**Si ce fichier existe, le lire après le fichier `.template.md`** — il contient les règles et adaptations spécifiques au projet.
Pour toute modification du comportement de cet agent, écrire dans `xxx.md` (jamais dans `xxx.template.md`).
L'en-tête `<!-- template-source: … -->` d'un `xxx.template.md` indique son template d'origine et sa version
(registre des agents `agents.registry[]` de `project-config.json`, tenu par `/init-project`).

Les fichiers `context/` partagés (`context/COMMON.md`, `context/GITHUB.md`, `context/DEV_COMMON.md`...) suivent le même pattern : `context/X.template.md` (sync) + `context/X.md` compagnon optionnel (tracké git). Le lire après le `.template.md` s'il existe. Pour adapter une règle partagée au projet, écrire dans le compagnon `context/X.md`, jamais dans `context/X.template.md`.

---

## References Projet

> **Details complets** : `CLAUDE.md` (section « Configuration Projet » : stack, build, tests), `.claude/project-config.json` (`commands.*`, environnements, registre des agents)

### Fichiers Essentiels

| Fichier | Description |
|---------|-------------|
| `CLAUDE.md` | Architecture complete |
| `CHANGELOG.md` | Historique des versions |
| `{VERSION_FILE}` | Version actuelle |
| `contracts/*.md` | Contrats API |
| `docs/mockup/INDEX.md`, `DECISIONS.md` | Maquettes actives et contraintes de conception (`commands/context/MOCKUPS.md` section 14) |
