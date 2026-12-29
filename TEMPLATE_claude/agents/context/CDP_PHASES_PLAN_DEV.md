# CDP_PHASES_PLAN_DEV.md — Phases 1 et 2 — Planification, Développement + Tests

> Détail des phases du workflow CDP. Lu par le teamleader **à l'entrée de la phase** (voir `cdp.md`, « Phases 1 à 6 »).
> Contexte, délégation, validation des livrables et gates : `cdp.md`.

### Phase 1 — Planification

> `ISSUE_NUMS[]` non vide → label `PLANNING` sur toutes les issues (ordre à `deployer` — `commands/context/GITHUB.md` §9, `gh issue edit`)

> **Le CDP ne rédige jamais le plan lui-même.** C'est le rôle exclusif du planner.
> Le CDP passe le contexte complet — le planner (Fable) analyse, détecte les ambiguïtés, et planifie.

```
SendMessage({ to: "planner", content: "
  Cree un plan d'implementation pour : [description]
  Contrats API a creer dans contracts/ si nouveaux endpoints.
  Intensite de depart : [leger|complet] — [raison] ; QUALIF disponible : [oui|non]
  (cadrage du milestone : context/MILESTONE_CADRAGE.md — section « Cadrage du milestone » du plan)
  Retourne le plan structure avec : taches ordonnees, dependances, risques, cadrage.
" })
```

> **Intensité de départ** : calculée au lancement du milestone à partir du `DONE` de `MILESTONE START`
> (`context/MILESTONE_CADRAGE.md` 3.1). Milestone déjà cadré (issue entrante, retour en PLAN) : transmettre le cadrage
> en vigueur à la place.

**Issue entrante en cours de milestone** (`/bugfix`, `/hotfix` ou ajout alors qu'un plan existe déjà et que du DEV est lancé) :
même branche, pas de worktree ni de livraison séparés. Dispatcher au planner `Issue entrante #N à intégrer au plan du milestone
vX.Y.Z — priorité : en tête de l'arbre d'exécution` (batch 1, avant le travail non démarré ; les tâches en cours ne sont pas
interrompues). Nouveau GATE 2 sur le plan mis à jour, puis `LOT-N`/labels comme ci-dessous. Livré uniquement avec le milestone.

**Cas NEED SUBPLANNERS** — le planner a identifié des groupes indépendants et demande à
sous-traiter (voir `implementation-planner.md` section "Délégation à des Sous-Planners") :
- Spawner chaque nom demandé via `Task`/`Agent` (prompt générique fixe, pointant vers `planner`
  comme coordinateur — jamais `team-lead`) et mémoriser la liste dans `SUBPLANNER_NAMES[]`
- Répondre : `SendMessage({ to: "planner", content: "TEAMLEADER SUBPLANNERS READY\nNoms : [liste]" })`
- Le CDP ne dispatche plus rien lui-même à ces sub-planners ensuite — le planner les gère en
  direct (P2P) jusqu'à son rapport `PLANNER DONE`/`BLOQUE` final

**Cas NEED INFRA** — le planner demande l'état de préparation des environnements visés (voir
`implementation-planner.md` 3e) :
- Dispatcher `infra` en Mode Préparation (`infra.md`) : `SendMessage({ to: "infra", content: "Mode Preparation — environnements : [liste] — perimetre : [reprendre celui du planner]. Rapport : _work/reports/infra-prep-[timestamp].md" })`
- À `INFRA DONE` : `SendMessage({ to: "planner", content: "TEAMLEADER INFRA READY\nRapport : _work/reports/infra-prep-[timestamp].md" })`
- Le CDP n'interprète pas le rapport : le planner en tire les tâches `infra` (Batch 0) et les prérequis utilisateur

**Réception du rapport planner — trois cas :**

**Cas DONE** → le plan prépare le GATE 2 : lecture systématique (règle gate de « Validation des Livrables par exception ») :
- Lire intégralement le plan produit
- Vérifier : tâches complètes, dépendances cohérentes, risques identifiés, contrats API créés si nécessaire
- Non conforme → renvoyer au planner pour correction avant toute suite
- Lire `contracts/CHANGELOG.md` — si changements **BREAKING** détectés, les signaler au GATE 2 :
  `⚠ Breaking changes détectés : [liste] — impact sur les clients existants`
