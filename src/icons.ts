import { setIcon } from "obsidian";

/** Lucide icon for each toolbar segment value (views, grouping, layout, zoom). */
export const SEG_ICONS: Record<string, string> = {
  board: "kanban",
  journey: "route",
  timeline: "gantt-chart",
  sprint: "zap",
  daily: "calendar-check",
  quest: "flag",
  status: "circle-dot",
  rows: "rows-3",
  weeks: "columns-3",
  week: "calendar-days",
  month: "calendar",
  quarter: "calendar-range",
};

/** Put a small icon in front of a button's label. Works for plain elements and Obsidian ButtonComponents. */
export function withIcon<T extends HTMLElement>(el: T, icon: string): T {
  const s = createSpan({ cls: "nk-btn-icon" });
  setIcon(s, icon);
  el.prepend(s);
  el.addClass("nk-has-icon");
  return el;
}

/** Same, for an Obsidian ButtonComponent; returns it so `addButton((b) => iconBtn(b.setButtonText(…), "x"))` reads inline. */
export function iconBtn<B extends { buttonEl: HTMLElement }>(b: B, icon: string): B {
  withIcon(b.buttonEl, icon);
  return b;
}
