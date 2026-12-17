// A calendar popover drawn with Obsidian's own colours (the native date popup
// is Chromium's and can't be themed). Weeks start on Monday; dates in and out
// are local Date objects.

import { App, Scope, setIcon } from "obsidian";
import { withIcon } from "./icons";
import { addDays, dayNum, formatDMY, today } from "./dates";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** Set once by the plugin, so the popover can take over Esc / Enter / arrows. */
let appRef: App | null = null;
export function setCalendarApp(app: App): void {
  appRef = app;
}

export interface CalendarOptions {
  anchor: HTMLElement;
  value: Date | null;
  onPick: (d: Date | null) => void;
  onClose?: () => void;
}

let open: CalendarPopover | null = null;

/** Open a calendar under `anchor` (closing any other one). */
export function openCalendar(o: CalendarOptions): CalendarPopover {
  open?.close();
  open = new CalendarPopover(o);
  return open;
}

export function isCalendarOpenFor(anchor: HTMLElement): boolean {
  return !!open && open.anchor === anchor;
}

export class CalendarPopover {
  readonly anchor: HTMLElement;
  private el: HTMLElement;
  private grid!: HTMLElement;
  private title!: HTMLElement;
  /** First day of the month shown. */
  private month: Date;
  /** Keyboard-highlighted day. */
  private focus: Date;
  private scope: Scope | null = null;
  private closed = false;
  private onOutside = (e: PointerEvent) => {
    const t = e.target as Node;
    if (!this.el.contains(t) && !this.anchor.contains(t)) this.close();
  };
  private onScroll = (e: Event) => {
    if (!this.el.contains(e.target as Node)) this.position();
  };

  constructor(private o: CalendarOptions) {
    this.anchor = o.anchor;
    const start = o.value ?? today();
    this.focus = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    this.month = new Date(start.getFullYear(), start.getMonth(), 1);

    const doc = o.anchor.ownerDocument;
    // Inside a modal the popover must live in it, or the modal takes focus back.
    const host = (o.anchor.closest(".modal") as HTMLElement | null) ?? doc.body;
    this.el = host.createDiv({ cls: "nk-cal", attr: { role: "dialog", "aria-label": "Pick a date" } });
    this.build();
    this.render();
    this.position();

    if (appRef) {
      this.scope = new Scope(appRef.scope);
      const key = (k: string, fn: () => void, mods: ("Shift")[] = []) =>
        this.scope!.register(mods, k, () => { fn(); return false; });
      key("Escape", () => this.close());
      key("Enter", () => this.pick(this.focus));
      key("ArrowLeft", () => this.moveFocus(-1));
      key("ArrowRight", () => this.moveFocus(1));
      key("ArrowUp", () => this.moveFocus(-7));
      key("ArrowDown", () => this.moveFocus(7));
      key("PageUp", () => this.shiftMonth(-1, true));
      key("PageDown", () => this.shiftMonth(1, true));
      key("PageUp", () => this.shiftMonth(-12, true), ["Shift"]);
      key("PageDown", () => this.shiftMonth(12, true), ["Shift"]);
      appRef.keymap.pushScope(this.scope);
    }
    // Next tick, so the click that opened it doesn't close it.
    window.setTimeout(() => {
      if (this.closed) return;
      doc.addEventListener("pointerdown", this.onOutside, true);
      doc.addEventListener("scroll", this.onScroll, true);
    }, 0);
  }

  private build(): void {
    const head = this.el.createDiv({ cls: "nk-cal-head" });
    this.title = head.createDiv({ cls: "nk-cal-title" });
    const nav = head.createDiv({ cls: "nk-cal-nav" });
    const prev = nav.createDiv({ cls: "clickable-icon nk-cal-arrow", attr: { "aria-label": "Previous month" } });
    setIcon(prev, "chevron-left");
    prev.addEventListener("click", () => this.shiftMonth(-1));
    const next = nav.createDiv({ cls: "clickable-icon nk-cal-arrow", attr: { "aria-label": "Next month" } });
    setIcon(next, "chevron-right");
    next.addEventListener("click", () => this.shiftMonth(1));

    const week = this.el.createDiv({ cls: "nk-cal-week" });
    for (const w of WEEKDAYS) week.createDiv({ cls: "nk-cal-wd", text: w });
    this.grid = this.el.createDiv({ cls: "nk-cal-grid" });

    const foot = this.el.createDiv({ cls: "nk-cal-foot" });
    withIcon(foot.createEl("button", { cls: "nk-cal-btn", text: "Clear" }), "eraser").addEventListener("click", () => {
      this.o.onPick(null);
      this.close();
    });
    withIcon(foot.createEl("button", { cls: "nk-cal-btn mod-cta", text: "Today" }), "calendar-check").addEventListener("click", () =>
      this.pick(today())
    );
  }

  private render(): void {
    const m = this.month;
    this.title.setText(`${MONTH_NAMES[m.getMonth()]} ${m.getFullYear()}`);
    this.grid.empty();
    const lead = (m.getDay() + 6) % 7; // Monday-first offset
    const first = addDays(m, -lead);
    const sel = this.o.value ? dayNum(this.o.value) : null;
    const now = dayNum(today());
    const foc = dayNum(this.focus);
    for (let i = 0; i < 42; i++) {
      const d = addDays(first, i);
      const n = dayNum(d);
      const cell = this.grid.createDiv({ cls: "nk-cal-day", text: String(d.getDate()) });
      cell.setAttr("aria-label", formatDMY(d));
      if (d.getMonth() !== m.getMonth()) cell.addClass("is-other");
      if (n === now) cell.addClass("is-today");
      if (n === sel) cell.addClass("is-selected");
      if (n === foc) cell.addClass("is-focused");
      const dow = d.getDay();
      if (dow === 0 || dow === 6) cell.addClass("is-weekend");
      cell.addEventListener("click", () => this.pick(d));
    }
  }

  private pick(d: Date): void {
    this.o.onPick(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
    this.close();
  }

  private moveFocus(days: number): void {
    this.focus = addDays(this.focus, days);
    if (this.focus.getMonth() !== this.month.getMonth() || this.focus.getFullYear() !== this.month.getFullYear()) {
      this.month = new Date(this.focus.getFullYear(), this.focus.getMonth(), 1);
    }
    this.render();
  }

  private shiftMonth(by: number, moveFocus = false): void {
    this.month = new Date(this.month.getFullYear(), this.month.getMonth() + by, 1);
    if (moveFocus) {
      const last = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 0).getDate();
      this.focus = new Date(this.month.getFullYear(), this.month.getMonth(), Math.min(this.focus.getDate(), last));
    }
    this.render();
  }

  /** Below the anchor (above if there's no room), kept inside the window. */
  private position(): void {
    const win = this.anchor.ownerDocument.defaultView ?? window;
    const a = this.anchor.getBoundingClientRect();
    const w = this.el.offsetWidth || 260;
    const h = this.el.offsetHeight || 320;
    const pad = 8;
    let top = a.bottom + 4;
    if (top + h > win.innerHeight - pad && a.top - 4 - h > pad) top = a.top - 4 - h;
    const left = Math.max(pad, Math.min(a.left, win.innerWidth - w - pad));
    this.el.style.top = `${Math.max(pad, top)}px`;
    this.el.style.left = `${left}px`;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (open === this) open = null;
    const doc = this.anchor.ownerDocument;
    doc.removeEventListener("pointerdown", this.onOutside, true);
    doc.removeEventListener("scroll", this.onScroll, true);
    if (this.scope && appRef) appRef.keymap.popScope(this.scope);
    this.el.remove();
    this.o.onClose?.();
  }
}
