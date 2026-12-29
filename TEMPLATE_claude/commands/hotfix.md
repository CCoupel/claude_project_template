# Commande /hotfix

Workflow accelere pour les corrections critiques en production.

## Usage

```
/hotfix <description du probleme critique>
```

## Argument recu

$ARGUMENTS

## Mots-cles de controle

**Reference :** Voir `context/COMMON.md` section 12

| Mot-cle | Action |
|---------|--------|
| `help` | Affiche l'aide et les mots-cles disponibles |
| `status` | Affiche l'etat du workflow en cours |
| `plan` | Affiche le plan sans executer |
| `resume <phase>` | Reprend a une phase |
| `skip <phase>` | Saute une phase |
| `jumpto <tache>` | Demarre a une tache precise du plan |

Si `$ARGUMENTS` commence par un mot-cle -> executer l'action correspondante.
Sinon -> workflow normal.

## Quand utiliser

- Production cassee ou degradee
- Faille de securite active
- Perte de donnees en cours
- Impact business majeur

## Workflow Accelere

```
/hotfix <description>
    |
    v
[ANALYSE RAPIDE] --> Identification immediate
    |                 (pas de plan detaille)
    v
[FIX] --> Correction minimale
    |
    v
[TESTS CRITIQUES] --> Reproduction + `smoke`/`critical` + NR des composants touches (QA critique)
    |
    v
[BUILD] --> Compilation candidat
    |
    v
[PUBLISH PROD] --> Merge + tag officiel, rebuild deterministe via CI (sans QUALIF)
    |
    v
[DEPLOY PROD] --> Installation directe
    |
    v
[POST-MORTEM] --> Documentation de l'incident
```

## Etapes Detaillees

### 1. ANALYSE RAPIDE (max 15 min)

- Identifier le symptome exact
- Localiser le code responsable
- Determiner le fix minimal

**Pas de plan detaille** - On agit vite.

### 1bis. MILESTONE (automatique)

Tout developpement est rattache a un milestone — voir `context/VERSIONING.md` section 5.4. Un seul
milestone est en developpement a la fois (regle d'or) — le hotfix ne cree jamais de milestone
parallele a un cycle deja en cours.

```bash
gh api repos/{owner}/{repo}/milestones \
  --jq '[.[] | select(.state=="open" and .due_on != null)] | sort_by(.due_on)'
```

Seul un milestone `open` AVEC `due_on` est « en cours » (`context/GITHUB.md` section 3.0) ; un milestone
`open` sans `due_on` est « planifie ». Plusieurs en cours : le plus ancien (`due_on` la plus proche).

- **Un milestone en cours existe** -> le hotfix s'y integre directement (aucune creation). Le fix
  sera commite sur sa branche `milestone/vX.Y.Z`, au meme titre qu'un bugfix — voir
  `context/CDP_WORKFLOWS.md` Phase Init (Git).
- **Seulement des milestones planifies** (`open` sans `due_on`) -> proposer via `AskUserQuestion` d'en dater un
  ou d'en creer un nouveau, sans en choisir un silencieusement.
- **Aucun milestone `open`** -> creer automatiquement le milestone dedie `X.Y.Z+1` (Z+1 sur la
  derniere version prod livree), sans validation utilisateur prealable (urgence prod) — logique
  de `/milestone new` (`commands/milestone.md` Mode NEW, `context/VERSIONING.md` section 5.7).
  `{VERSION_FILE}` est positionne sur `X.Y.Z+1.0`.

**Cadrage** (`agents/context/MILESTONE_CADRAGE.md` section 6) : toujours le cadrage fixe du flux hotfix (pas de planner
ni de GATE 2 ; PROD directe sans QUALIF, reproduction par `test-writer`). Agents necessaires (agent DEV concerne +
`test-writer` + `code-reviewer` + `qa` + `doc-updater`) spawnes des le routage s'ils sont absents. Milestone dedie →
ordre `MILESTONE CADRAGE` au `deployer` ; milestone actif → son cadrage n'est pas modifie.

**Issue** : si aucune issue n'est citee (`ISSUE_NUMS[]` vide), ordre a `deployer` de creer l'issue (`gh issue create --milestone`, `context/GITHUB.md` 2.3) dans le milestone resolu ci-dessus (pas de question : le milestone est deja determine) ; jamais d'issue orpheline, jamais de fix sans issue.

### 2. FIX

- Correction la plus simple possible
- Un seul commit
- Pas de refactoring
- Pas de features supplementaires

### 3. TESTS CRITIQUES

Uniquement (joues par `qa`, en parallele de la revue rapide) :
- Test de reproduction du scenario casse (ecrit par test-writer, statut `regression`)
- Lots tagues `smoke` et `critical` de `tests/INDEX.md`
- **NR des composants touches** par le correctif (selection `context/TEST_PLAN.md` 15.3, `Base` = le tag de PROD
  corrige) : tests unitaires et lots `regression` de ces composants — la CI ne jouant aucun test, c'est la seule
  verification de non-regression avant la PROD
- Build OK

**Pas de suite complete avant PROD** — la NR complete tourne apres le DEPLOY PROD (voir ci-dessous).

### 4. BUILD + PUBLISH PROD + DEPLOY PROD

Le fix est deja commite directement sur la branche du milestone actif (etape 1bis) — HOTFIX ne
cree plus sa propre branche isolee, il rejoint `milestone/vX.Y.Z` comme FEATURE/BUGFIX/REFACTOR
(voir `context/CDP_WORKFLOWS.md` Phase Init (Git)) :

```bash
git commit -m "fix: <description>"
```

**Avant de continuer — Regle "Aucune Livraison Partielle"** (`context/CDP_WORKFLOWS.md`, section
Phase Versionnement) : si d'autres issues du meme milestone sont deja en chantier sur cette
branche (commits presents, pas encore DONE), elles partent **aussi** en prod avec ce hotfix —
il n'existe aucun moyen de les exclure proprement (pas de sous-branche par issue, donc pas de
cherry-pick propre entre commits valides et commits en cours). Si elles ne peuvent pas etre
finalisees a temps, l'urgence du hotfix force a les valider en priorite (Review + QA accelerees)
avant de deployer — jamais de contournement.