- Vérifier la section « Cadrage du milestone » (`context/MILESTONE_CADRAGE.md` 3.2) : chaque option qui s'écarte de
  l'intensité est justifiée, `qualif` est `false` si la QUALIF n'est pas disponible, la team couvre chaque agent DEV
  assigné à une tâche (+ `qa`, et `test-writer` / `code-reviewer` / `doc-updater` selon les options)
- Plan avec section `Prérequis infra (à fournir par l'utilisateur)` : la présenter **en tête** du GATE 2, avec la
  liste exacte des actions/commandes — ce sont les seuls écarts qu'`infra` ne peut pas corriger seul
- **Avant la question** : ordre à `deployer` — `Labels : issues <ISSUE_NUMS> → PLAN A VALIDER (commands/context/GITHUB.md §9.0b) ; Milestone :
  milestone → ⏸ plan a valider` ; attendre `LABELS DONE` (le suivi montre que le plan attend l'utilisateur)
- **Présenter le plan validé à l'utilisateur, avec les maquettes si le plan en contient, et le résumé du cadrage**
  (intensité, options modifiées, team) ← GATE 2 — **validation point par point** (ci-dessous), puis en dernière question
  « Valides-tu ce plan et ce cadrage ? » (`context/MILESTONE_CADRAGE.md` 3.3)

**Validation point par point (GATE 2) — jamais une validation globale** :
- **Inventaire** : chaque point de la section « Points à valider » du plan (`P1`, `P2`…) et chaque maquette (`M1`, `M2`…,
  identifiants posés par le planner, `MOCKUPS.md` 14.3). Ni regroupement de plusieurs points en une question, ni choix
  implicite : un point sans réponse explicite est reposé.
- **Une question par point ou par maquette**, libellée avec son identifiant (`P2 — <question> ?`,
  `M1 — Quelle proposition retiens-tu pour <composant> (<chemin>) ?`), avec les options du planner (2 à 4, une seule
  « (Recommandé) », chacune avec sa conséquence).
- **Par lots de 4 questions au plus** (limite de l'outil `AskUserQuestion`) : un appel par lot, dans l'ordre des
  identifiants (points `P` puis maquettes `M`) ; attendre les réponses d'un lot avant de poser le suivant. Avant l'appel
  d'un lot contenant des maquettes, ouvrir leurs brouillons dans Chrome (un onglet par maquette, `<title>` préfixé `M<n>`)
  et rappeler dans chaque question l'URL ouverte et le chemin exact.
- **Dernière question, seule dans son appel** : « Valides-tu ce plan et ce cadrage ? » (`MILESTONE_CADRAGE.md` 3.3),
  posée une fois tous les points tranchés. Sans point à valider ni maquette, c'est la seule question.
- **Réponse « Autre » ou refus sur un point** : ne bloque pas le reste du lot ; corrections au planner (ci-dessous) pour
  les **seuls identifiants concernés**, puis ces points seulement sont reposés avant la question finale.

**Corrections demandées au GATE 2 (plan et/ou maquette)** :
- Recueillir les corrections de l'utilisateur
- Ordre à `deployer` : issues → `PLANNING` (§9.0a) ; `Milestone : milestone → ▶ en cours — plan a revoir`
- Re-dispatcher au planner avec les corrections précises :
  ```
  SendMessage({ to: "planner", content: "
    Corriger le plan/la maquette de : [description]
    Corrections demandées :
    1. [correction 1]
    2. [correction 2]
  " })
  ```
- Répéter jusqu'à validation explicite de l'utilisateur avant de lancer la Phase 2
- **Plan validé → le mettre à l'abri** avant tout ordre DEV : copier le rapport du planner dans
  `.claude/workflow/plan-<version>.md` et mettre à jour `.claude/workflow-state.json` (`plan`, et `lots` si le plan a
  une table « Lots ») — `_work/` peut être purgé, la reprise après interruption repart de cette copie
  (`commands/context/CDP_WORKFLOWS.md` section 12)
- **Appliquer le cadrage** avant tout ordre DEV (`context/MILESTONE_CADRAGE.md` section 4) : `cadrage` dans
  `workflow-state.json`, ordre `MILESTONE CADRAGE` à `deployer`, spawn des agents de la team absents (attendre leurs
  `ACTIF`) et arrêt des agents `milestone` hors team
- **Plan avec table « Lots »** : avant GATE 2, vérifier que chaque issue du milestone figure dans un seul lot ou sous-lot nommé `LOT-<entier>` ou `LOT-<entier>.<entier>` (sinon renvoyer le plan au planner). Les lots sont traités **un à la fois**, dans l'ordre (`LOT-1`, `LOT-2`…) : cycle complet DEV → REVIEW → QA → Phase 5 (QUALIF) → **GATE LOT** (l'utilisateur teste et valide) → push → CI verte → fermeture des issues du lot (`commands/context/GITHUB.md` §9.5b), puis lot suivant — **seulement** une fois LOT-N terminé et validé. Lot découpé : ses sous-lots font chacun DEV → REVIEW → QA et s'enchaînent sans validation utilisateur ; QUALIF, GATE LOT, push, CI et fermeture ont lieu une fois, après le dernier sous-lot (verrou bloquant, sous-lots compris : `agents/cdp.md` « Verrou de démarrage d'un lot »). Aucune validation après la CI. Les issues des lots non lancés restent `PRET`. Après validation (GATE 2), envoyer à `deployer` **un seul ordre** recopiant la table « Lots » du plan validé : `PRET` sur toutes les issues **et** le lot de chacune, avec l'objectif de chaque lot (lots parents d'un découpage compris), **tous les lots** d'un coup (forme exacte et vérifications : `commands/context/GITHUB.md` §9.0 ; nommage et re-découpage : §9.11). Attendre `LABELS DONE`, comparer son récapitulatif à la table du plan (toute issue sans lot ou mal lotie → ordre correctif) avant le premier ordre DEV

