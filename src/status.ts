import { BoardConfig, Card } from "./types";

/** Status values that mean the task was finished. */
const DONE_RE = /^(done|complete|completed)$/i;
/** Status values that mean the task was dropped — closed, but not achieved. */
const ABANDONED_RE = /^(abandoned|cancell?ed|dropped|won'?t do)$/i;
/** Parked tasks are paused on purpose: still open, but never overdue. */
const PARKED_RE = /^(parked|paused|on[ -]?hold)$/i;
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
  const def = config.properties.find((p) => p.name === config.groupBy);
  if (!def || def.type !== "select") return true;
  const options = (def.options ??= []);
  if (!options.some((o) => PARKED_RE.test(o.name))) {
    const at = options.findIndex((o) => isClosedStatus(o.name) || ARCHIVED_RE.test(o.name));
    options.splice(at < 0 ? options.length : at, 0, { name: PARKED_STATUS, color: PARKED_COLOR });
  }
  if (!config.columns.some((c) => PARKED_RE.test(c.id))) {
    const at = config.columns.findIndex((c) => isClosedStatus(c.id) || ARCHIVED_RE.test(c.id));
    config.columns.splice(at < 0 ? config.columns.length : at, 0, { id: PARKED_STATUS, color: PARKED_COLOR });
  }
  return true;
}

/** Where "Resume" sends a parked task: In progress if the board has it, else the first open status. */
export function resumeStatus(config: BoardConfig): string {
  const def = config.properties.find((p) => p.name === config.groupBy);
  const names = (def?.options ?? []).map((o) => o.name);
  return (
    names.find((n) => /^in[ -]?progress$/i.test(n)) ??
    names.find((n) => !isClosedStatus(n) && !PARKED_RE.test(n) && !ARCHIVED_RE.test(n)) ??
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
