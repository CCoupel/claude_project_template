# QUALITY.md - Patterns de Qualite

Ce fichier centralise les patterns partages par les commandes `/code-review`, `/qa`, `/test-write`, et `/review`.

---

## 1. Agents de Qualite

| Commande | Agent | Role |
|----------|-------|------|
| `/code-review` | code-reviewer | Analyser le code |
| `/qa` | QA | Executer les tests |
| `/test-write` | test-writer | Ecrire les tests |
| `/review` | Workflow | Revue periodique complete |

---

## 2. Matrice Qualite

| Commande | Ecrit tests | Execute tests | Analyse code | Workflow |
|----------|-------------|---------------|--------------|----------|
| `/test-write` | Oui | Non | Non | Non |
| `/qa` | Non | Oui | Non | Non |
| `/code-review` | Non | Non | Oui | Non |
| `/review` | Oui | Oui | Oui | Oui |

---

## 3. Niveaux de Severite

| Niveau | Symbole | Description | Action |
|--------|---------|-------------|--------|
| Critical | CRITICAL | Bloquant (securite, bug majeur) | Rejet obligatoire |
| Warning | WARNING | Important mais non-bloquant | Signaler |
| Rationalization | RATIONALIZATION | Duplication > 70% | Recommander |
| Suggestion | SUGGESTION | Amelioration optionnelle | Proposer |

---

## 4. Framework de Review

### Categories d'Analyse

| Categorie | Verifications |
|-----------|---------------|
| Qualite | Naming, fonctions courtes, comments, errors |
| Securite | Injection, XSS, secrets, validation |
| Performance | Boucles, re-renders, structures |
| Architecture | Conformite aux patterns du projet |
| Rationalisation | Duplications, patterns repetes |

### Focus Specialises

```bash
/code-review security         # OWASP Top 10
/code-review performance      # Optimisations
/code-review rationalization   # Duplications
```

---

## 5. Verdicts Standards

### Code Review

| Verdict | Signification | Suite |
|---------|---------------|-------|
| APPROVED | Code pret | -> QA |
| APPROVED WITH RESERVATIONS | Mineur a noter | -> QA (noter) |
| REJECTED | Issues critiques | -> Retour DEV |

### QA

| Verdict | Signification | Suite |
|---------|---------------|-------|
| VALIDATED | Tests OK | -> DOC |
| VALIDATED WITH RESERVATIONS | Mineurs echoues | -> Confirmation |
| NOT VALIDATED | Tests critiques KO | -> Retour DEV |

---

## 6. Criteres de Validation QA

| Critere | VALIDATED | RESERVATIONS | NOT VALIDATED |
|---------|-----------|--------------|---------------|
| Tests | 100% pass | 1-2 non-critiques KO | >2 KO ou critiques KO |
| Coverage | > `testing.coverage_min` (defaut 70%) | 10 pts sous le seuil | < seuil - 10 pts |
| Build | OK | OK | KO |

---

## 7. Commandes de Test

### Tests Unitaires

```bash
# Tous les tests (NR complete — scope regression-full, jouee par QA)
{TEST_CMD}

# Avec couverture
{COVERAGE_CMD}
```

Boucle DEV : tests lies aux fichiers modifies (`commands.test_related`, `{FILES}`) ou tests cibles
(`commands.test_targeted`, `{TARGETS}` = fichiers ou dossiers) ; duree des suites (chaine native, petits paquets,
runner regle) : voir `context/TEST_PLAN.md` section 15 (15.10). Un scope deja VALIDATED sur le meme code (hors
`testing.doc_only` et numero de version) n'est pas rejoue (`_work/tests-ledger.md`, TEST_PLAN.md 15.6). Selection d'un cycle QA (lot courant,
lots precedents et NR seulement si leur composant est touche, chaque cible une fois) : TEST_PLAN.md 15.3.

### 7bis. Role de la CI et tests de timing

- **La CI garantit que le code fourni compile et qu'il est correctement livre — aucun test.** `commands.ci` (`CI_CMD`)
  est le script unique de la CI (build, controles du compilateur, build web) appele par les workflows ; `deploy` le
  lance en local pour reproduire un echec (`agents/infra.md` §3bis C11, C12). Les tests fonctionnels sont garantis par
  QA (par lot, puis NR complete — seule execution de toute la suite sur le code livre) et par la QUALIF.
- Tests de timing : pas de sondage de port ni d'attente fixe ; attentes par evenement avec de larges delais ;
  jamais de rebind d'un port ephemere libere (`context/DEVELOPMENT.md`). QA les rejoue dans la NR complete, en ordre
  aleatoire et en conditions de runner (2 CPU) ; un test instable est `flaky` (une relance max, `context/COMMON.md`).

---

## 8. Structure Rapport Review

```markdown
## Rapport de Revue de Code

**Overview**
- Fichiers analyses : [nombre]
- Lignes de code : [nombre]
- Statut global : [APPROVED|RESERVATIONS|REJECTED]

**Points positifs**
- [liste]

**Issues detectees**
- CRITICAL : [liste]
- WARNING : [liste]
- RATIONALIZATION : [liste]
- SUGGESTION : [liste]

**Securite**
- [analyse OWASP]

**Performance**
- [analyse]

**Architecture**
- [conformite projet]

**Rationalisation**
- [duplications detectees]

**Tests**
- [qualite des tests]

**Recommandations**
- [liste prioritaire]

**Decision** : [VERDICT]
```

---

## 9. Structure Rapport QA

