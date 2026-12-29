# TEST_PLAN.md — Plan de tests (§15)

> Extrait de `commands/context/COMMON.md` (numérotation conservée, les renvois « COMMON.md §N » restent valables) :
> à lire **seulement** quand la tâche touche les tests (sélection des NR, journal, classement des échecs, durée, exécution par lot) — pas à chaque commande.

## 15. Plan de Tests

Objectif : **ne jamais exécuter deux fois le même test sur le même code sans raison**, et séparer
les tests de la feature en cours des tests de non-régression (NR).

### 15.1 Deux natures de tests : l'arborescence porte l'identité, l'index porte l'état

**Arborescence (identité stable)** — les tests de **spécification** écrits par le `test-writer` sont rangés en
`<racine-famille>/<theme>/<lot>/<fichier>` :

| Niveau | `<famille>` (racine) | `<theme>` | `<lot>` |
|--------|----------------------|-----------|---------|
| Intégration | `tests/integration/` | domaine fonctionnel (`auth`, `paiement`, `export`…) | sous-ensemble cohérent du thème (`login`, `refresh-token`…) |
| E2E | `e2e/` (ou `tests/e2e/` — la racine imposée par le framework) | idem | idem |
| Procédures manuelles | `tests/procedures/` | idem | idem |

- `<theme>` et `<lot>` : kebab-case, noms parlants — le chemin se lit comme une documentation.
- **Un lot = au plus `testing.lot_max_tests` cas de test (défaut 50)**. Au-delà, le `test-writer` scinde le lot
  (`login` → `login-nominal`, `login-erreurs`). Un scénario `smoke` ou `critical` isolé va dans son propre lot.
- **Tests unitaires** : restent colocalisés avec le code (`*_test.go`, `*.test.ts`…) — hors arborescence
  ci-dessus. Leur « lot » est le paquet ou le dossier source.

**Index (état qui change)** — `tests/INDEX.md` (initialisé par `/init-project` ; le `test-writer` y ajoute ses lots,
le CDP change les statuts) ne porte **que ce que le chemin ne peut pas dire** : statut, tags, composant, feature.
Une ligne par **lot** (chemin se terminant par `/`) ; une ligne **fichier** n'existe que pour une exception
(ex. un test en `quarantaine` au sein d'un lot) et prime sur la ligne du lot :

```markdown
| Chemin | Niveau | Composant | Feature | Statut | Tags |
|--------|--------|-----------|---------|--------|------|
| tests/integration/auth/login/ | integration | auth | #220 | regression | critical |
| e2e/paiement/checkout/ | e2e | billing | #231 | feature | smoke |
| tests/integration/auth/login/expired_token_test.go | integration | auth | #220 | quarantaine | |
```

**Repli sans index** (projet initialisé avant cette convention, ou lot absent) : un lot sans ligne est traité au
statut `feature` (il est donc rejoué à chaque cycle — sens sûr) et le CDP crée sa ligne à la première promotion.
Les anciennes lignes « une par fichier » restent valides (le chemin peut être un fichier).

| Statut | Signification |
|--------|---------------|
| `feature` | Tests de la feature en cours (milestone en développement) |
| `regression` | Tests de features déjà livrées — **promus** par le CDP au déploiement PROD du milestone. Un test de reproduction de bugfix naît directement `regression` |
| `quarantaine` | Test en échec connu ou instable (raison + issue obligatoires). Il ne bloque pas le verdict mais reste listé dans chaque rapport QA |

Tags : `smoke` (rapide, valide qu'une version démarre), `critical` (scénarios vitaux, utilisés en hotfix),
`slow` (exclu de la boucle DEV rapide, toujours joué par QA).

**Propriété de l'écriture** : le `test-writer` écrit les tests de spécification (contrats, critères
d'acceptation, maquettes), les range par lot et alimente l'index (une ligne par lot). Les `dev-*` n'écrivent que des tests unitaires
**internes** (boîte blanche), dans des fichiers distincts, colocalisés avec le code, hors index.

### 15.2 Qui lance quoi, quand

| Étape | Agent | Ce qui est exécuté |
|-------|-------|--------------------|
| Boucle DEV | `dev-*` | build, lint, typecheck, puis uniquement les tests **liés à leurs fichiers modifiés**, hors tag `slow` (`commands.test_related`, sinon `commands.test_targeted` sur les paquets/dossiers touchés — 15.10) — **jamais** la suite complète |
| Écriture des tests | `test-writer` | Uniquement **ses propres fichiers** de test : compilation + RED attendu (15.10) — jamais les suites de l'équipe |
| RED CHECK (bugfix) | `qa` | Le seul test de reproduction, sur le code **non corrigé** : il doit échouer (15.5) |
| QA — par cycle | `qa` | Sélection du cycle (15.3), chaque cible **une seule fois** : 1) phase **feature** = tests du **lot courant** (unit, integration, E2E, tags `slow` inclus) + tests colocalisés des paquets modifiés ; **si elle est KO → retour DEV immédiat, sans NR** ; 2) si OK, phase **NR** = lots des lots précédents et lots `regression` dont le composant est touché, selon `testing.regression_at_qa` ; 3) conformité aux maquettes (§14) |
| QA Agent | `qa` | Scope `agent` : jeu des scénarios `Exécution : AGENT` (Chrome, kubectl, fichiers…), **après** DEPLOY QUALIF et QA `feature` / `regression-full` VALIDATED, avant le plan de test humain (15.2c) |
| NR complète | `qa` | Lint + audit, puis toute la suite (`commands.test` + E2E automatisés) en **une passe** (ordre aléatoire, conditions de runner), au moment fixé par `testing.full_regression_at` (15.4) — **seule exécution de toute la suite sur le code livré** |
| BUILD | `deployer` | **Compilation seulement** (`commands.build`). Aucun test : ils ont déjà été joués par QA sur le même code |
| DEPLOY | `deployer` | Tests `smoke` de l'index (à défaut, `curl /health`) |
| CI (pipeline) | GitHub / GitLab | **Compilation et livraison seulement** (`commands.ci`, `agents/infra.md` §3bis C12) : build, contrôles du compilateur, vérification des livrables. **Aucun test** |
| GATE 4 | utilisateur | Procédures manuelles `tests/procedures/` (feature uniquement) |

