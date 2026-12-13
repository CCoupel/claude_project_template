export type Issue = {
  number: number
  title: string
  /** Label d'état (`PLANNING`… `DONE`), `SANS PHASE` sans label, `FERMÉE` pour une issue fermée. */
  phase: string
  /** Lot parent (`LOT-2` pour `LOT-2` ou `LOT-2.1`). */
  lot: string | null
  /** Unité de livraison : label de lot posé sur l'issue (`LOT-2.1`), en majuscules. */
  lotLabel: string | null
  isBlocked: boolean
  /** Label `VALID-HUMAINE` : validation humaine requise. */
  needsHuman: boolean
  /** Label `QA-AGENT` (ancien `QA-CHROME`) : scénarios `AGENT` joués par la QA (Chrome, kubectl, fichiers…), sans ko. */
  agentChecked: boolean
  isClosed: boolean
}
export type MilestoneRow = { title: string; open: number; closed: number }
/** Pull request ouverte, affichée quand aucun milestone n'est en cours. */
export type PullRow = {
  number: number
  title: string
  branch: string
  isDraft: boolean
  /** Décision de revue GitHub : `APPROVED`, `CHANGES_REQUESTED`, `REVIEW_REQUIRED`, ou null. */
  review: string | null
}
export type View = {
  /** Milestone en cours, ou null quand aucun n'a d'issue en phase. */
  current: string | null
  /** Vrai quand le milestone en cours n'a plus d'issue ouverte : publication / déploiement PROD en cours. */
  isReleasing: boolean
  /** État du milestone en cours (ligne `**Etat** :` de sa description, GITHUB.md 3.0bis), ex. `⏸ a publier` ; absent sinon. */
  state?: string | null
  /** Issues ouvertes du milestone en cours. */
  issues: Issue[]
  /** Issues fermées du milestone en cours (lots livrés de l'arbre). */
  closed: Issue[]
  /** Issues ouvertes de chaque milestone ouvert (par titre) : contenu dépliable de la liste des milestones. */
  byMilestone: Record<string, Issue[]>
  /** Objectif de chaque lot / sous-lot (`LOT-2.1` → « Export CSV ») : description de son label. */
  lotTitles: Record<string, string>
  milestones: MilestoneRow[]
  /** PR ouvertes, lues seulement quand aucun milestone n'est en cours (vide sinon). */
  prs: PullRow[]
  /** Couleur GitHub (hex sans #) de chaque label du dépôt. */
  colors: Record<string, string>
  updatedAt: number
  error: string | null
}

export type UsageWindow = {
  /** Fenêtre telle que rapportée (`session`, `weekly_all`, `weekly_scoped` ; ou `five_hour`, `seven_day` via les en-têtes). */
  kind: string
  /** Libellé court affiché : « Session », « Semaine », « Fable sem. »… */
  label: string
  /** 0 à 100 (au-delà sur un plafond de dépense dépassé). */
  percentUsed: number
  /** Réinitialisation, ISO 8601 ; absent quand l'API ne la donne pas. */
  resetsAt: string | null
  /** Gravité rapportée par l'endpoint d'utilisation (`normal`, `warning`, `critical`), null via les en-têtes. */
  severity: string | null
  /** `scope` de l'endpoint (modèle ou surface de la limite hebdomadaire distincte), null sinon. Sert à joindre `usage-levels.json`. */
  scope?: { model?: { id?: string | null; display_name?: string | null } | null; surface?: string | null } | null
}
/** Une fenêtre de `usage-levels.json` (schéma 1, écrit par Claude-Launcher ≥ 6.8.1) : le panneau ne calcule rien. */
export type UsageLevelWindow = {
  kind: string
  scope: unknown
  resets_at: string | null
  exhausts_at: string | null
  level: 'red' | 'yellow' | 'green' | null
  alert: string | null
}
export type Usage = {
  windows: UsageWindow[]
  /** `account` : endpoint d'utilisation du compte (toutes les limites, dont par modèle) ; `headers` : en-têtes de la dernière réponse. */
  source: 'account' | 'headers' | null
  /** Dernière mesure reçue (ms), 0 avant la première. */
  updatedAt: number
  /** Dernier échec de lecture de l'endpoint du compte (les valeurs affichées datent alors de la lecture précédente), null sinon. */
  error: string | null
}

declare module 'claude-code' {
  interface PluginState {
    /** `expanded` : lots / sous-lots dépliés ou repliés par l'utilisateur, clé `<milestone>|<LOT-n>`. */
    'milestone-panel': { view: View; usage: Usage; levels: UsageLevelWindow[] | null; expanded: Record<string, boolean> }
  }
}
