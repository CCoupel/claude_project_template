import { test, expect } from 'claude-code/testing'

import { allocate, buildPrs, milestoneState, buildUsage, buildLotTree, buildView, levelDisplay, projectionColor, matchLevel, parseUsageLevels, usageLevelsPath, currentUnit, finishedCount, formatReset, groupByPhase, isExpanded, lotStatus, isConsistent, isGhPrCommand, isTeammateSession, mergeHeaders, nextUsageWait, parseAccountUsage, parseGhIssueCommand, parseRetryAfter, parseUsageRefreshSec, parseUsageWait, usageBar, usageCacheDecision, usageCachePath, usageColor, usageErrMtime, usageFailureAction, usageLabel, usageThresholds, usageWaitMessage } from './lib'

const lab = (...names: string[]) => names.map(name => ({ name }))
const ms = [
  { title: 'v1.3.0', due_on: null, open_issues: 2, closed_issues: 1 },
  { title: 'v1.2.0', due_on: null, open_issues: 1, closed_issues: 3 },
]

test('milestone en cours = milestone ouvert portant une due date', () => {
  const issues = [
    { number: 1, title: 'a', labels: lab('EN COURS', 'BLOQUE'), milestone: { title: 'v1.3.0' } },
    { number: 2, title: 'b', labels: lab('PLANNING'), milestone: { title: 'v1.3.0' } },
    { number: 3, title: 'c', labels: lab('feature'), milestone: { title: 'v1.2.0' } },
  ]
  const dated = [{ ...ms[0], due_on: '2026-11-01T00:00:00Z' }, ms[1]]
  const v = buildView(dated, issues, 1)
  expect(v.current).toBe('v1.3.0')
  expect(groupByPhase(v.issues).map(g => g.phase)).toEqual(['EN COURS', 'PLANNING'])
  expect(v.issues.find(i => i.number === 1)?.isBlocked).toBe(true)
})

test('sans due date, des issues seulement en PLANNING : aucun milestone en cours', () => {
  const m = [
    { title: 'v11.5.0', due_on: null, open_issues: 4, closed_issues: 0 },
    { title: 'v11.6.0', due_on: null, open_issues: 4, closed_issues: 0 },
    { title: 'v14.0', due_on: null, open_issues: 0, closed_issues: 0 },
  ]
  const issues = [
    { number: 1, title: 'a', labels: lab('PLANNING'), milestone: { title: 'v11.5.0' } },
    { number: 2, title: 'b', labels: lab('PLANNING'), milestone: { title: 'v11.6.0' } },
  ]
  const v = buildView(m, issues, 1)
  expect(v.current).toBe(null)
  expect(v.isReleasing).toBe(false)
  expect(v.issues).toEqual([])
})

test('label VALID-HUMAINE : validation humaine requise', () => {
  const issues = [
    { number: 1, title: 'a', labels: lab('EN QA', 'LOT-1', 'VALID-HUMAINE'), milestone: { title: 'v1.3.0' } },
    { number: 2, title: 'b', labels: lab('EN QA', 'LOT-2'), milestone: { title: 'v1.3.0' } },
  ]
  const v = buildView(ms, issues, 1)
  expect(v.issues.map(i => i.needsHuman)).toEqual([true, false])
})

test('aucun milestone en cours : liste triée par progression puis par version', () => {
  const v = buildView(ms, [], 1)
  expect(v.current).toBe(null)
  expect(v.milestones.map(m => m.title)).toEqual(['v1.2.0', 'v1.3.0'])
})

test('commande gh issue edit : attentes et cohérence', () => {
  const exp = parseGhIssueCommand(
    'gh issue edit 12 --add-label "EN QA" --remove-label "EN REVIEW" && gh issue close 13',
  )
  expect(exp).toEqual([
    { number: 12, label: 'EN QA', isClosed: false },
    { number: 13, label: null, isClosed: true },
  ])
  const stale = [{ number: 12, title: 'x', labels: lab('EN REVIEW'), milestone: null }]
  expect(isConsistent(stale, exp)).toBe(false)
  const fresh = [{ number: 12, title: 'x', labels: lab('EN QA'), milestone: null }]
  expect(isConsistent(fresh, exp)).toBe(true)
})

test('session teammate détectée par env ou flags, pas le team-leader', () => {
  expect(isTeammateSession([undefined, undefined], 'claude --dangerously-skip-permissions')).toBe(false)
  expect(isTeammateSession(['dev-backend@team'], 'claude')).toBe(true)
  expect(isTeammateSession([], 'claude --agent-id x@t --team-name t')).toBe(true)
})

