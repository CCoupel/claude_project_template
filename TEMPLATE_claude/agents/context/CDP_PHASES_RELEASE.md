# CDP_PHASES_RELEASE.md — Phases 5 et 6 — Build/Publish/QUALIF, validation manuelle, PROD

> Détail des phases du workflow CDP. Lu par le teamleader **à l'entrée de la phase** (voir `cdp.md`, « Phases 1 à 6 »).
> Contexte, délégation, validation des livrables et gates : `cdp.md`.

### Phase 5 — Build + Publish + Deploy QUALIF + Documentation Finalize (parallele)

> **Dernier lot / validation finale** : la sequence de questions (Q1 GATE LOT, Q2 GATE 4, Q3 GATE 4d) et le gel du
> milestone sont definis dans `cdp.md` (« Validation finale du milestone »). Cette phase prepare tout ce qu'elles
> presentent : QUALIF, NR complete, README, **maquette marketing**.

> Phase 5 remplace les anciennes Phases 5 (DOC) et 6 (QUALIF) — elles s'executent maintenant en
> parallele. Le deployer enchaine en interne BUILD (compilation, agnostique a l'environnement)
> puis PUBLISH QUALIF (mise a disposition, mecanisme `promote`) puis DEPLOY QUALIF
> (installation) — voir `agents/deploy.template.md`.

> **Cadrage** (`context/MILESTONE_CADRAGE.md` section 5) :
> - `cadrage.qualif == false` → **pas de validation infra QUALIF, ni de PUBLISH/DEPLOY QUALIF** : ordre au `deployer`
>   « BUILD seul depuis la branche [branche] — Cadrage : sans QUALIF. [Avec lots : Lot : LOT-N] Retourne : DONE + version [X.Y.Z.a] + chemin de
>   l'artefact `build/candidate_vX.Y.Z/` » ; le GATE LOT / GATE 4 porte sur cet artefact local (procedure de test
>   adaptee au local, « Binaire a tester » = ce chemin). NR complete inchangee. Historique : `🧪 en validation locale — <X.Y.Z.a>`.
> - `cadrage.doc == dev` → pas de DOC FINALIZE : le GATE 4 n'attend pas `doc-updater` — mais la mise a jour du
>   `README.md` reste due avant PROD : ordre a l'agent DEV concerne (meme regle, voir « README avant PROD » ci-dessous).

> **README avant PROD (obligatoire)** : avant toute publication en production, le `README.md` du projet est mis a
> jour pour refleter l'etat livre (fonctionnalites, installation, configuration, variables d'environnement, usage).
> Cette mise a jour a lieu en Phase 5 (DOC FINALIZE) — jamais en Phase 6, puisque PROD = zero modification. Le GATE 4
> ne s'ouvre pas tant que le README n'est pas a jour (ou explicitement « inchange » avec une raison).
> **Milestone avec lots** : une seule mise a jour, pendant le **dernier lot** (son DOC FINALIZE), couvrant tous les
> lots du milestone — les DOC FINALIZE des lots precedents ne touchent pas au README (ligne `README : differe au
> dernier lot`). Publication anticipee au GATE LOT : le lot qui vient d'etre valide devient le dernier — ordre
> `DOC FINALIZE — README` a `doc-updater` (`doc: dev` : a l'agent DEV) sur les lots valides, DONE attendu avant le GATE 4.

**Validation infra (avant de lancer) :**
```
SendMessage({ to: "infra", content: "
  Valide que la procedure de deploiement QUALIF est coherente avec l'infrastructure definie
  ET que les acces a l'environnement fonctionnent (infra.md Mode Acces : rejoue les sondes
  SSH / runtime / registre / droits sur la cible et met a jour access.verified dans
  project-config.json). Aucun acces valide = NOT VALIDATED, rien n'est lance.
  Si l'infrastructure pour QUALIF n'existe pas encore (premier deploiement sur cet
  environnement), la creer avant de valider (voir infra.md Mode Validation etape 0).
  Retourne : VALIDATED / NOT VALIDATED + ecarts detectes dans _work/reports/infra-[timestamp].md
" })
```
- NOT VALIDATED → escalade utilisateur avec le rapport d'ecarts ← GATE 4b (une infra absente et
  creee par infra n'est jamais un NOT VALIDATED — seule une incoherence l'est, voir infra.md)

