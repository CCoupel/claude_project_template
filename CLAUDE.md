# CLAUDE.md — claude_project_template

Ce repo EST le template de gestion de projet pour Claude Code.
Il se développe lui-même avec les mêmes pratiques qu'il préconise.

---

## Contexte Projet

| Paramètre | Valeur |
|-----------|--------|
| Repo | `CCoupel/claude_project_template` |
| Branche principale | `main` |
| Page web (GitHub Pages) | branche `gh-pages` |
| Pas de backend / frontend / base de données | — |
| Versionnement | SemVer, tags `vX.Y.Z` |

---

## Architecture

### Ce repo contient deux choses distinctes

**1. Le projet lui-même** (tracké dans git, développé ici)

```
README.md                    # Documentation utilisateur
CLAUDE.md                    # Ce fichier
init-project.md              # Bootstrapper un projet (téléchargé par le launcher)
.claude/
├── memory/                  # Mémoire des sessions de développement
└── settings.local.json      # Config Claude Code locale
```

> Le launcher tmux (`claude-launcher.sh`) vit dans son propre repo,
> [`CCoupel/Claude-Launcher`](https://github.com/CCoupel/Claude-Launcher) — plus dans celui-ci.
> Il reste le point d'entrée utilisateur recommandé, mais son cycle de release est indépendant.

**2. Les composants du template** (livrés aux projets cibles via fetch GitHub)

```
TEMPLATE_claude/             # Racine de tous les composants template
├── INITIALIZATION.md        # Documentation du processus d'init
├── CLAUDE_TEMPLATE.md       # Template de CLAUDE.md pour les projets cibles
├── .template-source.json    # Référence GitHub pour le fetch
├── statusline/              # Status line → .claude/statusline-command.sh (python3, statusLine ajoutée si absente)
├── commands/                # Commandes slash (/.feature, /bugfix, /deploy...)
│   └── context/             # Contextes partagés (COMMON.md, GITHUB.md...)
├── agents/                  # Agents spécialisés (cdp, qa, deploy, marketing...)
│   └── context/             # Contextes partagés agents
└── templates/               # Templates par stack technique
    ├── dev-backend-go.md
    ├── dev-backend-node.md
    ├── dev-backend-python.md
    ├── dev-frontend-react.md
    ├── dev-frontend-vue.md
    ├── dev-firmware-esp32.md
    ├── dev-plugin.md
    ├── dev-generic.md        # repli stack « Autre » — stack définie par le compagnon
    ├── environments/         # Templates publish/deploy par mecanisme (promote, rebuild-ci,
    │                         # docker-compose, kubernetes-helm, serverless, vps, paas, cloud-run)
    ├── test-plan/plan-de-test.exemple.html  # modèle du plan de test HTML des GATE LOT / GATE 4
    ├── mockup/maquette-propositions.exemple.html  # modèle du brouillon de maquette à onglets (case « Retenir » + commentaires) du GATE 2
    ├── launcher/env-yaml.md  # stack → .claude-launcher/env-template.yaml (conteneur Claude-Launcher NG2 ≥ v5.5.0)
    ├── launcher/gitconfig    # modèle de PRIVATE/gitconfig (git → gh)
    ├── launcher/gh-wrapper.sh  # enveloppe ~/.local/bin/gh : jeton PRIVATE/<ENV> > PRIVATE/GLOBAL > GH_TOKEN > GITHUB_TOKEN
    ├── rulesets/             # rulesets GitHub de référence (release-main.json, release-tags.json) — /init-project Étape 8c
    └── workflows/
        └── release-go-react.yml  # exemple de référence (le pipeline est audité/généré par infra)
```

### Comment un projet cible consomme ce template

```
claude-launcher.sh (CCoupel/Claude-Launcher)  # Téléchargé une fois par l'utilisateur
    ↓ ouverture d'un projet
Projet cible
├── .claude/commands/
│   └── init-project.md      # Téléchargé automatiquement par le launcher
│       ↓ /init-project
├── TEMPLATE_claude/         # Fetché depuis GitHub — gitignored
└── .claude/
    ├── commands/            # Générés depuis TEMPLATE_claude/commands/
    ├── agents/*.template.md # Générés (communs + dev-* selon la stack) — gitignored ;
    │                        # compagnons <agent>.md (adaptations projet) — trackés
    ├── agents/environments/{publish,deploy}.<env>.template.md  # Générés par environnement
    │                        # — gitignored ; compagnons .md trackés (voir infrastructure.environments[])
    ├── CLAUDE.md            # Généré depuis TEMPLATE_claude/CLAUDE_TEMPLATE.md
    ├── project-config.json  # Créé par /init-project
    └── memory/
```

---

## Conventions de développement

### README — Maintenir la cohérence

Toute modification de la mécanique de templating doit être répercutée dans `README.md` dans la même PR.

Sont concernées : tout changement dans `TEMPLATE_claude/` (nouveaux fichiers, renommages, suppression), les étapes `init-project.md` (nouvelles étapes, changement de comportement), les hooks `settings.json`, les marqueurs `CLAUDE_TEMPLATE.md`, les chemins (`_work/`, `.claude/`), les commandes disponibles.

Le README est la documentation utilisateur — il doit refléter l'état réel du template à tout moment.

### Modifier une commande ou un agent

Les fichiers dans `TEMPLATE_claude/commands/` et `TEMPLATE_claude/agents/` sont des templates.
Les fichiers dans ces dossiers sont des templates (placeholders `{VARIABLE}` remplacés à l'init).
Ils sont copiés tels quels dans `.claude/` — le dossier `TEMPLATE_claude/` suffit à les identifier comme templates.

### Ajouter un template de stack

1. Créer `TEMPLATE_claude/templates/dev-backend-rust.md` (suivre le format existant)
2. Ajouter sa ligne à la table « Correspondance stack → agent de stack » de `init-project.md`, section "Registre des agents"

### Pipeline CI/CD de release

Pas de modèle par stack : `/init-project` audite le pipeline existant ou le génère, selon le contrat
`TEMPLATE_claude/agents/infra.md` §3bis (C1-C12 ; la CI garantit compilation et livraison, les tests sont joués par `qa`). Faire évoluer le contrat = modifier cette section.
`templates/workflows/release-go-react.yml` reste un exemple de référence.

### Placeholders dans les templates

| Placeholder | Remplacé par |
|-------------|-------------|
| `{PROJECT_NAME}` | Nom du projet cible (`project-config.json` → `name`) |
| `{TEAM_NAME}` | Nom de la team (`team_name`) |
| `{ORG}` / `{PROJECT}` | Organisation et dépôt GitHub (`org`, `project`) |
| `{REPO_URL}` | URL https du remote `origin` |
| `{BACKEND_TECH}` / `{FRONTEND_TECH}` / `{DATABASE}` | Stack backend, frontend, base de données — `CLAUDE_TEMPLATE.md` uniquement |
| `{PLUGIN_PLATFORM}` | Plateforme du plugin (`stack.plugin.platform`) |
| `{BUILD_CMD}` / `{TEST_CMD}` | Commandes de build et de test (`commands.build`, `commands.test`) |
| `{LINT_CMD}` / `{AUDIT_CMD}` / `{TYPECHECK_CMD}` / `{COVERAGE_CMD}` | Commandes lint, audit, typecheck, couverture (`commands.*`) |
| `{VERSION_FILE}` | Fichier de version (`version_file`) |
| `{SRC_DIR}` | Répertoire source (`src_dir`) |
| `{ENV_NAME}` / `{ENV_NAME_LOWER}` / `{PUBLISH_TARGET}` / `{DEPLOY_TARGET}` / `{CI_PIPELINE}` | Fichiers d'environnement (`templates/environments/`), générés par environnement de `infrastructure.environments[]` |

Source de vérité : le `sed` de `init-project.md` (section « Application des placeholders »). Les `{VAR}` d'exemple de
`init-project.md` lui-même ne sont jamais substitués.

### Commits

Format conventionnel : `type(scope): message`

Types : `feat`, `fix`, `docs`, `refactor`, `chore`
Scopes courants : `commands`, `agents`, `templates`, `init-project`, `ci`, `readme`

### Versions et releases

- **minor** (Y) : nouvelle commande, nouvel agent, nouveau template de stack
- **patch** (Z) : correction, amélioration d'un template existant
- **major** (X) : changement d'architecture (ex: v1→v2 = introduction de TEMPLATE_claude/)

Avant de tagger, mettre à jour la documentation :

1. Vérifier que `README.md` reflète l'état réel du template (cf. section "README — Maintenir la cohérence" ci-dessus) — aucune divergence sur `TEMPLATE_claude/`, `init-project.md`, les commandes ou les chemins.
2. Committer les mises à jour de doc dans la même PR que le changement (pas de commit de doc séparé après le tag).

Puis publier la release en poussant un tag SemVer sur main :

```bash
git tag vX.Y.Z && git push origin vX.Y.Z
```

Aucune CI ne se déclenche sur ce repo (pas d'artefact à patcher ni à publier ici, contrairement au
launcher qui a son propre cycle dans `CCoupel/Claude-Launcher`). La **GitHub Release est systématique** :
juste après le push du tag, la créer à la main (le tag seul ne crée pas d'entrée dans le changelog GitHub) :

```bash
gh release create vX.Y.Z --verify-tag --generate-notes --title vX.Y.Z
```

Une release par tag, sans exception — ne pas laisser de tag sans release.

**Site (`gh-pages`)** : après la release, évaluer si les changements méritent une communication — la mise à jour
n'est pas systématique. Nouveauté visible pour un visiteur (nouvelle commande, agent, stack, fonctionnalité de
workflow, changement de comportement notable) → proposer une maquette (lien/chemin dans la question de validation)
et attendre la validation avant de pousser sur `gh-pages`. Mécanique interne, correctif, ajustement d'option →
pas de maquette, le dire en une ligne (« gh-pages : rien à communiquer »).

Une fois la release publiée (et la CI verte pour un repo qui en a une), **nettoyer les branches résiduelles**
en local et en remote : `git fetch --prune`, puis `git branch -D <b>` et `git push origin --delete <b>` pour
chaque branche dont la PR est `MERGED`. Ne jamais toucher `main`, `gh-pages`, `gh-pages-update` ; une branche à
PR fermée avec des commits non mergés : demander avant de la supprimer. Vérifier que `gh pr merge` a réussi
avant de tagger.

---

## Ce qu'il ne faut PAS faire

- Ne pas mettre de fichiers spécifiques à un projet dans `TEMPLATE_claude/` (pas de noms de projets, pas d'URLs hardcodées sauf `CCoupel/claude_project_template`)
- Ne pas ajouter de workflow dans `.github/workflows/` — ce repo n'en a besoin d'aucun (plus de launcher à patcher/publier ici) ; les workflows CI/CD pour les projets cibles sont dans `TEMPLATE_claude/templates/workflows/`
- Ne pas éditer `CLAUDE_TEMPLATE.md` comme si c'était le `CLAUDE.md` de ce repo (c'est le modèle pour les projets cibles)

---

## Tester les modifications

Pour valider un changement sur `TEMPLATE_claude/`, tester sur un projet cible vide :

```bash
mkdir /tmp/test-project && cd /tmp/test-project && git init
mkdir -p .claude/commands
cp <path>/init-project.md .claude/commands/
# Ouvrir dans Claude Code et lancer /init-project
```

---

## Mémoire de session

`.claude/memory/MEMORY.md` — lire en début de session pour le contexte des travaux en cours.
