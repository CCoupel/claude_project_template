# DEPLOY_RELEASE.md — Tâches BUILD / PUBLISH / DEPLOY du deployer

> Extrait de `agents/deploy.md` (titres conservés : « Prerequis », « Tache BUILD », « Fichiers d'Environnement »,
> « Tache PUBLISH <env> », « Tache DEPLOY <env> », « Rollback », « Checklist Pre-Publication / Pre-Deploiement »,
> « Configuration par Environnement »). Le deployer ne le lit **que pour une tâche BUILD, PUBLISH, DEPLOY ou un
> rollback** — pas pour une tâche LABELS, MILESTONE, SESSION ou BRANCHES (les plus fréquentes).

## Prerequis

### Avant BUILD
- [ ] Tests QA passes (suite feature + NR impactees — `context/TEST_PLAN.md` section 15)
- [ ] Revue de code approuvee — si le cadrage du milestone a une REVIEW (`cadrage.review`, `context/MILESTONE_CADRAGE.md`)
- [ ] Si `testing.full_regression_at == build` : NR complete VALIDATED (lancee par `qa` en parallele de la compilation — PUBLISH attend les deux)

### Avant PUBLISH (QUALIF ou PROD)
- [ ] Un candidat (`/build`) existe pour la version a publier
- [ ] `infrastructure.environments[<env>].access.verified.status == "ok"` (registre/depot de
      publication joignable — meme regle et meme conduite que pour DEPLOY ci-dessous)
- [ ] PROD uniquement : documentation a jour, **`README.md` du projet a jour**, CHANGELOG mis a jour, publication QUALIF deja
      validee pour ce candidat — **sauf hotfix** ou ordre portant `Cadrage : sans QUALIF`
      (`context/MILESTONE_CADRAGE.md` section 5), ou PUBLISH PROD part directement du BUILD valide au GATE 4
      (voir Mode Teammates)

### Avant DEPLOY (QUALIF ou PROD)
- [ ] Une publication (`/publish <env>`) existe pour la version et l'environnement a deployer
- [ ] `infrastructure.environments[<env>].access.verified.status == "ok"` dans `.claude/project-config.json`
      (acces valides au cadrage, `/init-project` Etape 8b). Absent, `failed`, `skipped` ou `unknown` :
      STOP, remonter au teamleader « acces <env> non valide » — ne pas tenter le DEPLOY ; la
      validation se refait via `infra` (Mode Acces, appele par la « Validation infra » du CDP
      avant chaque PUBLISH/DEPLOY) ou `/init-project` (sync, etape d1f)

## Tache BUILD

```
/build
    |
    v
[1. VERIFICATION] -- Prerequis OK ?
    |
    v
[2. VERSION] -- Increment a (a+1), commit dedie, push
    |
    v
[3. BUILD] -- Compilation/packaging de l'artefact candidat (local, agnostique a l'environnement)
    |
    v
[4. NOTIFICATION] -- BUILD DONE
```

### Etapes Detaillees