**Si infra VALIDATED — dispatcher deployer + doc-updater (+ NR complete) dans le meme tour :**
```
SendMessage({ to: "deployer", content: "
  Build puis publie puis deploie en QUALIF depuis la branche [branche].
  Incremente toi-meme `a` avant le build (voir ton propre protocole, deploy.template.md — Tache BUILD)
  — n'attends pas de version fournie. Enchaine BUILD puis PUBLISH QUALIF puis DEPLOY QUALIF
  sans attendre de nouvel ordre. Ne rejoue aucun test au BUILD (deja valides par QA).
  [Si `testing.full_regression_at == build` : apres BUILD, attends mon message `NR VALIDATED`
  avant PUBLISH QUALIF.]
  [Avec lots : Lot : LOT-N — pour l'historique du milestone (GITHUB.md 3.0bis), ecrit par toi apres DEPLOY QUALIF.]
  Retourne : DONE + version publiee/deployee [X.Y.Z.a] + statut des services + smoke tests OK/KO.
" })

[Si `testing.full_regression_at` est `qualif` (defaut) ou `build` — milestone avec lots : au DERNIER lot seulement
 (les lots precedents n'ont que la QA du lot) ; la NR doit etre VALIDATED avant Q1/Q2 : plus rien ne change apres]
SendMessage({ to: "qa", content: "
  Scope : regression-full sur la branche [branche] (NR complete, TEST_PLAN.md 15.4 : lint + audit une fois par
  milestone, puis toute la suite en une passe, ordre aleatoire, conditions de runner). Seule execution de toute la
  suite sur le code livre — reutilisation uniquement d'une NR portant le meme code (`same_code`, 15.6).
  Retourne : VALIDATED / NOT VALIDATED + ligne Preuves (15.11) + rapport detaille (echecs classes par nature, lignes
  `Selection : … manque` le cas echeant).
" })
// DONE recu : controle Preuves (comme le verdict qa de la Phase 3) ; `Selection : … manque` → colonne `manques` de
// tests/METRICS.md + proposition de correction de `testing.components` a l'utilisateur.
// NR VALIDATED = condition du GATE 4 tant que le code ne change pas (`same_code`, TEST_PLAN.md 15.6) : seuls des commits
// `testing.doc_only` (RETEX, etat, index) et de version (BUILD, PUBLISH PROD) sont admis ensuite ; tout autre commit
// invalide la NR (a rejouer).

SendMessage({ to: "doc-updater", content: "
  DOC FINALIZE — completer la documentation initiee en Phase 4.
  Ajouter : version dev courante [X.Y.Z] (a titre indicatif — le build QUALIF exact, avec son `a`,
  est rapporte separement par deployer), release notes, resultats QA si pertinents.
  [Sans lots, ou dernier lot :] OBLIGATOIRE avant PROD : mettre a jour README.md du projet pour
  refleter l'etat livre par tout le milestone (fonctionnalites, installation, configuration,
  variables d'environnement, usage) ; si rien ne change, le dire avec la raison.
  [Lot non dernier :] Ne pas toucher README.md — mise a jour differee au dernier lot.
  Ne pas toucher {VERSION_FILE} — `a` est gere exclusivement par deployer.
  Retourne : DONE + fichiers modifies + ligne README (mis a jour | inchange — raison) + SHA commit doc.
" })

[Dernier lot (ou milestone sans lots) — preparation marketing en parallele, pour que la maquette soit prete avant Q1/Q2]
SPAWN_OR_CLEAR(marketing)   // ponctuel : spawner (commands/marketing.md, « Agent ») et attendre ACTIF ; deja actif → CLEAR
SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z] — anticipe (milestone pas encore en PROD : livrees = issues fermees + issues DONE / LOT A VALIDER / VALIDE du milestone)" })
// marketing.site == false dans .claude/project-config.json : ajouter « — SANS SITE »
```