test('allocate : somme = largeur, effectif non nul garde une cellule, ordre conservé', () => {
  const c = allocate([0, 1, 1, 7, 0], 20)
  expect(c.reduce((a, b) => a + b, 0)).toBe(20)
  expect(c[1]).toBeGreaterThan(0)
  expect(c[0]).toBe(0)
  expect(allocate([0, 0], 10)).toEqual([0, 0])
  expect(allocate([1, 99], 8).every((x, k) => (k === 0 ? x >= 1 : true))).toBe(true)
})

test('PRET est une phase : classée entre PLANNING et EN COURS', () => {
  const m = { title: 'v1' }
  const issues = [
    { number: 1, title: 'a', labels: lab('LOT-1', 'PLANNING'), milestone: m },
    { number: 2, title: 'b', labels: lab('LOT-2', 'PRET'), milestone: m },
    { number: 3, title: 'c', labels: lab('LOT-3', 'EN COURS'), milestone: m },
  ]
  const v = buildView([{ title: 'v1', due_on: '2026-11-01', open_issues: 3, closed_issues: 0 }], issues, 0)
  expect(v.issues.map(i => i.phase)).toEqual(['PLANNING', 'PRET', 'EN COURS'])
  expect(groupByPhase(v.issues).map(g => g.phase)).toEqual(['EN COURS', 'PRET', 'PLANNING'])
})

test('attentes de validation : PLAN A VALIDER après PLANNING, LOT A VALIDER, VALIDE et A PUBLIER entre EN QA et DONE', () => {
  const m = { title: 'v1' }
  const issues = [
    { number: 1, title: 'a', labels: lab('LOT-1', 'DONE'), milestone: m },
    { number: 2, title: 'b', labels: lab('LOT-2', 'LOT A VALIDER', 'VALID-HUMAINE'), milestone: m },
    { number: 3, title: 'c', labels: lab('LOT-3', 'EN QA'), milestone: m },
    { number: 4, title: 'd', labels: lab('LOT-4', 'PLAN A VALIDER'), milestone: m },
    { number: 5, title: 'e', labels: lab('LOT-5', 'A PUBLIER'), milestone: m },
    { number: 6, title: 'f', labels: lab('LOT-6', 'VALIDE'), milestone: m },
  ]
  const v = buildView([{ title: 'v1', due_on: '2026-11-01', open_issues: 6, closed_issues: 0 }], issues, 0)
  expect(groupByPhase(v.issues).map(g => g.phase)).toEqual(['DONE', 'A PUBLIER', 'VALIDE', 'LOT A VALIDER', 'EN QA', 'PLAN A VALIDER'])
})

test('sans due date, des issues seulement en PLAN A VALIDER : aucun milestone en cours', () => {
  const issues = [{ number: 1, title: 'a', labels: lab('PLAN A VALIDER'), milestone: { title: 'v1.3.0' } }]
  expect(buildView([{ title: 'v1.3.0', due_on: null, open_issues: 1, closed_issues: 0 }], issues, 0).current).toBe(null)
})

test('état du milestone lu dans sa description (ligne Etat du bloc historique)', () => {
  const desc = 'Release v1\n\n<!-- historique:debut -->\n**Etat** : ⏸ a publier (depuis 2026-11-09)\n\n**Historique**\n<!-- historique:fin -->'
  expect(milestoneState(desc)).toBe('⏸ a publier')
  expect(milestoneState('**Etat** : ⏸ LOT-2 a valider')).toBe('⏸ LOT-2 a valider')
  expect(milestoneState('Release v1')).toBe(null)
  expect(milestoneState(null)).toBe(null)
  const v = buildView([{ title: 'v1', due_on: '2026-11-01', open_issues: 0, closed_issues: 2, description: desc }], [], 0)
  expect(v.isReleasing).toBe(true)
  expect(v.state).toBe('⏸ a publier')
})

test('arbre des lots : ordre de livraison par numéro, sous-lots sous leur parent, sans lot en dernier', () => {
  const m = { title: 'v1' }
  const issues = [
    { number: 1, title: 'a', labels: lab('LOT-10', 'EN COURS'), milestone: m },
    { number: 2, title: 'b', labels: lab('LOT-2.2', 'PRET'), milestone: m },
    { number: 3, title: 'c', labels: lab('PLANNING'), milestone: m },
    { number: 4, title: 'd', labels: lab('LOT-2.1', 'DONE'), milestone: m },
    { number: 5, title: 'e', labels: lab('lot-3', 'PRET'), milestone: m },
  ]
  const v = buildView([{ title: 'v1', due_on: '2026-11-01', open_issues: 5, closed_issues: 0 }], issues, 0)
  const tree = buildLotTree(v.issues)
  expect(tree.map(n => n.id)).toEqual(['LOT-2', 'LOT-3', 'LOT-10', 'SANS LOT'])
  expect(tree[0].subs.map(s => s.id)).toEqual(['LOT-2.1', 'LOT-2.2'])
  expect(tree[0].issues.map(i => i.number)).toEqual([4, 2])
  expect(tree[1].subs).toEqual([])
  const plain = buildView([{ title: 'v1', due_on: null, open_issues: 1, closed_issues: 0 }], [issues[2]], 0)
  expect(buildLotTree(plain.issues)).toEqual([])
})

