# GITHUB.md — Patterns GitHub Partages

Centralise tous les patterns `gh` CLI utilises dans les commandes et agents.
**Toujours reference ce fichier plutot que de dupliquer ces patterns.**

---

## 1. Prerequis et Verification

### 1.1 Verifier l'authentification

A executer en debut de toute commande interagissant avec GitHub :

```bash
gh auth status
```

Si la commande echoue :
```
GitHub CLI non authentifie.
Lancez : gh auth login
Puis relancez la commande.
```

### 1.2 Recuperer owner/repo (pattern standard)

```bash
# Retourne "owner/repo" ex: "monorg/monprojet"
gh repo view --json owner,name --jq '.owner.login + "/" + .name'

# Retourne le chemin API complet ex: "repos/monorg/monprojet"
gh repo view --json owner,name --jq '"repos/" + .owner.login + "/" + .name'
```

Stocker dans une variable pour reutilisation :
```bash
REPO=$(gh repo view --json owner,name --jq '.owner.login + "/" + .name')
# Utilisation : gh api repos/$REPO/milestones
```

---

## 2. Issues

### 2.1 Lister les issues

```bash
# Toutes les issues ouvertes
gh issue list --state open --limit 50

# Avec details JSON (pour affichage tableau)
gh issue list --state open --limit 100 \
  --json number,title,labels,assignees,milestone,updatedAt

# Filtres disponibles
gh issue list --state open --label "bug"
gh issue list --state open --assignee "@me"
gh issue list --state open --milestone "v1.2.0"
gh issue list --state closed --limit 20

# Issues sans milestone
gh issue list --state open --json number,title,labels,milestone \
  --jq '.[] | select(.milestone == null)'
```

### 2.2 Voir une issue

```bash
gh issue view <numero> --json number,title,body,labels,assignees,milestone,state
```

### 2.3 Creer une issue

> **Regle : aucune issue orpheline.** Toute issue creee (par une commande, un agent, le CDP ou
> une NR en echec) est rattachee a un milestone `OPEN` des sa creation — `--milestone` n'est
> jamais omis :
> - milestone precise par l'utilisateur (dans la demande ou la definition de l'issue) → l'utiliser ;
> - sinon → analyser le contenu de l'issue (type, perimetre, urgence, lots du milestone) et
>   **recommander** le milestone le plus adequat — courant, suivant ou autre — via `AskUserQuestion`
>   (option recommandee en premier, suffixe `(Recommande)`, description = justification courte) ;
>   cote agent, remonter ce choix par `[NOM] BLOQUE` + `Questions:` (format unique) ;
> - aucun milestone ouvert ne convient → proposer d'en creer un (`/milestone new <version>`) avant
>   de creer l'issue. Jamais d'option « Aucun milestone ».
>
> Voir aussi `commands/context/VERSIONING.md` section 5.4 (Regle d'Or) et `commands/backlog.md` Etape 2.

```bash
gh issue create \
  --title "<titre>" \
  --body "<description>" \
  --label "<label1>,<label2>" \
  --assignee "<login>" \
  --milestone "<TITLE>"
```

> `--milestone` exige le titre exact du milestone (pas seulement sa version — le titre peut
> porter un nom apres " — ", voir section 3.1). Resoudre `<TITLE>` au prealable si on ne
> dispose que de la version (voir section 3.1 "Milestone correspondant a une version").

### 2.3bis Issue decouverte en cours de travail (rattachement obligatoire)

Tout ce qu'un teammate produit est rattache a une issue du milestone (`context/COMMON.md` « Tout Travail Rattache a
une Issue »). Constat decouvert en cours de route (`[NOM] ISSUE REQUISE`) — le **teamleader** :

1. **Verifie la realite** du constat (relit `fichier:ligne`, reproduit si besoin) — un constat non confirme est ecarte
   et le teammate en est informe.
