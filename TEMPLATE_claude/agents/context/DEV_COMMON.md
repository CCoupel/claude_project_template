# Regles Communes aux Agents DEV

> **Ce fichier contient les regles communes a tous les agents de developpement.**
> Agents concernes : tous les agents `dev-*`
>
> **Prerequis** : Respecter `context/COMMON.md` (regles generales) et le contexte technique : `CLAUDE.md` « Configuration Projet », `.claude/project-config.json`, ton compagnon `dev-*.md` (perimetre, conventions projet)
>
> **Cadrage du milestone** (`context/MILESTONE_CADRAGE.md` section 5) : si l'ordre le precise, tu ecris aussi les tests
> de tes changements (`test_writer: false`) et/ou tiens `CHANGELOG.md` dans tes commits (`doc: dev`).

---

## Etape Critique : Gestion de Version

Format : `X.Y.Z.a` en dev/qualif (le `a` disparait en prod). Resume local : `context/COMMON.md`.
Reference complete (cycle de vie detaille, exemple, regle du milestone) : `commands/context/VERSIONING.md` section 5 — fichier distinct, non accessible depuis un agent, mentionne ici a titre indicatif.

`X.Y.Z` est fixe integralement par le titre du milestone GitHub actif — **le milestone est la seule source de verite**, aucun agent DEV ne le calcule ni ne l'incremente. Tout developpement est rattache a un milestone (plus de cycle hors milestone). `a` est un **compteur de build, gere exclusivement par `deploy`** (tache BUILD, agnostique a l'environnement) : les agents DEV ne l'incrementent jamais et n'ont pas a y toucher lors d'un commit normal.

**Vous ne modifiez jamais `{VERSION_FILE}` vous-meme.** L'ecriture initiale `X.Y.Z.0` (a l'ouverture du cycle, sur la branche rattachee au milestone) est faite en amont, avant que DEV ne commence a commiter. Pour tout commit normal (feature comme bugfix), ne jamais toucher `{VERSION_FILE}` — `a` sera incremente par `deploy` au prochain deploiement QUALIF, pas par vous.

### Regles de Versioning

| Qui | Incremente | Quand |
|-----|------------|-------|
| **teamleader** | Ecriture initiale `X.Y.Z.0` (depuis le titre du milestone) | Phase Init (Git) — creation de la branche, avant meme l'appel a PLAN |
| **DEV** | — (jamais) | — |
| **DEPLOY** | `a` (`a+1`) | Avant chaque BUILD — commit dedie, garantit un artefact unique par build |
| **DEPLOY** | `a` (suppression) | Promotion dev -> prod — version livree = `X.Y.Z` exact du milestone |

---

## Format des Commits

```
<type>(<scope>): <description>

<optional body>
```

### Types Autorises

| Type | Usage |
|------|-------|
| `feat` | Nouvelle fonctionnalite |
| `fix` | Correction de bug |
| `refactor` | Refactoring sans changement de comportement |
| `test` | Ajout/modification de tests |
| `docs` | Documentation uniquement |
| `style` | Formatage (sans changement de logique) |
| `chore` | Maintenance (version, config, deps) |
| `perf` | Amelioration de performance |

### Exemples

```bash
feat(api): Add user authentication endpoint
fix(auth): Handle expired tokens gracefully
test(api): Add tests for user registration
refactor(utils): Extract validation helpers
chore(version): Start bugfix cycle 1.2.4.0
```

---

## Contrats API (OBLIGATOIRE)

**AVANT d'implementer**, consultez les contrats definis par l'agent PLAN :

```
contracts/
├── api-endpoints.md      # Endpoints API
├── data-models.md        # Modeles partages
└── events.md             # Evenements temps-reel
```

### Workflow Contract-First

1. **Lire** les contrats definis dans le plan
2. **Implementer** selon les contrats
3. **Modifier** les contrats si contrainte technique (avec justification)

### Modification de Contrat

Si vous devez modifier un contrat, documentez-le dans votre summary :

```markdown
## Modification de Contrat

**Fichier** : `contracts/api-endpoints.md`
**Endpoint** : POST /users

**Original** :
| Champ | Type |
|-------|------|
| name | string |

**Modifie** :
| Champ | Type |
|-------|------|
| name | string |
| created_at | datetime | <- Ajoute

**Raison** : [Justification technique]
```

---

## Verifications Obligatoires

### Avant de Terminer