test('issues fermées du milestone en cours : lot livré, comptées terminées, groupe FERMÉE en tête', () => {
  const m = { title: 'v1' }
  const open = [
    { number: 3, title: 'c', labels: lab('LOT-2', 'EN COURS'), milestone: m },
    { number: 4, title: 'd', labels: lab('LOT-2', 'DONE'), milestone: m },
  ]
  const closed = [
    { number: 1, title: 'a', labels: lab('LOT-1', 'DONE'), milestone: m },
    { number: 2, title: 'b', labels: lab('LOT-1'), milestone: m },
    { number: 5, title: 'e', labels: lab('LOT-2', 'DONE'), milestone: m },
    { number: 9, title: 'z', labels: lab('LOT-1'), milestone: { title: 'v0' } },
  ]
  const v = buildView([{ title: 'v1', due_on: '2026-11-01', open_issues: 2, closed_issues: 3 }], open, 0, {}, closed)
  expect(v.closed.map(i => i.number)).toEqual([1, 2, 5])
  expect(v.closed.every(i => i.isClosed && i.phase === 'FERMÉE')).toBe(true)
  const tree = buildLotTree([...v.issues, ...v.closed])
  expect(tree.map(n => n.status)).toEqual(['livré', 'en cours'])
  expect(finishedCount(tree[1].issues)).toBe(2)
  expect(groupByPhase(tree[1].issues).map(g => g.phase)).toEqual(['FERMÉE', 'DONE', 'EN COURS'])
  expect(currentUnit(tree)?.id).toBe('LOT-2')
})

test('avancement d\'un lot : livré, à valider, en cours, à venir', () => {
  const v = (phase: string, isClosed = false) => ({ number: 1, title: 'a', phase, lot: null, lotLabel: null, isBlocked: false, needsHuman: false, isClosed })
  expect(lotStatus([v('FERMÉE', true), v('FERMÉE', true)])).toBe('livré')
  expect(lotStatus([v('FERMÉE', true), v('LOT A VALIDER')])).toBe('à valider')
  expect(lotStatus([v('A PUBLIER')])).toBe('à valider')
  expect(lotStatus([v('PRET'), v('EN REVIEW')])).toBe('en cours')
  expect(lotStatus([v('PRET'), v('PLANNING'), v('SANS PHASE')])).toBe('à venir')
})

test('unité en cours = premier sous-lot non livré ; dépliage par défaut : en cours, à valider, unité en cours', () => {
  const m = { title: 'v1' }
  const open = [
    { number: 2, title: 'b', labels: lab('LOT-2.2', 'EN COURS'), milestone: m },
    { number: 3, title: 'c', labels: lab('LOT-3', 'PRET'), milestone: m },
    { number: 6, title: 'f', labels: lab('LOT-4', 'EN COURS'), milestone: m },
    { number: 7, title: 'g', labels: lab('LOT-5', 'LOT A VALIDER'), milestone: m },
  ]
  const closed = [
    { number: 1, title: 'a', labels: lab('LOT-1'), milestone: m },
    { number: 4, title: 'd', labels: lab('LOT-2.1'), milestone: m },
  ]
  const v = buildView([{ title: 'v1', due_on: '2026-11-01', open_issues: 4, closed_issues: 2 }], open, 0, {}, closed, {
    'LOT-2': 'Export des données', 'LOT-2.2': ' Export PDF ', 'LOT-3': '', 'LOT-1': 'Lot 1 du milestone', 'LOT-2.1': 'Lot du milestone', 'EN COURS': 'Travail en cours',
  })
  expect(v.lotTitles).toEqual({ 'LOT-2': 'Export des données', 'LOT-2.2': 'Export PDF' })
  const tree = buildLotTree([...v.issues, ...v.closed], v.lotTitles)
  expect(tree.map(n => n.title)).toEqual(['', 'Export des données', '', '', ''])
  expect(tree[1].subs.map(s => [s.title, s.status])).toEqual([['', 'livré'], ['Export PDF', 'en cours']])
  const cur = currentUnit(tree)
  expect(cur?.id).toBe('LOT-2.2')
  const nodes = [tree[0], tree[1], ...tree[1].subs, tree[2], tree[3], tree[4]]
  expect(nodes.map(n => [n.id, isExpanded(n, cur, {})])).toEqual([
    ['LOT-1', false], ['LOT-2', true], ['LOT-2.1', false], ['LOT-2.2', true], ['LOT-3', false], ['LOT-4', true], ['LOT-5', true],
  ])
  expect(isExpanded(tree[1], cur, { 'LOT-2': false })).toBe(false)
  expect(isExpanded(tree[0], cur, { 'LOT-1': true })).toBe(true)
  expect(isExpanded(tree[3], cur, { 'LOT-4': false })).toBe(false)
  expect(currentUnit(buildLotTree(v.closed))).toBe(null)
})

