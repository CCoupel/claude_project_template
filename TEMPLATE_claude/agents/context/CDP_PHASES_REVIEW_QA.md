# CDP_PHASES_REVIEW_QA.md — Phases 3 et 4 — Revue + QA, Documentation draft

> Détail des phases du workflow CDP. Lu par le teamleader **à l'entrée de la phase** (voir `cdp.md`, « Phases 1 à 6 »).
> Contexte, délégation, validation des livrables et gates : `cdp.md`.

### Phase 3 — Revue + QA (parallelisation par defaut)

> **Cadrage** (`context/MILESTONE_CADRAGE.md` section 5) : `cadrage.review == false` → **pas de `code-reviewer`** : seul le
> dispatch `qa` ci-dessous a lieu (label `EN QA` directement), son verdict ouvre la Phase 4 ; un cycle = un NOT
> VALIDATED de QA. `cadrage.test_writer == false` → les tests ont ete commites par les agents DEV (SHA de leurs DONE).

> `ISSUE_NUMS[]` non vide → label `EN REVIEW` sur toutes les issues (ordre à `deployer` — `commands/context/GITHUB.md` §9, `gh issue edit`)
> Critere `qa_parallelizable` du plan (voir `implementation-planner.md`, section "Parallelisation Review/QA") —
> sans plan, heuristique CDP : `true` par defaut. Mecanisme complet : `context/QUALITY.md` section 12.

```
SendMessage({ to: "code-reviewer", content: "
  Revue du code depuis [branche/commit].
  Tests ecrits par test-writer : SHA [sha].
  Focus : [general|security|performance|rationalization]
  Verifier aussi : les tests couvrent-ils les contrats API (contracts/) ?
  Retourne : verdict APPROUVE / APPROUVE AVEC RESERVES / REFUSE + rapport detaille.
" })
```

**Si code-reviewer répond `CODE-REVIEWER NEED SUBREVIEWERS`** (dimensions indépendantes du
Checklist — voir `code-reviewer.md` section "Délégation à des Sous-Reviewers") :
```
Spawner chaque nom demandé (Task/Agent, prompt générique pointant vers "code-reviewer" comme
coordinateur — jamais "team-lead") → mémoriser SUBREVIEWER_NAMES[]
SendMessage({ to: "code-reviewer", content: "TEAMLEADER SUBREVIEWERS READY\nNoms : [liste]" })
```
Le CDP n'échange plus rien avec ces sub-reviewers ensuite — code-reviewer les gère en direct (P2P)
jusqu'à son rapport final, qui inclut la liste à fermer (fermeture immédiate, pas de boucle de
révision comme pour le planner). **À réception du rapport DONE, étape 1 — toujours avant tout
traitement du verdict** (une nouvelle demande de sous-reviewers avec les mêmes noms pourrait
survenir dès le cycle suivant si REFUSE — jamais respawner un nom pas encore fermé) :
```
pour chaque nom dans SUBREVIEWER_NAMES[] (liste "Sub-reviewers a fermer" du rapport DONE) :
  TaskStop({ task_id: nom })
SUBREVIEWER_NAMES[] = []
```
**Étape 2, seulement ensuite** : traiter le verdict (REFUSE/APPROUVE, voir ci-dessous).

**Si `qa_parallelizable != false` (defaut)** — dispatcher `qa` dans le meme tour (test-writer a deja livre ses
scripts en Phase 2, aucune attente necessaire) :

```
> `ISSUE_NUMS[]` non vide → label `EN QA` sur toutes les issues (en plus de `EN REVIEW`)
SendMessage({ to: "qa", content: "
  Execute les tests sur la branche [branche].
  Scripts de tests : commites par test-writer (SHA [sha]).
  Procedures manuelles : tests/procedures/[feature].md.
  Scope : feature — Lot : [LOT-N | LOT-N.M | milestone] — issues : [#…] — Base : [qa_sha de l'unite precedente (sous-lot precedent, sinon lot precedent) | absente]
  (selection TEST_PLAN.md 15.3 : phase feature = tests du lot courant — KO = retour immediat ; puis phase NR = lots
  precedents et `regression` dont le composant est touche, selon `testing.regression_at_qa` ; chaque cible une fois).
  Scopes optionnels : [perf|security|aucun] (`test_scopes` du plan).
  Plan de tests : context/TEST_PLAN.md section 15. Reutilise _work/tests-ledger.md si le code est inchange (`same_code`, 15.6).
  Retourne : verdict VALIDATED / NOT VALIDATED + ligne Preuves (15.11) + rapport detaille (echecs classes par nature).
" })
```

