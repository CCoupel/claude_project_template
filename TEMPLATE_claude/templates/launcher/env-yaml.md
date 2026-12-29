# Environnement conteneur Claude-Launcher NG2 — `.claude-launcher/env-template.yaml` + `env.yaml`

Reference lue par `/init-project` (Etape 9c, Finalisation, Etape d1j). Le launcher NG2 (`CCoupel/Claude-Launcher`,
`ng2/README.md` §« Déclarer l'environnement ») fournit le **mecanisme** (conteneur bootstrappe depuis ces fichiers) ;
le template connait la **stack** : il genere `env-template.yaml`. **Claude-Launcher ≥ v5.5.0** requis (les versions
anterieures ignorent `env-template.yaml` et ne lisent que `env.yaml`).

**Format selon la version du launcher.** Claude-Launcher **≥ v8.2** lit et convertit ces fichiers en **JSON** : le template
genere alors **`env-template.json`** (memes cles et memes semantiques que le YAML, voir §4bis) au lieu de
`env-template.yaml`. Version < 8.2 : `env-template.yaml` (§4). Version inconnue : garder le format deja present, sinon
YAML (le launcher ≥ 8.2 sait le convertir). Dans ce document, `env-template.<ext>` / `env.<ext>` designent le fichier au
format retenu ; `env.<ext>` reste la propriete du projet (le launcher ≥ 8.2 le convertit lui-meme en `env.json`, le template
n'y ecrit jamais). Un projet n'a **jamais les deux formats** d'un meme fichier : apres conversion, l'ancien est supprime.

**Forme des etapes `setup` / `on_start` en JSON selon la version du launcher** (§4bis point 4) :

| Launcher | Etape d'une ligne | Etape de plusieurs lignes |
|----------|-------------------|---------------------------|
| **≥ v8.2.4** (`CCoupel/Claude-Launcher#437`) | chaine | objet `{ "name": "…", "run": ["ligne 1", "ligne 2"] }` — un seul shell `bash -e` par etape |
| v8.2.0 – v8.2.3 | chaine | **une seule ligne** `{ ligne 1; } && { ligne 2; }` — ces versions executent chaque **ligne** seule par `sh -c` (bug corrige par #437) : une chaine avec `\n` y est cassee |
| Version inconnue (cas courant **dans le conteneur**, ou `claude-launcher-ng2` n'est pas installe) | chaine | **la forme deja presente** dans `env-template.json` pour les etapes multi-lignes (objet ou une ligne) ; a defaut, une seule ligne — sinon un passage depuis l'hote puis depuis le conteneur alternerait les formes et rejouerait le `setup` a chaque fois |

Le seuil v8.2.4 est celui du milestone de #437 : a ajuster ici (et dans `init-project.md`, Etape 9c) si la correction
sort dans une autre version.

Principe : **projet = sources + verrous + `env-template.yaml` + `env.yaml` ; derive = reconstruit par `setup`**. Ce que
`setup` construit (`node_modules`, `.venv`, `target/`) n'est jamais versionne (`.gitignore`, §3).

**Jamais de `local` ni de `mounts` dans `env-template`** : Claude-Launcher ≥ v8 les **refuse sur un backend d'utilisateur**
(« env.local : « local » n'est pas admis sur un backend d'utilisateur » — pas de volume anonyme ni de liaison hote, contrat
du launcher `user-backends.md` §6 bis), et `env-template` est versionne avec le depot : un meme depot peut etre ouvert sur
un backend d'administrateur comme d'utilisateur, et rien dans la session ne dit lequel. Un projet ouvert **seulement** sur
un backend d'administrateur peut declarer lui-meme ses dossiers prives au conteneur dans `env.yaml` (`local: [...]`) — a
ses risques : ce projet ne s'ouvrira plus sur un backend d'utilisateur.

## 1. Deux fichiers, deux proprietaires

Les deux sont **versionnes** dans `<projet>/.claude-launcher/` (`.claude-launcher/` n'est jamais ignore).

| Fichier | Proprietaire | Regle |
|---------|--------------|-------|
| `env-template.yaml` | le template (`/init-project`) | **Regenere entierement** a chaque passage, sans fusion, de facon deterministe (§4). Jamais edite a la main |
| `env.yaml` | le projet (l'utilisateur, et `infra` en Mode Outil) | Le template n'y ecrit **jamais** (seule exception : la migration, §5) et ne le cree pas. Le launcher y ecrit son choix d'image (F2) et cree au besoin un squelette commente. Un outil manquant constate en session y est ajoute par `infra` (section « Outil manquant » de `CLAUDE.md`, cree le fichier s'il est absent, depuis le squelette §5) |

Fusion par le launcher, dans l'ordre **config du launcher → `env-template.yaml` → `env.yaml`** :

| Cle | Fusion |
|-----|--------|
| `image` | celle de `env.yaml` l'emporte, sinon celle de `env-template.yaml` — il en faut une dans l'un des deux |
| `packages`, `packages_by_manager` (par gestionnaire), `watch`, `local` | union des valeurs |
| `setup`, `on_start` | etapes du launcher, puis du template, puis du projet |
| `mounts` | union par `path` ; pour un meme `path`, le `ro` de `env.yaml` l'emporte |
| `prefer` | `env.yaml` seulement (choix du backend, propre a l'utilisateur) — **interdite** dans `env-template.yaml` |

Un projet ne peut **pas retirer** un element du template : `env-template.yaml` ne contient que ce que la stack exige
reellement (et le socle, §2.0). Ce qui est optionnel ou propre au poste va dans `env.yaml`.

### Schema (cles)

| Cle | Role | Dans `env-template.yaml` |
|-----|------|--------------------------|
| `image` | Socle, ex. `docker.io/library/debian:12` | Toujours `docker.io/library/debian:12` (deterministe ; le choix F2 du launcher va dans `env.yaml` et l'emporte) |
| `packages` | Paquets systeme en plus de `tmux git bash sudo curl` (implicites) — noms **communs** a toutes les distributions | Socle (§2.0) + stack (§2.1) |
| `packages_by_manager` | Paquets **en plus**, propres a un gestionnaire : `apt`, `dnf`, `apk`, `zypper` | Socle + stack, pour `apt`, `dnf`, `apk` |
| `setup` | Etapes executees une fois (et a chaque changement de `env-template.yaml`, `env.yaml` ou d'un `watch`), en utilisateur, dans le projet, `bash -e` | Socle + stack |
| `watch` | Fichiers dont le **contenu** modifie rejoue `setup` seul (sans reinstaller les paquets) | Les verrous de dependances |
| `on_start` | Etapes a chaque nouvelle session (jamais au rattachement) — a garder rapides | Non par defaut (`watch` couvre les verrous) |
| `local` | Chemins relatifs au projet, **prives au conteneur** (volume qui masque le dossier partage) | **Interdite** (refusee sur un backend d'utilisateur ; `env.yaml` d'un projet admin seulement) |
| `mounts` | Dossiers en plus | **Interdite** (meme raison) |
| `prefer` | Backend prefere | **Interdite** |

Contraintes des chemins `watch` : relatifs au projet, sans `..`, sans `:` ni `,`.
`PATH` du conteneur (setup, on_start, sessions) : `$HOME/.local/bin` en tete. `$HOME` est propre au conteneur
(seule la config claude, `$CLAUDE_CONFIG_DIR` — ex-`~/.claude` —, est partagee) : caches pip/npm/go et outils installes
sous `~/.local` n'y sont pas a declarer.

**Rejeu** : le launcher rejoue **tout** le `setup` des qu'un des fichiers change (reecriture de `env-template.yaml`
comprise). Chaque etape `setup` / `on_start` doit pouvoir etre rejouee **sans effet de bord** (garde `[ -d ... ] ||`,
`command -v ... ||`, installation depuis le verrou).

## 2. Stack → contenu

### 2.0 Socle commun (tout projet)

Present dans **chaque** `env-template.yaml`, quelle que soit la stack : outils dont le template lui-meme a besoin
(`gh` : issues, PR, releases, panneau milestone ; `jq` : `/init-project`, hooks ; `python3` : status line) et authentification git par `gh`
(`$HOME` propre au conteneur, perdu a sa recreation).

| Cle | Valeur |
|-----|--------|
| `packages` | `jq`, `python3` |
| `packages_by_manager` | apt : `gh` ; dnf : `gh` ; apk : `github-cli` |
| `setup` (1re etape) | `git config --global --get-all include.path \| grep -qxF "$PWD/PRIVATE/gitconfig" \|\| git config --global --add include.path "$PWD/PRIVATE/gitconfig"` |
| `setup` (2e etape) | `if [ -f .claude/gh-wrapper.sh ]; then install -D -m 755 .claude/gh-wrapper.sh ~/.local/bin/gh; fi` |

`PRIVATE/gitconfig` (gitignore, `PRIVATE/`) : cree par `/init-project` depuis `templates/launcher/gitconfig` s'il est
absent, **jamais ecrase** — git passe par `gh auth git-credential` pour github.com, aucun secret dans le fichier.
Le developpeur peut y ajouter sa config git personnelle. Fichier absent : git ignore l'inclusion sans erreur.

**Jeton GitHub** (CLI `gh` et git, puisque git passe par `gh`) : enveloppe `~/.local/bin/gh` (en tete du `PATH`),
installee par la 2e etape `setup` depuis `.claude/gh-wrapper.sh` (deploye par `/init-project` depuis
`templates/launcher/gh-wrapper.sh`, gitignore, ecrase a chaque passage). Elle prend le **premier jeton trouve** :

1. `PRIVATE/$CLAUDE_ENV/github-token` — environnement X : `CLAUDE_ENV=X`, pose par les taches PUBLISH / DEPLOY X ;
2. `PRIVATE/GLOBAL/github-token` ;
3. `$GH_TOKEN` (fourni par le launcher) ;
4. `$GITHUB_TOKEN` ;

puis le login `gh auth login` (repli natif de `gh`). Un fichier `github-token` = le jeton seul sur la premiere ligne
(gitignore, `PRIVATE/`). Racine = depot principal du dossier courant (un worktree lit le `PRIVATE/` partage) ; hors
depot, `gh` est inchange. Copie, jamais lien symbolique : l'enveloppe ne depend d'aucun projet.

### 2.1 Par manifeste

Un manifeste par dossier `D` (racine `.` ou sous-dossier : `web/`, `server-go/web/`...). Hors racine, une etape qui doit
s'executer dans `D` s'ecrit en sous-shell `(cd D && ...)` : les etapes `setup` sont concatenees en **un seul script**
`bash -e` lance depuis le projet, un `cd` nu deborderait sur les suivantes. Chaque etape est **idempotente** (rejouee
a chaque changement d'un `watch`).

| Manifeste dans `D` | `packages` (+ `packages_by_manager`) | `setup` | Dossier derive (`.gitignore`, §3) | `watch` |
|--------------------|--------------------------------------|---------|---------|---------|
| `package.json` + `package-lock.json` | `nodejs`, `npm` (§2.2) | `npm ci` | `D/node_modules` | `D/package-lock.json` |
| `package.json` + `pnpm-lock.yaml` | idem | `command -v pnpm >/dev/null \|\| npm install -g --prefix ~/.local pnpm` puis `pnpm install --frozen-lockfile` | `D/node_modules` | `D/pnpm-lock.yaml` |
| `package.json` + `yarn.lock` | idem | `command -v yarn >/dev/null \|\| npm install -g --prefix ~/.local yarn` puis `yarn install --frozen-lockfile` (Berry : `--immutable`) | `D/node_modules` | `D/yarn.lock` |
| `package.json` sans verrou | idem | `npm install` — signaler `⚠ verrou absent` | `D/node_modules` | `D/package.json` |
| `requirements*.txt` | `python3` ; apt : `python3-venv python3-pip` ; dnf : `python3-pip` ; apk : `py3-pip` | `[ -d D/.venv/bin ] \|\| python3 -m venv D/.venv` puis `D/.venv/bin/pip install -r D/requirements.txt` (un `-r` par fichier) | `D/.venv` | les `requirements*.txt` |
| `pyproject.toml` + `uv.lock` | `python3` | `command -v uv >/dev/null \|\| curl -LsSf https://astral.sh/uv/install.sh \| sh` puis `uv sync --frozen` | `D/.venv` | `D/uv.lock` |
| `pyproject.toml` + `poetry.lock` | `python3` (+ comme `requirements`) | `command -v poetry >/dev/null \|\| curl -sSL https://install.python-poetry.org \| python3 -` puis `POETRY_VIRTUALENVS_IN_PROJECT=true poetry install --no-root` | `D/.venv` | `D/poetry.lock` |
| `pyproject.toml` seul | comme `requirements` | venv comme ci-dessus puis `D/.venv/bin/pip install -e D` | `D/.venv` | `D/pyproject.toml` |
| `go.mod` | aucun (§2.2) | toolchain Go (§2.2) puis `go mod download` | — (modules sous `~/go`) | `D/go.sum` |
| `Cargo.toml` | apt : `build-essential` ; dnf : `gcc make` ; apk : `build-base` | `command -v cargo >/dev/null \|\| { curl -sSf https://sh.rustup.rs \| sh -s -- -y --no-modify-path && ln -sf ~/.cargo/bin/* ~/.local/bin/; }` puis `cargo fetch` | `D/target` | `D/Cargo.lock` |
| Playwright (E2E, Etape 9) | — | `npx playwright install --with-deps chromium` (sudo disponible) | — (navigateurs sous `~/.cache`) | — |
| Dependances natives (`node-gyp`, cgo, `psycopg`, `bcrypt`...) | apt : `build-essential` ; dnf : `gcc gcc-c++ make` ; apk : `build-base` (+ en-tetes : `libpq-dev` / `libpq-devel` / `postgresql-dev`...) | — | — | — |

Autres stacks (Etape 5d, `dev-generic`) : meme logique — paquets de la chaine, `setup` d'installation des
dependances depuis le verrou, dossier de dependances/sorties natives ignore par git (§3), verrou en `watch`.

Sorties de build **natives** (binaires, `target/`) : dossier derive, ignore par git. Sorties portables (`dist/` JS,
`build/` du candidat BUILD) : lues hors conteneur (publish/deploy), deja couvertes par le `.gitignore` du template.

### 2.2 Versions de la chaine

Les paquets de distribution sont souvent en retard (Debian 12 : `nodejs` 18, `golang` 1.19, `python3` 3.11).
Version requise = dans l'ordre `.nvmrc` / `.node-version` / `engines.node`, directive `toolchain` / `go` de `go.mod`,
`requires-python`, sinon celle de la CI (`setup-node`, `setup-go`, `setup-python` des workflows).

- **Node** : paquet distro si sa version suffit (Debian 12 : 18) ; sinon binaire officiel sous `~/.local` (glibc ; Alpine/musl : paquet
  `nodejs` de la distro, signaler si trop ancien) — paquets apt : `xz-utils`, dnf/apk : `xz` :
  ```bash
  V=22.11.0; A=$(uname -m | sed 's/x86_64/x64/;s/aarch64/arm64/')
  [ "$(node -v 2>/dev/null)" = "v$V" ] || { curl -fsSL https://nodejs.org/dist/v$V/node-v$V-linux-$A.tar.xz | tar -xJ -C ~/.local --strip-components=1; }
  ```
  (`~/.local/bin/node`, `npm`, `npx` : deja dans le `PATH`). Les paquets `nodejs`/`npm` sont alors retires.
- **Go** : toujours le binaire officiel (version **figee** : `toolchain`, sinon `go` complet de `go.mod`, sinon la CI,
  sinon celle du `env-template.yaml` existant — determinisme, §4 —, sinon `curl -s 'https://go.dev/VERSION?m=text' | head -1`) ; Alpine : paquet `go` si suffisant :
  ```bash
  V=1.23.4; A=$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/')
  [ "$(~/.local/go/bin/go env GOVERSION 2>/dev/null)" = "go$V" ] || { rm -rf ~/.local/go; curl -fsSL https://go.dev/dl/go$V.linux-$A.tar.gz | tar -xz -C ~/.local; }
  ln -sf ~/.local/go/bin/go ~/.local/go/bin/gofmt ~/.local/bin/
  ```
- **Python** : `python3` de la distro si `requires-python` est satisfait ; sinon `uv python install <version>` puis
  `uv venv --python <version>` (uv installe comme ci-dessus), ou une image plus recente (signaler).

`commands.env` (Etape 9b) concerne l'hote : un `PATH` vers un dossier absent du conteneur est sans effet — rien a
adapter.

## 3. Dossiers derives (ignores par git, jamais en `local`)

Lister les dossiers existants **et attendus** (un par manifeste du §2), y compris en sous-dossier :

```bash
find . -path ./.git -prune -o -path ./TEMPLATE_claude -prune -o -path ./.claude -prune -o \
  \( -name node_modules -o -name .venv -o -name venv -o -name target \) -type d -prune -print | sed 's|^\./||'
find . -path ./.git -prune -o -name node_modules -prune -o -path ./TEMPLATE_claude -prune -o -type f \
  \( -name package.json -o -name 'requirements*.txt' -o -name pyproject.toml -o -name go.mod -o -name Cargo.toml \) -print
```

- `venv/` existant (nom non standard) : le garder tel quel dans le `.gitignore` et dans les etapes `setup`.
- `target/` sans `Cargo.toml` voisin (ex. Maven) : selon la stack — sorties natives → dossier derive.
- Projet neuf sans manifeste : partir des reponses aux Etapes 2-5 et des repertoires sources (`src_dir`, frontend) ;
  l'Etape d1j regenerera `env-template.yaml` quand les manifestes existeront.

## 4. Generation deterministe de `env-template.yaml`

Meme stack = **fichier identique a l'octet pres** : sinon chaque `/init-project` ferait rejouer le `setup` de tous
les conteneurs pour rien. Forme canonique :

1. **En-tete** (exactement, rien d'autre en commentaire, aucune date) :
   ```yaml
   # Généré par le template (/init-project) — NE PAS MODIFIER : réécrit à chaque passage.
   # Ajouts propres au projet : .claude-launcher/env.yaml (fusionné par Claude-Launcher ≥ v5.5.0).
   ```
2. **Cles** dans l'ordre `image`, `packages`, `packages_by_manager`, `setup`, `watch`, `on_start` ; cle vide omise ;
   **jamais** `local`, `mounts` ni `prefer` (§1).
3. **Listes de valeurs** (`packages`, valeurs de `packages_by_manager`, `watch`) en style flux `[a, b]`,
   sans doublon, triees (`LC_ALL=C sort`) ; `packages_by_manager` : gestionnaires dans l'ordre `apt`, `dnf`, `apk`,
   une ligne chacun (`  apt: [build-essential, gh]`).
4. **`setup`** en liste bloc, dans un ordre fixe : socle (§2.0), puis chaines d'outils (§2.2 : Node, Go, Python/uv,
   Rust), puis une etape par manifeste — dossiers tries (`LC_ALL=C`), dans un dossier l'ordre des lignes du §2.1 —,
   Playwright en dernier. Etape d'une ligne : `  - <commande>` (entre guillemets doubles seulement si YAML l'exige :
   debut par `[`, `{`, `"`, `'`, `*`, `&`, `!`, `|`, `>`, `%`, `@`, ou presence de `: ` / ` #`) ; plusieurs lignes :
   `  - |` puis le bloc indente de 4 espaces.
5. **Versions** figees depuis les manifestes (§2.2) ; a defaut, reprendre celle du fichier existant (jamais une
   version « derniere » recalculee a chaque passage).
6. Indentation 2 espaces, fin de ligne `\n`, un `\n` final, pas d'espace en fin de ligne.

**Ecriture seulement si le contenu change** :

```bash
mkdir -p .claude-launcher
NEW=$(mktemp)   # contenu canonique compose ci-dessus, ecrit dans $NEW
cmp -s "$NEW" .claude-launcher/env-template.yaml && { rm -f "$NEW"; echo "= env-template.yaml inchange"; } \
  || { mv "$NEW" .claude-launcher/env-template.yaml; echo "✓ env-template.yaml ecrit"; }
# syntaxe, si un parseur est disponible
if python3 -c 'import yaml' 2>/dev/null; then python3 -c 'import sys,yaml; yaml.safe_load(open(sys.argv[1]))' .claude-launcher/env-template.yaml
elif command -v yq >/dev/null; then yq . .claude-launcher/env-template.yaml >/dev/null; fi
```

Puis :
- `PRIVATE/gitconfig` absent → `mkdir -p PRIVATE && cp TEMPLATE_claude/templates/launcher/gitconfig PRIVATE/gitconfig`
  (present : jamais touche) ; `git check-ignore -q PRIVATE/gitconfig` doit reussir.
- `.gitignore` : chaque dossier derive (§3) doit etre ignore — `git check-ignore -q <chemin>/ || echo "/<chemin>/" >> .gitignore`
  (`node_modules/`, `.venv/` generiques deja presents : rien a ajouter).
- `env.yaml` absent → **ne pas le creer** (`env-template.yaml` suffit au launcher, qui cree lui-meme un squelette).
  Present → **jamais modifie** (hors migration, §5).

## 4bis. Forme canonique JSON (`env-template.json`, launcher ≥ v8.2)

Conversion **1:1** de la forme YAML du §4 — memes cles, memes valeurs, memes regles de determinisme (meme stack = fichier
identique a l'octet pres) :

1. **Pas d'en-tete** (JSON n'a pas de commentaire) : `env-template.json` est reconnu comme propriete du template par son
   nom et par `launcher_env.file`. Aucune cle `_comment`, aucune date.
2. **Cles** dans l'ordre `image`, `packages`, `packages_by_manager`, `setup`, `watch`, `on_start` ; cle vide omise ;
   jamais `local`, `mounts` ni `prefer` (§1). `packages_by_manager` : `apt`, `dnf`, `apk`.
3. **Listes de valeurs** (`packages`, valeurs de `packages_by_manager`, `watch`) : tableau sur **une ligne**
   (`["a", "b"]`), sans doublon, trie (`LC_ALL=C sort`).
4. **`setup`** : tableau, un element par etape, dans l'ordre du §4 point 4 (l'ordre des etapes est celui du tableau,
   celui des commandes celui de `run` ; jamais de dictionnaire `{ "nom": [...] }`, dont le JSON ne garantit pas l'ordre).
   Etape d'une ligne : **chaine**. Etape de plusieurs lignes (bloc `|` du YAML), selon la version du launcher (§ en tete) :
   - **≥ v8.2.4** : objet, cles `name` puis `run`, une par ligne ; `run` = les lignes du bloc, dans l'ordre, sans ligne
     vide finale, **un element par ligne** (exception a la regle du point 3) ; `name` **fixe** (determinisme), tire du tableau ci-dessous :

     | Etape | `name` |
     |-------|--------|
     | Node (§2.2) | `Node <V>` |
     | Go (§2.2) | `Go <V>` |
     | Autre etape multi-lignes de la stack (Etape 5d) | `<outil> <version>` si elle installe un outil, sinon `<verbe> <objet>` court, fige dans la reference de la stack |

   - **v8.2.0 – v8.2.3** (version inconnue : forme deja presente, a defaut celle-ci — tableau en tete) : **une chaine d'une ligne**, chaque ligne du bloc entre accolades,
     jointes par ` && ` : `{ V=1.23.4; A=$(uname -m | sed '…'); } && { [ … ] || { …; }; } && { ln -sf …; }`. Chaque ligne du
     bloc doit donc etre une commande complete (vrai pour les etapes du §2.2 ; a respecter pour toute nouvelle etape).

   Exemple (≥ v8.2.4) :
   ```json
   "setup": [
     "git config --global --get-all include.path | grep -qxF \"$PWD/PRIVATE/gitconfig\" || git config --global --add include.path \"$PWD/PRIVATE/gitconfig\"",
     {
       "name": "Go 1.23.4",
       "run": [
         "V=1.23.4; A=$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/')",
         "[ \"$(~/.local/go/bin/go env GOVERSION 2>/dev/null)\" = \"go$V\" ] || { rm -rf ~/.local/go; curl -fsSL https://go.dev/dl/go$V.linux-$A.tar.gz | tar -xz -C ~/.local; }",
         "ln -sf ~/.local/go/bin/go ~/.local/go/bin/gofmt ~/.local/bin/"
       ]
     },
     "(cd server-go && go mod download)"
   ]
   ```
   Les etapes d'une ligne restent des chaines : un projet sans etape multi-lignes garde un `env-template.json` identique
   a l'octet pres (aucun rejeu du `setup` au passage au nouveau format).
5. Indentation 2 espaces, `\n` final, pas d'espace en fin de ligne, `ensure_ascii` desactive (UTF-8 lisible).
6. Ecriture seulement si le contenu change (`cmp`), puis controle de syntaxe : `jq . .claude-launcher/env-template.json`
   (`python3 -m json.tool` a defaut).

Conversion d'un `env-template.yaml` existant (projet passant a un launcher ≥ v8.2) : **ne pas convertir le fichier** —
le **regenerer** pour la stack actuelle (§4bis) puis supprimer `env-template.yaml` et mettre
`project-config.json` → `launcher_env.file` = `env-template.json`. `env.yaml` n'est pas touche (le launcher le convertit).

Changement de version du launcher (passage a ≥ v8.2.4, ou version devenue connue) : rien de particulier, `env-template.json`
est **regenere** pour la forme d'etape de la version detectee (§ en tete) et reecrit seulement s'il change (`cmp`) — une
etape multi-lignes passe de la chaine (ou de la forme d'une ligne) a l'objet, ce qui rejoue le `setup` une fois.

## 4ter. Migration des etapes de `env.json` (projet) vers la forme `{ name, run }`

`env.json` est la propriete du projet : le template ne le reecrit pas de lui-meme. Comme pour la migration du §5, il
**propose** la conversion, montre le diff et attend la confirmation. Jouee par l'Etape 9c (re-init) ou l'Etape d1j.

**Conditions** (toutes) : launcher **≥ v8.2.4** detecte (`claude-launcher-ng2 version` ; jamais sur une version inconnue
ou plus ancienne, qui refuserait un objet dans `setup`) ; `.claude-launcher/env.json` present ; au moins une etape de
`setup` ou `on_start` est une **chaine contenant un saut de ligne** ailleurs qu'en fin de chaine.

**Conversion** de chaque chaine multi-lignes (les autres elements — chaines d'une ligne, objets deja convertis — et
toutes les autres cles restent tels quels, dans le meme ordre) :
- `run` = les lignes de la chaine, dans l'ordre, sans saut de ligne final ; les lignes vides interieures sont gardees
  (un heredoc en depend) : le script execute est **le meme a l'octet pres**, seul le nom s'ajoute.
- `name` = le texte d'une premiere ligne de commentaire (`# Installation de toto` → `Installation de toto`, ligne
  retiree de `run`), sinon les 60 premiers caracteres de la premiere ligne.

```bash
F=.claude-launcher/env.json; NEW=$(mktemp)
jq --indent 2 '
  def step: sub("\n+$"; "") | split("\n") as $l
    | if ($l[0] | test("^\\s*#")) then {name: ($l[0] | sub("^\\s*#+\\s*"; "")), run: $l[1:]}
      else {name: ($l[0] | .[0:60]), run: $l} end;
  def conv: map(if type == "string" and test("\n[^\n]") then step else . end);
  (if has("setup") then .setup |= conv else . end)
  | (if has("on_start") then .on_start |= conv else . end)' "$F" > "$NEW"
diff <(jq . "$F") "$NEW"   # diff a montrer dans la question ; aucune difference → rien a proposer
```

```
AskUserQuestion : "Étapes multi-lignes de .claude-launcher/env.json (projet) au format { name, run } de
Claude-Launcher ≥ v8.2.4 — <N> étape(s) : <noms proposés> ? (même script exécuté ; le launcher redemandera
l'approbation de l'environnement, fichier modifié)"
- Convertir (Recommande) — ecrit env.json (jq, JSON valide verifie) ; launcher_env.steps_migrated = <date>
- Plus tard — rien n'est modifie ; nouvelle proposition au prochain passage
(Autre : corriger un nom proposé)
```

Apres conversion : `jq -e . "$F" >/dev/null` doit reussir (sinon restaurer l'original et le signaler). La mise en forme
du fichier est celle de `jq --indent 2` (JSON sans commentaire : rien d'autre n'est perdu).

**Launcher v8.2.0 – v8.2.3** avec une etape multi-lignes dans `env.json` : ne **rien** convertir (une conversion en une
ligne n'est pas sure pour un script quelconque — heredoc, `if` sur plusieurs lignes) ; signaler
`⚠ env.json : <N> étape(s) multi-lignes exécutée(s) ligne par ligne par Claude-Launcher <version> (bug corrigé en
v8.2.4, #437) — mettre à jour le launcher`. `env.yaml` (projet encore en YAML) : jamais touche ici — le launcher ≥ v8.2
le convertit en `env.json`, la migration sera proposee au passage suivant.

## 5. Migration d'un projet existant

Concerne un projet dont `env.yaml` etait genere par le template : `project-config.json` → `launcher_env.status` =
`managed` sans `launcher_env.file` (convention anterieure, fusion additive dans `env.yaml`). Jouee par l'Etape d1j
(option d) ou l'Etape 9c (re-init).

1. **G** = `env-template.yaml` genere pour la stack actuelle (§4) ; **E** = `env.yaml` actuel.
2. Retirer de E chaque element present dans G : paquets, entrees de `packages_by_manager` (par gestionnaire),
   etapes `setup` / `on_start` **identiques au texte pres** (espaces de fin et forme `- |` / une ligne normalisees),
   `watch`, `mounts` de meme `path` **et** meme `ro`. Une liste videe disparait. **`local`** : retirer aussi chaque chemin
   qui est un dossier derive du §3 (`node_modules`, `.venv`, `venv`, `target`, y compris en sous-dossier) — genere par
   une version anterieure du template, il n'a plus d'equivalent dans G et ferait refuser l'ouverture sur un backend
   d'utilisateur ; un autre chemin `local` (ajout manuel) est garde et signale (« refuse sur un backend d'utilisateur »).
3. `image` : egale dans E et G → retiree de E ; differente → **gardee** dans E (choix explicite du projet ou du
   launcher, elle l'emporte) et signalee.
4. Le reste de E (ajouts manuels, `prefer`, commentaires de l'utilisateur) reste dans `env.yaml` — edition du texte
   (Edit), jamais de reserialisation YAML. L'ancienne ligne d'en-tete du template
   (`# Contenu propose par /init-project (stack)...`) est retiree. S'il ne reste rien d'utile, remplacer le fichier
   par le **squelette** (ne pas le supprimer) :
   ```yaml
   # Ajouts propres au projet — fusionnés par Claude-Launcher ≥ v5.5.0 après .claude-launcher/env-template.yaml
   # (généré par le template, ne pas le modifier). Un projet ne peut pas retirer un élément du template.
   # image: docker.io/library/debian:12   # remplace celle du template
   # packages: []
   # setup: []
   # prefer: podman
   ```
5. **Montrer le diff des deux fichiers** (`env-template.yaml` cree, `env.yaml` allege) et demander confirmation :
   ```
   AskUserQuestion : "Migration de l'environnement conteneur : env-template.yaml (template) + env.yaml (projet) —
   nécessite Claude-Launcher ≥ v5.5.0 (une version antérieure ignore env-template.yaml : le projet perdrait
   l'environnement de sa stack, voire repasserait sur l'hôte) ?"
   - Migrer (Recommande si Claude-Launcher ≥ v5.5.0) — ecrit les deux fichiers ; launcher_env.migrated = <date>
   - Plus tard — rien n'est modifie (ni env.yaml ni env-template.yaml) ; nouvelle proposition au prochain passage
   ```
6. **Ne jamais perdre une etape** : etape proche mais pas identique (meme outil, autre version ou option) → laissee
   dans `env.yaml` et signalee `⚠ setup « <debut> » garde dans env.yaml (differe du template)` — elle s'ajoutera a
   celle du template (a nettoyer par l'utilisateur).

Version du launcher : `claude-launcher-ng2 version` si la commande existe (hote), sinon inconnue (le dire dans la
question, sans recommander « Migrer » d'office).

## 6. Cas d'essai

| Cas | Depart | Attendu |
|-----|--------|---------|
| Projet neuf | Pas de `.claude-launcher/` | `env-template.yaml` seul (socle + stack), `env.yaml` **non cree**, `PRIVATE/gitconfig` cree ; `launcher_env` = `{status: managed, file: env-template.yaml, updated}` |
| Projet existant a migrer | `env.yaml` genere (`managed`, sans `file`) + `setup: [make tools]` ajoute a la main + `image: ubuntu:24.04` (F2) | `env-template.yaml` cree ; `env.yaml` = `image: ubuntu:24.04` (signalee, differente) + `make tools` ; etapes du template retirees ; `migrated` pose |
| Launcher ≥ v8.2, projet neuf | Pas de `.claude-launcher/`, `claude-launcher-ng2 version` = 8.2.0 | `env-template.json` (forme §4bis), pas de `env-template.yaml` ; `launcher_env.file` = `env-template.json` |
| Launcher passe a ≥ v8.2 | `env-template.yaml` present, `launcher_env.file` = `env-template.yaml` | `env-template.json` regenere, `env-template.yaml` supprime, `launcher_env.file` mis a jour ; `env.yaml` non touche |
| Launcher < v8.2 ou version inconnue | `env-template.yaml` present | Format YAML conserve (aucune conversion) |
| Launcher ≥ v8.2.4, stack Go | `env-template.json` avec l'etape Go en chaine multi-lignes | Regenere : etape Go en objet `{ "name": "Go 1.23.4", "run": [3 lignes] }`, etapes d'une ligne inchangees ; reecrit (`cmp` different), `setup` rejoue une fois |
| Launcher v8.2.0 – v8.2.3, stack Go | Pas de `env-template.json` ou chaine multi-lignes | Etape Go en **une ligne** `{ …; } && { …; } && { …; }` |
| Version inconnue (passage dans le conteneur) | `env-template.json` avec l'etape Go en objet (ecrit depuis l'hote, launcher 8.2.4) | Objet garde : fichier identique, non reecrit |
| Version inconnue, projet neuf | Pas de `env-template.json` | Etape Go en une ligne (sure sur toutes les versions) ; objet au premier passage avec un launcher ≥ v8.2.4 detecte |
| Launcher ≥ v8.2.4, aucune etape multi-lignes | `env-template.json` a jour | Identique a l'octet pres : non reecrit |
| Migration `env.json` acceptee | Launcher 8.2.4, `env.json` : `setup: ["make tools", "# Outils Rust\nrustup …\ncargo install …"]` | `setup: ["make tools", { "name": "Outils Rust", "run": ["rustup …", "cargo install …"] }]` ; autres cles inchangees ; `launcher_env.steps_migrated` pose |
| Migration `env.json` reportee | Idem, reponse « Plus tard » | `env.json` non touche ; question reposee au prochain passage |
| `env.json` multi-lignes, launcher 8.2.2 | Etape multi-lignes dans `env.json` | Aucune conversion ; `⚠ … mettre à jour le launcher` au message de fin |
| `env.json` deja converti | Objets seulement | Rien a proposer |
| Second passage, stack inchangee | `env-template.yaml` deja a jour | `cmp` identique : **fichier non reecrit** (mtime inchange, aucun rejeu du `setup`) ; `env.yaml` non touche |
| Refus de migration | Comme « a migrer », reponse « Plus tard » | Aucun fichier modifie ; `launcher_env` inchange (pas de `file`) ; question reposee au prochain passage |
| Nouveau manifeste | `web/package.json` + verrou apparus | `env-template.yaml` regenere (ajout `watch`, etape `npm ci` ; `web/node_modules` ignore par git) ; `env.yaml` non touche |
| `env-template` d'une version anterieure avec `local` / `mounts` | Ouverture refusee sur un backend d'utilisateur (« env.local : « local » n'est pas admis… ») | `env-template` regenere **sans** `local` ni `mounts` (diff montre leur retrait), dossiers derives gardes au `.gitignore` ; `env.yaml` non touche — s'il contient lui-meme `local` / `mounts`, le signaler (« a retirer pour un backend d'utilisateur ») sans le modifier |
| `env.yaml` du launcher seul | Squelette ou `image` ecrits par le launcher, `launcher_env` absent | `env-template.yaml` cree ; `env.yaml` **non touche** (pas de migration : il n'etait pas gere par le template) |

Exemple de `env-template.yaml` (Go + React dans `server-go/web/`) :

```yaml
# Généré par le template (/init-project) — NE PAS MODIFIER : réécrit à chaque passage.
# Ajouts propres au projet : .claude-launcher/env.yaml (fusionné par Claude-Launcher ≥ v5.5.0).
image: docker.io/library/debian:12
packages: [jq, nodejs, npm, python3]
packages_by_manager:
  apt: [build-essential, gh]
  dnf: [gcc, gcc-c++, gh, make]
  apk: [build-base, github-cli]
setup:
  - git config --global --get-all include.path | grep -qxF "$PWD/PRIVATE/gitconfig" || git config --global --add include.path "$PWD/PRIVATE/gitconfig"
  - if [ -f .claude/gh-wrapper.sh ]; then install -D -m 755 .claude/gh-wrapper.sh ~/.local/bin/gh; fi
  - |
    V=1.23.4; A=$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/')
    [ "$(~/.local/go/bin/go env GOVERSION 2>/dev/null)" = "go$V" ] || { rm -rf ~/.local/go; curl -fsSL https://go.dev/dl/go$V.linux-$A.tar.gz | tar -xz -C ~/.local; }
    ln -sf ~/.local/go/bin/go ~/.local/go/bin/gofmt ~/.local/bin/
  - (cd server-go && go mod download)
  - (cd server-go/web && npm ci)
watch: [server-go/go.sum, server-go/web/package-lock.json]
```

(`server-go/web/node_modules` : ignore par git, jamais en `local`.)

(Les etapes `setup` forment un seul script lance depuis le projet : `cd` toujours en sous-shell.)
