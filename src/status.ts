import { BoardConfig, Card, Quest } from "./types";

/** Status values that mean the task was finished. */
const DONE_RE = /^(done|complete|completed)$/i;
/** Status values that mean the task was dropped — closed, but not achieved. */
const ABANDONED_RE = /^(abandoned|cancell?ed|dropped|won'?t do)$/i;
/** Parked tasks are paused on purpose: still open, but never overdue. */
const PARKED_RE = /^(parked|paused|on[ -]?hold)$/i;
/** Backlog tasks wait on the board for a sprint: they never show in the sprint view. */
const BACKLOG_RE = /^backlog$/i;
/** Archived tasks are put away: hidden from Journey/Timeline, out of progress. */
const ARCHIVED_RE = /^archived?$/i;

/** The card's status (the board's group-by property) as text. */
export function statusOf(config: BoardConfig, card: Card): string {
  const v = card.props[config.groupBy];
  if (v === undefined || v === null) return "";
  return String(Array.isArray(v) ? v[0] ?? "" : v).trim();
}

export function isDone(config: BoardConfig, card: Card): boolean {
  return DONE_RE.test(statusOf(config, card));
}

export function isAbandoned(config: BoardConfig, card: Card): boolean {
  return ABANDONED_RE.test(statusOf(config, card));
}

export function isParked(config: BoardConfig, card: Card): boolean {
  return PARKED_RE.test(statusOf(config, card));
}

export function isParkedStatus(status: string): boolean {
  return PARKED_RE.test(status);
}

/** The status name a "Park" action writes. */
export const PARKED_STATUS = "Parked";
export const PARKED_COLOR = "orange";

/**
 * Give the board a Parked status once (option + column, placed before the
 * first closed status). Returns true when the config changed. Runs only
 * once per board, so deleting Parked later sticks.
 */
export function ensureParkedStatus(config: BoardConfig): boolean {
  if (config.parkedSeeded) return false;
  config.parkedSeeded = true;
  const closedAt = (n: string) => isClosedStatus(n) || ARCHIVED_RE.test(n);
  seedStatus(config, PARKED_RE, PARKED_STATUS, PARKED_COLOR, closedAt);
  return true;
}

export const BACKLOG_STATUS = "Backlog";
export const BACKLOG_COLOR = "brown";

/** Give the board a Backlog status once, as its first option + column. */
export function ensureBacklogStatus(config: BoardConfig): boolean {
  if (config.backlogSeeded) return false;
  config.backlogSeeded = true;
  seedStatus(config, BACKLOG_RE, BACKLOG_STATUS, BACKLOG_COLOR, () => true);
  return true;
}

/**
 * Add a status option + column unless one matching `re` exists. It goes
 * before the first name `before` accepts (or at the end).
 */
function seedStatus(
  config: BoardConfig,
  re: RegExp,
  name: string,
  color: string,
  before: (name: string) => boolean
): void {
  const def = config.properties.find((p) => p.name === config.groupBy);
  if (!def || def.type !== "select") return;
  const options = (def.options ??= []);
  if (!options.some((o) => re.test(o.name))) {
    const at = options.findIndex((o) => before(o.name));
    options.splice(at < 0 ? options.length : at, 0, { name, color });
  }
  if (!config.columns.some((c) => re.test(c.id))) {
    const at = config.columns.findIndex((c) => before(c.id));
    config.columns.splice(at < 0 ? config.columns.length : at, 0, { id: name, color });
  }
}

export function isBacklog(config: BoardConfig, card: Card): boolean {
  return BACKLOG_RE.test(statusOf(config, card));
}

/** "Not started" (or To do) if the board has it, else "". */
function notStartedStatus(names: string[]): string {
  return names.find((n) => /^(not[ -]?started|to[ -]?do)$/i.test(n)) ?? "";
}

/** Where "Resume" sends a parked task: In progress if the board has it, else the first open status. */
export function resumeStatus(config: BoardConfig): string {
  const def = config.properties.find((p) => p.name === config.groupBy);
  const names = (def?.options ?? []).map((o) => o.name);
  return (
    names.find((n) => /^in[ -]?progress$/i.test(n)) ??
    names.find((n) => !isClosedStatus(n) && !PARKED_RE.test(n) && !ARCHIVED_RE.test(n) && !BACKLOG_RE.test(n)) ??
    ""
  );
}

export function isArchived(config: BoardConfig, card: Card): boolean {
  return ARCHIVED_RE.test(statusOf(config, card));
}

/**
 * Progress that ignores abandoned tasks: done ÷ (total − abandoned).
 * Pass cards with archived ones already filtered out.
 */
export function progressOf(config: BoardConfig, cards: Card[]) {
  const done = cards.filter((c) => isDone(config, c)).length;
  const abandoned = cards.filter((c) => isAbandoned(config, c)).length;
  const parked = cards.filter((c) => isParked(config, c)).length;
  const counted = cards.length - abandoned;
  return { done, abandoned, parked, counted, pct: counted ? Math.round((done / counted) * 100) : 0 };
}

/** Done or abandoned — the task is closed. Works on a raw status string. */
export function isClosedStatus(status: string): boolean {
  return DONE_RE.test(status) || ABANDONED_RE.test(status);
}

export function isArchivedStatus(status: string): boolean {
  return ARCHIVED_RE.test(status);
}

/** Status options of the board's group-by property, in order. */
function statusOptions(config: BoardConfig): string[] {
  const def = config.properties.find((p) => p.name === config.groupBy);
  return (def?.options ?? []).map((o) => o.name);
}

/**
 * The status a new task starts with: the board's chosen one, else Not started
 * (if the board has it), else the first open status, else the first option.
 */
export function newTaskStatus(config: BoardConfig): string {
  const opts = statusOptions(config);
  if (config.newTaskStatus && opts.includes(config.newTaskStatus)) return config.newTaskStatus;
  return notStartedStatus(opts) || resumeStatus(config) || opts[0] || "";
}

/** A quest's own status (its note's group-by property), or "". */
export function questStatusOf(config: BoardConfig, quest: Quest | undefined | null): string {
  const v = quest?.props[config.groupBy];
  if (v === undefined || v === null) return "";
  return String(Array.isArray(v) ? v[0] ?? "" : v).trim();
}

/**
 * Quests with a status of their own pass it down: each of their tasks is
 * treated as that status (in memory only — the task notes keep their own,
 * which comes back when the quest's status is cleared).
 */
export function applyQuestStatus(config: BoardConfig, cards: Card[], quests: Quest[]): void {
  const byName = new Map<string, string>();
  for (const q of quests) {
    const s = questStatusOf(config, q);
    if (s) byName.set(q.name, s);
  }
  if (!byName.size) return;
  for (const c of cards) {
    const s = c.quest ? byName.get(c.quest) : undefined;
    if (!s) continue;
    c.inherited = { quest: c.quest!, own: statusOf(config, c) };
    c.props[config.groupBy] = s;
  }
}

/** The board's Done option name (e.g. "Done", "Complete"), or "". */
export function doneStatus(config: BoardConfig): string {
  return statusOptions(config).find((o) => DONE_RE.test(o)) ?? "";
}

/** The board's Abandoned / Cancelled option, or "". */
export function abandonedStatus(config: BoardConfig): string {
  return statusOptions(config).find((o) => ABANDONED_RE.test(o)) ?? "";
}