Reponses de `marketing` : voir Phase 6 (`MARKETING RIEN A PUBLIER`, `MARKETING BLOQUE` GATE 4e, `MARKETING PRET`) —
elles sont traitees **ici**, des leur arrivee en Phase 5 ; GATE 4e (initialisation du site) se pose a ce moment. La maquette
`PRET` est un pre-requis de la premiere question de la sequence finale ; la presentation a l'utilisateur (Q3) vient apres Q2.

> **Milestone avec lots** : la Phase 5 s'exécute **pour chaque lot** (BUILD, PUBLISH QUALIF, DEPLOY QUALIF, NR et
> DOC selon les règles ci-dessous), puis le **GATE LOT** (question et options : tableau des points de validation de
> `cdp.md` ; déroulement : `commands/context/GITHUB.md` §9.5b) remplace le GATE 4 intermédiaire (sauf lot sans issue `VALID-HUMAINE` : lot auto-validé, pas de GATE LOT — règle « Validation humaine ou automatique » de `cdp.md`). Juste avant la question du GATE LOT, ordre à `deployer` : issues du lot → `LOT A VALIDER` + `Milestone : LOT-N → ⏸ a valider ; Milestone : milestone → ⏸ LOT-N a valider` (`commands/context/GITHUB.md` §9.4b) ; issues validées → `VALIDE`, puis (toutes les issues du lot `VALIDE`) `WORKFLOW COMMIT` (`workflow-state.json` tracké, `deploy.md`) et push, `DONE` à la CI verte ; refusé → issues concernées Cas A / Cas B, autres → `VALIDE` (pas de push partiel, le lot reste le lot courant ; nouveau GATE LOT limité aux issues revenues, issue `VALIDE` repassée `LOT A VALIDER` si risque de régression — `cdp.md`, `commands/context/GITHUB.md` §9.5b). Le GATE 4 (PROD) n'a lieu qu'une
> fois : après le dernier lot, ou sur la publication anticipée. Au dernier lot, le GATE LOT est la question Q1 de la
> sequence finale (`cdp.md`, « Validation finale du milestone ») ; valide, il couvre la QUALIF entiere et gele le
> code — le GATE 4 qui suit (Q2) ne rouvre pas les scenarios deja testes. Refus du lot : Cas A / Cas B ci-dessous, sans
> réouverture (issues non encore fermées).

**GATE 4 — s'ouvre uniquement quand TOUT est termine :**

Dernier lot a validation humaine : le **GATE LOT (Q1) est deja valide** (code gele, CI verte) ; dernier lot auto-valide ou
milestone sans lots : pas de Q1. Le GATE 4 est la question **Q2**, suivie de Q3 (maquette) avant la Phase 6.