test('liste des milestones : sans version (x) en dernier, puis progression décroissante, puis version croissante', () => {
  const m = (title: string, open: number, closed: number) => ({ title, due_on: null, open_issues: open, closed_issues: closed })
  const v = buildView(
    [m('v11.3', 3, 0), m('v11.2.2', 4, 0), m('v11.2.1', 0, 8), m('vX.0.x', 1, 0), m('v12.0', 2, 2)],
    [],
    1,
  )
  expect(v.milestones.map(x => x.title)).toEqual(['v11.2.1', 'v12.0', 'v11.2.2', 'v11.3', 'vX.0.x'])
})

test('milestones sans version (vX.0.x, vx.x.x) en dernier, même avec une progression plus haute', () => {
  const m = (title: string, open: number, closed: number) => ({ title, due_on: null, open_issues: open, closed_issues: closed })
  const v = buildView(
    [m('vX.0.x — DNS', 0, 5), m('vx.x.x — Scoring', 1, 1), m('v11.3 — Ambiance', 3, 0), m('v11.2.2', 4, 0)],
    [],
    1,
  )
  expect(v.milestones.map(x => x.title)).toEqual(['v11.2.2', 'v11.3 — Ambiance', 'vX.0.x — DNS', 'vx.x.x — Scoring'])
})

test('sans due date, aucun milestone n\'est en cours : ni phase, ni issues fermées, ni milestone entièrement fermé', () => {
  const m = (title: string, open: number, closed: number) => ({ title, due_on: null, open_issues: open, closed_issues: closed })
  // Cas Claude-Launcher : v7.1.1 a des issues fermées, v8.0.0 des issues PRET — aucun n'a de due date.
  const issues = [
    { number: 1, title: 'a', labels: lab('PRET'), milestone: { title: 'v8.0.0' } },
    { number: 2, title: 'b', labels: lab('bug'), milestone: { title: 'v7.1.1' } },
  ]
  const v = buildView([m('v7.1.1', 9, 3), m('v8.0.0', 11, 0)], issues, 1)
  expect(v.current).toBe(null)
  expect(v.isReleasing).toBe(false)
  expect(v.issues).toEqual([])
  expect(buildView([m('v11.2.1', 0, 8), m('v11.3', 3, 0)], [], 1).current).toBe(null)
})

test('milestone daté dont toutes les issues sont fermées mais encore ouvert : en cours (publication)', () => {
  const m = (title: string, due: string | null, open: number, closed: number) => ({ title, due_on: due, open_issues: open, closed_issues: closed })
  const v = buildView([m('v11.2.1', '2026-11-01', 0, 8), m('v11.3', null, 3, 0)], [], 1)
  expect(v.current).toBe('v11.2.1')
  expect(v.isReleasing).toBe(true)
})

test('milestone démarré (due date) dont toutes les issues sont fermées : reste en cours (publication) face au suivant en PLANNING', () => {
  const ms = [
    { title: 'v11.5.0', due_on: null, open_issues: 4, closed_issues: 0 },
    { title: 'v11.4.0', due_on: '2026-11-01T00:00:00Z', open_issues: 0, closed_issues: 9 },
  ]
  const issues = [{ number: 1, title: 'a', labels: lab('PLANNING'), milestone: { title: 'v11.5.0' } }]
  const v = buildView(ms, issues, 1)
  expect(v.current).toBe('v11.4.0')
  expect(v.isReleasing).toBe(true)
  expect(v.issues).toEqual([])
})

test('milestone démarré (due date) avec issues ouvertes : en cours, même si un autre milestone a des issues en phase', () => {
  const ms = [
    { title: 'v11.4.0', due_on: null, open_issues: 2, closed_issues: 0 },
    { title: 'v11.5.0', due_on: '2026-11-01T00:00:00Z', open_issues: 1, closed_issues: 3 },
  ]
  const issues = [
    { number: 1, title: 'a', labels: lab('EN COURS'), milestone: { title: 'v11.4.0' } },
    { number: 2, title: 'b', labels: lab('EN QA'), milestone: { title: 'v11.5.0' } },
  ]
  const v = buildView(ms, issues, 1)
  expect(v.current).toBe('v11.5.0')
  expect(v.isReleasing).toBe(false)
  expect(v.issues.map(i => i.number)).toEqual([2])
})