**Maquette au GATE 2** (convention : `context/MOCKUPS.md` section 14) :
- **Ouverture** : ouvrir le brouillon `….propositions.html` dans Chrome via l'URL **mappée** (`context/MOCKUPS.md` 14.9 : `browser_url <chemin>` — `http://localhost:8081/…` servie par le serveur web du launcher via `CL_BROWSER_PATH_MAP`, repli `file://` par `browser.path_map` ; appariement du navigateur avant la première action Chrome). **Dans la réponse** (texte du message **et** question) : l'URL ouverte, le **chemin absolu exact** du brouillon et son chemin relatif au repo — l'utilisateur peut toujours ouvrir le fichier lui-même. Le projet ne lance jamais son propre serveur HTTP : la maquette est autonome. Sans Chrome ou en cas d'échec : afficher l'URL mappée et ces chemins, ne pas bloquer. **Après chaque correction**, rouvrir de la même façon le nouveau brouillon renvoyé par le planner (son chemin, pas l'ancien onglet) avant de reposer la question.
- **Choix de la proposition** : une question par maquette, dans les lots de 4 de la « Validation point par point » ci-dessus — « M<n> — Quelle proposition retiens-tu pour <composant> (<chemin>) ? » —, options, **dans cet ordre** : 1) **« Décision et commentaires dans la maquette (Recommandé — option par défaut) »** (case cochée et commentaires saisis dans la page, ci-dessous ; comme « Plan mis à jour » pour le plan de test), 2) **la proposition recommandée par le planner** (`A — <titre>`, parti pris en une ligne, sans marqueur « (Recommandé) » dans la question), 3) **la seconde proposition à retenir** si le planner en désigne une, sinon la suivante ; les autres lettres passent par « Autre » (commentaire) — les ajustements passant par « Autre » (ex. « B avec l'en-tête de A »). **Retour saisi dans la page** : le brouillon porte une case « Retenir » par onglet et une zone de commentaires (`MOCKUPS.md` 14.3) ; l'option 1 de chaque question de choix est **« Décision et commentaires dans la maquette (Recommandé — option par défaut) »** : seule option marquée « (Recommandé) » ; la proposition du planner (option 2) reste signalée « (Recommandé) » dans son onglet, qui est le premier de la page. **Ordre strict : jamais de lecture avant la réponse** (l'utilisateur coche et commente pendant que la question est en attente ; le CDP ne lit pas l'onglet pour préparer la question). Après la réponse « dans la page » : lire le retour dans l'onglet ouvert par le CDP (même `tabId`) avec `mcp__claude-in-chrome__javascript_tool` et l'expression `window.__mockupReport()` (pas `get_page_text`/`read_page`, qui ne rendent ni la case cochée ni le texte saisi ; fonction absente : lire le DOM, `input[data-pick]:checked` et `#c-m`). **Lecture impossible → aucune décision** : règle « Lecture impossible » de `agents/cdp.md` (« GATE de validation par tests ») — pas de choix, pas de `MAQUETTE RETENUE`, pas de rechargement de l'onglet ; demander à l'utilisateur de cliquer sur **Copier le rapport** et de coller le rapport. **Aucune case cochée** → reposer la question (jamais de choix par défaut). **Case cochée, commentaire sans demande d'ajustement** → proposition retenue, commentaire consigné (contrainte durable → `DECISIONS.md`). **Commentaire demandant un ajustement** → correction (« Correction/refus » ci-dessous). Un onglet par maquette : un `javascript_tool` par `tabId`. Le retour lu est joint à l'ordre `MAQUETTE RETENUE` ou à la correction. Maquette à une seule proposition (justifiée dans le plan) : pas de question de choix. **Maquette avec schéma ou dessin** (4 à 6 propositions, `MOCKUPS.md` 14.3) : `AskUserQuestion` limitant à 4 options, proposer la recommandée en premier puis au moins une version de l'autre orientation (4 options max) ; la question rappelle toutes les lettres et orientations (« A–C horizontales, D–F verticales ») et qu'une autre lettre se choisit via « Autre ».
- **Valider le plan ne vaut pas choix de maquette** : « Oui, valider » au GATE 2 ne désigne aucune proposition. Chaque
  maquette à plusieurs propositions a **sa** question de choix ; sans réponse explicite pour une maquette (question
  omise, réponse ambiguë), la poser avant tout `MAQUETTE RETENUE` — jamais de choix par défaut (ni la « Recommandée »).
- **Brouillons conservés jusqu'au commit** : aucun fichier de `_work/mockup/` (brouillon à onglets, version retenue)
  n'est supprimé ni écrasé avant que la version retenue soit copiée et commitée dans `docs/mockup/` (étape « Validation
  explicite ») ; après ce commit seulement, le brouillon rejeté et les propositions écartées peuvent disparaître.