Attendre DONE de deployer ET DONE de doc-updater (sauf `cadrage.doc == dev` : DONE de l'agent DEV charge du README)
ET `MARKETING PRET` (ou `RIEN A PUBLIER` / sans site) ET README a jour (ligne README du rapport du dernier lot : `mis a jour` ou `inchange — raison` ; absente ou `differe` →
redemander, GATE 4 ferme) ET (si `testing.full_regression_at` est `qualif` ou `build`)
le verdict VALIDATED de la NR complete avant de presenter a l'utilisateur. L'utilisateur n'est jamais invite
a valider une QUALIF dont la NR est KO ou pas encore terminee.

**NR complete NOT VALIDATED** → ne pas ouvrir le GATE 4, ne pas solliciter l'utilisateur : cycle++
(`tests/METRICS.md`), retour Phase DEV avec le rapport (echecs de nature `regression`), puis REVIEW + QA et
nouvelle Phase 5. `NR VALIDATED` en mode `build` : l'envoyer au deployer pour lever son attente.

> `cadrage.qualif == false` : meme presentation, titre « Build valide + Documentation prete — Validation manuelle
> requise avant PROD », « Version deployee (QUALIF) » → « Artefact a tester (local) », sans URL ; procedure de test
> adaptee au local. Idem pour le GATE LOT.

```markdown
## Milestone [X.Y.Z] — QUALIF deployee + Documentation prete — Validation requise avant PROD

**Version deployee (QUALIF)** : [X.Y.Z.a — depuis le rapport deployer]   **Branche** : [branche]   **URL** : [url qualif]
**Binaire a tester** : [chemin exact — depuis le champ "Binaire" du rapport DEPLOY DONE]
**Documentation** : finalisee (SHA [sha])
**README** : [mis a jour | inchange — raison] (prerequis PROD)
**Lots** : [LOT-N valide par l'utilisateur (Q1) | LOT-N auto-valide (aucun scenario HUMAIN) ; lots precedents valides]   **NR** : VALIDATED

> Tout est pret. Tester les scenarios ci-dessous, puis valider via la question qui suit (`AskUserQuestion`).
> Apres validation : aucune modification — PROD est purement mecanique.

### Issues integrees

[Si `ISSUE_NUMS[]` non vide, un item par issue ; sinon omettre cette section]
- #[num] — [titre]

### Ce qu'il faut valider

[Pour chaque scenario de la procedure :]
**Scenario N — [Nom]**
| Etape | Action | Resultat attendu |
|-------|--------|-----------------|
| 1 | [action] | [attendu] |
...

### Methode de test
[Prerequis, donnees de test, acces requis — depuis le fichier de procedure]

**Document de tests** : [chemin absolu exact du plan de test HTML `_work/test-plan/plan-de-test__...html` — ouvert automatiquement dans Chrome (URL) ; jamais un `.md`]

```

Avant la question : commander le plan de test HTML au `test-writer` (`PLAN DE TEST`) puis l'ouvrir dans Chrome — le HTML seul, jamais les procedures `.md` (regle « GATE de validation par tests » de `cdp.md`).
Ordre a `deployer`, `LABELS DONE` attendu avant la question : `Milestone : milestone → ⏸ a publier` ; `issues.close_on` = `validation` : en plus, issues `DONE` encore ouvertes du milestone → `A PUBLIER` (`commands/context/GITHUB.md` §9.4b).
Apres ce resume (texte informatif), poser **via `AskUserQuestion`** (Q2) : « Le milestone v[X.Y.Z] est-il valide ? » —
Oui, valider le milestone (Recommandé) : tout est fige, PROD = zero modification (apres la maquette) / Non, ecart constate :
retour DEV, l'utilisateur decrit l'ecart (champ « Autre »). La commande `/deploy prod` reste un equivalent de « Oui »
(avec la maquette deja validee, ou sans maquette si `RIEN A PUBLIER`).

**La PROD (`PUBLISH PROD` puis `DEPLOY PROD`) reste bloquee jusqu'a la validation explicite du GATE 4** (Q2, puis Q3 si maquette). ← GATE 4

> **« Deploy PROD = commande explicite `/deploy prod` » ne vaut qu'en dehors du GATE 4** (hotfix, `/deploy prod` direct,
> hors cycle milestone). Dans le cycle milestone, le « Oui » de Q2 puis de Q3 **est** cette commande : ne jamais demander a
> l'utilisateur de la taper, ni de confirmer une seconde fois, ni attendre une commande apres le RETEX.