```markdown
## Rapport QA

**Resume**
- Date : [date]
- Branche : [branche]
- Version : [X.Y.Z]
- Statut : [VALIDATED|RESERVATIONS|NOT VALIDATED]

**Tests Unitaires**
- Total : [nombre]
- Passes : [nombre]
- Echoues : [nombre]
- Coverage : [%]

**Tests E2E**
- Scenarios : [nombre]
- Passes : [nombre]
- Echoues : [nombre]

**Build**
- Statut : [OK|KO]

**Echecs detailles**
- [liste avec messages d'erreur]

**Decision** : [VERDICT]
```

---

## 10. Regles Critiques

| Agent | Regle |
|-------|-------|
| code-reviewer | NE PAS corriger le code (juste reviewer) |
| code-reviewer | NE PAS approuver si issue critique securite |
| QA | NE PAS modifier de code (juste tester) |
| test-writer | NE PAS executer les suites de l'equipe : uniquement ses propres fichiers (compilation + RED, TEST_PLAN.md 15.10) |
| dev-* | NE PAS lancer la suite complete : uniquement les tests lies aux fichiers modifies (TEST_PLAN.md 15.10) |
| Tous | NE PAS ignorer les duplications |

---

## 11. Workflow /review (Revue Periodique)

```
[Verifications] -> PLAN -> [Validation] -> DEV -> QA -> [Validation] -> DOC -> DEPLOY(QUALIF)
```

### Etapes

1. **Analyse initiale** : code-reviewer sur codebase
2. **Plan** : Creer plan de corrections/ameliorations
3. **Validation utilisateur** : Confirmer le plan
4. **Developpement** : Appliquer les corrections
5. **QA** : Valider les changements (scope `feature` puis NR impactees — `context/TEST_PLAN.md` 15)
6. **Documentation** : Mettre a jour si necessaire

---

## 12. Dispatch Review/QA — Parallelisation par Defaut

Par defaut, `qa` est dispatche des que ses dependances (scripts de test) sont pretes — **sans attendre le verdict de `code-reviewer`**. Le mode sequentiel (QA demarre seulement apres verdict Review positif) reste disponible comme repli explicite quand le risque est juge trop eleve.

### Critere de risque — `qa_parallelizable`

Champ produit par le planner (voir `implementation-planner.md`, section "Parallelisation Review/QA") :

| Valeur | Sens | Declencheur |
|--------|------|-------------|
| `true` (**defaut**) | Faible risque qu'un REJECTED invalide le travail QA | Scope limite, pas de changement d'architecture, pas de concurrence sensible |
| `false` (exception, justifiee en 1 ligne) | Risque eleve | Scope large, forte probabilite de rejet en review, code concurrent/architecture sensible |

**Sans plan** (BUGFIX/HOTFIX simple sans planner dispatche) : heuristique de l'orchestrateur (CDP) — `true` par defaut, `false` uniquement si un risque eleve est identifie explicitement (architecture, concurrence).

### Mode parallele (defaut)

1. Dispatcher `code-reviewer` — et `test-writer` dans le meme tour si ses livrables n'existent pas deja.
2. Des que les scripts de test sont prets (immediatement s'ils sont deja livres, sinon des reception du DONE de `test-writer`) → dispatcher `qa`, **sans attendre le verdict de `code-reviewer`**.
3. Attendre les deux verdicts en parallele.
4. `code-reviewer` = REJECTED (ou equivalent local, voir verdicts en vigueur dans le fichier appelant) :
   - `qa` encore en cours → lui envoyer le message d'annulation ci-dessous, ignorer tout resultat qui arriverait apres.
     **Si `SUBAGENT_NAMES[]` (sub-qa demandes par `qa`, voir `qa.md` section "Délégation à des
     Sous-QA") est non vide** : le CDP les ferme lui-meme directement (`TaskStop` par nom) au
     meme moment que l'envoi de l'annulation — ne pas attendre un rapport DONE de `qa` qui
     n'arrivera jamais dans sa forme normale (annulation = pas de rapport). `SUBAGENT_NAMES[] = []`.
   - `qa` deja DONE → ignorer son resultat (ses sub-qa, le cas echeant, sont deja fermes — voir
     `qa.md`, fermeture immediate incluse dans son propre rapport DONE).
   - Retour Phase Dev (cycle++), comme le flow standard.
5. `code-reviewer` = APPROVED (ou AVEC RESERVES) :
   - Attendre `qa` DONE si pas encore recu.
   - Traiter son verdict normalement (VALIDATED → suite du workflow, NOT VALIDATED → retour Dev).

### Mode sequentiel (repli explicite, `qa_parallelizable: false`)

Dispatcher `code-reviewer` (+ `test-writer` si besoin) seul. Attendre son verdict. Positif → dispatcher `qa`. REJECTED → retour Dev, `qa` n'est jamais dispatche pour ce cycle.

### Message d'annulation `qa`

```
SendMessage({ to: "qa", content: "
  ANNULATION — la revue de code a ete REJETEE, ce travail est invalide.
  Arrete l'execution des tests en cours, ne produis pas de rapport pour cette iteration, reste IDLE.
" })
```

---

## Usage

Dans les commandes Qualite, referencer ce fichier :

```markdown
**Contexte Qualite :** Voir `context/QUALITY.md`
- Framework review : section 4
- Verdicts : section 5
- Tests : section 7
- Rapports : sections 8-9
- Dispatch Review/QA (parallelisation) : section 12
- Plan de tests (natures feature/NR, index, scopes QA, NR complete) : `context/TEST_PLAN.md` section 15
```
