import type { Issue, MilestoneRow, PullRow, Usage, UsageLevelWindow, View } from '../types'

// Attentes de validation utilisateur (GITHUB.md §8.2) : `PLAN A VALIDER` (GATE 2), `LOT A VALIDER` (GATE LOT),
// `A PUBLIER` (GATE 4, issue encore ouverte). `VALIDE` = validée par l'utilisateur, en attente du push
// du lot entier puis de la CI verte (pas une attente de l'utilisateur).
export const PHASES = ['PLANNING', 'PLAN A VALIDER', 'PRET', 'EN COURS', 'EN REVIEW', 'EN QA', 'LOT A VALIDER', 'VALIDE', 'A PUBLIER', 'DONE'] as const
/** Phases où l'équipe a fini et où la validation de l'utilisateur est attendue. */
export const AWAITING_USER = ['PLAN A VALIDER', 'LOT A VALIDER', 'A PUBLIER'] as const
/** Phases comptées comme terminées dans la barre d'avancement (travail de l'équipe fini). */
export const FINISHED = ['LOT A VALIDER', 'VALIDE', 'A PUBLIER', 'DONE'] as const
/** État d'affichage d'une issue fermée (pas un label GitHub) : la plus avancée. */
export const CLOSED = 'FERMÉE'

type RawIssue = {
  number: number
  title: string
  labels: { name: string }[]
  milestone: { title: string } | null
}
type RawMilestone = {
  title: string
  due_on: string | null
  open_issues: number
  closed_issues: number
  description?: string | null
}

/** Ligne `**Etat** : <etat> (depuis <date>)` du bloc historique (GITHUB.md 3.0bis), sans la date ; null si absente. */
export const milestoneState = (description: string | null | undefined) => {
  const m = (description ?? '').match(/^\*\*Etat\*\* : (.+?)(?: \(depuis [^)]*\))?\s*$/m)
  return m ? m[1] : null
}

const semver = (title: string) =>
  title
    .replace(/^v/i, '')
    .split('.')
    .map(n => parseInt(n, 10) || 0)