test('consommation : libellés, ordre, barre et couleur', () => {
  const u = buildUsage(
    [
      { kind: 'seven_day_fable', percentUsed: 17, resetsAt: '2026-10-14T10:00:00Z' },
      { kind: 'seven_day', percentUsed: 95, resetsAt: '2026-10-14T10:00:00Z' },
      { kind: 'five_hour', percentUsed: 53.4, resetsAt: '2026-10-13T13:00:00Z' },
    ],
    1,
  )
  expect(u.windows.map(w => w.label)).toEqual(['Session', 'Semaine', 'Fable sem.'])
  expect(u.source).toBe('headers')
  expect(usageLabel('spend_limit')).toBe('Dépense')
  expect(usageBar(50, 10)).toEqual({ filled: 5, empty: 5 })
  expect([usageColor(53, 70), usageColor(75, 70), usageColor(95, 70)]).toEqual(['blue', 'yellow', 'red'])
})

test('consommation : réinitialisation en heure locale', () => {
  const now = new Date(2026, 9, 13, 11, 30).getTime() // mardi 13 octobre 2026, 11:30
  expect(formatReset(new Date(2026, 9, 13, 15, 0).toISOString(), now)).toBe('15:00')
  expect(formatReset(new Date(2026, 9, 14, 12, 0).toISOString(), now)).toBe('demain 12:00')
  expect(formatReset(new Date(2026, 9, 15, 12, 0).toISOString(), now)).toBe('jeu. 12:00')
  expect(formatReset(new Date(2026, 9, 13, 12, 12).toISOString(), now)).toBe('42 min')
  expect(formatReset(new Date(2026, 9, 20, 12, 0).toISOString(), now)).toBe('mar. 20/10 12:00')
  expect(formatReset(new Date(2026, 9, 19, 12, 0).toISOString(), now)).toBe('lun. 12:00')
  expect(formatReset(null, now)).toBe('')
})

test('session de teammate : ancêtres du processus, shells intermédiaires ignorés', () => {
  const none = [undefined, undefined, undefined]
  expect(isTeammateSession(none, 'claude --resume\ntmux new-session')).toBe(false)
  expect(isTeammateSession(['agent-1', undefined, undefined], '')).toBe(true)
  expect(isTeammateSession(none, '/bin/bash -c source x\n/home/u/claude/versions/2.1 --agent-id a@t --agent-name dev --team-name t\ntmux')).toBe(true)
  expect(isTeammateSession(none, 'sh -c grep -- --agent-name foo\nclaude --dangerously-skip-permissions')).toBe(false)
})

test('consommation : endpoint du compte (session, semaine, limite par modèle), gravité', () => {
  const json = {
    five_hour: { utilization: 72 },
    limits: [
      { kind: 'weekly_scoped', group: 'weekly', percent: 21, severity: 'normal', resets_at: '2026-10-14T10:00:00+00:00', scope: { model: { id: null, display_name: 'Fable' }, surface: null }, is_active: false },
      { kind: 'weekly_all', group: 'weekly', percent: 97, severity: 'critical', resets_at: '2026-10-14T10:00:00+00:00', scope: null, is_active: true },
      { kind: 'session', group: 'session', percent: 72, severity: 'normal', resets_at: '2026-10-13T13:00:00+00:00', scope: null, is_active: false },
    ],
  }
  const u = parseAccountUsage(json, 1)
  expect(u?.source).toBe('account')
  expect(u?.windows.map(w => `${w.label} ${w.percentUsed}`)).toEqual(['Session 72', 'Semaine 97', 'Fable sem. 21'])
  expect(usageColor(97, 70, 'critical')).toBe('red')
  expect(usageColor(21, 70, 'normal')).toBe('blue')
  expect(parseAccountUsage({ five_hour: {} }, 1)).toBe(null)
  expect(parseAccountUsage(null, 1)).toBe(null)
})

test('consommation : un échec passager de l’endpoint garde les fenêtres du compte (dont Fable)', () => {
  const prev = parseAccountUsage({ limits: [
    { kind: 'session', percent: 72, resets_at: '2026-10-13T13:00:00+00:00' },
    { kind: 'weekly_all', percent: 97, resets_at: '2026-10-14T10:00:00+00:00' },
    { kind: 'weekly_scoped', group: 'weekly', percent: 21, scope: { model: { display_name: 'Fable' } } },
  ] }, 1)!
  const u = mergeHeaders(prev, [{ kind: 'five_hour', percentUsed: 80 }, { kind: 'seven_day', percentUsed: 98 }], 2, 'HTTP 503')
  expect(u.source).toBe('account')
  expect(u.error).toBe('HTTP 503')
  expect(u.windows.map(w => `${w.label} ${w.percentUsed}`)).toEqual(['Session 80', 'Semaine 98', 'Fable sem. 21'])
  expect(u.windows[0].resetsAt).toBe('2026-10-13T13:00:00+00:00')
})