Selon la reponse utilisateur :
- **Oui / `/deploy prod`** → **Q3 (GATE 4d)** si `MARKETING PRET` : presenter la maquette (voir Phase 6, « GATE 4d » — meme
  format) et poser « La maquette marketing est-elle validee ? » ; `mockup_ok = true` a « Oui » (« Non » : corrections par
  `marketing` seulement, Q3 reposee, aucun degel du code). Puis :
  > Les issues sont **deja fermees** (CI verte, Phase 4 ; avec lots : CI verte apres chaque GATE LOT) — aucun changement sur elles.
  > Exception `issues.close_on` = `validation` (`commands/context/GITHUB.md` §9.5) : ce « Oui » est la validation utilisateur — ordre a
  > `deployer` de repasser a `DONE` puis fermer les issues `A PUBLIER` encore ouvertes du milestone **avant** la Phase 6. La validation du milestone
  > releve de l'utilisateur : verifier le milestone (100 % des issues fermees)
  **RETEX — dernier commit avant la PROD** (une fois par milestone ; jamais sur un refus). Le teamleader ecrit
  l'etat final dans `.claude/workflow-state.json` (`CDP_WORKFLOWS.md` §12), puis ordre a `doc-updater` : `DOC RETEX`
  (migration MEMORY → documents projet, MEMORY remis a l'etat « livre », commit unique `docs(retex): vX.Y.Z` incluant
  `MEMORY.md` et `workflow-state.json`) ; `doc: dev` → meme ordre a l'agent DEV. DONE attendu avant la Phase 6.
  **Etat final verifie, jamais suppose** : ecrire `status: "completed"` avec `jq` (pas de reecriture a la main) puis
  controler `jq -e '.status=="completed"' .claude/workflow-state.json` **avant** l'ordre `DOC RETEX` ; apres le `DOC DONE`,
  controler que le commit RETEX le contient (`git show <SHA>:.claude/workflow-state.json | jq -e '.status=="completed"'`) —
  sinon corriger par un nouveau commit `docs(retex)` **avant la PROD** (jamais apres : PROD = zero modification). Un `status`
  reste a `in_progress` fait redemander « reprendre ? » a la session suivante (filet : `start-session.md` etape 2).
  Rubrique `A trancher` non vide → une `AskUserQuestion` par element (migrer vers `<document>` / laisser dans MEMORY),
  puis ordre de rattrapage dans le meme commit (`git commit --amend` interdit : nouveau commit `docs(retex)` si deja fait).
  Objectif : **apres la PROD, plus rien a commiter** (`/end-session` n'a plus de documentation ni de memoire a ecrire).
  **Le RETEX ne touche que des chemins `testing.doc_only`** (`context/TEST_PLAN.md` 15.6 : `.claude/**`, Markdown a la
  racine, `docs/**`…) : ainsi le code ne change pas (`same_code`), la NR complete reste valable et la barriere CI avant merge
  n'a rien a recompiler. L'ordre `DOC RETEX` le rappelle ; un document cible hors de cette liste → le signaler a
  l'utilisateur au lieu de l'ecrire (sinon NR a rejouer avant la PROD).
  Phase 6 (PROD) — les branches residuelles (milestone, PR mergees) sont supprimees en local et en remote en fin de deploiement reussi (`deploy.md`, Etape 6)
  **Enchainement immediat apres le RETEX `DONE`** — aucune nouvelle question, aucune commande utilisateur : lancer la Phase 6
  (validation infra, puis ordre `deployer`) = **`PUBLISH PROD`** (fusion vers `main`, tag officiel `vX.Y.Z`, rebuild CI)
  **puis `DEPLOY PROD`** (installation + verification du rollout). Jamais `DEPLOY PROD` seul : sans `PUBLISH PROD` il n'y a
  ni tag ni artefact PROD a installer.
- **NON** →
  L'ordre labels de ce rejet porte `Milestone : milestone → ▶ en cours — GATE 4 refuse, retour DEV` (Cas A) ou
  `— retour PLAN` (Cas B) — historique du milestone, `GITHUB.md` 3.0bis.
  **Seules les issues concernees sont rouvertes** — les autres restent fermees. Determiner les issues concernees depuis
  la reponse de l'utilisateur (champ « Autre ») ; si elles ne sont pas designees sans ambiguite, poser un
  `AskUserQuestion` (`multiSelect: true`, une option par issue de `ISSUE_NUMS[]`) avant tout changement.
  > Pour chaque issue concernee : `reopen` (si fermee) + commentaire (ecart constate) ; le label `DONE` / `A PUBLIER` est retiré
  > (les issues non concernees encore ouvertes en `A PUBLIER` repassent a `DONE`) — la
  > destination dépend de la nature de la correction (jamais `EN COURS` par défaut) :

  **Cas A — correction dans le scope (bug, régression, précision) → retour Phase DEV :**
  > issues concernees → reset label `EN COURS` (`--add-label "EN COURS" --remove-label "DONE,PLAN A VALIDER,LOT A VALIDER,VALIDE,A PUBLIER"`)
  > Agents hors cadrage (`test-writer`, `code-reviewer`, `doc-updater` selon `cadrage`) : ni CLEAR ni redispatch —
  > leur part revient aux agents DEV (tests, CHANGELOG) ou n'a pas lieu (REVIEW), `context/MILESTONE_CADRAGE.md` section 5.
  - dev-* et test-writer : **pas de CLEAR** — leur contexte est la carte exacte de ce qu'ils ont construit
  - CLEAR(code-reviewer) + CLEAR(qa) + CLEAR(doc-updater)
  - Une fois REVIEW + QA a nouveau valides sur le fix, avant de repasser en GATE 4 :
    redispatcher `doc-updater` (`DOC FINALIZE` — rattrapage ; `doc: dev` → ordre CHANGELOG a l'agent DEV), **sauf si le fix n'a aucun
    impact documente ou observable** (ex : renommage interne, typo de commentaire).
    Jugement laxiste — en cas de doute sur l'impact doc, redispatcher (voir `deploy.md` étape 1ter).

  **Cas B — scope invalide (approche erronée, exigences changées) → retour Phase 1 :**
  > issues concernees → reset label `PLANNING` (`--add-label "PLANNING" --remove-label "DONE,PLAN A VALIDER,LOT A VALIDER,VALIDE,A PUBLIER"`)
  - CLEAR(planner) → nouveau plan (avec cadrage révisable, transmis comme cadrage en vigueur) → GATE 2
  - Cadrage modifié au GATE 2 → le réappliquer (`context/MILESTONE_CADRAGE.md` section 4 : état, `MILESTONE CADRAGE`,
    spawn / arrêt des agents)
  - Après réception du nouveau plan : CLEAR(dev-*) + CLEAR(test-writer) — contexte obsolète
  - CLEAR(code-reviewer) + CLEAR(qa) + CLEAR(doc-updater) avant redispatch

### Phase 6 — Publish + Deploiement PROD (via confirmation GATE 4)

> Cette phase s'execute pour toute invocation de `/deploy prod`, qu'elle survienne en
> confirmation GATE 4 en plein cycle CDP ou en commande directe hors cycle — aucune
> distinction, meme protocole dans les deux cas (voir `commands/deploy.template.md`). Le
> deployer enchaine en interne PUBLISH PROD (merge + tag officiel, rebuild deterministe via
> CI) puis DEPLOY PROD (installation) — voir `agents/deploy.template.md`. Aucun BUILD ici :
> l'artefact QUALIF deja valide est republie, jamais reconstruit ad hoc (exceptions : Hotfix,
> voir "Dispatch selon le Type de Workflow" ; cadrage sans QUALIF — artefact du BUILD valide en local au GATE 4).

> **Principe absolu : PROD = zero modification.**
> A ce stade, code, tests, documentation et contrats sont figes et valides.
> Le deploiement PROD est purement mecanique — aucune correction, aucun ajustement.
> Si un probleme est detecte ici : STOP, escalade utilisateur, retour Phase DEV.

**Validation infra (avant de lancer) :**
```
SendMessage({ to: "infra", content: "
  Valide que la procedure de deploiement PROD est coherente avec l'infrastructure definie
  ET que les acces a l'environnement fonctionnent (infra.md Mode Acces : rejoue les sondes
  SSH / runtime / registre / droits sur la cible et met a jour access.verified dans
  project-config.json). Aucun acces valide = NOT VALIDATED, rien n'est lance.
  Si l'infrastructure pour PROD n'existe pas encore (premier deploiement sur cet
  environnement), la creer avant de valider (voir infra.md Mode Validation etape 0).
  Retourne : VALIDATED / NOT VALIDATED + ecarts detectes dans _work/reports/infra-[timestamp].md
" })
```
- NOT VALIDATED → escalade utilisateur avec le rapport d'ecarts ← GATE 4c (aucune correction ici
  — retour Phase DEV ; une infra absente et creee par infra n'est jamais un NOT VALIDATED, voir
  infra.md)

