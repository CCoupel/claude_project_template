import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Issue, Usage, UsageLevelWindow, View } from '../types'
import { CLOSED, FINISHED, PHASES, allocate, buildLotTree, buildPrs, buildUsage, buildView, currentUnit, finishedCount, formatReset, levelDisplay, matchLevel, groupByPhase, isExpanded, isStateOpen, stateToggleKey, isConsistent, isGhPrCommand, isTeammateSession, mergeHeaders, nextUsageWait, parseAccountUsage, parseUsageLevels, parseGhIssueCommand, parseRetryAfter, parseUsageRefreshSec, parseUsageWait, usageBar, usageCacheDecision, usageCachePath, usageLevelsPath, usageColor, usageErrMtime, usageFailureAction, usageThresholds, usageWaitMessage } from './lib'
import type { Expectation, LotNode, LotStatus, LotUnit } from './lib'

const PANE = 'milestone-panel'
// États non démarrés : ░ dans les barres (milestone, lot, sous-lot).
const NOT_STARTED = ['SANS PHASE', 'PLANNING', 'PLAN A VALIDER', 'PRET']
const RETRY_MS = 15_000

const empty: View = { current: null, issues: [], closed: [], lotTitles: {}, byMilestone: {}, milestones: [], prs: [], colors: {}, isReleasing: false, updatedAt: 0, error: null }
const view = atom({ plugin: 'milestone-panel', key: 'view' } as const, empty)
// Lots / sous-lots dépliés ou repliés à la main (clé `<milestone>|<LOT-n>`) ; remis à zéro par /panel-milestone.
const expanded = atom({ plugin: 'milestone-panel', key: 'expanded' } as const, {} as Record<string, boolean>)
const noUsage: Usage = { windows: [], source: null, updatedAt: 0, error: null }
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const USAGE_THROTTLE_MS = 20_000
// Cache partagé : seuils dérivés de `USAGE_REFRESH_SEC` du launcher v4 (~/.config/claude-launcher.conf), repli 5 min
// (fichier absent dans un conteneur Claude-Launcher v5).
let cachePath: string | null | undefined
let lastUsageAt = 0
const usage = atom({ plugin: 'milestone-panel', key: 'usage' } as const, noUsage)
// Niveaux de couleur / épuisement calculés par Claude-Launcher ≥ 6.8.1 (`usage-levels.json`) ; null = sans fichier valide
// (absent, schéma inconnu, périmé) → date de renew neutre et aucun texte d'épuisement : le panneau ne calcule rien.
const levels = atom({ plugin: 'milestone-panel', key: 'levels' } as const, null as UsageLevelWindow[] | null)

let pending: { cancel: () => void } | null = null
let expected: Expectation[] = []
let isRunning = false
let retries = 0
let isTeammate = false
let lastRefreshAt = 0
const THROTTLE_MS = 20_000

const WALK_ANCESTORS = 'p=$$; n=0; while [ "$p" -gt 1 ] && [ $n -lt 12 ]; do tr "\\\\0" " " < /proc/$p/cmdline 2>/dev/null; echo; p=$(awk "/^PPid:/{print \\$2}" /proc/$p/status 2>/dev/null); [ -n "$p" ] || break; n=$((n+1)); done'

async function detectTeammate($: any) {
  const env = await Promise.all([
    $.env.get('CLAUDE_CODE_AGENT_ID'),
    $.env.get('CLAUDE_CODE_AGENT_NAME'),
    $.env.get('CLAUDE_CODE_TEAM_NAME'),
  ])
  // Les teammates (teammateMode tmux) n'ont aucune variable d'environnement d'agent : seul le processus
  // `claude` porte --agent-name/--team-name, et il peut y avoir des shells intermédiaires avant lui.
  // On remonte donc toute la chaîne des ancêtres (12 niveaux max).
  const res = await $.process.run(['sh', '-c', WALK_ANCESTORS])
  return isTeammateSession(env, res.exitCode === 0 ? res.stdout : '')
}