test('cache de consommation partagé : CLAUDE_CONFIG_DIR (launcher v5) prioritaire', () => {
  expect(usageCachePath('/x/cache', '/home/u', '/mfs/claude')).toBe('/mfs/claude/claude-launcher-cache/usage.json')
  expect(usageCachePath(undefined, undefined, '/mfs/claude/')).toBe('/mfs/claude/claude-launcher-cache/usage.json')
  expect(usageCachePath(undefined, '/home/u', '')).toBe('/home/u/.cache/claude-launcher/usage.json')
})

test('cache de consommation partagé sans CLAUDE_CONFIG_DIR : XDG_CACHE_HOME, sinon ~/.cache, sinon aucun', () => {
  expect(usageCachePath('/x/cache', '/home/u', undefined)).toBe('/x/cache/claude-launcher/usage.json')
  expect(usageCachePath('/x/cache', '/home/u')).toBe('/x/cache/claude-launcher/usage.json')
  expect(usageCachePath(undefined, '/home/u')).toBe('/home/u/.cache/claude-launcher/usage.json')
  expect(usageCachePath('', '/home/u')).toBe('/home/u/.cache/claude-launcher/usage.json')
  expect(usageCachePath(undefined, undefined)).toBe(null)
})

test('cache frais lu sans appel ; échec récent = backoff ; sinon appel', () => {
  const now = 1_000_000
  expect(usageCacheDecision(now - 30_000, null, now, 180_000, 300_000)).toBe('cache')
  // le cache frais prime même après un échec d'une autre session
  expect(usageCacheDecision(now - 30_000, now - 10_000, now, 180_000, 300_000)).toBe('cache')
  expect(usageCacheDecision(now - 240_000, now - 10_000, now, 180_000, 300_000)).toBe('backoff')
  expect(usageCacheDecision(null, now - 10_000, now, 180_000, 300_000)).toBe('backoff')
  expect(usageCacheDecision(now - 400_000, now - 350_000, now, 180_000, 300_000)).toBe('fetch')
  expect(usageCacheDecision(null, null, now, 180_000, 300_000)).toBe('fetch')
})

test('.err daté dans le futur (attente du launcher) : aucun appel tant que now < errMtime + backoff', () => {
  const now = 1_000_000
  // attente de 30 min posée par le launcher : .err daté de now + 25 min
  expect(usageCacheDecision(null, now + 1_500_000, now, 180_000, 300_000)).toBe('backoff')
  expect(usageCacheDecision(now - 400_000, now + 1, now, 180_000, 300_000)).toBe('backoff')
  // fin de l'attente : errMtime + backoff atteint
  expect(usageCacheDecision(null, now - 300_000, now, 180_000, 300_000)).toBe('fetch')
  expect(usageCacheDecision(null, now - 299_999, now, 180_000, 300_000)).toBe('backoff')
})

test('échec de l\'endpoint : un .err futur n\'est jamais réécrit, 429 = attente progressive', () => {
  const now = 1_000_000
  expect(usageFailureAction(now + 60_000, now, 429)).toBe('keep')
  expect(usageFailureAction(now + 60_000, now, 503)).toBe('keep')
  expect(usageFailureAction(now - 60_000, now, 429)).toBe('wait')
  expect(usageFailureAction(null, now, 429)).toBe('wait')
  expect(usageFailureAction(null, now, 401)).toBe('record')
  expect(usageFailureAction(now, now, 503)).toBe('record')
})

test('attente après 429 : 5, 10, 20 puis 30 min (plafond), Retry-After respecté', () => {
  expect(nextUsageWait(null, null)).toBe(300)
  expect(nextUsageWait(300, null)).toBe(600)
  expect(nextUsageWait(600, null)).toBe(1200)
  expect(nextUsageWait(1200, null)).toBe(1800)
  expect(nextUsageWait(1800, null)).toBe(1800)
  expect(nextUsageWait(300, 3600)).toBe(3600)
  expect(nextUsageWait(null, 60)).toBe(300)
  expect(parseUsageWait('600\n')).toBe(600)
  expect(parseUsageWait('')).toBe(null)
  expect(parseUsageWait('abc')).toBe(null)
  expect(parseUsageWait(null)).toBe(null)
  const now = Date.parse('2026-11-08T10:00:00Z')
  expect(parseRetryAfter('120', now)).toBe(120)
  expect(parseRetryAfter('Sun, 08 Nov 2026 10:45:00 GMT', now)).toBe(2700)
  expect(parseRetryAfter('', now)).toBe(null)
  expect(parseRetryAfter('demain', now)).toBe(null)
  expect(parseRetryAfter(undefined, now)).toBe(null)
  // contrat du launcher : .err daté de now + attente − 5 min
  expect(usageErrMtime(now, 300)).toBe(now)
  expect(usageErrMtime(now, 1800)).toBe(now + 1_500_000)
  expect(usageWaitMessage(now, 600)).toMatch(/^trop d’appels à l’endpoint, nouvel essai vers \d\d:\d\d$/)
  const t = new Date(now + 600_000)
  expect(usageWaitMessage(now, 600)).toContain(`${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`)
})