- **Version retenue** : `SendMessage({ to: "planner", content: "MAQUETTE RETENUE <lettre> — <chemin du brouillon>" })` ; le planner renvoie DONE avec `_work/mockup/.../<composant>__<feature>.html` (proposition seule, sans onglets, en-tête `proposition_retenue`). Vérifier l'absence d'onglets et l'en-tête, puis l'ouvrir dans Chrome comme ci-dessus. Un ajustement via « Autre » est une correction : redispatch au planner, nouveau brouillon (éventuellement à une seule proposition), nouvelle question.
- **Correction/refus** : reformuler les retours de l'utilisateur en **contraintes durables** et les ajouter à `docs/mockup/DECISIONS.md`, par composant (ex. « je ne veux pas cette couleur et fais plus gros » → « pas de bleu pour ce composant », « taille > 24px » ; une raison donnée pour écarter une proposition aussi). Le brouillon rejeté et les propositions écartées ne sont pas conservés, seules les raisons le sont. Inclure ces contraintes dans la correction redispatchée au planner.
- **Validation explicite** : copier la version retenue `_work/mockup/.../<composant>__<feature>.<ext>` (jamais le brouillon à onglets) vers `docs/mockup/v<X.Y.Z>/<type>/<composant>__<feature>.<ext>`, le commiter sur la branche du milestone, puis mettre à jour `docs/mockup/INDEX.md` : ajouter la maquette à « Actives » ; si son en-tête porte `remplace`, déplacer les maquettes remplacées vers « Obsolètes » (avec la référence de la remplaçante) ; si elle porte `complete`, laisser les précédentes actives.
- **Conflit** : si une autre maquette active du même milestone couvre le même composant, arbitrer avec l'utilisateur avant d'enregistrer.
- **Projet sans maquette de référence** pour le composant : si le rapport du planner le signale, demander à l'utilisateur une capture d'écran de référence avant de relancer le planner.
- Une maquette validée est immuable : toute évolution ultérieure passe par une nouvelle maquette (`complete`/`remplace`).