Une passe de tests complète n'est **jamais** lancée par un `dev-*`, le `test-writer`, le `deployer` ni la CI.

### 15.2b Plan de test HTML du GATE

**Seulement s'il y a une validation humaine** : GATE LOT d'un lot à issue `VALID-HUMAINE`, ou GATE 4 avec des
scénarios `HUMAIN` restants. **Lot auto-validé (aucune issue `VALID-HUMAINE`) : pas de plan de test HTML** — ordre
`PLAN DE TEST` interdit (le `test-writer` répond `BLOQUE — lot auto-valide, pas de plan HTML`), table de décision de
`agents/cdp.md`. Au GATE LOT / GATE 4, la validation humaine s'appuie sur un **plan de test HTML**, seul document présenté à
l'utilisateur (jamais le `.md` de la procédure, que Chrome afficherait en texte brut). Le `.md` reste la source
versionnée ; le HTML en est un dérivé, **écrit par le `test-writer`** sur ordre `PLAN DE TEST : <LOT-N|milestone>` du
teamleader (qui n'a pas le droit de `Write` hors `_work/tasks/`), après le DEPLOY QUALIF. L'ordre fournit ce que seul
le teamleader connaît : version QUALIF, URL, binaire, branche, résultat QA/NR, lots et issues concernés.

**Format (source unique)** : un bloc par lot, une section par issue (badge `VALID-HUMAINE`), prérequis en quelques puces,
tableau `# / Action / Résultat attendu / Type` — succinct, jamais la procédure recopiée ; scénarios `AUTO` et `AGENT` en rappel grisé, sans bouton (rejoués par QA ; `AGENT` : badge `AGENT : OK|KO|N/T`, outils, commentaire, captures — §15.2c), scénarios `HUMAIN` avec OK / KO / N/T (non testable, motif en commentaire — information distincte de « pas fait » = aucun bouton choisi) et zone de commentaire, plus une zone de **commentaire global** (sous la barre de progression) et une zone de **commentaire par lot** (en fin de chaque lot, `data-c="lot-LOT-N"`), reprises dans le rapport ; en-tête (version QUALIF, URL, binaire,
branche, QA/NR) ; bouton « Copier le rapport » (rapport Markdown : résumé, commentaire global, commentaire par lot, résultat et commentaire par scénario,
« Décision proposée » : REFUS si KO, INCOMPLET si « pas fait », sinon VALIDÉ ou VALIDÉ AVEC NON TESTABLES) ; lots déjà validés : rappel replié. Modèle : `templates/test-plan/plan-de-test.exemple.html`
(à copier et remplir, pas à réécrire). `<title>` court `LOT-N · vX.Y.Z` (GATE 4 : `vX.Y.Z · milestone`), favicon 🧪 +
bandeau vert (`MOCKUPS.md` 14.3).

Fichier : `_work/test-plan/plan-de-test__<milestone>__<LOT-N|milestone>.html` (non commité) ; rapport reçu dans
`_work/reports/test-report-<lot>.md`. Le teamleader ouvre ce fichier dans Chrome et le rapport n'est lu qu'**après** la
réponse de l'utilisateur (`agents/cdp.md`, « GATE de validation par tests »). Le script du plan expose `window.__planTestReport()` (rapport Markdown complet), que le teamleader lit via `javascript_tool` après la réponse ; ne pas le retirer du modèle. Contrainte connue : le serveur du
launcher sert la page en `sandbox` sans `allow-same-origin` — `localStorage` indisponible, la saisie n'est pas
conservée à un rechargement.

**Plan vide.** Le plan HTML n'est pas le seul canal : si l'utilisateur valide sans le renseigner, le CDP fait confirmer
**nominativement** les scénarios `HUMAIN` du périmètre (« tous OK ? », `agents/cdp.md` règle « Plan vide ») et consigne la
confirmation et la liste au RETEX. Sans liste confirmée, aucune validation.

### 15.2c Jeu QA des scénarios `AGENT`

Le `test-writer` marque chaque scénario `Exécution : AUTO | AGENT | HUMAIN` (`agents/test-writer.md`) : **qui exécute**.
Objectif : **réduire les actions humaines sans perdre en qualité** — `HUMAIN` n'est retenu que s'il n'existe aucun moyen
pour un agent de jouer le scénario (liste fermée : mot de passe / identifiant, compte réel, réseau ou matériel hors de
portée de `qa`, jugement visuel subjectif, action PROD ou destructive ; test : « un agent peut-il le jouer avec les outils
et droits qu'il a déjà ? »). Un scénario `AGENT` porte `Outils` (un ou plusieurs : chrome, kubectl, shell, fichiers, api…)
et `Prérequis` (session, rôle, compte).

**Contrôle des prérequis (teamleader, avant l'ordre).** Il rassemble les `Prérequis` des scénarios `AGENT` du périmètre et
vérifie qu'ils sont disponibles (session Chrome du bon rôle — ex. `admin@local` —, contexte `kubectl`, comptes, données).
Un prérequis absent → **il le dit tout de suite à l'utilisateur** (ce qui manque, pour quels scénarios) et attend, au lieu
de lancer un pré-jeu qui finirait en `N/T`.

Avant le plan de test, le teamleader ordonne à `qa` `QA AGENT : <LOT-N|milestone>` (scope `agent`, `agents/qa.md`),
**après** DEPLOY QUALIF et QA `feature` / `regression-full` VALIDATED. `qa` joue les scénarios `AGENT` et écrit
`_work/test-plan/qa-agent__<milestone>__<LOT-N|milestone>.json` :

```json
{ "scope": "LOT-3", "version": "5.12.0.3", "played_at": "2026-12-02T11:40:00Z",
  "results": [ { "id": "41-1", "verdict": "ok|ko|nt", "tools": ["chrome"], "comment": "Export en 2 s, fichier rapport-2026-12-02.csv",
                 "evidence": ["_work/test-plan/evidence/41-1.png"] } ] }
```

`id` = `<issue>-<n>` (même `data-id` que la ligne du plan). Un `ko` renvoie en DEV avant tout GATE (défaut trouvé avant
l'utilisateur) ; `ok` / `nt` sont repris **en rappel** dans le plan HTML (§15.2b). Le verdict `ok` de `qa` **valide** les
scénarios `AGENT` : ils n'entrent ni dans `VALID-HUMAINE` ni dans le GATE LOT. Un `nt` sur un `AGENT` est remonté au
teamleader (scénario peut-être à requalifier `HUMAIN`, avec motif de la liste fermée). Le label `QA-AGENT` (GITHUB.md §9.14)
marque les issues dont les scénarios `AGENT` sont joués sans `ko` (affiché `🤖` dans le panneau milestone).




### 15.3 Sélection des tests d'un cycle QA (lot courant, lots précédents, NR impactées)

Principe : **un test n'est rejoué que si le code qu'il couvre a changé depuis qu'il a été validé.** Les tests des lots
précédents ont été validés à leur lot ; ils ne sont rejoués que si le lot courant touche leur composant. La NR complète
(15.4) rejoue tout une fois, sur le code livré : rien n'échappe à la vérification finale.

**Entrées** (fournies par le teamleader dans l'ordre QA) : `Lot : <LOT-N | LOT-N.M>`, ses issues, et `Base : <sha>` = SHA
de la **dernière unité validée**, lu dans `.claude/workflow-state.json` (`lots.items`) : sous-lot `LOT-N.M` avec M > 1 →
`qa_sha` du sous-lot `LOT-N.(M-1)` ; sinon → `qa_sha` du lot précédent (`LOT-(N-1)`, SHA de sa dernière QA VALIDATED,
écrit par le CDP). Les commits faits après cette QA (correctif de CI, version) entrent ainsi dans le diff du lot suivant.
Premier lot, milestone sans lots ou `Base` absente / inconnue de git : `BASE=$(git merge-base origin/main HEAD)`. Sans
lots, le « lot courant » est le milestone entier. Une reprise dans le même lot (nouveau cycle après REJECTED / NOT
VALIDATED) garde la même base.

**1. Fichiers du lot** : `git diff --name-only $BASE..HEAD`, moins les chemins `testing.doc_only` (15.6). Chaque fichier
est classé, dans cet ordre :

| Fichier | Effet |
|---------|-------|
| Dans le dossier d'un lot de test **du lot courant** (ligne de `tests/INDEX.md` dont `Feature` est une issue du lot) | neutre — ces lots sont joués de toute façon |
| Dans les globs d'un composant (`testing.components`) | ce composant est **touché** |
| Ailleurs (fichier partagé, racine, lockfile, config, migration, fixture ou helper de test, lot de test d'un autre lot…) | **tous les composants sont touchés** (défaut sûr) |

Commandes (motifs passés en *pathspec* git : aucun glob n'est développé par le shell) :

```bash
cfg=.claude/project-config.json
mapfile -t DOC < <(jq -r '(.testing.doc_only // ["*.md","docs/**",".claude/**","tests/INDEX.md","tests/METRICS.md","tests/procedures/**"])[]' $cfg)
mapfile -t ALLG < <(jq -r '.testing.components // {} | .[] | if type=="array" then .[] else . end' $cfg)
# composant C touché ?
mapfile -t G < <(jq -r --arg c "$C" '.testing.components[$c] // empty | if type=="array" then .[] else . end' $cfg)
[ ${#G[@]} -gt 0 ] && git diff --name-only "$BASE"..HEAD -- "${G[@]/#/:(glob)}" | grep -q . && echo "$C touché"
# fichiers hors de tout composant et hors doc → retirer ensuite ceux des dossiers de lots du lot courant ; s'il en reste : tout est touché
git diff --name-only "$BASE"..HEAD -- . "${ALLG[@]/#/:(exclude,glob)}" "${DOC[@]/#/:(exclude,glob)}"
```

**2. Sélection** :

| Cible | Sélectionnée si | Phase |
|-------|-----------------|-------|
| Lots `feature` du lot courant (`Feature` = issue du lot courant ; pour un sous-lot `LOT-N.M`, issue de **ce** sous-lot) | toujours | feature |
| Tests unitaires des paquets/dossiers **modifiés** (`commands.test_targeted`, `{TARGETS}` = ces dossiers) | toujours | feature |
| Tests unitaires des autres paquets/dossiers **d'un composant touché** (`{TARGETS}` = les globs du composant) | leur composant est touché | NR |
| Lots `feature` des **lots précédents** du milestone (sous-lots précédents du même lot compris) | leur composant est touché | NR |
| Lots `regression` | leur composant est touché | NR |
| Lot de `tests/` ou `e2e/` sans ligne d'index, ou sans `Composant` / composant inconnu de `testing.components` | toujours (repli sûr) | feature si c'est un test du lot, sinon NR |

Les tests unitaires (colocalisés, hors `tests/INDEX.md`) sont des cibles **paquet** : la ligne « sans ligne d'index » ne
les concerne pas. Un changement de contrat BREAKING ou CHANGED (`contracts/CHANGELOG.md`) touche tous les composants
liés. **Sans `testing.components`** : repli — tous les lots `feature` du milestone et toute la NR unitaire (aucun gain,
aucun risque). Sans `commands.test_targeted` : les tests unitaires d'un composant touché passent par `commands.test`
(suite unitaire entière, sûr).

**3. Une seule exécution par cible et par cycle** : la phase NR **exclut** les cibles déjà jouées par la phase feature
(union des deux listes, jamais deux passages du même dossier ou paquet). Le rapport QA liste les lots sélectionnés et,
pour chaque lot précédent ou `regression` non joué, la raison en une ligne (`composant non touché`).

`testing.regression_at_qa` (phase NR) :
- `gated` (**défaut**) : phase NR seulement si la phase feature est OK ;
- `parallel` : les deux phases en même temps (plus rapide, plus d'exécutions perdues) ;
- `none` : aucune phase NR en QA — la NR complète (15.4) est alors la seule protection.

**Contrôle a posteriori** : un échec de la NR complète (15.4) sur un test **non sélectionné** à son lot est un défaut de
sélection. `qa` le signale au rapport (`Selection : <test> manque au LOT-N — <fichier responsable>`) ; le teamleader
le reporte dans `tests/METRICS.md` (colonne `manques`) et propose de corriger `testing.components`.

### 15.4 NR complète

La CI ne joue aucun test (`agents/infra.md` §3bis C12) : la NR complète est **la seule exécution de toute la suite
sur le code livré**. Règles :

1. **Contenu** : `commands.lint` et `commands.audit` (une fois par milestone), puis toute la suite automatisée —
   `commands.test` + E2E automatisés (unit, integration, E2E, tags `slow` inclus ; hors procédures `AGENT` / `HUMAIN`).
2. **Une seule passe, robustesse comprise** : en **ordre aléatoire** quand la stack le permet (`go test -shuffle=on`,
   `pytest -p randomly`, `vitest --sequence.shuffle`) et en **conditions de runner** (2 CPU : `taskset -c 0,1`, utilisateur
   non root) — pas de passes séparées « ordre » et « charge ». Un test KO est relancé **une fois, seul, en ordre normal** :
   il passe → nature `flaky` (dépendant de l'ordre ou de la charge), quarantaine + issue (15.7) ; il échoue encore → KO réel.
3. **Code figé** : la NR porte sur le code présenté au GATE 4 (son `<sha>` au journal, 15.6). Après elle, seuls des commits
   `testing.doc_only` et le numéro de version (BUILD, PUBLISH PROD) sont admis — `same_code` le vérifie ; tout autre
   changement **invalide** la NR, qui est rejouée.
4. **Réutilisation** : seulement une NR VALIDATED portant **le même code** (`same_code`, 15.6) — jamais un résultat d'un
   autre scope (`feature`, lot) à sa place : la règle « lot déjà VALIDATED non rejoué » (15.9) ne s'applique pas à la NR.

`testing.full_regression_at` :
- `qualif` (**défaut**) : le CDP dispatche la NR complète à `qa` **en parallèle** de la chaîne
  BUILD → PUBLISH QUALIF → DEPLOY QUALIF et de DOC finalize. **GATE 4 ne s'ouvre que lorsque les trois sont
  terminés** et la NR VALIDATED : l'utilisateur n'est jamais invité à valider une QUALIF condamnée. NR KO → retour
  DEV sans solliciter l'utilisateur (compte comme un cycle) ;
- `build` : NR complète avant PUBLISH QUALIF, en parallèle de la compilation (PUBLISH attend les deux) ;
- `prod` : une seule NR avant PUBLISH PROD (`/deploy prod` refusé tant qu'elle n'est pas VALIDATED).

En **hotfix**, la NR complète tourne après le DEPLOY PROD, en arrière-plan sur `main` ; un échec ouvre une issue.

### 15.5 Bugfix : test rouge vérifié

Le `test-writer` livre le test de reproduction (statut `regression`) **avant** le DEV. Le CDP dispatche
alors `qa` en `Scope : red-check` : ce seul test est exécuté sur le code non corrigé et **doit échouer**. S'il
passe, il ne reproduit pas le bug : retour au `test-writer` (hors comptage de cycles). Après le fix, QA relance
ce test (doit passer) puis les NR du composant.

### 15.6 Journal d'exécution (réutilisation sur un code identique)

`_work/tests-ledger.md` (append-only, non tracké, conservé entre sessions) : `<sha> | <scope> | <verdict> | <date> | <log>`
— `<sha>` = `git rev-parse HEAD` au moment de l'exécution (working tree propre obligatoire, sinon ni exécution
journalisée ni réutilisation), `<scope>` peut désigner un lot (`feature:integration/auth/login`), `<log>` = sortie brute
(15.11). Avant d'exécuter un scope, `qa` cherche une ligne VALIDATED de même scope dont le `<sha>` porte **le même code**
que HEAD (`same_code <sha> HEAD`) : si elle existe, il **réutilise** le résultat (redispatch après un REVIEW REJECTED sans
changement de code, commits de doc ou de version entre deux scopes, NR complète déjà VALIDATED pour le mode `prod`).

**Même code** = aucune différence hors des chemins `testing.doc_only`, hors **numéro de version** de `version_file`
(compteur `a` du BUILD, `X.Y.Z` écrit par PUBLISH PROD), à commandes du projet identiques. Fonction de référence
(utilisée telle quelle par `qa`, `deploy` et la barrière CI) :

```bash
same_code() {   # same_code <rev-a> <rev-b> : code 0 = meme code
  local a=$1 b=$2 cfg=.claude/project-config.json VF
  git cat-file -e "$a^{commit}" 2>/dev/null && git cat-file -e "$b^{commit}" 2>/dev/null || return 1
  VF=$(jq -r '.version_file // empty' "$cfg")
  mapfile -t DOC < <(jq -r '(.testing.doc_only // ["*.md","docs/**",".claude/**","tests/INDEX.md","tests/METRICS.md","tests/procedures/**"])[]' "$cfg")
  local EX=("${DOC[@]/#/:(exclude,glob)}"); [ -n "$VF" ] && EX+=(":(exclude,literal)$VF")
  git diff --quiet "$a" "$b" -- . "${EX[@]}" || return 1
  [ "$(git show "$a:$cfg" 2>/dev/null | jq -c .commands)" = "$(git show "$b:$cfg" 2>/dev/null | jq -c .commands)" ] || return 1
  [ -z "$VF" ] && return 0
  _norm() { case "$VF" in *.json) jq -S 'del(.version)' ;; *.toml) grep -vE '^[[:space:]]*version[[:space:]]*=' ;; *) cat >/dev/null ;; esac; }
  [ "$(git show "$a:$VF" 2>/dev/null | _norm)" = "$(git show "$b:$VF" 2>/dev/null | _norm)" ]
}
```

- `version_file` : `.json` → seule la clé `version` est ignorée ; `.toml` → seules les lignes `version = …` ; tout autre
  fichier (fichier de version dédié : `VERSION`…) est ignoré en entier. Version rangée ailleurs (autre clé) : les commits
  de version comptent comme du code — le scope est rejoué (sûr, plus lent) ; le signaler au teamleader.
- Un commit qui ne touche que `testing.doc_only` (RETEX, `workflow-state.json`, `tests/INDEX.md`, CHANGELOG) ou le numéro
  de version **ne change pas le code** : rien n'est rejoué. Tout autre fichier le change : le scope est rejoué.
- `testing.doc_only` (`project-config.json`, liste de globs git) ne doit contenir **que** des fichiers sans effet sur le
  build ni les tests. Un projet qui embarque sa doc dans le binaire (`go:embed`, site généré depuis `docs/`) retire ces
  chemins de la liste. Défaut : `*.md` (fichiers Markdown **à la racine** seulement — README, CHANGELOG, ARCHITECTURE…),
  `docs/**`, `.claude/**`, `tests/INDEX.md`, `tests/METRICS.md`, `tests/procedures/**`.
- Les lignes antérieures (clé `tree-hash`, qui n'est pas un commit) échouent à `same_code` : ignorées, sans migration.

### 15.7 Classement des échecs et métriques

Chaque test en échec du rapport QA reçoit une **nature** :

| Nature | Critère |
|--------|---------|
| `feature` | test au statut `feature` |
| `regression` | test au statut `regression` sur du code modifié par la feature |
| `quarantaine` | test déjà en quarantaine (n'impacte pas le verdict) |
| `environnement` | échec lié à la machine (port occupé, réseau, outil absent) — à confirmer par relance |
| `flaky` | passe à la relance — **une relance maximum**, puis passage en `quarantaine` dans l'index |

À chaque verdict QA, le CDP ajoute une ligne à `tests/METRICS.md` : date, milestone, feature, cycle, verdict,
nombre d'échecs par nature, et `manques` (échecs de la NR complète sur un test non sélectionné à son lot, 15.3 —
`0` hors NR complète). Ce journal donne le **taux réel de retours dus à la régression** et permet de choisir
`regression_at_qa` et `full_regression_at` avec des chiffres.

### 15.8 Scopes optionnels

Le planner fixe `test_scopes` dans le plan : `perf` si un critère d'acceptation porte sur la performance
(seuils dans `testing.perf`), `security` si une préoccupation de `security.concerns` est touchée
(`commands.audit`). Sans mention, ces scopes ne sont pas joués. `lint` et `typecheck` sont joués par les
`dev-*` (boucle DEV) ; `lint` et `audit` une fois par milestone, par QA, en tête de la NR complète (15.4) — la CI
n'en joue aucun (`agents/infra.md` §3bis C12). `agent` n'est pas décidé par le planner : il est ordonné par le teamleader (`QA AGENT : <LOT-N|milestone>`) dès qu'un scénario `AGENT` existe dans le périmètre (15.2c).

### 15.9 Exécution par lot et progression

QA n'exécute jamais une famille de tests en un seul appel opaque quand elle compte plusieurs lots : il exécute
**lot par lot** (`commands.test_targeted`, `{TARGETS}` = le dossier du lot ; ordre : unitaires → intégration → E2E),
et **envoie un jalon au teamleader à la fin de chaque lot** :

```
QA EN COURS — lot 3/12 (integration/auth/login) — 148/612 tests, 2 KO
```

- Format : `lot i/N (<famille>/<theme>/<lot>)`, tests exécutés / total, nombre de KO cumulés. Les KO sont nommés
  dans le jalon dès qu'ils apparaissent (pas d'attente de la fin de suite).
- **Plancher** : sous ~100 tests au total, un seul lot (pas de découpage — le coût de démarrage dépasserait le gain).
- Le teamleader relaie chaque jalon à l'utilisateur en **une ligne** ; il peut ordonner l'arrêt du run si l'utilisateur
  le demande. Sans ordre d'arrêt, tous les lots sont joués : le rapport liste tous les échecs d'un coup.
- Le journal (15.6) est tenu **par lot** : un lot VALIDATED sur le même code n'est pas rejoué — **sauf dans la NR
  complète**, qui rejoue tout (15.4).

### 15.10 Durée des tests : chaîne native, petits paquets, runner réglé, tests ciblés

Une passe de tests qui se compte en heures vient presque toujours de l'une de ces quatre causes (retour
d'expérience : vitest > 1 h avec le Node Windows sous WSL, `go test -race` ≈ 225 s sur un seul paquet `main`,
jsdom ≈ 62 % du temps vitest, suites complètes relancées par chaque `dev-*`, le `test-writer` et `qa`).

**1. Chaîne d'outils native de l'OS qui exécute.** Build et tests tournent avec les binaires de l'OS de l'agent :
sous WSL, `node`/`npm`/`npx`/`go`/`python` **Linux** — jamais les `.exe` Windows atteints via `/mnt/c` (interop
+ système de fichiers 9p : un ordre de grandeur plus lent, verrous Windows sur `node_modules`).

- `commands.env` (préfixe shell, ex. `export PATH=$HOME/.nvm/versions/node/v22.11.0/bin:/usr/local/go/bin:$PATH`)
  est évalué par tout agent avant la première commande `commands.*` de sa session.
- Contrôle avant le premier build/test de la session (`dev-*`, `test-writer`, `qa`, `deployer`) :

```bash
eval "$(jq -r '.commands.env // ""' .claude/project-config.json)"
if grep -qi microsoft /proc/version 2>/dev/null; then
  for t in node npm npx go python3; do
    p=$(command -v "$t") || continue; r=$(readlink -f "$p")
    case "$r" in /mnt/*|*.exe|*.cmd) echo "⚠ $t → $r (binaire Windows sous WSL)";; esac
  done
fi
```

- Binaire Windows détecté → `BLOQUE — toolchain Windows : <outil> → <chemin>` au teamleader, **sans lancer de
  suite** et sans basculer seul : `node_modules` est lié à l'OS qui l'a installé (binaires natifs esbuild,
  rollup…) ; la bascule = arrêter tout processus Windows qui le verrouille, `npm ci` côté Linux, mettre à jour
  `commands.env` — décision utilisateur, tâche du `deployer`/`infra`.
- La contrainte « worktrees jetables sous `/mnt/c` » n'existe que pour une chaîne Windows ; avec une chaîne
  native, les worktrees jetables vont sur le système de fichiers Linux (plus rapide).

**2. Petits paquets, parallélisables.** Les runners parallélisent par unité (paquet Go, fichier vitest/jest,
module pytest-xdist) : une unité monolithique sérialise toute la suite.

- Go : `cmd/<app>` reste mince (câblage) ; la logique et ses tests vivent dans `internal/<domaine>/`.
  `t.Parallel()` pour les tests indépendants. Aucune attente fixe (`time.Sleep`, harnais différé) : attendre un
  événement ou un canal, avec échéance.
- Budget indicatif : **~60 s par unité** (paquet, fichier) dans les conditions de QA (`-race` compris). QA publie
  les 5 unités les plus lentes dans son rapport (section « Durées ») ; une unité hors budget → le teamleader
  propose une issue de découpage (planner). On ne découpe pas en passant au milieu d'une feature.

**3. Runner JS (vitest/jest) réglé pour la vitesse.**

- `environment: 'node'` par défaut ; `jsdom`/`happy-dom` seulement pour les fichiers qui touchent le DOM
  (`// @vitest-environment jsdom` en tête de fichier, ou `test.projects` séparant `*.dom.test.*`) — créer jsdom
  pour chaque fichier coûte cher.
- `pool: 'threads'` ; `vmThreads` (jsdom réutilisé par worker, isolation réduite) seulement après une suite
  complète verte et sans flaky. `--reporter=dot` en QA et en CI.
- Ces réglages modifient la configuration de test du projet : tâche planifiée (issue, lot, QA complète), jamais
  une retouche en passant.

**4. Tests ciblés : chacun ne lance que ce qui le concerne.**

| Agent | Lance | Ne lance jamais |
|-------|-------|-----------------|
| `dev-*` | Tests liés à ses fichiers modifiés : `commands.test_related` (`{FILES}` = fichiers source modifiés — ex. `npx vitest related --run {FILES}`), sinon `commands.test_targeted` sur les paquets/dossiers touchés (`go test ./internal/foo -run <Motif>`, `pytest tests/foo -k <motif>`). Go : sans `-race`, sauf si le code touché est concurrent | La suite complète, même « pour vérifier » ; les scénarios `AGENT` (Chrome, kubectl… : réservés à `qa`, scope `agent`) |
| `test-writer` | Ses propres fichiers de test : compilation, puis RED attendu (ou vert si le code existe déjà) | Les suites de l'équipe ; les scénarios `AGENT` |
| `qa` | La sélection du cycle (15.3) et la NR complète (15.4), par lot (15.9), avec `-race`/`-count=1`, build, lint et audit (NR) ; tient le journal (15.6). Scope `agent` : seule à jouer les scénarios `AGENT` avec leurs outils (Chrome, kubectl…, 15.2c), après QUALIF | — |
| `deployer` | `smoke` (15.2) ; `commands.ci` en local pour reproduire un échec de CI | Toute autre suite |
| CI (pipeline) | Compilation et livraison (`commands.ci`, `agents/infra.md` §3bis C12) | Tout test, le lint, l'audit |

- **Rôle de la CI** : garantir que le code fourni **compile** et qu'il est **correctement livré** (version, livrables,
  Release). Les tests fonctionnels sont garantis par `qa` (QA par lot, NR complète) et par la QUALIF. `qa` ne lance pas
  `commands.ci`.
- Les scénarios `AGENT` et `HUMAIN` (`tests/procedures/`) sont des procédures `.md` : hors `{TEST_CMD}` et hors CI,
  jamais comptés dans une suite automatisée ; leur pré-jeu Chrome est un scope `qa` distinct (15.2c).
- **Seul `qa` joue la suite complète** (NR complète, 15.4). Ni `dev-*`, ni `test-writer`, ni le teamleader, ni la CI ne
  la lancent.
- Une suite complète tourne **une fois par état du code** (journal 15.6) et jamais deux en même temps sur le même
  dépôt (CPU partagé, fichiers de travail communs).
- Un `dev-*` qui soupçonne un effet de bord large (refactoring transverse, contrat partagé) l'écrit dans son DONE
  (`Impact large : <zones>`) : c'est QA qui élargit, pas le dev — les composants de ces zones sont traités comme
  **touchés** (15.3).

### 15.11 Preuves d'exécution

La CI ne rejoue plus les tests : le verdict de `qa` est la seule preuve fonctionnelle. Tout `QA DONE` des scopes
`feature`, `regression-full`, `red-check` et `perf` porte **l'une** de ces deux lignes :

```
Preuves : <n> tests exécutés, <k> KO, code de sortie <c>, sha <HEAD court> — sortie : _work/reports/qa-logs/qa-<horodatage>.log
Preuves : réutilisé — journal <sha> | <scope> | <date> — sortie : <log de la ligne reprise>
```

(une exécution partielle — une partie des lots reprise du journal — donne la première forme, `n` comptant les tests
réellement exécutés, et le rapport liste les lignes reprises). Hors de cette liste : `agent` prouve par son fichier de
résultats (`qa-agent__….json`, 15.2c) ; `session` et l'audit (`security`) donnent la commande et son code de sortie dans
leur réponse courte.

Les sorties brutes vont dans `_work/reports/qa-logs/` (conservé entre sessions, comme le journal — jamais `_work/tmp/`,
purgé à chaque session). Le rapport reprend, pour chaque lot exécuté, la commande lancée et son code de sortie. Le
teamleader **renvoie le DONE** (sans le traiter, hors comptage de cycles) si la ligne manque ; si `n` vaut 0 alors que
la sélection n'est pas vide (forme « exécutés ») ; si le fichier de sortie n'existe pas ; si la ligne de journal citée
n'existe pas (forme « réutilisé ») ; ou si un verdict VALIDATED sans réserve accompagne `k > 0` hors quarantaine et
hors `flaky`.