test('intervalle de lecture lu dans la config du launcher, repli 5 min', () => {
  expect(parseUsageRefreshSec('GITHUB_DIR="x"\nUSAGE_REFRESH_SEC=180\n')).toBe(180)
  expect(parseUsageRefreshSec('USAGE_REFRESH_SEC="90"  # commentaire')).toBe(90)
  expect(parseUsageRefreshSec('USAGE_REFRESH_SEC=10')).toBe(60)
  expect(parseUsageRefreshSec('# USAGE_REFRESH_SEC=30')).toBe(null)
  expect(parseUsageRefreshSec('USAGE_REFRESH_SEC=abc')).toBe(null)
  expect(parseUsageRefreshSec('USAGE_REFRESH_SEC=100\nUSAGE_REFRESH_SEC=200')).toBe(200)
  expect(parseUsageRefreshSec(null)).toBe(null)
  // conteneur Claude-Launcher v5 : pas de ~/.config/claude-launcher.conf → repli 300 s
  expect(parseUsageRefreshSec(undefined)).toBe(null)
  expect(usageThresholds(120)).toEqual({ freshMs: 180_000, backoffMs: 300_000 })
  expect(usageThresholds(600)).toEqual({ freshMs: 900_000, backoffMs: 1_200_000 })
  expect(usageThresholds(null)).toEqual({ freshMs: 450_000, backoffMs: 600_000 })
})

test('PR ouvertes : brouillons en dernier, plus recentes d\'abord, champs normalises', () => {
  const prs = buildPrs([
    { number: 3, title: 'c', headRefName: 'feat/c', isDraft: true, reviewDecision: '' },
    { number: 1, title: 'a', headRefName: 'fix/a', isDraft: false, reviewDecision: 'APPROVED' },
    { number: 2, title: 'b', isDraft: false, reviewDecision: null },
  ])
  expect(prs.map(p => p.number)).toEqual([2, 1, 3])
  expect(prs[0]).toEqual({ number: 2, title: 'b', branch: '', isDraft: false, review: null })
  expect(prs[1].review).toBe('APPROVED')
  expect(prs[2].review).toBe(null)
})

test('buildView : liste de PR vide par defaut', () => {
  expect(buildView(ms, [], 1).prs).toEqual([])
})

test('commandes gh pr qui changent les PR ouvertes', () => {
  expect(isGhPrCommand('gh pr create --title x')).toBe(true)
  expect(isGhPrCommand('git push && gh pr merge 12 --merge')).toBe(true)
  expect(isGhPrCommand('gh pr list --state open')).toBe(false)
  expect(isGhPrCommand('gh issue edit 3 --add-label PRET')).toBe(false)
})

const MTIME = Date.UTC(2026, 10, 23, 12, 0, 0, 0)
const win = (o: Record<string, unknown>) => ({ kind: 'session', scope: null, resets_at: null, exhausts_at: null, level: null, alert: null, ...o })
const levelsFile = (windows: unknown[], over: Record<string, unknown> = {}) =>
  ({ schema: 1, computed_at: new Date(MTIME).toISOString(), source_mtime: new Date(MTIME).toISOString(), windows, ...over })

test('usageLevelsPath : voisin de usage.json', () => {
  expect(usageLevelsPath('/cfg/claude-launcher-cache/usage.json')).toBe('/cfg/claude-launcher-cache/usage-levels.json')
})