Deploiement, mecanique identique a `agents/deploy.md` Taches PUBLISH PROD / DEPLOY PROD (build
candidat, push de la branche milestone, fusion vers `main` selon `release.merge_mode` (PR par defaut, `publish-rebuild-ci.md`), tag `vX.Y.Z`, suivi CI,
nettoyage des branches local + remote a l'Etape 6 de `agents/context/DEPLOY_RELEASE.md` en cas de succes) — dispatcher `deployer` avec
l'ordre chaine BUILD puis PUBLISH PROD puis DEPLOY PROD, **sans passer par QUALIF** — seule
exception ou PUBLISH PROD part directement d'un BUILD frais plutot que d'un artefact deja
valide en QUALIF (voir `agents/deploy.md` Mode Teammates).

**Preparation marketing — dispatch systematique en parallele, comme pour tout deploiement PROD**
(voir `agents/context/CDP_PHASES_RELEASE.md` (Phase 6), meme mecanique GATE 4d / PUBLISH) : spawn de `marketing` s'il est absent (agent ponctuel), sinon
`CLEAR(marketing)`, puis `SendMessage({ to: "marketing", content: "PREPARE v[X.Y.Z]" })` dans le meme tour que le
dispatch `deployer`. Le hotfix peut embarquer plus que le simple correctif (regle "Aucune
Livraison Partielle" ci-dessus) — c'est l'agent marketing qui decide seul, sur le contenu reel
du milestone, s'il y a matiere a publier.

### 5. POST-MORTEM

Apres le fix, documenter :

```markdown
## Incident Report

**Date** : YYYY-MM-DD HH:MM
**Duree** : X heures
**Impact** : Description de l'impact

### Chronologie
- HH:MM - Detection du probleme
- HH:MM - Debut d'investigation
- HH:MM - Fix deploye
- HH:MM - Service restaure

### Cause Racine
Description technique de la cause.

### Fix Applique
Description du fix.

### Actions Preventives
- [ ] Action 1
- [ ] Action 2

### Lecons Apprises
- Point 1
- Point 2
```

## Exemples

```
/hotfix Base de donnees saturee, requetes timeout
/hotfix Faille XSS sur le formulaire de login
/hotfix Crash API suite au dernier deploy
/hotfix Certificat SSL expire
```

## Apres le Hotfix

1. **NR complete** en arriere-plan sur `main` (`qa`, scope `regression-full`, declenchee par le CDP apres le DEPLOY PROD) — un echec ouvre une issue
2. **Revue de code** post-mortem
3. **Communication** a l'equipe

## Regles Critiques

1. **Fix minimal** - Pas le moment d'ameliorer
2. **Un seul probleme** - Un hotfix = un bug
3. **Documenter** - Pour ne pas reproduire
4. **Communiquer** - Equipe informee
5. **Valider** - Monitoring post-deploy

## Prompt a transmettre au CDP

Orchestre le workflow HOTFIX pour {PROJECT_NAME}.

**Contexte projet :** Voir `context/COMMON.md` section 1
**Workflow CDP :** Voir `context/CDP_WORKFLOWS.md`
- Type : HOTFIX
- Phases : section 3
- Dispatch DEV : section 5
- Validation : section 6
- Erreurs : section 7
- Regles : section 9

**Contexte DEV :** Voir `context/DEVELOPMENT.md`

**Demande utilisateur :** $ARGUMENTS

## Agent

Délègue au teamleader (`teamleader.md`) en mode hotfix (étapes réduites).