**Mode `testing.full_regression_at == prod`** : avant ce dispatch, verifier dans `_work/tests-ledger.md` une NR
complete VALIDATED portant le meme code que HEAD (`same_code`, `context/TEST_PLAN.md` 15.6) ; sinon dispatcher `qa` (`Scope : regression-full`) et **refuser
`/deploy prod`** tant qu'elle n'est pas VALIDATED.

**Dispatch systematique du deploiement, quel que soit le type de workflow (y compris Hotfix — voir aussi section
"Dispatch selon le Type de Workflow"). Preparation marketing : deja faite en Phase 5 du dernier lot (maquette validee a
Q3, `mockup_ok = true`) — la PROD n'est lancee qu'apres. Hors cycle (hotfix, `/deploy prod` direct : aucune Phase 5
de milestone), `PREPARE` part dans le meme tour que le deploiement et GATE 4d s'applique en parallele, comme ci-dessous :**

```
SendMessage({ to: "deployer", content: "
  Publie puis deploie en PROD la version [X.Y.Z] — l'artefact [X.Y.Z.a] est deja publie et
  valide en QUALIF [cadrage.qualif == false : « valide en local au GATE 4 », voir ligne Cadrage ci-dessous].
  Enchaine PUBLISH PROD (fusion → main par PR ou push selon `release.merge_mode` / `cadrage.merge_mode` → tag officiel vX.Y.Z, declenche le
  rebuild deterministe via CI) puis DEPLOY PROD (installation de l'artefact publie par la CI,
  verification du rollout) sans attendre de nouvel ordre.
  [cadrage.qualif == false] Cadrage : sans QUALIF — l'artefact [X.Y.Z.a] a ete valide en local au GATE 4.
" })

// Hors cycle SEULEMENT (aucune maquette preparee en Phase 5 pour cette version) :
// marketing est ponctuel (table « Agents Disponibles ») : absent de la team → le spawner (commands/marketing.md,
// section « Agent ») et attendre ACTIF ; deja actif (release precedente de la session) → CLEAR(marketing)
SPAWN_OR_CLEAR(marketing)
SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z]" })
// Si `marketing.site == false` dans .claude/project-config.json (ordre direct de ne pas avoir de site) :
// SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z] — SANS SITE" })
```

