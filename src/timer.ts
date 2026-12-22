import { App, TFile, setIcon } from "obsidian";
import { BoardConfig, Card, TASK_CREATED } from "./types";
import { formatDMY, parseDateTime, toISODateTime } from "./dates";

/** When the task's timer started: the first character typed in the note body. */
export const TASK_STARTED = "Started";
/** When the timer stopped: the first status change after it started. */
export const TASK_STOPPED = "Stopped";
/**
 * Per-task timer switch. Timers are opt-in: a task is timed when this is true,
 * or when the board times every task (Board settings) and it isn't false.
 * A task that already has a Started stamp keeps its timer until it's removed.
 */
export const TASK_TIMER = "Timer";

/** Created / timer bits a board can switch off (Board settings). */
export const TIME_PARTS = [
  ["created", "Created on cards"],
  ["timer", "Timer on cards"],
  ["autoTimer", "Start timer on first typing"],
  ["autoProgress", "In progress on first typing"],
] as const;
export type TimePart = (typeof TIME_PARTS)[number][0];

export function timeOn(config: BoardConfig, part: TimePart): boolean {
  return !(config.timeHidden ?? []).includes(part);
}

const yes = (v: unknown) => v === true || v === "true";
const no = (v: unknown) => v === false || v === "false";

/** Does this task have a timer (running, finished, or waiting for the first typing)? */
export function isTimed(config: BoardConfig, props: Record<string, unknown>): boolean {
  const flag = props[TASK_TIMER];
  if (no(flag)) return false;
  return yes(flag) || !!config.timerAll || !!props[TASK_STARTED];
}

/** Does the task's note have anything below its frontmatter? (Reads the file, not the cache.) */
export async function hasBody(app: App, file: TFile): Promise<boolean> {
  const data = await app.vault.read(file);
  return data.replace(/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/, "").trim() !== "";
}

/**
 * Switch a task's timer on or off (frontmatter edit). On: the timer starts now if
 * the note already has text, else at the first character typed. Off: the
 * Started / Stopped stamps go too.
 */
export function setTimer(
  config: BoardConfig,
  on: boolean,
  bodyHasText: boolean
): (fm: Record<string, unknown>) => void {
  return (fm) => {
    if (on) {
      if (config.timerAll) delete fm[TASK_TIMER];
      else fm[TASK_TIMER] = true;
      if (bodyHasText && !fm[TASK_STARTED]) fm[TASK_STARTED] = toISODateTime(new Date());
    } else {
      delete fm[TASK_STARTED];
      delete fm[TASK_STOPPED];
      if (config.timerAll) fm[TASK_TIMER] = false;
      else delete fm[TASK_TIMER];
    }
  };
}

/** Statuses that mean "not begun yet" (auto In progress only moves these). */
export function isUnstartedStatus(status: string): boolean {
  return status === "" || /^(not[ -]?started|to[ -]?do|backlog)$/i.test(status);
}

/** "<1m", "12m", "3h 05m", "2d 4h". */
export function formatSpan(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 1) return "<1m";
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(mm).padStart(2, "0")}m`;
  return `${mm}m`;
}

export interface TaskTimer {
  start: Date;
  stop: Date | null;
}

export function timerOf(props: Record<string, unknown>): TaskTimer | null {
  const start = parseDateTime(props[TASK_STARTED]);
  if (!start) return null;
  return { start, stop: parseDateTime(props[TASK_STOPPED]) };
}

export function createdOf(card: Card): Date {
  return parseDateTime(card.props[TASK_CREATED]) ?? new Date(card.file.stat.ctime);
}

const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const dm = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

/** The timer chip's text (and tooltip), now. */
function timerText(t: TaskTimer): { text: string; title: string } {
  const end = t.stop ?? new Date();
  const span = formatSpan(end.getTime() - t.start.getTime());
  const since = `${formatDMY(t.start)} ${hm(t.start)}`;
  return t.stop
    ? { text: span, title: `Took ${span}: ${since} → ${formatDMY(t.stop)} ${hm(t.stop)}` }
    : { text: span, title: `Running since ${since} (stops on the next status change)` };
}

/** Created + timer chips on a card face, as the board's settings allow. */
export function renderTimeChips(wrap: HTMLElement, config: BoardConfig, card: Card): void {
  // A board that lists its own "Created" property on cards already shows it.
  if (timeOn(config, "created") && !config.cardProps.includes(TASK_CREATED)) {
    const d = createdOf(card);
    const chip = wrap.createSpan({ cls: "nk-time-chip nk-created-chip" });
    setIcon(chip.createSpan({ cls: "nk-prop-icon" }), "clock");
    chip.createSpan({ text: `${dm(d)} ${hm(d)}` });
    chip.setAttr("title", `Created ${formatDMY(d)} ${hm(d)}`);
  }
  const t = timeOn(config, "timer") && isTimed(config, card.props) ? timerOf(card.props) : null;
  if (t) {
    const chip = wrap.createSpan({ cls: "nk-time-chip nk-timer" });
    chip.toggleClass("is-running", !t.stop);
    if (!t.stop) chip.setAttr("data-start", String(t.start.getTime()));
    setIcon(chip.createSpan({ cls: "nk-prop-icon" }), t.stop ? "timer-off" : "timer");
    const { text, title } = timerText(t);
    chip.createSpan({ cls: "nk-timer-text", text });
    chip.setAttr("title", title);
  }
}

/** Refresh every running timer chip under `root` (called on an interval). */
export function tickTimers(root: HTMLElement): void {
  root.findAll(".nk-timer.is-running").forEach((chip) => {
    const start = Number(chip.getAttr("data-start"));
    if (!start) return;
    const { text, title } = timerText({ start: new Date(start), stop: null });
    chip.find(".nk-timer-text")?.setText(text);
    chip.setAttr("title", title);
  });
}