const compareTitles = (a: string, b: string) => {
  const x = semver(a)
  const y = semver(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

// Milestone sans version définitive (`vX.0.x`, `vx.x.x`) : un segment du numéro est un `x`, il passe en dernier.
const isUnversioned = (title: string) =>
  title
    .split(/\s/)[0]
    .replace(/^v/i, '')
    .split('.')
    .some(seg => /^x$/i.test(seg))

const compareMilestones = (a: RawMilestone, b: RawMilestone) => {
  if (a.due_on && b.due_on && a.due_on !== b.due_on) return a.due_on < b.due_on ? -1 : 1
  if (a.due_on && !b.due_on) return -1
  if (!a.due_on && b.due_on) return 1
  return compareTitles(a.title, b.title)
}

const LOT_RE = /^LOT-\d+(\.\d+)?$/i
const lotLabelOf = (i: RawIssue) => i.labels.map(l => l.name).find(n => LOT_RE.test(n))?.toUpperCase() ?? null

// Lot parent : `LOT-2` pour `LOT-2` comme pour ses sous-lots `LOT-2.1`, `LOT-2.2` (l'unité de livraison est `lotLabel`).
const lotOf = (i: RawIssue) => lotLabelOf(i)?.replace(/\.\d+$/, '') ?? null

const phaseOf = (i: RawIssue) =>
  i.labels.map(l => l.name).find(n => (PHASES as readonly string[]).includes(n)) ?? null

/**
 * Milestone en cours (GITHUB.md 3.0 : `due_on` = date de démarrage du dev, posée par MILESTONE START) :
 * le milestone ouvert portant une due date, le plus anciennement démarré. Toutes ses issues fermées (CI verte) :
 * il est en publication / déploiement PROD (`isReleasing`) jusqu'à sa clôture — et le reste même si le
 * milestone suivant a déjà des issues en PLANNING (non démarré tant qu'il n'a pas de due date).
 * Règle stricte, sans repli : un milestone sans due date n'est jamais en cours, quels que soient ses labels de
 * phase ou ses issues fermées (la due date est l'unique marqueur de démarrage, posée par `deployer`).
 */
export const buildView = (
  rawMilestones: RawMilestone[],
  rawIssues: RawIssue[],
  now: number,
  colors: Record<string, string> = {},
  closedIssues: RawIssue[] = [],
  descriptions: Record<string, string> = {},
): View => {
  const sorted = [...rawMilestones].sort(compareMilestones)
  const isDone = (m: RawMilestone) => m.open_issues === 0 && m.closed_issues > 0
  const dated = sorted.find(m => m.due_on)
  const working = dated && !isDone(dated) ? dated.title : null
  const releasing = dated && isDone(dated) ? dated.title : null
  const current = working ?? releasing
  const toIssue = (i: RawIssue, isClosed: boolean): Issue => ({
    number: i.number,
    title: i.title,
    phase: isClosed ? CLOSED : (phaseOf(i) ?? 'SANS PHASE'),
    lot: lotOf(i),
    lotLabel: lotLabelOf(i),
    isBlocked: !isClosed && i.labels.some(l => l.name === 'BLOQUE'),
    needsHuman: i.labels.some(l => l.name === 'VALID-HUMAINE'),
    isClosed,
  })
  const issues: Issue[] = current
    ? rawIssues.filter(i => i.milestone?.title === current).map(i => toIssue(i, false))
    : []
  // Issues ouvertes de chaque milestone ouvert : contenu dépliable de la liste quand aucun milestone n'est en cours.
  const byMilestone: Record<string, Issue[]> = {}
  for (const i of rawIssues) if (i.milestone) (byMilestone[i.milestone.title] ??= []).push(toIssue(i, false))
  // Issues fermées du milestone en cours : sans elles, un lot livré disparaîtrait de l'arbre.
  const closed: Issue[] = current
    ? closedIssues.filter(i => i.milestone?.title === current).map(i => toIssue(i, true))
    : []
  // Objectif de chaque lot / sous-lot : description de son label (posée au GATE 2, GITHUB.md §9.11). L'ancienne
  // description générique (« Lot du milestone », « Lot 2 du milestone » : labels créés avant 0.5.0) n'est pas un objectif : ignorée.
  const lotTitles = Object.fromEntries(
    Object.entries(descriptions)
      .filter(([name, d]) => LOT_RE.test(name) && d.trim() !== '' && !/^lot( [\d.]+)? du milestone$/i.test(d.trim()))
      .map(([n, d]) => [n.toUpperCase(), d.trim()]),
  )
  // Liste affichée quand aucun milestone n'est en cours : sans version (`x`) en dernier, puis par progression
  // décroissante, puis par version croissante.
  const pct = (m: RawMilestone) => {
    const total = m.open_issues + m.closed_issues
    return total === 0 ? 0 : m.closed_issues / total
  }
  const milestones: MilestoneRow[] = [...sorted]
    .sort(
      (a, b) =>
        Number(isUnversioned(a.title)) - Number(isUnversioned(b.title)) ||
        pct(b) - pct(a) ||
        compareTitles(a.title, b.title) ||
        a.title.localeCompare(b.title),
    )
    .map(m => ({
      title: m.title,
      open: m.open_issues,
      closed: m.closed_issues,
    }))
  const state = current ? milestoneState(sorted.find(m => m.title === current)?.description) : null
  return { current, isReleasing: releasing !== null, state, issues, closed, lotTitles, byMilestone, milestones, prs: [], colors, updatedAt: now, error: null }
}

type RawPull = {
  number: number
  title: string
  headRefName?: string | null
  isDraft?: boolean | null
  reviewDecision?: string | null
}

/** PR ouvertes (`gh pr list --json number,title,headRefName,isDraft,reviewDecision`), brouillons en dernier, puis plus récentes d'abord. */
export const buildPrs = (raw: RawPull[]): PullRow[] =>
  raw
    .map(p => ({
      number: p.number,
      title: p.title,
      branch: p.headRefName ?? '',
      isDraft: !!p.isDraft,
      review: p.reviewDecision || null,
    }))
    .sort((a, b) => Number(a.isDraft) - Number(b.isDraft) || b.number - a.number)

/** Vrai si la commande modifie des PR (`gh pr create/merge/close/reopen/ready/edit`) : le panneau relit GitHub. */
export const isGhPrCommand = (command: string) => /\bgh\s+pr\s+(create|merge|close|reopen|ready|edit)\b/.test(command)

export const groupByPhase = (issues: Issue[]) =>
  // Du plus avancé au moins avancé, le backlog (sans phase) en dernier.
  [CLOSED, ...[...PHASES].reverse(), 'SANS PHASE']
    .map(phase => ({ phase, issues: issues.filter(i => i.phase === phase) }))
    .filter(g => g.issues.length > 0)

export type LotStatus = 'livré' | 'à valider' | 'en cours' | 'à venir'
export type LotUnit = { id: string; title: string; issues: Issue[]; status: LotStatus }
/** Lot de l'arbre : ses issues directes, ou celles de tous ses sous-lots (`subs`, unités de livraison). */
export type LotNode = LotUnit & { subs: LotUnit[] }

const NOT_STARTED = ['SANS PHASE', 'PLANNING', 'PLAN A VALIDER', 'PRET']

/** Avancement d'un groupe d'issues : livré (toutes fermées), à valider, en cours ou à venir. */
export const lotStatus = (issues: Issue[]): LotStatus => {
  if (issues.length > 0 && issues.every(i => i.isClosed)) return 'livré'
  if (issues.some(i => i.phase === 'LOT A VALIDER' || i.phase === 'A PUBLIER')) return 'à valider'
  if (issues.some(i => !i.isClosed && !NOT_STARTED.includes(i.phase))) return 'en cours'
  return 'à venir'
}

/** Issues comptées comme terminées : fermées, ou travail de l'équipe fini (FINISHED). */
export const finishedCount = (issues: Issue[]) =>
  issues.filter(i => i.isClosed || (FINISHED as readonly string[]).includes(i.phase)).length

const lotKey = (id: string) => id.slice(4).split('.').map(n => parseInt(n, 10))

/**
 * Arbre des lots du milestone, dans l'ordre de livraison (numéro croissant : `LOT-1`, `LOT-2.1`, `LOT-2.2`, `LOT-3`),
 * issues ouvertes et fermées. Un lot découpé (`LOT-2.1`…) porte ses sous-lots dans `subs` et, dans `issues`, toutes
 * les leurs. Les issues sans lot forment un dernier nœud `SANS LOT`. Aucun lot dans le milestone : liste vide.
 */
export const buildLotTree = (issues: Issue[], titles: Record<string, string> = {}): LotNode[] => {
  const ids = [...new Set(issues.map(i => i.lotLabel).filter((l): l is string => !!l))].sort((a, b) => {
    const x = lotKey(a)
    const y = lotKey(b)
    return x[0] - y[0] || (x[1] ?? 0) - (y[1] ?? 0)
  })
  if (ids.length === 0) return []
  const unit = (id: string, list: Issue[]): LotUnit => ({ id, title: titles[id] ?? '', issues: list, status: lotStatus(list) })
  const nodes: LotNode[] = []
  for (const id of ids) {
    const parent = id.replace(/\.\d+$/, '')
    let node = nodes.find(n => n.id === parent)
    if (!node) {
      node = { ...unit(parent, []), subs: [] }
      nodes.push(node)
    }
    const list = issues.filter(i => i.lotLabel === id)
    if (id === parent) node.issues = [...node.issues, ...list]
    else node.subs.push(unit(id, list))
  }
  for (const n of nodes) {
    if (n.subs.length > 0) n.issues = [...n.issues, ...n.subs.flatMap(s => s.issues)]
    n.status = lotStatus(n.issues)
  }
  const rest = issues.filter(i => !i.lotLabel)
  if (rest.length > 0) nodes.push({ ...unit('SANS LOT', rest), subs: [] })
  return nodes
}

/** Unité de livraison en cours : la première (dans l'ordre) qui n'est pas livrée ; null si tout est livré. */
export const currentUnit = (tree: LotNode[]): LotUnit | null =>
  tree.filter(n => n.id !== 'SANS LOT').flatMap(n => (n.subs.length > 0 ? n.subs : [n])).find(u => u.status !== 'livré') ?? null

/**
 * Nœud déplié ou non : le choix de l'utilisateur (`toggles`, par id) prime ; à défaut sont dépliés les lots et
 * sous-lots en cours ou à valider (un lot parent l'est dès qu'un de ses sous-lots l'est), ainsi que l'unité en cours
 * et son lot parent (même encore à venir).
 */
export const isExpanded = (node: LotUnit, current: LotUnit | null, toggles: Record<string, boolean>) =>
  toggles[node.id] ??
  (node.status === 'en cours' || node.status === 'à valider' ||
    (!!current && (current.id === node.id || current.id.replace(/\.\d+$/, '') === node.id)))

/**
 * Répartit `width` cellules entre des effectifs, proportionnellement (plus fort reste) ;
 * tout effectif non nul garde au moins une cellule. Somme = `width` si le total est non nul.
 */
export const allocate = (counts: number[], width: number) => {
  const total = counts.reduce((a, b) => a + b, 0)
  if (total === 0) return counts.map(() => 0)
  const exact = counts.map(c => (c / total) * width)
  const cells = exact.map(Math.floor)
  let left = width - cells.reduce((a, b) => a + b, 0)
  exact
    .map((x, k) => ({ k, r: x - Math.floor(x) }))
    .sort((a, b) => b.r - a.r)
    .forEach(({ k }) => {
      if (left > 0) {
        cells[k] += 1
        left -= 1
      }
    })
  counts.forEach((c, k) => {
    if (c > 0 && cells[k] === 0) {
      const big = cells.indexOf(Math.max(...cells))
      cells[big] -= 1
      cells[k] = 1
    }
  })
  return cells
}

/** Étiquettes de phase visées par une commande `gh issue edit/close/...`. */
export type Expectation = { number: number; label: string | null; isClosed: boolean }

export const parseGhIssueCommand = (command: string): Expectation[] => {
  const out: Expectation[] = []
  for (const part of command.split(/&&|;|\n/)) {
    const m = part.match(/\bgh\s+issue\s+(edit|close|reopen|create)\b\s*(\d+)?/)
    if (!m) continue
    const number = m[2] ? parseInt(m[2], 10) : 0
    const add = part.match(/--add-label\s+(?:"([^"]+)"|'([^']+)'|(\S+))/)
    const label = add ? (add[1] ?? add[2] ?? add[3]) : null
    out.push({
      number,
      label: label && (PHASES as readonly string[]).includes(label) ? label : null,
      isClosed: m[1] === 'close',
    })
  }
  return out
}

/** Vrai si la vue reflète toutes les attentes (issues closes absentes, label posé). */
export const isConsistent = (rawIssues: RawIssue[], expected: Expectation[]) =>
  expected.every(e => {
    if (e.number === 0) return true
    const issue = rawIssues.find(i => i.number === e.number)
    if (e.isClosed) return !issue
    if (!e.label) return true
    return !issue || issue.labels.some(l => l.name === e.label)
  })

/** Vrai si la session est celle d'un teammate : variable d'env ou flag de lancement (`--agent-id`...). */

// ---- Consommation du compte Claude (fenêtres de quota), affichée en tête du panneau ----

export type RateLimit = { kind: string; percentUsed: number; resetsAt?: string }

const MODELS: Record<string, string> = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable', mythos: 'Mythos' }
const DAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']

/** Libellé court d'une fenêtre : « Session », « Semaine », « Fable sem. », « Dépense », sinon le `kind` brut. */
export function usageLabel(kind: string): string {
  const k = kind.toLowerCase()
  const model = Object.keys(MODELS).find(m => k.includes(m))
  const prefix = model ? `${MODELS[model]} ` : ''
  if (k.includes('five_hour') || k.includes('5h')) return prefix ? `${prefix}session` : 'Session'
  if (k.includes('seven_day') || k.includes('7d') || k.includes('week')) return prefix ? `${prefix}sem.` : 'Semaine'
  if (k.includes('spend')) return 'Dépense'
  return kind
}

/** Ordre d'affichage : session, semaine, puis les limites par modèle, puis le reste. */
export function usageRank(kind: string): number {
  const k = kind.toLowerCase()
  const hasModel = Object.keys(MODELS).some(m => k.includes(m))
  if (k.includes('five_hour')) return hasModel ? 2 : 0
  if (k.includes('seven_day')) return hasModel ? 3 : 1
  return 4
}

/** Fenêtres des en-têtes de la dernière réponse API (`$.session.usage().rateLimits`) : repli sans endpoint compte. */
export function buildUsage(limits: RateLimit[], now: number): Usage {
  const windows = limits
    .map(l => ({ kind: l.kind, label: usageLabel(l.kind), percentUsed: Math.max(0, l.percentUsed), resetsAt: l.resetsAt ?? null, severity: null }))
    .sort((a, b) => usageRank(a.kind) - usageRank(b.kind) || a.kind.localeCompare(b.kind))
  return { windows, source: 'headers', updatedAt: now, error: null }
}

/** Une entrée de `limits[]` de l'endpoint d'utilisation du compte (`/api/oauth/usage`). */
export type AccountLimit = {
  kind: string
  group?: string | null
  percent: number
  severity?: string | null
  resets_at?: string | null
  scope?: { model?: { id?: string | null; display_name?: string | null } | null; surface?: string | null } | null
}

const ACCOUNT_RANK: Record<string, number> = { session: 0, weekly_all: 1, weekly_scoped: 2 }

/** Libellé d'une limite du compte : « Session », « Semaine », « Fable sem. » (modèle), « <surface> sem. ». */
export function accountLabel(l: AccountLimit): string {
  if (l.kind === 'session') return 'Session'
  if (l.kind === 'weekly_all') return 'Semaine'
  const scope = l.scope?.model?.display_name ?? l.scope?.model?.id ?? l.scope?.surface ?? null
  if (l.kind === 'weekly_scoped' || l.group === 'weekly') return scope ? `${scope} sem.` : 'Semaine (autre)'
  return scope ? `${scope} ${l.kind}` : l.kind
}

/**
 * Fenêtres de l'endpoint d'utilisation du compte — la même source que la page « Utilisation » du site :
 * session, semaine toutes limites, et les limites hebdomadaires distinctes par modèle (ex. Fable).
 * Retourne null si la réponse n'a pas de tableau `limits` exploitable.
 */
export function parseAccountUsage(json: unknown, now: number): Usage | null {
  const limits = (json as { limits?: unknown } | null)?.limits
  if (!Array.isArray(limits)) return null
  const windows = (limits as AccountLimit[])
    .filter(l => l && typeof l.kind === 'string' && typeof l.percent === 'number')
    .map(l => ({
      kind: l.kind,
      label: accountLabel(l),
      percentUsed: Math.max(0, l.percent),
      resetsAt: l.resets_at ?? null,
      severity: l.severity ?? null,
      scope: l.scope ?? null,
    }))
    .sort((a, b) => (ACCOUNT_RANK[a.kind] ?? 9) - (ACCOUNT_RANK[b.kind] ?? 9) || a.label.localeCompare(b.label))
  return { windows, source: 'account', updatedAt: now, error: null }
}

/**
 * Échec passager de l'endpoint du compte alors qu'on a déjà ses fenêtres : on les garde (la limite par modèle n'existe
 * nulle part ailleurs), en rafraîchissant session et semaine depuis les en-têtes de la dernière réponse quand elles y sont.
 */
export function mergeHeaders(prev: Usage, limits: RateLimit[], now: number, error: string): Usage {
  const byKind: Record<string, RateLimit | undefined> = {
    session: limits.find(l => l.kind === 'five_hour'),
    weekly_all: limits.find(l => l.kind === 'seven_day'),
  }
  const windows = prev.windows.map(w => {
    const h = byKind[w.kind]
    return h ? { ...w, percentUsed: Math.max(0, h.percentUsed), resetsAt: h.resetsAt ?? w.resetsAt } : w
  })
  return { ...prev, windows, updatedAt: now, error }
}

/**
 * Cache de consommation partagé avec le launcher (CCoupel/Claude-Launcher) et les autres projets :
 * réponse brute de `/api/oauth/usage`, sa date de modification faisant foi ; `<cache>.err` (non vide) = dernier échec,
 * `<cache>.wait` = durée de la dernière attente après un 429 (s).
 * Launcher v5 (NG2) : `$CLAUDE_CONFIG_DIR/claude-launcher-cache/usage.json`, sur le stockage partagé monté au même
 * chemin sur l'hôte et dans chaque conteneur (le `$HOME` d'un conteneur lui est propre). Sinon (launcher v4, ou pas
 * de launcher) : `${XDG_CACHE_HOME:-$HOME/.cache}/claude-launcher/usage.json`.
 */
export function usageCachePath(
  xdgCacheHome: string | undefined,
  home: string | undefined,
  claudeConfigDir?: string | undefined,
): string | null {
  if (claudeConfigDir) return `${claudeConfigDir.replace(/\/+$/, '')}/claude-launcher-cache/usage.json`
  const base = xdgCacheHome || (home ? `${home}/.cache` : '')
  return base ? `${base}/claude-launcher/usage.json` : null
}

/**
 * Qui appelle l'endpoint : personne tant que le cache a moins de `freshMs` (le launcher le relit régulièrement),
 * ni tant que `now < errMtime + backoffMs` après un échec enregistré par quiconque (429, token expiré) — un `.err`
 * daté dans le futur (attente progressive posée par le launcher ou un panneau) vaut donc attente ; sinon cette session.
 */
export function usageCacheDecision(
  cacheMtime: number | null,
  errMtime: number | null,
  now: number,
  freshMs: number,
  backoffMs: number,
): 'cache' | 'backoff' | 'fetch' {
  if (cacheMtime !== null && now - cacheMtime < freshMs) return 'cache'
  if (errMtime !== null && (errMtime > now || now < errMtime + backoffMs)) return 'backoff'
  return 'fetch'
}

const two = (n: number) => String(n).padStart(2, '0')

/**
 * Échec de l'endpoint : `keep` si une attente est déjà posée dans le futur (`.err` laissé tel quel, jamais raccourci) ;
 * `wait` sur un 429 (attente progressive) ; `record` sinon (`.err` réécrit à maintenant).
 */
export function usageFailureAction(errMtime: number | null, now: number, status: number): 'keep' | 'wait' | 'record' {
  if (errMtime !== null && errMtime > now) return 'keep'
  return status === 429 ? 'wait' : 'record'
}

/** Attente progressive après un 429 (même contrat que le launcher) : 5 min, puis double, plafonnée à 30 min. */
export const USAGE_WAIT_FIRST_SEC = 300
export const USAGE_WAIT_MAX_SEC = 1800
/** Le launcher attend `mtime(.err) + 5 min` : `.err` est daté de `now + attente − 5 min`. */
export const USAGE_ERR_OFFSET_SEC = 300

/** Contenu de `usage.json.wait` (secondes) ; `null` si absent, vide ou invalide. */
export function parseUsageWait(text: string | null | undefined): number | null {
  const m = (text ?? '').trim().match(/^(\d+)$/)
  return m && Number(m[1]) > 0 ? Number(m[1]) : null
}

/** En-tête `Retry-After` : délai en secondes ou date HTTP ; secondes (arrondies au-dessus), `null` sinon. */
export function parseRetryAfter(value: string | null | undefined, now: number): number | null {
  const v = (value ?? '').trim()
  if (v === '') return null
  if (/^\d+$/.test(v)) return Number(v)
  const t = Date.parse(v)
  return Number.isNaN(t) ? null : Math.max(0, Math.ceil((t - now) / 1000))
}

/**
 * Prochaine attente après un 429 (s) : 5 min sans attente précédente, sinon le double plafonné à 30 min ;
 * jamais moins que `Retry-After` quand le serveur l'indique.
 */
export function nextUsageWait(prevWaitSec: number | null, retryAfterSec: number | null): number {
  const progressive = prevWaitSec ? Math.min(USAGE_WAIT_MAX_SEC, prevWaitSec * 2) : USAGE_WAIT_FIRST_SEC
  return Math.max(progressive, retryAfterSec ?? 0)
}

/** Date (ms) à poser sur `.err` pour une attente de `waitSec` à partir de `now` : `now + attente − 5 min`. */
export function usageErrMtime(now: number, waitSec: number): number {
  return now + (waitSec - USAGE_ERR_OFFSET_SEC) * 1000
}

/** Message de `.err` après un 429 : « trop d’appels à l’endpoint, nouvel essai vers HH:MM » (heure locale). */
export function usageWaitMessage(now: number, waitSec: number): string {
  const t = new Date(now + waitSec * 1000)
  return `trop d’appels à l’endpoint, nouvel essai vers ${two(t.getHours())}:${two(t.getMinutes())}`
}

/** Repli quand la config du launcher est absente ou illisible : intervalle de lecture supposé de 5 min. */
export const USAGE_REFRESH_FALLBACK_SEC = 300

/**
 * `USAGE_REFRESH_SEC` de `~/.config/claude-launcher.conf` (launcher v4 ; absent dans un conteneur NG2 → repli) (fichier bash : dernière affectation non commentée,
 * guillemets tolérés), borné à 60 s minimum ; `null` si absent ou non numérique.
 */
export function parseUsageRefreshSec(conf: string | null | undefined): number | null {
  if (!conf) return null
  const m = [...conf.matchAll(/^\s*USAGE_REFRESH_SEC=["']?(\d+)["']?\s*(?:#.*)?$/gm)].pop()
  return m ? Math.max(60, Number(m[1])) : null
}

/** Seuils dérivés de l'intervalle du launcher : cache frais sous 1,5 × l'intervalle, pause d'au moins 5 min après un échec. */
export function usageThresholds(refreshSec: number | null): { freshMs: number; backoffMs: number } {
  const sec = refreshSec ?? USAGE_REFRESH_FALLBACK_SEC
  return { freshMs: sec * 1500, backoffMs: Math.max(300, sec * 2) * 1000 }
}

/** Réinitialisation en forme courte : « 15:00 » le jour même, « demain 12:00 », « mer. 12:00 », « 42 min ». Heure locale. */
export function formatReset(resetsAt: string | null, now: number): string {
  if (!resetsAt) return ''
  const t = new Date(resetsAt)
  if (Number.isNaN(t.getTime())) return ''
  const diffMin = Math.round((t.getTime() - now) / 60_000)
  if (diffMin <= 0) return 'imminent'
  if (diffMin < 60) return `${diffMin} min`
  const d = new Date(now)
  const hm = `${two(t.getHours())}:${two(t.getMinutes())}`
  const dayOf = (x: Date) => x.getFullYear() * 10_000 + x.getMonth() * 100 + x.getDate()
  const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  if (dayOf(t) === dayOf(d)) return hm
  if (dayOf(t) === dayOf(tomorrow)) return `demain ${hm}`
  // 7 jours ou plus : le jour de la semaine seul prête à confusion (« lun. » = celui d'avant ou d'après le renew ?) → date.
  const days = Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86_400_000)
  if (days >= 7) return `${DAYS_SHORT[t.getDay()]} ${two(t.getDate())}/${two(t.getMonth() + 1)} ${hm}`
  return `${DAYS_SHORT[t.getDay()]} ${hm}`
}

/** Chemin de `usage-levels.json`, voisin de `usage.json` (écrit par Claude-Launcher ≥ 6.8.1, seule source des niveaux). */
export function usageLevelsPath(cachePath: string): string {
  return cachePath.replace(/[^/]*$/, 'usage-levels.json')
}

const LEVEL_TOLERANCE_MS = 1000
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

/**
 * Contenu de `usage-levels.json` (schéma 1) ; `null` si le schéma est inconnu, le JSON inexploitable ou le résultat
 * périmé (`source_mtime` ≠ mtime de `usage.json` à ±1 s). Aucun calcul de repli : sans fichier valide, pas de niveau.
 */
export function parseUsageLevels(json: unknown, usageMtimeMs: number): UsageLevelWindow[] | null {
  const j = json as { schema?: unknown; source_mtime?: unknown; windows?: unknown } | null
  if (!j || j.schema !== 1 || !Array.isArray(j.windows)) return null
  const src = typeof j.source_mtime === 'string' ? Date.parse(j.source_mtime) : NaN
  if (Number.isNaN(src) || Math.abs(src - usageMtimeMs) > LEVEL_TOLERANCE_MS) return null
  return (j.windows as Array<Record<string, unknown>>)
    .filter(w => w && typeof w.kind === 'string')
    .map(w => ({
      kind: w.kind as string,
      scope: w.scope ?? null,
      resets_at: str(w.resets_at),
      exhausts_at: str(w.exhausts_at),
      level: w.level === 'red' || w.level === 'yellow' || w.level === 'green' ? w.level : null,
      alert: str(w.alert),
    }))
}

/** Clé d'un `scope` d'endpoint : id du modèle, sinon son nom, sinon la surface ; vide si pas de scope. */
function scopeKey(s: unknown): string {
  const x = s as { model?: { id?: string | null; display_name?: string | null } | null; surface?: string | null } | null
  return x ? (x.model?.id ?? x.model?.display_name ?? x.surface ?? '') : ''
}

/**
 * Niveau du launcher pour une fenêtre du panneau : jointure `kind` + `scope`, repli `kind` + `resets_at` ; `null` si
 * la jointure est ambiguë ou impossible, ou si la fenêtre n'est pas un quota (dépense…).
 */
export function matchLevel(levels: UsageLevelWindow[], w: { kind: string; scope?: unknown; resetsAt: string | null }): UsageLevelWindow | null {
  if (!/session|weekly|five_hour|seven_day/.test(w.kind)) return null
  const sameKind = levels.filter(l => l.kind === w.kind)
  const sameScope = sameKind.filter(l => scopeKey(l.scope) === scopeKey(w.scope))
  if (sameScope.length === 1) return sameScope[0]
  const at = (v: string | null) => (v ? Date.parse(v) : NaN)
  const byReset = (sameScope.length > 1 ? sameScope : sameKind).filter(l => !Number.isNaN(at(l.resets_at)) && at(l.resets_at) === at(w.resetsAt))
  return byReset.length === 1 ? byReset[0] : null
}

/** Rouge : épuisement avant le renew ; orange : le jour (local) du renew, après lui ; vert : plus tard. `null` si une date manque. */
export function projectionColor(exhaustsAt: number, resetsAt: number): 'red' | 'yellow' | 'green' | null {
  if (Number.isNaN(exhaustsAt) || Number.isNaN(resetsAt)) return null
  if (exhaustsAt < resetsAt) return 'red'
  const a = new Date(exhaustsAt), r = new Date(resetsAt)
  const sameDay = a.getFullYear() === r.getFullYear() && a.getMonth() === r.getMonth() && a.getDate() === r.getDate()
  return sameDay ? 'yellow' : 'green'
}

/**
 * Affichage d'une fenêtre d'après le niveau du launcher : couleur de la date de renew (`level`) et texte d'épuisement
 * recalculé depuis `exhausts_at` (« ⚠ épuisé ~14:20 » si alerte, « épuisé ~demain 03:10 » sinon, « épuisé ? » sans projection) ; la couleur suit `projectionColor`.
 */
export function levelDisplay(l: UsageLevelWindow, now: number): { color: 'red' | 'yellow' | 'green' | undefined; text: string; alert: boolean } {
  const at = l.exhausts_at ? Date.parse(l.exhausts_at) : NaN
  const reset = l.resets_at ? Date.parse(l.resets_at) : NaN
  // Couleur d'après la projection : rouge = épuisement avant le renew, orange = le jour du renew (après lui), vert =
  // un jour plus tard ou plus. Sans projection ou sans date de renew : couleur du launcher.
  const color = projectionColor(at, reset) ?? l.level ?? undefined
  const alert = l.alert !== null || color === 'red'
  const flag = alert ? '⚠ ' : ''
  if (Number.isNaN(at)) return { color, text: alert ? '⚠ épuisé' : 'épuisé ?', alert }
  if (at <= now) return { color, text: `${flag}épuisé`, alert }
  return { color, text: `${flag}épuisé ~${formatReset(l.exhausts_at, now)}`, alert }
}

/** Couleur de la barre de consommation : bleu, orange au-delà du seuil, rouge à partir de 90 %. */
export function usageColor(percent: number, warnPercent: number, severity: string | null = null): string {
  if (severity === 'critical' || percent >= 90) return 'red'
  if (severity === 'warning' || percent >= warnPercent) return 'yellow'
  return 'blue'
}

/** Barre « ████░░░░ » de `width` cellules pour `percent` (0-100, borné). */
export function usageBar(percent: number, width: number): { filled: number; empty: number } {
  const p = Math.min(100, Math.max(0, percent))
  const filled = Math.round((p / 100) * width)
  return { filled, empty: width - filled }
}

/**
 * Session de teammate (spawn par le team-leader, teammateMode tmux) : variables d'environnement d'agent posées,
 * ou un ancêtre du processus portant --agent-id/--agent-name/--team-name/--parent-session-id. Les shells
 * intermédiaires (`sh -c`, `bash -c`) sont ignorés : leur commande pourrait citer ces options sans être un agent.
 */
export const isTeammateSession = (env: Array<string | undefined>, cmdlines: string) =>
  env.some(v => !!v) ||
  cmdlines
    .split('\n')
    .filter(l => !/^(\/bin\/)?(ba)?sh -c /.test(l))
    .some(l => /(^|\s)--(agent-id|agent-name|team-name|parent-session-id)(\s|=|$)/.test(l))
