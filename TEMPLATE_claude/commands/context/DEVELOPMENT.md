# DEVELOPMENT.md - Patterns de Developpement

Ce fichier centralise les patterns partages par les commandes de developpement (`/dev`, `/dev-backend`, `/dev-frontend`, etc.).

---

## 1. Agents de Developpement

| Commande | Agent | Scope |
|----------|-------|-------|
| `/dev` | Dispatch | Multi-agent |
| `/dev-backend` | dev-backend | Backend uniquement |
| `/dev-frontend` | dev-frontend | Frontend uniquement |

> **Note** : D'autres agents DEV peuvent etre ajoutes selon le projet (firmware, mobile, etc.)

---

## 2. Dispatch Automatique (/dev)

```
Analyser les fichiers du plan :
|-- Fichiers backend -> dev-backend
|-- Fichiers frontend -> dev-frontend
|-- Fichiers firmware -> dev-firmware (si applicable)
|-- Plusieurs instances d'une categorie (ex. dev-firmware-capteur / dev-firmware-passerelle)
|     -> l'instance dont le perimetre (agents.registry[].paths, compagnon <nom>.md) couvre les fichiers
|-- Mixte -> Voir section 3
```

---

## 3. Strategie Multi-Agent

### Sequentiel Obligatoire (Backend -> Frontend)

Si le backend cree des elements utilises par le frontend :
- Nouvelles APIs ou endpoints
- Nouveaux modeles de donnees
- Nouveaux evenements temps-reel

```
1. Lancer dev-backend
2. Recuperer le resume (APIs, modeles)
3. Lancer dev-frontend avec le resume
```

### Parallele Autorise

Si modifications isolees :
- Refactoring CSS isole
- Tests unitaires isoles
- Composants sans nouvelles donnees

```
Lancer dev-backend ET dev-frontend en parallele (2 Task tools)
```

---

## 4. Workflow Commun

### Etape 1 : Collecte Contexte

```bash
# Version actuelle : lire {VERSION_FILE} (commande de lecture documentee dans le CLAUDE.md du projet / project-config.json)

# Branche courante
git branch --show-current
```

### Etape 2 : Version (jamais a la charge de DEV)

`X.Y.Z` est fixe integralement par le titre du milestone actif — voir `context/VERSIONING.md` section 5.7. `a` est un compteur de build gere exclusivement par `deploy` (tache BUILD, agnostique a l'environnement). DEV ne touche jamais `{VERSION_FILE}`, quel que soit le type de commit (feature ou bugfix).

### Etape 3 : Implementer

Suivre l'ordre et les conventions de ton template de stack (`dev-*.template.md` : « Conventions », « Checklist Implementation ») et de ton compagnon `dev-*.md` (adaptations projet).

### Etape 4 : Build Final

```bash
{BUILD_CMD}
```

### Etape 5 : Verifications

```bash
# Tests — boucle rapide uniquement : tests lies a tes fichiers modifies, hors tag `slow`
# (`commands.test_related` avec {FILES}, sinon `commands.test_targeted` sur les paquets/dossiers touches),
# avec la chaine native de l'OS (`commands.env`).
# La suite complete ({TEST_CMD}) est jouee par QA, jamais ici (context/TEST_PLAN.md 15.2, 15.10).
```

Commit local uniquement — **pas de push**. Tous les agents (dev, review, qa) travaillent sur
le meme clone local ; le premier push des commits dev vers origin a lieu au prochain
deploiement QUALIF, jamais avant (voir `context/COMMON.md` section 7.1).

### Regle — Tests de timing (ports, attentes, concurrence)

- Pas de sondage de port (boucle « essayer de se connecter ») ni d'attente fixe (`sleep N`).
- Attentes **par evenement** (canal, signal, callback, « ready ») avec de **larges delais** (timeouts
  genereux : ils ne coutent rien quand tout va bien).
- Interdit de **rebinder un port ephemere libere** (le port pris puis relache peut etre reattribue) : garder le
  listener ouvert ou passer le listener deja bind au code teste.

### Etape 6 : Generer Resume

```markdown
## Resume DEV

**Fichiers modifies :**
- [liste]

**Tests crees :**
- [liste]

**Commits :**
- [liste]

**Pour Frontend (si backend) :**
- APIs : [liste]
- Modeles : [liste]
```

---

## 5. Regles Critiques

| Regle | Detail |
|-------|--------|
| Version first | Incrementer a AVANT tout code |
| Scope strict | Chaque agent reste dans son domaine |
| Tests | Tests unitaires internes pour la logique ajoutee ; specification = TEST-WRITER ; boucle rapide seulement |
| Commits | Atomiques, 1 commit par tache logique |

---

## 6. Modes d'Appel

```bash
# Plan complet
/dev [plan detaille]

# Backend seul
/dev backend [plan backend]
/dev-backend [plan]

# Frontend seul
/dev frontend [plan frontend]
/dev-frontend [plan]

# Bugfix
/dev fix "description du bug"

# Post-review
/dev review "corrections demandees"
```

---

## Usage

Dans les commandes DEV, referencer ce fichier :

```markdown
**Contexte DEV :** Voir `context/DEVELOPMENT.md`
- Workflow : section 4
- Regles : section 5
- Modes d'appel : section 6
```