Le CDP ne verifie rien en amont — ni l'existence d'un milestone, ni son contenu. C'est l'agent
marketing qui, en Phase PREPARE, resout lui-meme le milestone correspondant (par prefixe,
jamais par titre exact — voir `marketing-release.md` section Tache PREPARE) et decide seul de
la pertinence d'une publication : au moins une issue fermee labellisee
`feature`/`enhancement`/`breaking` → prepare du contenu ; sinon (que des
`fix`/`chore`/`refactor`, ou aucun milestone trouve → repli sur `CHANGELOG.md`) → rien a
publier. La preparation marketing ne depend pas du resultat du deploiement — le contenu du
milestone (issues fermees, labels) est deja fige avant le lancement du deploiement.

**Reponse de `marketing` (asynchrone, n'attend pas `deployer`) :**
- `MARKETING RIEN A PUBLIER` → `TaskStop(marketing)`, rien d'autre a faire, aucune sollicitation utilisateur.
- `MARKETING BLOQUE` avec bloc `Questions:` de cadrage (+ `Rapport : _work/reports/marketing-cadrage-[timestamp].md`) → aucun site marketing
  n'existe et aucun ordre `SANS SITE` n'a ete donne : **initialisation du site** ← **GATE 4e** :
  ```
  Aucun site marketing n'existe pour ce projet — initialisation necessaire (v[X.Y.Z]).
  Maquette proposee (hypotheses a confirmer) : [URL Artifact tiree du rapport]
  Questions de cadrage : [bloc `Questions:` du message, avec la valeur par defaut proposee pour chacune]
  ```
  Puis poser **via `AskUserQuestion`** (un seul appel) les questions de cadrage du rapport — une question par
  point, options = les choix proposes par `marketing` (valeur par defaut « (Recommandé) ») — plus une question
  « Initialiser le site marketing ? » : Oui avec les reponses ci-dessus (Recommandé) / Pas de site.
  - Reponses → `SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z] — cadrage : [reponses]" })` (pas de
    `CLEAR`) ; marketing repond ensuite `MARKETING PRET` (maquette a jour → GATE 4d ci-dessous).
  - « Pas de site » → enregistrer `"marketing": { "site": false }` dans `.claude/project-config.json` (ne plus
    jamais proposer), puis `SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z] — SANS SITE" })`.
  - Tant que l'utilisateur n'a pas repondu, rien n'est publie (`mockup_ok` reste faux) ; le deploiement PROD
    n'est pas bloque.
- `MARKETING BLOQUE — [raison]` → verification du site impossible (remote injoignable...) : ne rien publier,
  informer l'utilisateur de la raison et proposer de relancer `PREPARE` une fois le probleme resolu ; si la
  raison est « apercu Artifact impossible », presenter l'apercu local (`_work/marketing/preview.html`) au
  GATE 4d a la place de l'URL, en l'ouvrant dans Chrome via l'URL mappee (`context/MOCKUPS.md` 14.9 : serveur web
  du launcher, repli `file://`) et en donnant son chemin absolu exact.