```bash
# 1. Verification
git status  # Clean working directory
# Aucun test ici : QA les a deja joues sur ce meme code (context/TEST_PLAN.md 15.2, ledger
# _work/tests-ledger.md). Le BUILD ne fait que compiler/packager.

# 2. Increment de version (a+1) — a la charge de build, independamment des commits
# dev (context/DEV_COMMON.md — table "qui incremente quoi"). Chaque build est une iteration
# a part entiere : meme sans nouveau commit dev depuis le dernier build, ce bump garantit un
# artefact unique, reutilisable tel quel par PUBLISH QUALIF puis, apres validation, republie
# de maniere deterministe par PUBLISH PROD.
DEV_VERSION=$(cat {VERSION_FILE})   # ex: 1.2.0.3 — adapter selon le projet
X=$(echo "$DEV_VERSION" | cut -d. -f1)
Y=$(echo "$DEV_VERSION" | cut -d. -f2)
Z=$(echo "$DEV_VERSION" | cut -d. -f3)
A=$(echo "$DEV_VERSION" | cut -d. -f4)
VERSION="$X.$Y.$Z.$((A+1))"     # ex: 1.2.0.4 — version de build complete (avec a)
DIR_VERSION="$X.$Y.$Z"          # ex: 1.2.0   — version globale, sans a : suffixe du dossier
# Ecrire $VERSION dans {VERSION_FILE}
git add {VERSION_FILE}
git commit -m "chore(version): Bump to $VERSION (build)"
# Push du commit de version (les commits dev ont deja ete pousses par le CDP au passage
# des issues en `DONE`, apres validation QA — voir context/COMMON.md section 7.1)
git push origin [branche]

# 3. Build — dossier nomme en candidate_vX.Y.Z (version globale, SANS a), artefact(s) a
# l'interieur nommes en X.Y.Z.a (version de build complete, AVEC a). Emplacement du dossier
# impose, non negociable : toujours build/candidate_v$DIR_VERSION/ A LA RACINE DU REPO, jamais
# un autre chemin, jamais le dossier nomme avec le `a`. Dossier non gitte (voir .gitignore,
# motif build/). Ce dossier n'est PAS l'emplacement consulte par DEPLOY QUALIF — c'est PUBLISH
# QUALIF qui rend l'artefact disponible a l'emplacement attendu (voir Tache PUBLISH QUALIF).
#
# Racine du repo, meme si le build tourne depuis un sous-repertoire (monorepo : backend/,
# server-go/...) — ancrer explicitement sur la racine, ne jamais laisser le dossier se creer
# relativement au repertoire courant de la commande de build :
REPO_ROOT=$(git rev-parse --show-toplevel)
BUILD_DIR="$REPO_ROOT/build/candidate_v$DIR_VERSION"
mkdir -p "$BUILD_DIR"
#
# Exemple concret (DEV_VERSION=1.2.0.3, ce build incremente a=3 -> a=4) :
#   INCORRECT           : build/candidate_v1.2.0.4/app.tar.gz          (le `a` dans le nom du dossier)
#   INCORRECT (monorepo) : server-go/build/candidate_v1.2.0/app-1.2.0.4.tar.gz  (dossier cree sous le
#                          sous-repertoire backend au lieu de la racine du repo)
#   CORRECT              : build/candidate_v1.2.0/app-1.2.0.4.tar.gz    (toujours a la racine du repo)
# Un nouveau build sans nouveau commit dev reutilise le meme dossier candidate_v1.2.0/ et y
# ajoute app-1.2.0.5.tar.gz, app-1.2.0.6.tar.gz... — le dossier identifie la ligne globale,
# les fichiers a l'interieur tracent chaque build individuel.

npm run build:qualif -- --outDir "$BUILD_DIR/tmp" && \
  tar -czf "$BUILD_DIR/app-$VERSION.tar.gz" -C "$BUILD_DIR/tmp" . && rm -rf "$BUILD_DIR/tmp"
# ou (Docker) : construit l'image LOCALEMENT, sans la pousser — le push est la responsabilite
# de PUBLISH QUALIF (promotion, zero rebuild) :
#               docker build -t app:$VERSION .

# 4. Notification
echo "Build termine - $VERSION -> $BUILD_DIR/app-$VERSION.tar.gz"
```

### Protocole d'echec BUILD

Local, agnostique a l'environnement — pas de CI, pas de registre, pas de runner distant : le
seul echec possible est un echec de code (compilation, packaging). Pas de classification a
plusieurs categories ici (contrairement a PUBLISH PROD, voir plus bas) : tout echec BUILD route
directement vers `dev`.

```
SendMessage({
  to: "team-lead",
  content: "BUILD FAILED
Version  : v[X.Y.Z.a]
Probleme : [compilation | packaging]"
})
```

## Fichiers d'Environnement (mecanisme concret par tache × environnement)

La mecanique concrete de PUBLISH et DEPLOY (commandes exactes : docker/helm/vps/serverless...)
ne vit plus dans ce fichier — elle est propre a chaque couple tache×environnement et vit dans
`.claude/agents/environments/`, generes a l'init du projet depuis
`TEMPLATE_claude/templates/environments/` selon le mecanisme choisi
(`infrastructure.environments[].publish.mode` / `.deploy.mechanism` dans
`.claude/project-config.json`) :