**Si `qa` répond `QA NEED SUBAGENTS`** (scopes indépendants — voir `qa.md` section "Délégation
à des Sous-QA") :
```
Spawner chaque nom demandé (Task/Agent, prompt générique pointant vers "qa" comme coordinateur
— jamais "team-lead") → mémoriser SUBAGENT_NAMES[]
SendMessage({ to: "qa", content: "TEAMLEADER SUBAGENTS READY\nNoms : [liste]" })
```
Le CDP n'échange plus rien avec ces sub-qa ensuite — `qa` les gère en direct (P2P) jusqu'à son
rapport final, qui inclut la liste à fermer (fermeture immédiate, pas de boucle de révision).
**À réception du rapport DONE, étape 1 — toujours avant tout traitement du verdict** (même
raison que pour code-reviewer : ne jamais respawner un nom pas encore fermé) :
```
pour chaque nom dans SUBAGENT_NAMES[] (liste "Sub-qa a fermer" du rapport DONE) :
  TaskStop({ task_id: nom })
SUBAGENT_NAMES[] = []
```
**Étape 2, seulement ensuite** : traiter le verdict (VALIDATED/NOT VALIDATED, voir ci-dessous).

**Apres reception du verdict `code-reviewer` :**
- REFUSE → cycle++
  > `ISSUE_NUMS[]` non vide → reset label `EN COURS` sur toutes les issues
  → Si `qa` dispatche en parallele et encore en cours : `SendMessage({ to: "qa", content: "ANNULATION — la
    revue de code a ete REJETEE, ce travail est invalide. Arrete l'execution des tests, ne produis pas de
    rapport pour cette iteration, reste IDLE." })`, ignorer tout resultat tardif
  → Si `qa` deja DONE : ignorer son resultat
  → SendMessage({ to: "[dev-backend|dev-frontend selon scope]", content: "Corriger : [points du rapport]" })
  → Si la correction touche le scope fonctionnel (BREAKING/CHANGED dans contracts/CHANGELOG.md) :
    relancer TEST-WRITER + REVIEW en parallele (+ QA si `qa_parallelizable` toujours vrai)
  → Sinon : relancer REVIEW seul (+ QA si mode parallele)
- Si cycle >= MAX_CYCLES → ESCALADE UTILISATEUR ← GATE 3
- APPROUVE (ou AVEC RESERVES) →
  - `qa` deja dispatche (mode parallele) : attendre son DONE si pas encore recu, puis traiter son verdict ci-dessous
  - `qa` pas encore dispatche (mode sequentiel, `qa_parallelizable == false`) :
    > `ISSUE_NUMS[]` non vide → label `EN QA`
    dispatcher `qa` maintenant (meme message ci-dessus), attendre son DONE

**Audit de securite du milestone — derniere unite seulement** : a la **derniere unite de developpement** du milestone
(dernier sous-lot du dernier lot, ou le seul lot d'un milestone sans lots), dispatcher aussi `security` dans le meme tour
que REVIEW et QA (spawn a la demande, agent `ponctuel` ; `Scope : all` sur `milestone/vX.Y.Z` : diff complet du milestone,
dependances, secrets, configuration), quel que soit le cadrage. **Pas d'audit aux lots ni sous-lots precedents** : la review
reste a chaque unite, et le scope `security` de QA (`test_scopes` du plan) ne sert qu'aux lots touchant une preoccupation de
`security.concerns`. Hors cycle milestone (hotfix, `/deploy prod` direct) : pas d'audit automatique, `/secu` a la demande.
```
SendMessage({ to: "security", content: "AUDIT MILESTONE vX.Y.Z — Scope : all. Branche [branche], SHA [sha]. Rapport + verdict (KO si au moins un constat CRITIQUE)." })
```
Verdict `security` (attendu avec REVIEW et QA ; la Phase 4 exige REVIEW approuvee, QA VALIDATED **et** security non KO) :
- `KO` (au moins une faille **CRITIQUE**) → **bloquant** : cycle++, retour Phase DEV. Le CDP verifie le constat
  (`GITHUB.md` 2.3bis), fait creer par `deployer` une issue dans le **milestone en cours** (lot = derniere unite, label `PRET`,
  cas d de `COMMON.md`) — ou rattache le constat a l'issue concernee (cas a/b) —, puis `EN COURS` et ordre DEV de correction.
  Apres correction : nouvel audit `security` avec REVIEW et QA.
- `OK AVEC RESERVES` (constats HAUTE / MOYENNE / FAIBLE, aucun CRITIQUE) → **non bloquant** : le CDP fait creer par
  `deployer` une issue par reserve (ou par groupe coherent), decrite (severite, `fichier:ligne`, correctif recommande), dans
  le **milestone suivant** (le plus proche milestone ouvert ; aucun → question a l'utilisateur), label `PLANNING` ; les
  reserves figurent au recapitulatif du GATE 4. Phase 4 poursuivie.
- `OK` → Phase 4.

**Verdict `qa` (parallele ou sequentiel) :**
- Avant tout : controler la ligne `Preuves` du DONE (`context/TEST_PLAN.md` 15.11) — absente, `0` test pour une selection (forme « executes »)
  non vide, fichier de sortie inexistant, ligne de journal citee introuvable (forme « reutilise »), ou VALIDATED sans reserve avec des KO hors quarantaine/`flaky` → **renvoyer le
  DONE a `qa`** sans le traiter (hors comptage de cycles).
- Dans tous les cas : ajouter une ligne a `tests/METRICS.md` (date, milestone, feature, cycle, verdict,
  echecs par nature — repris du rapport QA) ; ajouter en `quarantaine` dans `tests/INDEX.md` (ligne fichier au sein du lot, raison + issue)
  les tests que QA a classes `flaky`.
- Pendant l'execution de `qa` : relayer a l'utilisateur chaque jalon `QA EN COURS — lot i/N …` en **une ligne**
  (`context/TEST_PLAN.md` 15.9) ; arreter le run seulement si l'utilisateur le demande.
- VALIDATED / VALIDATED WITH RESERVATIONS → Phase 4 (Documentation Draft) ; reserves (`agents/qa.md`, « Les trois
  verdicts ») : une issue par reserve (existante citee, sinon creee par `deployer` au milestone suivant, `PLANNING`),
  listees au GATE 4 ; `Scenario a corriger` → ordre au `test-writer`, puis QA rejoue ce scenario (table de decision du
  lot auto-valide, `agents/cdp.md`)
- NOT VALIDATED → cycle++
  > `ISSUE_NUMS[]` non vide → reset label `EN COURS` sur toutes les issues
  → Retour Phase DEV, puis relance REVIEW (+ QA selon mode) en parallele
  → Si cycle > 3 : **Escalade utilisateur** ← GATE 3

### Phase 4 — Documentation Draft

> **Cadrage** : `cadrage.doc == dev` → **pas de Phase 4** : `CHANGELOG.md` et la doc touchee ont ete mis a jour par les
> agents DEV dans leurs commits (controle : ligne `CHANGELOG : mis a jour` de leurs `DONE` — le teamleader ne lit pas
> le diff ; ligne absente → renvoyer l'agent DEV), puis appliquer directement
> « Apres reception » ci-dessous (labels `DONE`, push, CI) comme si `doc-updater` avait repondu DONE.

Le code est REVIEW-approuve et QA VALIDATED (voir Phase 3) — dispatcher `doc-updater` :

```
SendMessage({ to: "doc-updater", content: "
  DOC DRAFT — redige la documentation pour : [description du changement]
  Sources : plan planner (_work/handoff/planner-[timestamp].md), contracts/, code REVIEW-approuve (SHA [sha]).
  Produire : CHANGELOG.md (section [Added|Fixed|Changed]), docs API si nouveaux endpoints, README si besoin.
  NE PAS incrementer la version — ce sera fait en DOC FINALIZE.
  Retourne : DONE + fichiers modifies.
" })
```

**Apres reception :**
- DONE →
  > **`qa_sha`** : a chaque QA VALIDATED d'un lot ou sous-lot, ecrire `lots.<unite>.qa_sha` = SHA de HEAD dans `workflow-state.json` — base de la selection QA de l'unite suivante (`context/TEST_PLAN.md` 15.3).
  > `ISSUE_NUMS[]` non vide → label `DONE` sur toutes les issues, remove `EN QA`/`EN REVIEW`/`EN COURS`/`PLANNING`/`PRET`
  **Sous-lot qui n'est pas le dernier de son lot** (`LOT-N.M`, il reste `LOT-N.M+1`) : ni Phase 5, ni GATE LOT, ni push —
  `lots.LOT-N.M.status` = `qa_done` (`qa_sha` ecrit ci-dessus), relais `✅ LOT-N.M validé par la QA → LOT-N.M+1 démarre`, puis retour Phase DEV
  sur le sous-lot suivant (`PRET` → `EN COURS`), sans question à l'utilisateur. **Dernier sous-lot** : la suite
  ci-dessous s'applique au lot parent entier.
  **Milestone avec lots** : pas de push ici — le lot passe d'abord en **Phase 5** (QUALIF, GATE LOT : issues `LOT A VALIDER`
  pendant que l'utilisateur teste et valide, puis `VALIDE` ; `commands/context/GITHUB.md` §9.4b), puis le CDP fait pousser la branche par `deployer` (`PUSH CI`) **quand toutes les issues du lot sont `VALIDE`** et attend `PUSH DONE` (verdict de la CI ; `commands/context/GITHUB.md` §9.5b) ; CI verte → `VALIDE` → `DONE`, issues du lot fermées
  → lot suivant (retour Phase DEV, `PRET` → `EN COURS`) ; plus de lot → fin du milestone : **dernier lot** = sequence finale (`cdp.md`, « Validation finale du milestone » :
  GATE LOT Q1 si validation humaine, GATE 4 Q2, maquette Q3), le gel du code intervient a la validation du lot.
  **Milestone sans lots — Push + CI (avant la Phase 5)** : ordre `PUSH CI : milestone/vX.Y.Z <sha>` a `deployer` (le CDP ne pousse ni ne lit la CI lui-meme) — la CI de
  validation (`infra.md` §3bis, C10) s'execute — attendre `PUSH DONE` (verdict de la CI, `deploy.md` « Tache PUSH CI ») :
  - **CI verte** → `ISSUE_NUMS[]` non vide → commenter puis **fermer toutes les issues** (avec lots : celles du lot ;
    elles gardent `DONE`) ; la fermeture vaut « QA OK + CI verte », **pas** validation du milestone (reste au GATE 4).
    `issues.close_on` = `validation` (`commands/context/GITHUB.md` §9.5) : commentaire seul, issues laissees ouvertes en `DONE` —
    fermees a la validation utilisateur (GATE LOT explicite, sinon GATE 4).
    Sans lots : Phase BUILD + PUBLISH QUALIF + DEPLOY QUALIF (automatique). Avec lots : aucune validation
    utilisateur après la CI — lot suivant directement
  - **CI non verte** (rouge, orange, annulee, en erreur) → jamais de fermeture : cycle++ (`tests/METRICS.md`),
    `ISSUE_NUMS[]` non vide → commentaire (job en echec + lien du run) + reset label `EN COURS` (`--remove-label "DONE,PLAN A VALIDER,LOT A VALIDER,VALIDE,A PUBLIER"`),
    retour Phase DEV avec le rapport CI, puis REVIEW + QA, `DOC` si besoin, nouveau push. Si cycle > 3 : **Escalade
    utilisateur** ← GATE 3
- FAILED → renvoyer au doc-updater avec correction avant de continuer