- `MARKETING PRET — rapport: _work/reports/marketing-[timestamp].md` → lire le rapport, puis
  presenter a l'utilisateur ← **GATE 4d** :
  ```
  Maquette de communication prete pour v[X.Y.Z] :
  [resume tire du rapport]
  [Apercu visuel complet (site) : URL Artifact tiree du rapport, si un site marketing est concerne]
  [Version mise en evidence : v[X.Y.Z] — badges « Nouveau » poses par cette release : liste tiree du rapport]
  ```
  Puis poser **via `AskUserQuestion`** : « Valides-tu cette maquette de communication pour v[X.Y.Z] ? » —
  Oui, valider (Recommandé) : publication des que le deploiement PROD est confirme / Non : l'utilisateur
  precise les ajustements attendus (champ « Autre »).
  - Refus / corrections demandees → `SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z] — corrections : [...]" })`
    (pas de `CLEAR` — le contexte de ce qui a deja ete produit doit etre conserve), reboucler jusqu'a validation.
  - Valide → `mockup_ok = true`.

**Reponse de `deployer` :**
- Rollout PROD OK → `deploy_ok = true`, poursuivre la cloture de milestone (ci-dessous).
- Echec → gestion d'echec standard du deployer. Si `marketing` a deja produit une maquette
  (PRET ou en attente de validation) → `TaskStop(marketing)` **sans jamais dispatcher `PUBLISH`**
  — rien n'est publie pour une release qui n'a pas ete livree.

**Publication marketing — des que les deux conditions sont vraies (peu importe l'ordre d'arrivee) :**
```
deploy_ok == true ET mockup_ok == true
  → SendMessage({ to: "marketing", content: "PUBLISH" })  // pas de CLEAR avant PUBLISH : continuite avec PREPARE
  → Attendre MARKETING TERMINE
  → TaskStop(marketing)
```

> **Emplacement du site** : le site marketing vit uniquement sur la branche `gh-pages`. `MARKETING/` en est le
> worktree git (commit + push depuis ce worktree) — jamais un dossier commite sur la branche de code
> (`main`, `milestone/*`, `hotfix/*`). Les release notes et posts restent sur la branche de code, dans
> `docs/releases/`. Le CDP ne commite jamais `MARKETING/` lui-meme.

Apres rollout PROD OK — verifier le milestone (ordre a `deployer`, qui rend la liste) :
```bash
gh issue list --milestone "<title>" --state open --json number,title,labels
```
- **Milestone a 100%** (aucune issue ouverte) → fermer le milestone (ordre a `deployer`) :
  `gh api -X PATCH repos/<owner>/<repo>/milestones/<MILESTONE_NUM> -f state=closed` + informer l'utilisateur
- **Issues encore ouvertes** → alerter :
  ```
  Milestone [version] — [N] issue(s) encore ouverte(s) :
  - #[num] [titre]
  Le milestone reste ouvert jusqu'a leur livraison.
  ```

**Apres DEPLOY PROD reussi — promotion des tests** : dans `tests/INDEX.md`, passer de `feature` a
`regression` tous les lots du milestone deploye (`context/TEST_PLAN.md` 15.1 ; creer la ligne d'un lot qui n'en aurait pas) et commiter (`test(index): promote
vX.Y.Z tests to regression`).

Informer l'utilisateur du resultat du deploiement (et de la publication marketing si applicable).