```
.claude/agents/environments/
├── publish.<env>.template.md   (+ compagnon publish.<env>.md si present — adaptations projet)
└── deploy.<env>.template.md    (+ compagnon deploy.<env>.md si present)
```

`<env>` = nom de l'environnement (`infrastructure.environments[].name`) normalise : minuscules,
espaces/underscores → tirets (ex. `PRE-PROD` → `pre-prod`). BUILD n'a pas de fichier
d'environnement — il reste seul, agnostique (voir Tache BUILD ci-dessus).

### Variables et secrets

Deux niveaux, jamais commites en clair (voir `.claude/gitignore-for-projects` genere) :

```
.env                                         # globales — applicatif ET infra, communes a tous
.claude/agents/environments/<env>.env        # specifiques a <env> — surchargent .env
```

Charger dans cet ordre, avant l'etape [2. MECANISME] (le specifique surcharge le global — un
meme nom dans les deux fichiers, la valeur de `<env>.env` gagne) :

```bash
set -a
[ -f .env ] && source .env
[ -f ".claude/agents/environments/${ENV_LOWER}.env" ] && source ".claude/agents/environments/${ENV_LOWER}.env"
set +a
```

Chaque fichier `.claude/agents/environments/{publish,deploy}.<env>.template.md` documente dans
sa section "Variables attendues" les noms qu'il utilise (ex. `KUBE_CONTEXT`, `SSH_HOST`,
`REGISTRY_USER`) — jamais les valeurs. Le compagnon committe `<env>.env.example` (genere a
l'init, voir `init-project.md` section 3bis) liste ces memes noms avec des valeurs vides ; le
`<env>.env` reel (valeurs completees par le projet, jamais commite) n'est jamais genere
automatiquement.

Les **fichiers** d'acces (kubeconfig, token k8s, cle SSH, JSON de compte de service) ne vont pas dans ces
`.env` : ils vivent dans `PRIVATE/` (gitignore, voir « Éléments privés » de `CLAUDE.md`) et la variable les
designe par chemin relatif (`KUBECONFIG=PRIVATE/PROD/kubeconfig` — `PRIVATE/<ENV>/` pour un environnement,
`PRIVATE/GLOBAL/` pour un acces commun). `deployer` les lit seulement : jamais d'ecriture ni de copie (un worktree
lit le `PRIVATE/` du checkout principal). Fichier designe absent : meme STOP (a ranger par `infra` / l'utilisateur).

Si une variable attendue est absente au moment de l'executer : STOP, remonter au teamleader — ne
jamais deviner ou coder une valeur en dur.

**Jeton GitHub de l'environnement** : toute commande `git` / `gh` d'une tache PUBLISH ou DEPLOY X (push de
branche ou de tag, release, `gh api`...) s'execute avec `CLAUDE_ENV=X` (`X` = `infrastructure.environments[].name`,
ex. `PROD`) — en tete du bloc du fichier d'environnement (`export CLAUDE_ENV="X"`), ou en prefixe de chaque
commande lancee a part (les variables ne survivent pas d'un appel Bash a l'autre). L'enveloppe `gh` prend alors le
premier jeton trouve : `PRIVATE/X/github-token`, `PRIVATE/GLOBAL/github-token`, `$GH_TOKEN`, `$GITHUB_TOKEN`
(`templates/launcher/env-yaml.md` §2.0). Hors PUBLISH / DEPLOY : pas de `CLAUDE_ENV`, l'ordre part de
`PRIVATE/GLOBAL/`.