test('parseUsageLevels : fichier valide, périmé, schéma inconnu, invalide', () => {
  const ok = parseUsageLevels(levelsFile([win({ level: 'red', alert: '⚠ épuisé ~14:20', exhausts_at: '2026-11-23T14:20:00.000Z' }), win({ kind: 'x' }), { nope: 1 }]), MTIME)!
  expect(ok.length).toBe(2)
  expect(ok[0].level).toBe('red')
  // tolérance ±1 s, au-delà : périmé
  expect(parseUsageLevels(levelsFile([win({})]), MTIME + 900)).not.toBeNull()
  expect(parseUsageLevels(levelsFile([win({})]), MTIME + 1500)).toBeNull()
  expect(parseUsageLevels(levelsFile([win({})], { schema: 2 }), MTIME)).toBeNull()
  expect(parseUsageLevels(levelsFile([win({})], { source_mtime: 'n/a' }), MTIME)).toBeNull()
  expect(parseUsageLevels({ schema: 1, source_mtime: new Date(MTIME).toISOString() }, MTIME)).toBeNull()
  expect(parseUsageLevels(null, MTIME)).toBeNull()
  // niveau inconnu → null (neutre)
  expect(parseUsageLevels(levelsFile([win({ level: 'purple' })]), MTIME)![0].level).toBeNull()
})

test('matchLevel : kind + scope, repli kind + resets_at, dépense ignorée', () => {
  const fable = { model: { id: 'm-fable', display_name: 'Fable' }, surface: null }
  const opus = { model: { id: 'm-opus', display_name: 'Opus' }, surface: null }
  const L = parseUsageLevels(levelsFile([
    win({ kind: 'session', level: 'green' }),
    win({ kind: 'weekly_scoped', scope: fable, resets_at: '2026-11-25T12:00:00Z', level: 'yellow' }),
    win({ kind: 'weekly_scoped', scope: opus, resets_at: '2026-11-26T12:00:00Z', level: 'red' }),
  ]), MTIME)!
  expect(matchLevel(L, { kind: 'session', scope: null, resetsAt: null })!.level).toBe('green')
  expect(matchLevel(L, { kind: 'weekly_scoped', scope: fable, resetsAt: '2026-11-25T12:00:00Z' })!.level).toBe('yellow')
  expect(matchLevel(L, { kind: 'weekly_scoped', scope: opus, resetsAt: '2026-11-26T12:00:00Z' })!.level).toBe('red')
  // scope absent côté panneau : repli sur resets_at
  expect(matchLevel(L, { kind: 'weekly_scoped', scope: null, resetsAt: '2026-11-26T12:00:00.000Z' })!.level).toBe('red')
  // ambigu (même kind, pas de scope, pas de reset) → pas de niveau
  expect(matchLevel(L, { kind: 'weekly_scoped', scope: null, resetsAt: null })).toBeNull()
  // fenêtre absente du fichier, ou dépense
  expect(matchLevel(L, { kind: 'weekly_all', scope: null, resetsAt: null })).toBeNull()
  expect(matchLevel(L, { kind: 'spend', scope: null, resetsAt: null })).toBeNull()
})

test('levelDisplay : cas rouge / orange / vert / non fiable', () => {
  const now = Date.UTC(2026, 10, 23, 12, 0)
  const at = (min: number) => new Date(now + min * 60_000).toISOString()
  const red = levelDisplay(win({ level: 'red', alert: '⚠ épuisé ~12:42', exhausts_at: at(42) }) as never, now)
  expect(red).toEqual({ color: 'red', text: '⚠ épuisé ~42 min', alert: true })
  const yellow = levelDisplay(win({ level: 'yellow', exhausts_at: at(26 * 60) }) as never, now)
  expect(yellow.color).toBe('yellow')
  expect(yellow.alert).toBe(false)
  expect(yellow.text).toMatch(/^épuisé ~demain /)
  expect(levelDisplay(win({ level: 'green', exhausts_at: at(5 * 24 * 60) }) as never, now).color).toBe('green')
  // couleur d'après la projection (le niveau du launcher est ignoré dès que les deux dates existent)
  const reset = Date.UTC(2026, 11, 9, 10, 0)
  const h = (n: number) => new Date(reset + n * 3_600_000).toISOString()
  const c = (ex: string) => levelDisplay(win({ level: 'green', resets_at: new Date(reset).toISOString(), exhausts_at: ex }) as never, now)
  expect(c(h(-30))).toMatchObject({ color: 'red', alert: true })              // avant le renew
  expect(c(h(1))).toMatchObject({ color: 'yellow', alert: false })            // le jour du renew, après lui
  expect(c(h(24 * 5))).toMatchObject({ color: 'green', alert: false })        // jours plus tard
  expect(c(h(24 * 5)).text).toMatch(/^épuisé ~/)                             // l'estimation reste affichée
  expect(projectionColor(NaN, reset)).toBeNull()
  // projection non fiable : neutre, « épuisé ? »
  expect(levelDisplay(win({}) as never, now)).toEqual({ color: undefined, text: 'épuisé ?', alert: false })
  // déjà épuisé
  expect(levelDisplay(win({ level: 'red', alert: '⚠ épuisé', exhausts_at: at(-5) }) as never, now).text).toBe('⚠ épuisé')
})