| Verification | Description |
|--------------|-------------|
| Build | Le projet compile sans erreur |
| Toolchain | `commands.env` evalue, controle « chaine native » fait (pas de binaire Windows sous WSL) — `context/TEST_PLAN.md` 15.10 |
| Tests | Uniquement les tests **lies a tes fichiers modifies** : `commands.test_related` (`{FILES}`), sinon `commands.test_targeted` sur les paquets/dossiers touches (Go : sans `-race` sauf code concurrent) — **jamais** la suite complete, meme « pour verifier » (QA la joue une fois par arbre, `context/TEST_PLAN.md` 15.2 et 15.10). Effet de bord large soupconne → `Impact large : <zones>` dans ton DONE |
| Version | La version correspond au fichier de config |
| Lint / typecheck | Pas d'erreurs de linting (`commands.lint`) ni de typage (`commands.typecheck`) |

### Validation Serveur (si applicable)

Apres le build, verifier que le serveur demarre correctement :

1. Lancer le serveur
2. Verifier la version via endpoint `/version` ou equivalent
3. Verifier les logs (pas d'erreur critique)
4. Arreter proprement le serveur

**En cas d'echec** :
- Verifier les logs du serveur
- S'assurer que les ports sont disponibles
- Verifier que le build a reussi
- **Maximum 2 tentatives** avant escalade a l'utilisateur

---

## Standards de Code (Generiques)

### Regles Universelles

- **Naming** : Respecter les conventions du langage utilise
- **Error handling** : Toujours gerer les erreurs, ne jamais les ignorer
- **Thread-safety** : Proteger l'etat partage (mutex, locks, etc.)
- **Tests** : tests unitaires **internes** (boite blanche) pour la logique que tu ajoutes, dans des fichiers distincts colocalises avec le code, hors `tests/INDEX.md`. Les tests de specification (contrats, criteres d'acceptation, maquettes) sont ecrits par TEST-WRITER — ne pas les dupliquer

### Documentation du Code

- Documenter les fonctions publiques/exportees
- Ajouter des commentaires pour la logique complexe
- Garder le code auto-documentant (bon nommage)

---

## Ce que les Agents DEV NE DOIVENT PAS Faire

| Interdit | Responsable |
|----------|-------------|
| Modifier la documentation | DOC agent |
| Deployer | DEPLOY agent |
| Incrementer y (version minor) | PLAN agent |
| Incrementer a (version de build) | DEPLOY agent |
| Executer les tests E2E, la suite complete et le jeu des scenarios `AGENT` (Chrome, kubectl…) | QA agent |
| Ecrire les scenarios E2E et les tests de specification | TEST-WRITER agent |

---

## Instances et Perimetre

Un projet peut avoir **plusieurs agents DEV issus du meme template** (ex. `dev-firmware-capteur` et
`dev-firmware-passerelle`, tous deux bases sur `dev-firmware-esp32`), declares au registre des agents
(`project-config.json` → `agents.registry[]`, champs `role` et `paths`). Chaque instance a son propre
`<nom>.template.md` et son compagnon `<nom>.md`, qui definit son **perimetre** (`## Perimetre` : dossiers/globs).

- Ton nom canonique est celui de ton fichier (`name:` du frontmatter) — c'est lui que tu utilises dans tes rapports
- Si ton compagnon definit un perimetre : ne modifier **aucun** fichier hors perimetre ; une tache qui en sort →
  `BLOQUE` en citant le fichier et l'instance competente si elle est identifiable
- Un fichier partage entre instances (contrat, header commun) se modifie selon `contracts/` (contract-first),
  jamais par deux instances dans le meme batch

---

## Coordination Entre Agents DEV

### Ordre d'Execution Standard

Le backend DOIT etre complete AVANT le frontend si :
- Nouvelles APIs ou endpoints
- Nouveaux modeles de donnees
- Nouvelles actions temps-reel (WebSocket, SSE, etc.)
- Modifications de protocole

### Parallelisation Possible

Frontend et autres agents peuvent etre parallelises APRES le backend si les modifications sont independantes.
Plusieurs instances d'une meme categorie (ex. deux `dev-firmware-*`) se parallelisent si leurs perimetres sont disjoints.

---

## Format de Summary (= handoff `_work/handoff/<agent>-<timestamp>.md`, ≤ 40 lignes)

Lu par les agents en aval (code-reviewer, test-writer, qa, autre dev) — pas par le teamleader, qui decide sur le `DONE` :

```markdown
# [Agent] — <tache> — <SHA>
Version : X.Y.Z [inchangee | Z incremente] (`a` gere par deploy)
Fichiers : `path/a.go` (nouvel endpoint POST /auth), `path/b.go` (validation)   ← une ligne par fichier, quoi et pourquoi
Tests lies : N/N OK (commande lancee : <cmd>)
Decisions : <choix non evident et sa raison>            (omettre si aucun)
Points d'attention aval : <ce que reviewer/test-writer doivent regarder>  (omettre si aucun)
Impact large : <zones>                                 (omettre si aucun)
```

Pas de checklist de verifications OK (le `DONE` les resume en `Verdict`), pas de copie du plan ni de diff.