// Consommation du compte : la même source que la page « Utilisation » du site (session, semaine, et limites
// hebdomadaires par modèle comme Fable), endpoint `/api/oauth/usage`. Pour ne pas multiplier les appels (launcher +
// un panneau par projet, chacun dans son conteneur), un cache est partagé : `$CLAUDE_CONFIG_DIR/claude-launcher-cache/
// usage.json` (stockage commun à l'hôte et aux conteneurs, launcher v5), sinon `${XDG_CACHE_HOME:-~/.cache}/claude-launcher/
// usage.json` (launcher v4). Le launcher l'alimente toutes les `USAGE_REFRESH_SEC` s. Le panneau le lit ; il n'appelle
// l'endpoint lui-même (credential tenu par l'hôte : $.session.authorize → $.http.fetch, le secret ne transite jamais par
// le mod) que si le cache manque ou a plus de 1,5 × cet intervalle (5 min × 1,5 à défaut de config), et l'y réécrit.
// Un échec noté par quiconque (`.err` : 429, token expiré) suspend les appels tant que `now < mtime(.err) + backoff` — un
// `.err` daté dans le futur (attente progressive du launcher après un 429) compte, et n'est jamais raccourci : sur un 429,
// même progression que le launcher (`.wait` : 5, 10, 20 puis 30 min, Retry-After respecté, `.err` daté de
// now + attente − 5 min). À défaut de données du compte (clé API, passerelle, hors ligne), les en-têtes de la dernière
// réponse ($.session.usage().rateLimits). Relue au démarrage, à chaque reload, toutes les minutes, et après chaque mesure
// du moteur (20 s mini entre deux).
async function statMtime($: any, path: string) {
  const s = await $.fs.stat(path).catch(() => null)
  return s && s.kind === 'file' && s.size > 0 ? (s.mtimeMs as number) : null
}

async function refreshUsage($: any, isForced = false) {
  try {
    await refreshUsageData($, isForced)
  } finally {
    await refreshLevels($).catch(() => undefined)
  }
}

/** Relit `usage-levels.json` (même dossier que `usage.json`) ; valide seulement si `source_mtime` suit l'mtime de `usage.json`. */
async function refreshLevels($: any) {
  const usageAt = cachePath ? await statMtime($, cachePath) : null
  const parsed = cachePath && usageAt !== null
    ? await $.fs.read(usageLevelsPath(cachePath)).then((t: string) => parseUsageLevels(JSON.parse(t), usageAt)).catch(() => null)
    : null
  await update($, levels, () => parsed)
}

