#!/bin/sh
# Enveloppe de gh — installée en ~/.local/bin/gh (en tête du PATH) par l'étape setup de
# .claude-launcher/env-template.json et par /init-project, depuis .claude/gh-wrapper.sh (généré, gitignoré).
#
# Jeton GitHub, premier trouvé dans cet ordre :
#   1. PRIVATE/$CLAUDE_ENV/github-token   (environnement X : CLAUDE_ENV=X, posé par les tâches PUBLISH/DEPLOY X)
#   2. PRIVATE/GLOBAL/github-token
#   3. $GH_TOKEN
#   4. $GITHUB_TOKEN
# (puis le login enregistré par `gh auth login`, repli natif de gh).
# Vaut pour la CLI gh ET pour git : le credential helper de PRIVATE/gitconfig est `gh auth git-credential`.
# Racine du projet = dépôt principal du dossier courant (worktrees compris : PRIVATE/ y est partagé).
# Hors d'un dépôt git, ou sans fichier github-token : gh se comporte comme d'habitude.

# Vrai binaire gh : premier du PATH qui n'est pas cette enveloppe
me_dir=$(cd "$(dirname "$0")" 2>/dev/null && pwd -P)
real=""
old_ifs=$IFS; IFS=:
for d in $PATH; do
  [ -n "$d" ] || continue
  [ "$(cd "$d" 2>/dev/null && pwd -P)" = "$me_dir" ] && continue
  [ -x "$d/gh" ] && { real="$d/gh"; break; }
done
IFS=$old_ifs
[ -n "$real" ] || { echo "gh : binaire introuvable dans le PATH (hors enveloppe $me_dir/gh)" >&2; exit 127; }

read_token() { [ -s "$1" ] && head -n 1 "$1" | tr -d ' \t\r'; }

if common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null); then
  root=$(dirname "$common")
  tok=""
  [ -n "$CLAUDE_ENV" ] && tok=$(read_token "$root/PRIVATE/$CLAUDE_ENV/github-token")
  [ -n "$tok" ] || tok=$(read_token "$root/PRIVATE/GLOBAL/github-token")
  # Sinon : GH_TOKEN / GITHUB_TOKEN de l'environnement, lus par gh dans cet ordre
  [ -n "$tok" ] && { GH_TOKEN=$tok; export GH_TOKEN; }
fi

exec "$real" "$@"