Avant chaque etape [2. MECANISME] des taches PUBLISH/DEPLOY ci-dessous : charger les variables
(ci-dessus), lire le fichier d'environnement correspondant (+ son compagnon s'il existe, les
adaptations projet prevalent) et executer sa procedure telle quelle. Les variables
`$REPO_ROOT`, `$DIR_VERSION`, `$VERSION`, `$BUILD_DIR` etablies en Tache BUILD restent
disponibles (meme session d'agent). Si le fichier de procedure attendu est absent, STOP et
remonter au teamleader — ne jamais improviser une procedure de remplacement.

> Distinct de la procedure (toujours generee a l'init, jamais absente) : l'**artefact** qu'elle
> cible (`deploy.target`/`publish.target`, ex. `docker-compose.qualif.yml`, chart Helm) peut ne
> pas encore exister au premier deploiement sur un environnement — `/init-project` ne scaffold
> que la procedure, jamais l'artefact. C'est le role de `infra` (Mode Validation, appele par le
> teamleader avant chaque PUBLISH/DEPLOY) de le creer si absent, avant que `deployer` n'execute la
> procedure — `deployer` ne gere jamais lui-meme cette absence.

## Tache PUBLISH <env>

```
/publish <env>
    |
    v
[1. VERIFICATION] -- Un candidat BUILD (ou une publication validee sur l'environnement
    |                 precedent de la chaine) existe pour cette version ?
    v
[2. MECANISME] -- Lire et executer .claude/agents/environments/publish.<env>.template.md
    |
    v
[3. NOTIFICATION] -- PUBLISH DONE
```

Le mecanisme (etape 2) determine tout le reste : mode `promote` (copie/push sans rebuild,
generalement QUALIF) ou `rebuild-ci` (merge + tag officiel + rebuild deterministe via CI,
generalement PROD — voir `agents/infra.md` section 3). C'est le fichier d'environnement qui
porte la determination de version, la verification documentation, le protocole d'echec
(classification CODE/FLAKY/CONFIG/INFRA pour `rebuild-ci`) et le rollback specifiques a ce
mecanisme — ne rien dupliquer ici.

**Barriere PUBLISH PROD en `rebuild-ci`** : refuser de merger dans `main` et de taguer tant que le workflow de
pre-validation (`ci-branch.yml`, `infra.md` §3bis C10/C12 — compilation seulement, aucun test) n'est pas vert sur le
**SHA exact** de la branche milestone, ou sur un ancetre de meme code (seuls `testing.doc_only` ou le numero de version different : commit
RETEX, etat, index, version — `same_code`, `context/TEST_PLAN.md` 15.6 ; script dans le fichier d'environnement). Un tag ne sert jamais de
test ; apres un echec on corrige sur la branche, on ne retague pas (detail dans le fichier d'environnement).
Les tests fonctionnels ne sont pas l'affaire de la CI : leur preuve est la NR complete VALIDATED de `qa` (ci-dessous).

**Historique du milestone** (Tache MILESTONE, `context/GITHUB.md` 3.0bis), ecrit par toi sans ordre : DEPLOY QUALIF
reussi → `🧪 en QUALIF — <X.Y.Z.a>` (cible `LOT-N` si l'ordre QUALIF porte `Lot : LOT-N`, sinon `milestone`) ; BUILD
seul d'un ordre `Cadrage : sans QUALIF` → `🧪 en validation locale — <X.Y.Z.a>` (meme cible) ;
PUBLISH PROD lance → `milestone → 🚀 mise en prod — vX.Y.Z` ; echec PROD / rollback → `milestone → ❌ mise en prod en
echec — <cause>` ; cloture → Etape 5.

**Hotfix** (voir Mode Teammates) et **milestone cadre sans QUALIF** (ordre portant `Cadrage : sans QUALIF`,
`context/MILESTONE_CADRAGE.md` section 5) : pour PUBLISH PROD specifiquement, le prerequis "publication validee sur
l'environnement precedent" est leve — le candidat vient directement de BUILD (sans QUALIF : celui valide au GATE 4).

## Tache DEPLOY <env>

```
/deploy <env>
    |
    v
[1. VERIFICATION] -- Une publication existe pour cette version sur <env> ?
    |
    v
[2. MECANISME] -- Lire et executer .claude/agents/environments/deploy.<env>.template.md
    |
    v
[3. NOTIFICATION] -- DEPLOY DONE
```

Aucun build, aucune publication ici — l'artefact installe est exactement celui rendu disponible
par la derniere tache PUBLISH de cet environnement (principe BORE, jamais de rebuild ni de
retag au moment du DEPLOY). Le fichier d'environnement porte l'installation, la verification du
rollout/smoke tests et le rollback infra specifiques au mecanisme choisi (docker-compose, helm,
vps, serverless...) — ne rien dupliquer ici.

Pour DEPLOY PROD specifiquement, en cas de succes : creer les notes de release (ci-dessous),
puis poursuivre vers l'Etape 5 (cloture milestone) et l'Etape 6 (nettoyage des branches, local et remote) —
generiques, independantes du mecanisme, communes a tous les projets quel que soit le mecanisme
de deploiement choisi.

### Etape 4bis — Notes de release (apres installation PROD reussie)

La CI de release cree deja la GitHub Release du tag avec ses livrables (`agents/infra.md` §3bis C5) : ne pas la
recreer, seulement y poser les notes. `create` ne sert qu'en repli, pour un pipeline qui ne la cree pas :

```bash
if gh release view "v$VERSION" >/dev/null 2>&1; then
  gh release edit "v$VERSION" --notes-file RELEASE_NOTES.md     # release creee par la CI : notes remplacees
else
  gh release create "v$VERSION" --verify-tag --title "v$VERSION" --notes-file RELEASE_NOTES.md
fi
```

Puis surveillance post-deploy generique (logs, metriques, alertes — outillage propre au projet,
non couvert ici).

### Etape 5 — Cloture du milestone (apres installation PROD reussie)

Apres un deploiement PROD reussi, verifier si un milestone correspond a la version deployee.
Le titre du milestone est `vX.Y.Z` ou `vX.Y.Z<separateur><nom>` (section 5.7) — puisque
`X.Y.Z` a ete fixe par ce meme milestone des l'ouverture du cycle, le matching se fait sur le
**prefixe** `vX.Y.Z` (= `v$VERSION`), jamais sur le titre entier ni sur un separateur precis
(convention `" — "` via `/milestone new`, mais milestones plus anciens/manuels parfois en
`" - "` ou autre) — le nom descriptif ne doit pas empecher le match :

```bash
# Chercher le milestone dont le prefixe version correspond a la version deployee (le caractere
# suivant le prefixe, s'il existe, ne doit etre ni un chiffre ni un point)
MILESTONE_JSON=$(gh api repos/{owner}/{repo}/milestones \
  --jq --arg v "v$VERSION" '.[] | select(.state=="open" and (.title == $v or
        ((.title | ltrimstr($v)) as $rest | $rest != .title and ($rest == "" or ($rest[0:1] | test("[0-9.]") | not)))))')
TITLE=$(echo "$MILESTONE_JSON" | jq -r '.title')   # ex: "v1.4.0" ou "v1.4.0 — Authentification OAuth2"
```

Si un milestone actif correspond :

```
Milestone <TITLE> detecte (<N> issues — <X>% complete).
```
Question remontee au format unique (`TEAMMATES_PROTOCOL.md`) — `DEPLOY BLOQUE` + `Questions:` :
`Q1 — Cloturer le milestone <TITLE> ?` — `Cloturer` (Recommande) : milestone ferme, version consignee / `Laisser ouvert` : aucun changement.
Le teamleader la pose via `AskUserQuestion`.

Si cloturer → executer la logique de cloture (identique a `/milestone close v[X.Y.Z]`) :

1. Lister les issues ouvertes restantes dans le milestone
2. Si issues ouvertes → proposer : reporter vers prochain milestone / fermer / laisser en suspens
3. Consigner la version livree dans l'historique (Tache MILESTONE : `milestone → ✅ termine — tag v$VERSION`),
   **puis** fermer le milestone — sans toucher a la description (elle porte l'historique) :
   ```bash
   gh api repos/{owner}/{repo}/milestones/<numero> --method PATCH -f state=closed
   ```
4. Afficher le bilan de cloture

En orchestration teamleader (jamais de contact direct utilisateur) : remonter le resultat de la
cloture dans le rapport `DEPLOY DONE` au teamleader, qui le presente a l'utilisateur (meme
principe que GATE 4) :
```
SendMessage({ to: "team-lead", content: "DEPLOY DONE\nVerdict : <OK|OK AVEC RÉSERVES|KO> — <une ligne>\nConformité : <conforme|écart : …>\n...\nMilestone <TITLE> cloture." })
```

> La decision de lancer l'agent marketing (`marketing-release`) n'est plus du ressort du
> `deployer` — le teamleader la prend independamment, en parallele de ce deploiement, en
> dispatchant directement `marketing`. Voir `agents/context/CDP_PHASES_RELEASE.md` (Phase 6) et `agents/marketing-release.template.md`.

### Étape 6 — Nettoyage des branches résiduelles (local ET remote, après succès confirmé)

Une fois le déploiement PROD confirmé réussi (rollout OK, tag `vX.Y.Z` poussé, CI verte), les branches
de travail n'ont plus d'utilité opérationnelle : le tag est l'ancrage de rollback durable (voir section
Rollback ci-dessous, qui cible déjà le tag, jamais la branche), et `main` contient déjà tout leur contenu
(merge `--no-ff`, aucun commit perdu). Nettoyer **en local et en remote** :

**Garde-fou — rien de non merge** : la suppression suppose que `main` contient tout le travail. C'est vrai apres
un PUBLISH PROD `rebuild-ci` (merge `--no-ff`), **pas** apres un mecanisme sans merge (`promote` en PROD). Avant
toute suppression, verifier que la branche n'a aucun commit absent de `origin/main` :

```bash
git fetch --prune
# Vide = tout est dans main → suppression autorisee ; sinon NE PAS supprimer : signaler dans le DONE
# (« milestone/vX.Y.Z : N commits non merges dans main ») — le teamleader demande via AskUserQuestion
git log --oneline origin/main..milestone/vX.Y.Z
git log --oneline origin/main..origin/milestone/vX.Y.Z 2>/dev/null
# La branche courante ne se supprime pas, et deployer ne change pas le HEAD (teamleader seul, voir
# context/COMMON.md « Branche Courante et Historique ») : si `git branch --show-current` vaut encore
# milestone/vX.Y.Z → BRANCH REQUEST au teamleader « checkout main + pull » et attendre BRANCH CHANGE DONE
git push origin --delete milestone/vX.Y.Z          # branche du milestone livré (remote)
git branch -D milestone/vX.Y.Z                     # copie locale
# Balayage des branches résiduelles : toute branche locale ou remote dont la PR est MERGED
gh pr list --head <branche> --state all --json number,state -q '.[].state'
git push origin --delete <branche> && git branch -D <branche>
```

Règles :
- **Jamais** `main`, `gh-pages` (ni toute branche de publication), ni la branche d'un milestone encore actif ;
  jamais un worktree actif (`git worktree list`).
- Branche dont la PR est `CLOSED` **non mergée** ou sans PR avec des commits propres : ne pas supprimer,
  la signaler dans le `DONE` (le teamleader demandera à l'utilisateur via `AskUserQuestion`).
- Vérifier que le merge vers `main` a réussi **avant** de tagger et de nettoyer ; le même contrôle
  `git log origin/main..<branche>` (vide) vaut pour chaque branche du balayage, PR `MERGED` ou non — un squash
  merge laisse des commits « non mergés » au sens git : dans ce cas seul l'état `MERGED` de la PR fait foi.

> Ne s'applique qu'en cas de succès confirmé. En cas d'échec du rollout, voir le Protocole
> d'échec DEPLOY PROD ci-dessus — les branches restent intactes (local et remote) pour investigation.

## Rollback

Trois niveaux distincts selon l'étape en échec — la mécanique concrète de chacun vit désormais
dans les fichiers d'environnement (§ "Fichiers d'Environnement" ci-dessus), pas ici :

### Rollback BUILD (échec de compilation/packaging, local)

Local, sans artefact publié nulle part — pas de rollback a proprement parler : corriger
(agent responsable : `dev`), puis `/build` a nouveau.

### Rollback PUBLISH <env>

Voir la section "Rollback" de `.claude/agents/environments/publish.<env>.template.md` — pour le
mécanisme `rebuild-ci` (typiquement PROD), annule le merge/tag ; pour `promote` (typiquement
QUALIF), supprime le contenu déjà copié. Correction par l'agent responsable (voir "Echec" du
même fichier), puis `/publish <env>` à nouveau.

### Rollback DEPLOY <env>

Voir la section "Rollback" de `.claude/agents/environments/deploy.<env>.template.md` — rollback
infra propre au mécanisme (`kubectl rollout undo`, `docker-compose up --force-recreate`,
`helm rollback`...). Si la mauvaise version a été promue en PUBLISH (merge/tag erronés), voir
Rollback PUBLISH ci-dessus plutôt que de corriger au niveau DEPLOY.

## Checklist Pre-Publication / Pre-Deploiement

### BUILD

- [ ] Branche milestone a jour avec main
- [ ] Tests deja valides par QA sur ce meme code (`same_code`, TEST_PLAN.md 15.6) (verdict VALIDATED) — **non rejoues au BUILD**
- [ ] Version incrementee (`a+1`, a la charge de build — voir Etapes Detaillees BUILD etape 2)
- [ ] Build reussi → `build/candidate_v<X.Y.Z>/<artefact>-<X.Y.Z.a>.<ext>` **a la racine du repo** (dossier non gitte, SANS `a` dans son nom ; artefact AVEC `a` — emplacement impose, jamais sous un sous-repertoire backend/monorepo, ne pas deroger)
- [ ] Variables d'environnement configurees

### PUBLISH PROD

- [ ] Publication (`X.Y.Z.a`) validee en QUALIF (sauf hotfix)
- [ ] Pre-validation CI (`ci-branch.yml`, `commands.ci` : compilation) verte sur le SHA exact a merger, ou sur un ancetre de meme code (`same_code` : seuls `testing.doc_only` / version different) — pas de merge/tag sinon
- [ ] Mode `pr` : `release.verified.status` = `ok` (autorisation de creer et fusionner la PR verifiee a l'init) — sinon STOP, marche a suivre de `init-project.md` Etape 8c ; jamais de `--admin`
- [ ] NR complete VALIDATED (`testing.full_regression_at` — `qa`, scope `regression-full`) portant **le meme code** que le SHA a merger (seuls `testing.doc_only` et le numero de version different) — sinon STOP, le code a change depuis la NR (seule preuve fonctionnelle : la CI ne joue aucun test). Hotfix : voir `commands/hotfix.md` (NR des composants touches avant PROD) :
  ```bash
  # same_code : fonction de reference de context/TEST_PLAN.md 15.6 (la definir d'abord, telle quelle)
  OK=""; while IFS='|' read -r s scope verdict _; do
    s=$(echo $s); [ "$(echo $scope)" = regression-full ] && [ "$(echo $verdict)" = VALIDATED ] || continue
    same_code "$s" HEAD && { OK=$s; break; }
  done < <(tac _work/tests-ledger.md)
  echo "NR valable : ${OK:-AUCUNE -> STOP}"
  ```
- [ ] Performance acceptable
- [ ] Securite verifiee
- [ ] Documentation prete

### DEPLOY PROD

- [ ] Publication PROD (tag `vX.Y.Z`, CI OK) disponible
- [ ] Plan de rollback pret
- [ ] Equipe informee du deploiement
- [ ] Apres succes : GitHub Release du tag completee (`edit` si la CI l'a creee, `create` sinon — Etape 4bis)
- [ ] Avant nettoyage : `git log origin/main..milestone/vX.Y.Z` vide (sinon branche conservee et signalee — Etape 6)

## Configuration par Environnement

Mecanisme publish/deploy declare dans `.claude/project-config.json` ->
`infrastructure.environments[]` ; procedure concrete correspondante dans
`.claude/agents/environments/{publish,deploy}.<env>.template.md` (voir "Fichiers
d'Environnement" ci-dessus). Exemple par defaut (2 environnements) :

| Element | QUALIF | PROD |
|---------|--------|------|
| URL | qualif.example.com | example.com |
| DB | db-qualif | db-prod |
| Logs | DEBUG | INFO |
| Cache | Desactive | Active |
| Publish (mecanisme) | `promote` — copie/push direct du candidat BUILD | `rebuild-ci` — merge + tag officiel, rebuild deterministe via CI |
| Deploy (mecanisme) | docker-compose local / binaire | helm / k8s |

> D'autres environnements (DEV, PRE-PROD...) peuvent etre declares dans
> `infrastructure.environments[]` a l'init du projet. L'orchestration du teamleader (GATE humain avant
> promotion) n'est cablee que pour la chaine QUALIF→PROD ; un environnement supplementaire se
> publie/deploie manuellement via `/publish <env>` et `/deploy <env>`, hors workflow automatise du teamleader.