async function refreshUsageData($: any, isForced = false) {
  const now = await $.clock.now()
  if (!isForced && now - lastUsageAt < USAGE_THROTTLE_MS) return
  lastUsageAt = now
  if (cachePath === undefined)
    cachePath = usageCachePath(await $.env.get('XDG_CACHE_HOME'), await $.env.get('HOME'), await $.env.get('CLAUDE_CONFIG_DIR'))
  let error = 'pas de credential OAuth (clé API, passerelle ou non connecté)'
  if (cachePath) {
    const [cacheAt, errAt] = await Promise.all([statMtime($, cachePath), statMtime($, `${cachePath}.err`)])
    const { freshMs, backoffMs } = usageThresholds(await usageRefreshSec($))
    const decision = usageCacheDecision(cacheAt, errAt, now, freshMs, backoffMs)
    if (decision === 'cache') {
      const parsed = await $.fs.read(cachePath).then((t: string) => parseAccountUsage(JSON.parse(t), cacheAt!)).catch(() => null)
      if (parsed && parsed.windows.length > 0) {
        await update($, usage, () => parsed)
        return
      }
    } else if (decision === 'backoff') {
      error = (await $.fs.read(`${cachePath}.err`).catch(() => '')) || 'échec récent de l’endpoint'
      return fallbackUsage($, now, error)
    }
  }
  try {
    const auth = await $.session.authorize()
    if (auth?.kind === 'bearer') {
      const res = await $.http.fetch(USAGE_URL, { auth: auth.handle, headers: { 'anthropic-beta': 'oauth-2025-04-20', Accept: 'application/json' } })
      const parsed = res.ok ? parseAccountUsage(JSON.parse(res.text), now) : null
      if (parsed && parsed.windows.length > 0) {
        await update($, usage, () => parsed)
        // Données fraîches mises à disposition du launcher et des autres projets ; `.wait` supprimé, `.err` vidé.
        if (cachePath) {
          await $.fs.write(cachePath, res.text).catch(() => undefined)
          await clearWait($, `${cachePath}.wait`)
          if (await statMtime($, `${cachePath}.err`)) await $.fs.write(`${cachePath}.err`, '').catch(() => undefined)
        }
        return
      }
      error = res.ok ? 'réponse sans tableau `limits`'
        : res.status === 401 || res.status === 403 ? 'non authentifié — lancer claude puis /login'
        : `endpoint indisponible (HTTP ${res.status})`
      // Échec partagé : les autres sessions et le launcher patientent au lieu de réessayer chacun. Une attente déjà
      // posée dans le futur (launcher ou autre panneau) n'est jamais raccourcie : `.err` est laissé tel quel.
      if (cachePath) {
        const action = usageFailureAction(await statMtime($, `${cachePath}.err`), now, res.status)
        if (action === 'keep') error = (await $.fs.read(`${cachePath}.err`).catch(() => '')) || error
        else if (action === 'wait') error = await recordWait($, cachePath, now, res.headers?.['retry-after'])
        else await $.fs.write(`${cachePath}.err`, error).catch(() => undefined)
      } else if (res.status === 429) error = usageWaitMessage(now, nextUsageWait(null, parseRetryAfter(res.headers?.['retry-after'], now)))
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }
  await fallbackUsage($, now, error)
  // Nouvel essai rapide après un échec (le throttle normal attend 20 s, le timer une minute) ; le backoff partagé
  // le transforme en simple relecture du cache tant que l'échec est récent.
  $.clock.after(5_000, () => void refreshUsage($, true).catch(() => undefined))
}

// `USAGE_REFRESH_SEC` du launcher v4 ; absent (conteneur v5, pas de launcher) → repli dans usageThresholds.
async function usageRefreshSec($: any) {
  const home = await $.env.get('HOME')
  const conf = home ? await $.fs.read(`${home}/.config/claude-launcher.conf`).catch(() => null) : null
  return parseUsageRefreshSec(conf)
}

// 429 : même progression que le launcher — `.wait` lu (5 min sans précédent), doublé, plafonné à 30 min, Retry-After
// respecté ; `.wait` écrit, `.err` écrit puis daté de now + attente − 5 min (le launcher attend mtime(.err) + 5 min).
async function recordWait($: any, cachePath: string, now: number, retryAfter: string | undefined) {
  const prev = parseUsageWait(await $.fs.read(`${cachePath}.wait`).catch(() => null))
  const wait = nextUsageWait(prev, parseRetryAfter(retryAfter, now))
  const message = usageWaitMessage(now, wait)
  await $.fs.write(`${cachePath}.wait`, String(wait)).catch(() => undefined)
  await $.fs.write(`${cachePath}.err`, message).catch(() => undefined)
  const at = Math.floor(usageErrMtime(now, wait) / 1000)
  await $.process.run(['touch', '-m', '-d', `@${at}`, `${cachePath}.err`]).catch(() => undefined)
  return message
}

// Succès : `.wait` supprimé (la progression repart de 5 min) ; vidé s'il n'est pas supprimable (`statMtime` ignore un fichier vide).
async function clearWait($: any, path: string) {
  if (!(await $.fs.exists(path).catch(() => false))) return
  const res = await $.process.run(['rm', '-f', path]).catch(() => null)
  if (!res || res.exitCode !== 0 || (await $.fs.exists(path).catch(() => false))) await $.fs.write(path, '').catch(() => undefined)
}

// Repli sur les en-têtes de la dernière réponse — sans jamais effacer des fenêtres du compte déjà obtenues
// (la limite par modèle, ex. Fable, n'y figure pas) : on les garde et on note l'échec.
async function fallbackUsage($: any, now: number, error: string) {
  const u = await $.session.usage()
  const limits = u.rateLimits ?? []
  await update($, usage, prev =>
    prev && prev.source === 'account' && prev.windows.length > 0
      ? mergeHeaders(prev, limits, now, error)
      : { ...buildUsage(limits, now), error },
  )
}

async function gh($: any, argv: string[]) {
  const res = await $.process.run(['gh', ...argv])
  if (res.exitCode !== 0) throw new Error(res.stderr.trim() || `gh exit ${res.exitCode}`)
  return JSON.parse(res.stdout)
}

async function refresh($: any) {
  pending = null
  if (isRunning) return
  isRunning = true
  try {
    const [ms, issues, labels] = await Promise.all([
      gh($, ['api', 'repos/{owner}/{repo}/milestones?state=open&per_page=100']),
      gh($, [
        'issue', 'list', '--state', 'open', '--limit', '500',
        '--json', 'number,title,labels,milestone',
      ]),
      gh($, ['label', 'list', '--limit', '200', '--json', 'name,color,description']),
    ])
    const now = await $.clock.now()
    lastRefreshAt = now
    const colors = Object.fromEntries(labels.map((l: any) => [l.name, l.color]))
    const descriptions = Object.fromEntries(labels.map((l: any) => [l.name, l.description ?? '']))
    let next = buildView(ms, issues, now, colors, [], descriptions)
    // Issues fermées du milestone en cours : les lots livrés restent dans l'arbre.
    if (next.current) {
      const closed = await gh($, [
        'issue', 'list', '--state', 'closed', '--milestone', next.current, '--limit', '500',
        '--json', 'number,title,labels,milestone',
      ])
      next = buildView(ms, issues, now, colors, closed, descriptions)
    }
    // PR ouvertes : seulement quand aucun milestone n'est en cours (rien d'autre à suivre dans le panneau).
    if (!next.current)
      next.prs = buildPrs(await gh($, ['pr', 'list', '--state', 'open', '--limit', '50', '--json', 'number,title,headRefName,isDraft,reviewDecision']))
    await update($, view, () => next)
    if (expected.length > 0) {
      const isOk = isConsistent(issues, expected)
      if (isOk || retries >= 1) {
        expected = []
        retries = 0
      } else {
        retries += 1
        pending?.cancel()
        pending = $.clock.after(RETRY_MS, () => void refresh($))
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await update($, view, v => ({ ...v, error: message }))
  } finally {
    isRunning = false
  }
}

export const register: Register = (on, options) => {
  const delayMs = Math.max(1, Number(options.propagationDelaySec ?? 10)) * 1000
  const everyMs = Math.max(30, Number(options.refreshIntervalSec ?? 60)) * 1000
  const warnPercent = Number((options as any).warnPercent ?? 70)

  on('session.start', async ($, e, next) => {
    // Panneau réservé au team-leader : une session de teammate ne l'ouvre ni ne le rafraîchit.
    isTeammate = await detectTeammate($).catch(() => false)
    if (isTeammate) return next(e)
    await $.command.register({
      name: 'panel-milestone',
      description: 'Ouvre ou recharge le panneau des issues du milestone en cours',
    })
    void $.ui.open({ id: PANE, title: 'Milestone' })
    void refresh($)
    void refreshUsage($, true).catch(() => undefined)
    $.clock.every(everyMs, () => void refresh($))
    $.clock.every(60_000, () => void refreshUsage($, true).catch(() => undefined))
    return next(e)
  })

  // Mesure poussée par le moteur après chaque tour : relecture (throttlée) de la consommation.
  on('session.measure', async ($, e, next) => {
    if (!isTeammate) void refreshUsage($).catch(() => undefined)
    return next(e)
  })

  // /panel-milestone = reload : état remis à zéro, panneau rouvert, GitHub relu (attendu), redessin forcé.
  on('command.run', { command: 'panel-milestone' }, async $ => {
    if (isTeammate) return { text: 'Panneau réservé au team-leader.' }
    pending?.cancel()
    pending = null
    expected = []
    retries = 0
    lastRefreshAt = 0
    await update($, view, () => empty)
    await update($, expanded, () => ({}))
    await $.ui.open({ id: PANE, title: 'Milestone' })
    await Promise.all([refresh($), refreshUsage($, true).catch(() => undefined)])
    $.ui.invalidate('ui.render')
    const v = await read($, view)
    const u = await read($, usage)
    const lv = await read($, levels)
    const now = await $.clock.now()
    const levelText = (w: Usage['windows'][number]) => {
      const m = lv ? matchLevel(lv, w) : null
      return m ? `, ${levelDisplay(m, now).text}` : ''
    }
    const conso = u.windows.length === 0
      ? 'consommation : aucune limite rapportée'
      : `consommation (${u.source === 'account' ? 'compte' : 'en-têtes'}${u.error ? `, dernier échec endpoint compte : ${u.error}` : ''}) : ${u.windows.map(w => `${w.label} ${Math.round(w.percentUsed)} % (${formatReset(w.resetsAt, now) || '?'}, \`${w.kind}\`${levelText(w)})`).join(', ')}`
    if (v.error) return { text: `Panneau milestone rechargé — erreur de lecture GitHub : ${v.error} ; ${conso}.` }
    const what = v.current
      ? `milestone ${v.current}${v.isReleasing ? ' (publication)' : ''}, ${v.issues.length} issue(s) ouverte(s)`
      : `${v.milestones.length} milestone(s) ouvert(s), aucun en cours, ${v.prs.length} PR ouverte(s)`
    return { text: `Panneau milestone rechargé : ${what} ; ${conso}.` }
  })

  // Les labels de phase sont posés par le teamleader via `gh issue edit` (GITHUB.md §9) :
  // on relit GitHub après un délai de propagation, relancé à chaque nouvelle commande.
  // Les appels faits par des sous-agents ne sont peut-être pas vus : le timer périodique couvre.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (isTeammate) return ran
    const command = String((e as { command?: string }).command ?? '')
    const found = parseGhIssueCommand(command)
    if (isGhPrCommand(command) && found.length === 0) {
      pending?.cancel()
      pending = $.clock.after(delayMs, () => void refresh($))
    } else if (found.length > 0) {
      expected = [...expected, ...found]
      retries = 0
      pending?.cancel()
      pending = $.clock.after(delayMs, () => void refresh($))
    } else if ((await $.clock.now()) - lastRefreshAt > THROTTLE_MS && !pending) {
      // Labels posés par un sous-agent : sa commande n'est pas toujours vue, on relit après toute commande Bash.
      pending = $.clock.after(delayMs, () => void refresh($))
    }
    return ran
  })

  // Le teamleader délègue la pose des labels (deployer) par SendMessage / Agent : on relit
  // peu après chaque délégation, puis une seconde fois pour laisser l'agent finir.
  for (const tool of ['SendMessage', 'Agent'] as const) {
    on('tool.call', { tool }, async ($, e, next) => {
      const ran = await next(e)
      if (isTeammate || (e as { agentId?: string }).agentId) return ran
      pending?.cancel()
      pending = $.clock.after(delayMs, () => {
        void refresh($)
        pending = $.clock.after(delayMs * 3, () => void refresh($))
      })
      return ran
    })
  }

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const v = await read($, view)
    const u = await read($, usage)
    const lv = await read($, levels)
    const now = await $.clock.now()
    // Largeur du corps du panneau (hors cadre), pas celle du terminal : la barre s'adapte à la fenêtre.
    const columns =
      (e.props as { bodyColumns?: number } | undefined)?.bodyColumns ??
      (e.viewport as { columns?: number } | undefined)?.columns ??
      40
    // Le texte long est tronqué par le panneau lui-même, à sa vraie largeur.
    const T = (props: Record<string, unknown>, text: string) => (
      <Text wrap="truncate-end" {...props}>{text}</Text>
    )

    // Premières lignes : consommation du compte, une ligne par fenêtre de quota « Libellé  barre  %  réinit. ».
    // La barre prend la largeur disponible (libellé + « 100 % » + réinitialisation la plus longue réservés).
    const USAGE_W = Math.max(...u.windows.map(w => w.label.length), 0)
    const RESET_W = Math.max(...u.windows.map(w => formatReset(w.resetsAt, now).length), 0)
    const BAR_W = Math.max(8, Math.min(40, columns - USAGE_W - RESET_W - 10))
    const usageBlock = u.windows.length > 0 && (
      <Box flexDirection="column" marginBottom={1}>
        {u.windows.map(w => {
          const c = usageColor(w.percentUsed, warnPercent, w.severity)
          const b = usageBar(w.percentUsed, BAR_W)
          const reset = formatReset(w.resetsAt, now)
          const m = lv ? matchLevel(lv, w) : null
          const ex = m ? levelDisplay(m, now) : null
          return (
            <Text wrap="truncate-end">
              <Text bold>{w.label.padEnd(USAGE_W + 1)}</Text>
              <Text color={c}>{'█'.repeat(b.filled)}</Text>
              <Text dimColor>{'░'.repeat(b.empty)}</Text>
              <Text bold color={c}>{` ${String(Math.round(w.percentUsed)).padStart(3)} %`}</Text>
              {reset !== '' && <Text color={ex?.color} dimColor={!ex?.color}>{`  ${reset}`}</Text>}
              {ex && <Text bold={ex.alert} color={ex.alert ? 'red' : undefined} dimColor={!ex.alert}>{`  ${ex.text}`}</Text>}
            </Text>
          )
        })}
      </Box>
    )

    if (v.updatedAt === 0 && !v.error)
      return (
        <Box flexDirection="column">
          {usageBlock}
          <Text dimColor>Chargement…</Text>
        </Box>
      )

    const hex = (label: string, fallback: string) =>
      v.colors[label] ? `#${v.colors[label]}` : fallback
    const phaseColor = (phase: string) =>
      phase === 'SANS PHASE' ? 'gray' : phase === CLOSED ? '#a371f7' : hex(phase, 'white')
    // Ordre de développement : fermées, puis phases du plus avancé au moins avancé, puis non démarrées.
    const ORDER = [...PHASES].reverse()
    const progress = (closed: number, byPhase: Record<string, number>, notStarted: number) => {
      const segs = [
        // Violet de GitHub pour « closed » : distinct du label DONE (vert).
        { label: 'fermées', n: closed, color: '#a371f7' },
        ...ORDER.filter(p => (byPhase[p] ?? 0) > 0).map(p => ({
          label: p,
          n: byPhase[p] ?? 0,
          color: phaseColor(p),
        })),
        { label: 'non démarrées', n: notStarted, color: 'gray' },
      ]
      const total = segs.reduce((a, x) => a + x.n, 0)
      const width = Math.max(8, Math.min(30, columns - 16))
      const cells = allocate(segs.map(x => x.n), width)
      // DONE = QA validée, issue fermée dès la CI verte ; LOT A VALIDER / A PUBLIER = travail fini, validation attendue ; VALIDE = validée, push + CI à venir.
      const finished = closed + FINISHED.reduce((a, p) => a + (byPhase[p] ?? 0), 0)
      const pct = total === 0 ? 0 : Math.round((finished / total) * 100)
      return (
        <Box flexDirection="column">
          <Text wrap="truncate-end">
            {segs.map((x, k) =>
              x.label === 'non démarrées' || NOT_STARTED.includes(x.label) ? (
                <Text dimColor>{'░'.repeat(cells[k])}</Text>
              ) : (
                <Text color={x.color}>{'█'.repeat(cells[k])}</Text>
              ),
            )}
            {total === 0 && <Text dimColor>{'░'.repeat(width)}</Text>}
            <Text bold>{` ${pct}%`}</Text>
          </Text>
          <Text wrap="truncate-end">
            {segs
              .filter(x => x.n > 0 || x.label === 'fermées')
              .map((x, k) => (
                <Text color={x.color}>{`${k > 0 ? ' · ' : ''}${x.n} ${x.label}`}</Text>
              ))}
          </Text>
        </Box>
      )
    }

    // Arbre des lots, dans l'ordre de livraison : « ▾ ✔ LOT-2  Objectif   barre nn/nn », sous-lots indentés dessous,
    // issues groupées par état (du plus avancé au moins avancé). Une ligne de lot est un Button : clic (souris active,
    // terminal plein écran), ou focus du panneau puis ↑↓ et Entrée, la déplie / replie. Par défaut seuls l'unité en cours et son lot parent sont dépliés.
    const parentOf = (id: string) => id.replace(/\.\d+$/, '')
    // Largeur affichée : 👤, 🌐 et ⛔ prennent deux colonnes.
    const cols = (t: string) => [...t].reduce((n, ch) => n + ((ch.codePointAt(0) ?? 0) > 0xffff || ch === '⛔' ? 2 : 1), 0)
    const fit = (t: string, n: number) => {
      if (cols(t) <= n) return t + ' '.repeat(n - cols(t))
      let out = ''
      for (const ch of t) {
        if (cols(out + ch) > n - 1) break
        out += ch
      }
      return out + '…' + ' '.repeat(Math.max(0, n - cols(out) - 1))
    }
    const stateName = (phase: string) => (phase === 'SANS PHASE' ? 'SANS ÉTAT' : phase)
    const BAR_ORDER = [CLOSED, ...[...PHASES].reverse(), 'SANS PHASE']
    // Barre segmentée par état : fermées, puis du plus avancé au moins avancé ; non démarrées en ░.
    const stateBar = (issues: Issue[], width: number) => {
      const segs = BAR_ORDER.map(p => ({ p, n: issues.filter(i => i.phase === p).length })).filter(x => x.n > 0)
      const cells = allocate(segs.map(x => x.n), width)
      return segs.map((x, k) =>
        NOT_STARTED.includes(x.p)
          ? <Text dimColor>{'░'.repeat(cells[k])}</Text>
          : <Text color={phaseColor(x.p)}>{'█'.repeat(cells[k])}</Text>,
      )
    }
    const ICON: Record<LotStatus, [string, string]> = {
      'livré': ['✔', 'green'], 'à valider': ['⏸', 'yellow'], 'en cours': ['▶', 'cyan'], 'à venir': ['·', 'gray'],
    }
    const BW = Math.max(6, Math.min(14, columns - 42))
    const RIGHT = BW + 7
    // Issues d'un lot / sous-lot groupées par état, dans l'ordre du workflow : « ▾ ÉTAT : #n titre », l'état écrit sur la
    // première ligne du groupe. Un clic sur cette ligne replie / déplie l'état (partout : une seule clé par état) ;
    // replié, le groupe tient en une ligne « ▸ ÉTAT : n issue(s) ».
    const rows = (issues: Issue[], indent: number, kp: string) => {
      const groups = groupByPhase(issues)
      const SW = Math.max(...groups.map(g => stateName(g.phase).length))
      return groups.flatMap(g => {
        const key = stateToggleKey(g.phase)
        const open = isStateOpen(toggles, g.phase)
        const flip = () => void update($, expanded, t => ({ ...(t ?? {}), [key]: (t ?? {})[key] === false }))
        const name = (first: boolean) => (first ? stateName(g.phase).padEnd(SW) : ' '.repeat(SW))
        const flags = `${g.issues.some(i => i.isBlocked) ? ' ⛔' : ''}${g.issues.some(i => i.needsHuman && !i.isClosed) ? ' 👤' : ''}${g.issues.some(i => i.chromeChecked && !i.isClosed) ? ' 🌐' : ''}`
        if (!open)
          return [(
            <Button key={`st:${kp}:${g.phase}`} plain onPress={flip}>
              <Text wrap="truncate-end">
                <Text>{' '.repeat(indent)}</Text>
                <Text dimColor>{'▸ '}</Text>
                <Text bold color={phaseColor(g.phase)}>{name(true)}</Text>
                <Text dimColor>{` : ${g.issues.length} issue${g.issues.length > 1 ? 's' : ''}${flags}`}</Text>
              </Text>
            </Button>
          )]
        return g.issues.map((i, k) => {
          const line = (
            <Text wrap="truncate-end">
              <Text>{' '.repeat(indent)}</Text>
              <Text dimColor>{k === 0 ? '▾ ' : '  '}</Text>
              <Text bold color={phaseColor(g.phase)}>{name(k === 0)}</Text>
              <Text dimColor>{' : '}</Text>
              <Text color={i.isBlocked ? 'red' : undefined} dimColor={i.isClosed}>
                {`${i.isBlocked ? '⛔' : ''}${i.needsHuman ? '👤' : ''}${i.chromeChecked ? '🌐' : ''}#${i.number} ${i.title}`}
              </Text>
            </Text>
          )
          return k === 0 ? <Button key={`st:${kp}:${g.phase}`} plain onPress={flip}>{line}</Button> : line
        })
      })
    }
    const toggles = (await read($, expanded)) ?? {}
    // Arbre des lots d'un ensemble d'issues (milestone en cours, ou milestone déplié de la liste) : `prefix` scope les
    // choix de dépliage (`<milestone>|`), `keyPrefix` les clés des Buttons, `base` l'indentation.
    const lotTree = (issues: Issue[], prefix: string, keyPrefix: string, base: number) => {
      const tree = buildLotTree(issues, v.lotTitles ?? {})
      const unitNow = currentUnit(tree)
      const mine: Record<string, boolean> = Object.fromEntries(
        Object.entries(toggles).filter(([k]) => k.startsWith(prefix)).map(([k, b]) => [k.slice(prefix.length), b]),
      )
      const isOpen = (node: LotUnit) => isExpanded(node, unitNow, mine)
      const head = (node: LotUnit, indent: number, label: string) => {
        const opened = isOpen(node)
        const byDefault = isExpanded(node, unitNow, {})
        const [glyph, color] = ICON[node.status]
        const human = node.issues.some(i => i.needsHuman && !i.isClosed) ? '👤' : ''
        const chrome = node.issues.some(i => i.chromeChecked && !i.isClosed) ? '🌐' : ''
        const blocked = !opened && node.issues.some(i => i.isBlocked) ? '⛔' : ''
        const text = `${label}${human}${chrome}${blocked}${node.title ? `  ${node.title}` : ''}`
        const isCur = !!unitNow && (node.id === unitNow.id || node.id === parentOf(unitNow.id))
        const k = prefix + node.id
        return (
          <Button
            key={`lot:${keyPrefix}${node.id}`}
            plain
            onPress={() => void update($, expanded, m => ({ ...(m ?? {}), [k]: !((m ?? {})[k] ?? byDefault) }))}
          >
            <Text>{' '.repeat(indent)}</Text>
            <Text dimColor>{opened ? '▾ ' : '▸ '}</Text>
            <Text bold color={color}>{glyph}</Text>
            <Text>{' '}</Text>
            <Text bold={isCur} dimColor={node.status === 'livré' && !isCur} color={node.id === 'SANS LOT' ? 'gray' : hex(node.id, 'magenta')}>
              {fit(text, Math.max(4, columns - RIGHT - indent - 4))}
            </Text>
            <Text>{' '}</Text>
            {stateBar(node.issues, BW)}
            <Text bold>{` ${String(finishedCount(node.issues)).padStart(2)}/${String(node.issues.length).padEnd(2)}`}</Text>
          </Button>
        )
      }
      // Sans aucun lot : les issues ouvertes, groupées par état.
      const elements = tree.length === 0
        ? rows(issues.filter(i => !i.isClosed), base, `${keyPrefix}-`)
        : tree.flatMap((n: LotNode) => {
            const out = [head(n, base, n.id)]
            if (!isOpen(n)) return out
            if (n.subs.length === 0) return [...out, ...rows(n.issues, base + 4, `${keyPrefix}${n.id}`)]
            return [...out, ...n.subs.flatMap(sub => [head(sub, base + 2, sub.id.slice(4)), ...(isOpen(sub) ? rows(sub.issues, base + 6, `${keyPrefix}${sub.id}`) : [])])]
          })
      return { elements, unitNow }
    }
    const curTree = lotTree([...v.issues, ...(v.closed ?? [])], `${v.current}|`, '', 0)
    const unitNow = curTree.unitNow
    const body = curTree.elements
    const maj = ` · maj ${new Date(v.updatedAt).toTimeString().slice(0, 5)}`
    const cur = v.milestones.find(m => m.title === v.current)
    const byPhase: Record<string, number> = {}
    for (const i of v.issues) if (i.phase !== 'SANS PHASE') byPhase[i.phase] = (byPhase[i.phase] ?? 0) + 1
    const startedCount = Object.values(byPhase).reduce((a, b) => a + b, 0)

    return (
      <Box flexDirection="column">
        {usageBlock}
        {v.error && T({ color: 'red' }, `gh: ${v.error}`)}
        {v.current ? (
          <Box flexDirection="column">
            <Text wrap="truncate-end">
              <Text bold color="cyan">{`Milestone ${v.current}`}</Text>
              {v.isReleasing && !v.state?.startsWith('⏸') && <Text bold color="yellow">{' — publication'}</Text>}
              {v.state?.startsWith('⏸') && <Text bold color="yellow">{` — ${v.state} : à toi`}</Text>}
              {!v.isReleasing && !v.state?.startsWith('⏸') && unitNow && <Text color="cyan">{` — ${unitNow.id} ${unitNow.status}`}</Text>}
              <Text dimColor>{maj}</Text>
            </Text>
            {cur && progress(cur.closed, byPhase, v.issues.length - startedCount)}
            {body}
          </Box>
        ) : (
          <Box flexDirection="column">
            <Text wrap="truncate-end">
              <Text bold>Aucun milestone en cours</Text>
              <Text dimColor>{maj}</Text>
            </Text>
            {v.milestones.length === 0 && <Text dimColor>Aucun milestone ouvert.</Text>}
            {v.milestones.flatMap(m => {
              // Une ligne par milestone : « ▸ barre  %  fermées/total  titre » (titre tronqué en dernier). C'est un Button :
              // clic (ou focus puis Entrée) déplie ses issues ouvertes, en arbre de lots s'il en porte. Replié par défaut.
              const total = m.open + m.closed
              const n = total === 0 ? 0 : Math.round((m.closed / total) * 10)
              const pct = total === 0 ? 0 : Math.round((m.closed / total) * 100)
              const k = `ms|${m.title}`
              const opened = toggles[k] ?? false
              const counts = ` ${m.closed}/${total} `
              const issues = v.byMilestone?.[m.title] ?? []
              const row = (
                <Button
                  key={`ms:${m.title}`}
                  plain
                  onPress={() => void update($, expanded, t => ({ ...(t ?? {}), [k]: !((t ?? {})[k] ?? false) }))}
                >
                  <Text dimColor>{opened ? '▾ ' : '▸ '}</Text>
                  <Text color="#a371f7">{'█'.repeat(n)}</Text>
                  <Text dimColor>{'░'.repeat(10 - n)}</Text>
                  <Text bold>{` ${String(pct).padStart(3)}%`}</Text>
                  <Text dimColor>{counts}</Text>
                  <Text bold color="cyan">{fit(m.title, Math.max(4, columns - 17 - counts.length))}</Text>
                </Button>
              )
              if (!opened) return [row]
              const inner = issues.length === 0
                ? [<Text dimColor>{'  aucune issue ouverte'}</Text>]
                : lotTree(issues, `${m.title}|`, `${m.title}|`, 2).elements
              return [row, ...inner]
            })}
            <Box marginTop={1}>
              <Text bold>{`PR ouvertes (${v.prs.length})`}</Text>
            </Box>
            {v.prs.length === 0 && <Text dimColor>Aucune PR ouverte.</Text>}
            {v.prs.map(pr => {
              // Une ligne par PR : « #n  état  titre  (branche) » ; état = revue GitHub, ou brouillon.
              const state = pr.isDraft ? { t: 'brouillon', c: 'gray' }
                : pr.review === 'APPROVED' ? { t: '✓ approuvée', c: 'green' }
                : pr.review === 'CHANGES_REQUESTED' ? { t: '✗ à corriger', c: 'red' }
                : pr.review === 'REVIEW_REQUIRED' ? { t: 'revue attendue', c: 'yellow' }
                : null
              return (
                <Text wrap="truncate-end">
                  <Text bold color="green">{`#${pr.number} `}</Text>
                  {state && <Text color={state.c}>{`${state.t} `}</Text>}
                  <Text dimColor={pr.isDraft}>{pr.title}</Text>
                  {pr.branch !== '' && <Text dimColor>{`  (${pr.branch})`}</Text>}
                </Text>
              )
            })}
          </Box>
        )}
      </Box>
    )
  })
}