2. **Cherche les doublons et incoherences** : issues ouvertes et fermees du milestone, plan et lots (GATE 2), decisions
   deja validees (`MEMORY.md`, historique du milestone). Contradiction avec une decision validee → question utilisateur.
3. **Decide** selon l'arbre de decision de `agents/context/COMMON.md` « Tout Travail Rattache a une Issue » §2 (cas a : meme
   issue, retour DEV ; b : autre issue du milestone, rouverte si fermee ; c : issue planifiee ; d : nouvelle issue —
   **bloquant** → milestone en cours, lot choisi par le teamleader (`LOT-n.m` si le plan est decoupe), label `PRET`, le lot
   reste bloque ; **non bloquant** → milestone recommande selon 2.3, label `PLANNING` ; e : ecarte ou question utilisateur).
4. **Cas d : ordonne a `deployer`** (`Issue : creer ...`) la creation (`gh issue create --milestone "<TITLE>"`, jamais orpheline,
   labels de 2.3) ; `deployer` repond `ISSUE DONE : #N <url>` (message de service, sans `Verdict`/`Conformite`), puis le
   teamleader transmet le numero au teammate. Le nombre d'issues creees ainsi figure au rapport du lot / GATE.

### 2.4 Modifier une issue

```bash
# Assigner un milestone
gh issue edit <numero> --milestone "<TITLE>"

# Changer les labels
gh issue edit <numero> --add-label "bug" --remove-label "feature"

# Changer l'assignee
gh issue edit <numero> --add-assignee "<login>"
```

### 2.5 Fermer / Rouvrir

```bash
# Fermer avec commentaire
gh issue close <numero> --comment "<message>"

# Fermer sans commentaire
gh issue close <numero>

# Rouvrir
gh issue reopen <numero>
```

### 2.6 Commenter une issue

```bash
gh issue comment <numero> --body "<message>"
```

---

## 3. Milestones

### 3.0 Etat d'un milestone — `due_on` = date de demarrage du dev

Le champ GitHub `due_on` (« Due date ») ne sert **pas** d'echeance : il porte la **date de demarrage du
developpement**, posee une seule fois par `deployer` (ordre `MILESTONE START`, `agents/deploy.md` Tache LABELS) a
l'ouverture de la branche `milestone/vX.Y.Z` (`context/CDP_WORKFLOWS.md` Phase Init). Lecture directe sur GitHub :

| Etat GitHub | Signification |
|---|---|
| `open`, sans due date | Planifie — dev pas encore demarre |
| `open`, avec due date | **En cours** depuis cette date |
| `closed` | Termine (livre en PROD — `agents/deploy.md` Etape 5) ; la due date reste la date de demarrage |

Ne jamais poser `due_on` a la creation (`/milestone new`), ni l'ecraser une fois posee.

### 3.0bis Historique du milestone (description GitHub)

La description du milestone porte, sous le texte libre (`Release vX.Y.Z`, conserve), un **bloc « Cadrage »**
(intensite, options, team — `agents/context/MILESTONE_CADRAGE.md`) puis un **bloc d'historique** : etat courant, tableau
des lots, journal date. Seul `deployer` l'ecrit (`agents/deploy.md` « Tache MILESTONE », script
`milestone_history`, idempotent) ; il est lisible directement sur la page du milestone :

```
**Cadrage**
- Intensite : complet (minor)
- Tests : test-writer
- Review : oui
- QUALIF : oui
- Doc : doc-updater
- Team : dev-backend, dev-frontend, test-writer, code-reviewer, qa, doc-updater

**Etat** : 🧪 en QUALIF (depuis 2026-11-03)

| Lot | Etat | Depuis |
|---|---|---|
| LOT-1 | ✅ termine | 2026-11-04 |
| LOT-2 | 🧪 en QUALIF | 2026-11-06 |

**Historique**
- 2026-11-01 — milestone : ▶ en cours
- 2026-11-02 — cadrage : 📋 complet · tests:test-writer review:oui qualif:oui doc:agent — valide au GATE 2
- 2026-11-02 — LOT-1 : ⏳ planifie
- 2026-11-03 — LOT-1 : 🧪 en QUALIF — v1.4.0.3
- 2026-11-04 — LOT-1 : ✅ termine — CI verte
```