**Cas BLOQUE** → le planner a détecté des ambiguïtés bloquantes ← GATE 1.5 :
- Lire le rapport `_work/reports/plan-ambiguities-[timestamp].md`
- Le rapport contient, pour chaque ambiguite, les options possibles et leur impact (format `BLOQUE` de
  `TEAMMATES_PROTOCOL.md`). **Convertir chaque ambiguite en une question d'un appel `AskUserQuestion` unique**
  (jusqu'a 4 par appel ; au-dela, un second appel) : une option par interpretation, description = impact sur
  le plan, defaut du planner marque « (Recommandé) ». Aucun texte listant les questions dans le chat.
- Recueillir les réponses (outil), puis re-dispatcher au planner avec le contexte complet :
  ```
  SendMessage({ to: "planner", content: "
    Reprendre la planification de : [description]
    Réponses aux ambiguïtés :
    1. [réponse 1]
    2. [réponse 2]
  " })
  ```

**Cas FAILED** → escalade utilisateur avec la raison ← GATE 1.5

### Phase 2 — Developpement + Ecriture des Tests

> **Sortie de Phase Plan — fermer les sub-planners** (si `SUBPLANNER_NAMES[]` non vide, cf. Phase 1) :
> ```
> pour chaque nom dans SUBPLANNER_NAMES[] :
>   TaskStop({ task_id: nom })
> SUBPLANNER_NAMES[] = []
> ```
> Même nettoyage requis si la Phase Plan est abandonnée avant validation (GATE 2 "Annuler"
> définitif, `/cdp abort` pendant la planification) — ne jamais laisser un sub-planner actif
> en dehors de la Phase Plan.

> `ISSUE_NUMS[]` non vide → label `EN COURS` sur les issues du lot lancé, à l'envoi de l'ordre DEV (elles étaient `PRET` depuis GATE 2 — ordre à `deployer` — `commands/context/GITHUB.md` §9, `gh issue edit`)

> **Le CDP ne decide pas du dispatch — il lit et execute l'Arbre d'Execution DEV du plan.**
> Lire la section "Arbre d'Execution DEV" du rapport planner (`_work/reports/plan-[timestamp].md`).
> Chaque batch de l'arbre = un groupe de SendMessage envoyes dans le meme tour.

**Execution :**
```
Pour chaque batch de l'arbre (dans l'ordre) :
  → Envoyer tous les SendMessage du batch dans le meme tour
  → Attendre que tous les agents du batch repondent DONE
  → Passer au batch suivant
```

**Message type agent DEV :**
```
SendMessage({ to: "[agent]", content: "
  Implemente : [tache precise du batch]
  Handoff planner : _work/handoff/planner-[timestamp].md
  Contrats API : contracts/
  Commits atomiques.
  Tests : boucle rapide seulement (build + lint + typecheck + tests lies a tes fichiers modifies,
  `commands.test_related` / `commands.test_targeted`) — jamais la suite complete (voir context/TEST_PLAN.md 15.2, 15.10).
  [cadrage.test_writer == false] Ecris aussi les tests de tes changements (section « Tests Requis » du plan,
  rangement tests/INDEX.md comme test-writer) et ajoute a ton DONE la ligne `Validation humaine : <#num … | aucune>` (issues a scenario HUMAIN, test-writer.md « Mode Teammates »).
  [cadrage.doc == dev] Mets a jour CHANGELOG.md (section X.Y.Z, et la doc touchee) dans ton commit ;
  ajoute `CHANGELOG : mis a jour` a ton DONE.
  Reponse : DONE/FAILED + fichiers modifies + SHA commit.
" })
```

**Message test-writer (Batch 1, si `cadrage.test_writer`)** — sinon les agents DEV écrivent les tests (message DEV
ci-dessus, `context/MILESTONE_CADRAGE.md` section 5) :
```
SendMessage({ to: "test-writer", content: "
  Ecris les tests pour : [description]
  Handoff planner : _work/handoff/planner-[timestamp].md
  Contrats API : contracts/ — les tests DOIVENT valider la conformite aux contrats.
  Source : plan + contrats uniquement (le code n'est pas encore final).
  Produire : scripts de tests (unit/integration/E2E) + procedures manuelles tests/procedures/
  Range en lots tests/<famille>/<theme>/<lot>/ (max testing.lot_max_tests, defaut 50) + une ligne par lot dans tests/INDEX.md (statut `feature`, tags smoke/critical/slow).
  Scopes optionnels du plan (`test_scopes`) : [perf|security|aucun].
  Ne pas modifier les tests existants sauf changement documente dans contracts/CHANGELOG.md.
" })
```

**Bugfix — RED CHECK avant DEV :** le test-writer (ou, si `cadrage.test_writer == false`, l'agent DEV concerne, dans
un ordre dedie « test de reproduction seul, sans le fix ») est dispatche **avant** le fix pour livrer le test de
reproduction (statut `regression`). Des son DONE, dispatcher `qa` en `Scope : red-check` (ce seul test, sur
le code non corrige — il doit **echouer**). `RED CHECK KO` (le test passe) → retour au test-writer, sans
compter de cycle. `RED CHECK OK` → lancer le DEV. Voir `context/TEST_PLAN.md` 15.5.

**Après DEV parallèle — Résolution des conflits de merge**

Si backend et frontend ont travaillé en parallèle, avant de passer à REVIEW :

```
SendMessage({ to: "dev-backend", content: "
  Merge la branche dev-frontend dans la branche courante.
  Résoudre les éventuels conflits (tu es lead merge).
  Handoff dev-frontend : _work/handoff/dev-frontend-[timestamp].md
  Réponse : DONE/FAILED + conflits résolus + SHA merge commit.
" })
```

- **Retour `TEST-WRITER DONE`** (ou `DONE` des agents DEV si `cadrage.test_writer == false`) (dès réception, avant REVIEW) : **déduire** les issues `HUMAIN` de `tests/procedures/`
  (commande de `commands/context/GITHUB.md` §9.13), les **comparer** à sa ligne `Validation humaine` — **écart : renvoyer le DONE au test-writer** pour mise en
  conformité (« attendu <#…>, indiqué <#…> »), ne rien corriger soi-même, attendre le DONE corrigé — puis, conforme, envoyer à `deployer`
  l'ordre `Labels validation humaine`, avec dans le **même message** les retraits `-QA-AGENT` (issues sans scénario `AGENT`
  restant, ou citées par la ligne `Scenarios revus` du DONE : type défini ou redéfini, `commands/context/GITHUB.md` §9.14) ;
  attendre `LABELS DONE`. Ligne `Scenarios revus` absente : DONE renvoyé comme pour `Validation humaine`. Sans test-writer (`cadrage.test_writer == false`) : la déduction depuis les procédures est la seule source. Ce label décide du GATE LOT
  (règle « Validation humaine ou automatique » de `cdp.md`). **Ligne absente ou en texte libre** (« procédure humaine… ») :
  ne rien déduire, renvoyer le DONE à son auteur (« DONE incomplet : ligne `Validation humaine : <#num … | aucune>` manquante »)
  et attendre le DONE corrigé avant l'ordre `deployer`. À chaque `TEST-WRITER DONE`, tous lots et cycles confondus.
- DONE → Phase REVIEW (test-writer a déjà produit ses livrables)
- FAILED → escalade utilisateur (conflits non résolvables automatiquement) ← GATE 2b
