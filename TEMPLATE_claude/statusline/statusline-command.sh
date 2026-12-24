#!/bin/bash
#
# Claude Code status line script
# Input: JSON via stdin from Claude Code (https://code.claude.com/docs/en/statusline)
# Deploye par /init-project en .claude/statusline-command.sh (genere, gitignore, ecrase a chaque sync).
# Dependance : python3 (socle des paquets du conteneur, templates/launcher/env-yaml.md §2.0).

# Use actual ESC character for reliable ANSI rendering
E=$'\033'
RESET="${E}[0m"
WHITE="${E}[97m"
BLACK="${E}[30m"
DIM="${E}[2m"

BG_USER="${E}[01;32m"      # bold green (matches PS1 \u@\h color)
BG_CWD="${E}[01;34m"       # bold blue  (matches PS1 \w color)
BG_GIT="${E}[48;5;23m"     # dark teal         — git repo:branch
BG_SESSION="${E}[48;5;17m" # dark navy          — session name
BG_AGENT="${E}[48;5;130m"  # dark orange        — agent name
BG_MODEL="${E}[48;5;237m"  # dark grey          — model name
BG_TEAM="${E}[48;5;54m"    # dark purple        — team name
BG_CTX="${E}[48;5;53m"     # dark magenta       — context usage (fallback)

SEP="${RESET}${DIM} | ${RESET}"

# Read JSON input from stdin
input=$(cat)

# Helper: extract a value from JSON using Python3
json_get() {
    python3 -c "
import sys, json
try:
    data = json.loads(sys.stdin.read())
    keys = '$1'.split('.')
    v = data
    for k in keys:
        if isinstance(v, dict):
            v = v.get(k)
        else:
            v = None
            break
    print(v if v is not None else '', end='')
except Exception:
    print('', end='')
" <<< "$input"
}

# --- 1a. user@host ---
username=$(whoami)
hostname=$(hostname)

# --- 1b. working directory ---
cwd=$(json_get 'workspace.current_dir')
[ -z "$cwd" ] && cwd=$(json_get 'cwd') 

# --- 2. git repo:branch ---
git_info=""
if [ -n "$cwd" ] && git -C "$cwd" --no-optional-locks rev-parse --git-dir >/dev/null 2>&1; then
    repo_name=$(basename "$(git -C "$cwd" --no-optional-locks rev-parse --show-toplevel 2>/dev/null)")
    branch=$(git -C "$cwd" --no-optional-locks branch --show-current 2>/dev/null)
    [ -n "$repo_name" ] && [ -n "$branch" ] && git_info="${repo_name}:${branch}"
    [ -n "$repo_name" ] && [ -z "$branch" ] && git_info="${repo_name}"
fi

# --- 3. model ---
model=$(json_get 'model.display_name')
effort=$(json_get 'effort.level')
# Affichage <modèle>:<effort> (l'effort est absent si le modèle ne le supporte pas)
[ -n "$model" ] && [ -n "$effort" ] && model="${model}:${effort}"

# --- 4. session name ---
session_name=$(json_get 'session_name')

# --- 5b. team name ---
team_name=$(json_get 'team.name')
[ -z "$team_name" ] && team_name=$(json_get 'team_name')
if [ -z "$team_name" ]; then
    team_config=$(ls -t ~/.claude/teams/*/config.json 2>/dev/null | head -1)
    if [ -n "$team_config" ]; then
        team_name=$(python3 -c "import json,sys; d=json.load(open('$team_config')); print(d.get('name',''),end='')" 2>/dev/null)
    fi
fi

# --- 6. context usage ---
context_info=""
used=$(json_get 'context_window.used_percentage')
remaining=$(json_get 'context_window.remaining_percentage')

# Determine dynamic background color based on % used
# Thresholds: 0-40% green, 40-60% yellow-green, 60-75% orange, 75-90% dark orange, 90-100% red
if [ -n "$used" ]; then
    used_int=$(printf '%.0f' "$used")
    if   [ "$used_int" -ge 90 ]; then BG_CTX_DYN="${E}[38;2;255;255;255m${E}[48;2;170;0;0m"     # red
    elif [ "$used_int" -ge 75 ]; then BG_CTX_DYN="${E}[38;2;255;255;255m${E}[48;2;204;51;0m"    # dark orange
    elif [ "$used_int" -ge 60 ]; then BG_CTX_DYN="${E}[38;2;255;255;255m${E}[48;2;204;102;0m"   # orange
    elif [ "$used_int" -ge 40 ]; then BG_CTX_DYN="${E}[38;2;255;255;255m${E}[48;2;122;122;0m"   # yellow-green
    else                               BG_CTX_DYN="${E}[38;2;255;255;255m${E}[48;2;26;122;26m"   # green
    fi
else
    BG_CTX_DYN="${E}[38;2;255;255;255m${E}[48;5;53m"  # fallback: dark magenta
fi

# Build mini progress bar (10 chars wide): filled = ▓, empty = ░
if [ -n "$used" ]; then
    used_int=$(printf '%.0f' "$used")
    filled=$(( used_int / 10 ))
    [ "$filled" -gt 10 ] && filled=10
    empty=$(( 10 - filled ))
    bar=""
    for i in $(seq 1 $filled); do bar="${bar}▓"; done
    for i in $(seq 1 $empty);  do bar="${bar}░"; done
fi

if [ -n "$used" ] && [ -n "$remaining" ]; then
    used_fmt=$(printf '%.1f' "$used")
    rem_fmt=$(printf '%.1f' "$remaining")
    context_info="${bar} ${used_fmt}% used "
fi

# --- Build fields (always shown, empty = 2 spaces) ---
f_user="${BG_USER}${WHITE} ${username}@${hostname}:${RESET}"
cwd_disp="$cwd"; [ ${#cwd} -gt 20 ] && cwd_disp="${cwd: -20}"
f_cwd="${BG_CWD}${WHITE}${cwd_disp} ${RESET}"
f_git="${BG_GIT}${WHITE} ${git_info:-  } ${RESET}"
f_session="${BG_SESSION}${WHITE} ${session_name:-  } ${RESET}"
f_team="${BG_TEAM}${WHITE} ${team_name:-  } ${RESET}"
f_agent="${BG_AGENT}${BLACK} ${agent_display:-  } ${RESET}"
f_model="${BG_MODEL}${WHITE} ${model:-  } ${RESET}"
f_ctx="${BG_CTX_DYN} ${context_info:-  } ${RESET}"

# Output single line using printf %s (no format interpretation of content)
printf '%s' "${f_user}${f_cwd}${SEP}${f_git}${SEP}${f_model}${SEP}${f_ctx}"