Evenements (vocabulaire fixe, icone comprise) — le teamleader ajoute la ligne `Milestone : <cible> → <etat> [— <detail>]`
a l'ordre `deployer` qu'il envoie a ce moment ; « deployer » = ecrit par `deployer` lui-meme dans sa tache :

| Moment | Cible → etat — detail | Porte par |
|---|---|---|
| Ouverture de la branche milestone (Phase Init) | `milestone → ▶ en cours` (+ due date) | ordre `MILESTONE START` |
| GATE 2 valide — cadrage | bloc « Cadrage » + `cadrage → 📋 <intensite> · tests:… review:… qualif:… doc:… — valide au GATE 2` (revision : la raison) | ordre `MILESTONE CADRAGE` |
| GATE 2 valide, plan avec lots | chaque `LOT-N → ⏳ planifie` | ordre `Labels GATE 2` (deployer, d'apres la table des lots) |
| Lancement du DEV d'un lot | `LOT-N → ▶ en cours` | ordre labels `→ EN COURS` du lot |
| DEPLOY QUALIF reussi | `LOT-N → 🧪 en QUALIF — <X.Y.Z.a>` (sans lots : `milestone → 🧪 en QUALIF`) | deployer (l'ordre QUALIF porte `Lot : LOT-N`) |
| BUILD seul, cadrage sans QUALIF | `LOT-N → 🧪 en validation locale — <X.Y.Z.a>` (sans lots : `milestone → …`) | deployer (ordre `Cadrage : sans QUALIF`) |
| GATE LOT refuse | `LOT-N → ↩ refuse — retour DEV` / `— retour PLAN` | ordre labels Cas A / Cas B |
| Lot : CI verte, issues fermees | `LOT-N → ✅ termine — CI verte` | ordre de fermeture des issues du lot |
| Publication anticipee (GATE LOT) | `LOT-N → ⇢ reporte — vers <milestone>` (lots restants) | ordre de deplacement des issues |
| GATE 4 refuse | `milestone → ▶ en cours — GATE 4 refuse, retour DEV` (ou `retour PLAN`) | ordre labels Cas A / Cas B |
| PUBLISH PROD lance (GATE 4 valide) | `milestone → 🚀 mise en prod — vX.Y.Z` | deployer |
| Echec PROD / rollback | `milestone → ❌ mise en prod en echec — <cause>` | deployer |
| Cloture (Etape 5 de `deploy.md`, `/milestone close`) | `milestone → ✅ termine — tag vX.Y.Z` puis `state=closed` | deployer |

La description n'est jamais reecrite en entier : seul le bloc entre marqueurs est regenere.

### 3.1 Lister les milestones

```bash
# Tous les milestones ouverts (avec progression)
gh api repos/{owner}/{repo}/milestones \
  --jq '.[] | select(.state=="open") | {number, title, open_issues, closed_issues, due_on}'

# Milestone actif : celui en cours (due date posee, voir 3.0), sinon le plus ancien planifie
gh api repos/{owner}/{repo}/milestones \
  --jq '[.[] | select(.state=="open")] | (map(select(.due_on != null)) | sort_by(.due_on) | .[0]) // (sort_by(.number) | .[0])'

# Milestone correspondant a une version — matching par PREFIXE, jamais par titre exact ni sur
# un separateur precis (le titre reel peut porter un nom descriptif apres le prefixe, avec un
# separateur non garanti — convention " — " via /milestone new, mais milestones plus
# anciens/manuels parfois en " - " ou autre ; voir context/VERSIONING.md section 5.7). Seul compte
# le caractere suivant le prefixe : ni chiffre ni point.
gh api repos/{owner}/{repo}/milestones \
  --jq '.[] | select(.title == "<version>" or ((.title | ltrimstr("<version>")) as $rest
        | $rest != .title and ($rest == "" or ($rest[0:1] | test("[0-9.]") | not))))'
```

### 3.2 Creer un milestone

Titre = `<version>` seul, ou `<version> — <nom>` si un nom descriptif est fourni.

```bash
# Sans nom
gh api repos/{owner}/{repo}/milestones \
  --method POST \
  -f title="<version>" \
  -f description="Release <version>"

# Avec nom descriptif — jamais de due_on ici : il est reserve a la date de demarrage (3.0)
gh api repos/{owner}/{repo}/milestones \
  --method POST \
  -f title="<version> — <nom>" \
  -f description="Release <version>"
```

### 3.3 Cloturer un milestone

```bash
# Recuperer d'abord le numero du milestone — matching par prefixe (voir 3.1)
MILESTONE_NUM=$(gh api repos/{owner}/{repo}/milestones \
  --jq '.[] | select(.title == "<version>" or ((.title | ltrimstr("<version>")) as $rest
        | $rest != .title and ($rest == "" or ($rest[0:1] | test("[0-9.]") | not)))) | .number')

# Cloturer
gh api repos/{owner}/{repo}/milestones/$MILESTONE_NUM \
  --method PATCH \
  -f state="closed"
```

### 3.4 Progression d'un milestone

```bash
# Calcul : closed / (open + closed) * 100 — matching par prefixe (voir 3.1)
gh api repos/{owner}/{repo}/milestones \
  --jq '.[] | select(.title == "<version>" or ((.title | ltrimstr("<version>")) as $rest
        | $rest != .title and ($rest == "" or ($rest[0:1] | test("[0-9.]") | not)))) |
    {
      title,
      total: (.open_issues + .closed_issues),
      done: .closed_issues,
      pct: (if (.open_issues + .closed_issues) > 0
            then (.closed_issues * 100 / (.open_issues + .closed_issues) | floor)
            else 0 end)
    }'
```

---

## 4. Pull Requests

### 4.1 Lister les PRs

```bash
gh pr list --state open
gh pr list --state merged --limit 10
gh pr list --base main --state open
```

### 4.2 Voir une PR

```bash
gh pr view <numero> --json number,title,body,author,headRefName,baseRefName,files,commits,state
```

### 4.3 Creer une PR

```bash
gh pr create \
  --title "<titre>" \
  --body "<description>" \
  --base main \
  --head <branche> \
  --label "<label>"
```

### 4.4 Merger une PR

```bash
# Squash merge (recommande pour main)
gh pr merge <numero> --squash --delete-branch

# Merge classique
gh pr merge <numero> --merge
```

### 4.5 Commenter / Reviewer une PR

```bash
# Commenter
gh pr comment <numero> --body "<message>"

# Approuver
gh pr review <numero> --approve --body "<commentaire>"

# Demander des modifications
gh pr review <numero> --request-changes --body "<corrections requises>"
```

---

## 5. Releases et Tags

### 5.1 Lister les releases

```bash
gh release list --limit 10
gh release list --json tagName,name,publishedAt,isPrerelease
```

### 5.2 Creer une release

```bash
# Depuis un tag existant
gh release create <tag> \
  --title "<titre>" \
  --notes-file RELEASE_NOTES.md

# Avec notes inline
gh release create <tag> \
  --title "v1.2.0 - <titre>" \
  --notes "<description>"

# Pre-release
gh release create <tag> --prerelease --title "<titre>" --notes "<description>"
```

### 5.3 Obtenir la derniere release

```bash
gh api repos/{owner}/{repo}/releases/latest --jq '{tag_name, name, published_at}'
```

### 5.4 Tags Git

```bash
# Dernier tag semantique
git tag --sort=-version:refname | head -1

# Lister les tags
git tag --list --sort=-version:refname

# Creer un tag annote
git tag -a <version> -m "Release <version>"
git push origin <version>

# Supprimer un tag (si besoin de rollback)
git tag -d <version>
git push origin --delete <version>
```

---

## 6. CI/CD (GitHub Actions)

### 6.1 Surveiller les workflows

```bash
# Lister les runs recents
gh run list --limit 10

# Suivre un run en temps reel
gh run watch

# Voir les details d'un run
gh run view <run-id>

# Verifier le statut du dernier run sur main
gh run list --branch main --limit 1 --json status,conclusion,headBranch \
  --jq '.[0] | {status, conclusion}'
```

### 6.2 Relancer un workflow

```bash
gh run rerun <run-id>
gh run rerun <run-id> --failed-only
```

### 6.3 Declencher un workflow manuellement

```bash
gh workflow run <nom-workflow>.yml \
  --ref main \
  --field version="v1.2.0"
```

---

## 7. Gestion d'Erreurs

### 7.1 Patterns d'erreurs courants

| Erreur | Cause | Solution |
|--------|-------|----------|
| `gh: command not found` | CLI non installe | `brew install gh` / voir cli.github.com |
| `Not Found (HTTP 404)` | Repo inaccessible ou inexistant | Verifier les droits et le nom du repo |
| `Bad credentials (HTTP 401)` | Token expire | `gh auth login` |
| `API rate limit exceeded` | Trop de requetes | Attendre ou utiliser un token avec plus de quota |
| `Resource not accessible` | Droits insuffisants | Verifier les scopes du token : `gh auth status` |

### 7.2 Verifier les scopes du token

```bash
gh auth status
# Doit inclure : repo, read:org (selon les besoins)
```

### 7.3 Template de verification pre-commande

```bash
# Verifier auth
if ! gh auth status &>/dev/null; then
  echo "Erreur : non authentifie sur GitHub. Lancez : gh auth login"
  exit 1
fi

# Verifier que c'est un repo GitHub
if ! gh repo view &>/dev/null; then
  echo "Erreur : ce repertoire n'est pas lie a un repo GitHub."
  exit 1
fi
```

---

## 8. Conventions du Projet

### 8.1 Nommage

| Element | Convention | Exemple |
|---------|------------|---------|
| Milestone | `vX.Y.Z` complet (sans `a`), optionnellement suivi de `" — <nom>"` — seule source de verite de la version du cycle, matching toujours par prefixe | `v1.4.0` ou `v1.4.0 — Authentification OAuth2` |
| Tag | Prefixe `v` + `X.Y.Z` | `v1.4.1` |
| Branche milestone | `milestone/vX.Y.Z` — accueille tout le travail FEATURE/BUGFIX/HOTFIX/REFACTOR du cycle (un seul milestone en developpement a la fois) | `milestone/v1.4.0` |

### 8.2 Labels standards

Labels de type, labels de phase (statuts) et mapping vers le segment de version : voir
`commands/context/GITHUB.md` sections 8.2 et 8.3 (**source unique**, non recopiee ici).

### 8.3 Format des commits avec issue

```bash
feat(scope): Description (#42)
fix(scope): Description (#38)
```

---

## 9. Gestion des Labels de Phase

Transitions de statut (`PLANNING` → `PLAN A VALIDER` (GATE 2) → `PRET` → `EN COURS` → `EN REVIEW` / `EN QA` → `DONE` → push + CI verte → fermeture (avec lots : `LOT A VALIDER` pendant le GATE LOT, `VALIDE` une fois validee, push du lot entier quand toutes ses issues sont `VALIDE`, puis `DONE` a la CI verte ; `A PUBLIER` au GATE 4 sur issue encore ouverte) ; `BLOQUE` et `ABANDONNE`), responsabilites
et commandes `gh` : voir `commands/context/GITHUB.md` sections 8.2 et 9 (**source unique**, non recopiee ici).
