import { Menu, setIcon } from "obsidian";
import { withIcon } from "./icons";
import { BoardConfig, Card, DailyPart, INBOX, Quest, TASK_DUE, TASK_PLANNED } from "./types";
import { applyColor } from "./colors";
import { applyHighlight, highlightChip } from "./highlight";
import { renderTimeChips } from "./timer";
import { isCalendarOpenFor, openCalendar } from "./calendar";
import { addDays, dayNum, formatDMY, parseDate, shortDate, toISO, today } from "./dates";
import { randomIconFor } from "./modals/emoji-picker";
import { onHold } from "./touch";

type Pos = { x: number; y: number };

// ---- Planned days (pure) ----------------------------------------------------

/** The days (YYYY-MM-DD) a task was planned for, oldest first. */
export function plannedDays(card: Card): string[] {
  const v = card.props[TASK_PLANNED];
  const list = Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v];
  const out = new Set<string>();
  for (const x of list) {
    const d = parseDate(x);
    if (d) out.add(toISO(d));
  }
  return [...out].sort();
}

export function isPlannedOn(card: Card, iso: string): boolean {
  return plannedDays(card).includes(iso);
}

/** `days` with `iso` added (or removed), sorted and de-duplicated. */
export function withPlanned(days: string[], iso: string, on: boolean): string[] {
  const set = new Set(days);
  if (on) set.add(iso);
  else set.delete(iso);
  return [...set].sort();
}

/** Tasks planned on `iso`, in the saved order (new ones at the end, by title). */
export function dayPlan(cards: Card[], iso: string, order: string[] = []): Card[] {
  const planned = cards.filter((c) => isPlannedOn(c, iso));
  const rank = new Map(order.map((p, i) => [p, i]));
  return planned.sort(
    (a, b) =>
      (rank.get(a.path) ?? Infinity) - (rank.get(b.path) ?? Infinity) || a.title.localeCompare(b.title)
  );
}

// ---- Rendering --------------------------------------------------------------

/** Everything the daily view needs from the board view. */
export interface DailyCtx {
  config: BoardConfig;
  cards: Card[];
  /** Quests in board order (the tree's groups); "No quest" comes last. */
  quests: Quest[];
  /** Days away from today (0 = today). */
  offset: number;
  setOffset(offset: number): void;
  statuses: { name: string; color: string }[];
  statusText(card: Card): string;
  statusColor(card: Card): string | undefined;
  questColor(name: string): string | undefined;
  isDone(card: Card): boolean;
  isAbandoned(card: Card): boolean;
  isArchived(card: Card): boolean;
  isParked(card: Card): boolean;
  isRadiant(card: Card): boolean;
  /** Add `cards` to the plan of `iso` (just before task path `before`, else at the end). */
  plan(cards: Card[], iso: string, before?: string | null): void;
  unplan(card: Card, iso: string): void;
  /** Move a task's plan from day `from` to day `to` (a closed task's Closed date follows). */
  moveDay(card: Card, from: string, to: string): void;
  /** Move an already-planned task within the day's list. */
  reorder(path: string, iso: string, before: string | null): void;
  setStatus(card: Card, status: string): void;
  /** Checkbox click: open → Done → Abandoned → back to an open status. */
  toggleDone(card: Card): void;
  toggleQuest(key: string): void;
  setShowDone(on: boolean): void;
  openCard(card: Card): void;
  cardMenu(pos: Pos, card: Card): void;
  /** Open a quest's note (its page). */
  openQuest(name: string): void;
  /** Move a task into quest `key` (INBOX = no quest). */
  moveToQuest(card: Card, key: string): void;
  /** New task in quest `key` (INBOX = no quest), planned for `iso`, opened to edit. */
  addTask(key: string, iso: string): void;
  /** Re-render without changing anything (UI-only state changed). */
  refresh(): void;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Task being dragged: from the tree (`fromDay` null) or within the day list. */
let drag: { card: Card; fromDay: boolean } | null = null;
/** Tree filter text — survives re-renders while you type. */
let filterText = "";
/** Collapse key for the tree's "Unfinished" group (can't clash with a quest folder name). */
const UNFINISHED_KEY = "::unfinished";

export function renderDaily(root: HTMLElement, ctx: DailyCtx): void {
  const now = today();
  const day = addDays(now, ctx.offset);
  const iso = toISO(day);
  const yesterday = toISO(addDays(day, -1));
  const plan = dayPlan(ctx.cards, iso, ctx.config.dailyOrder?.[iso]);
  const closed = (c: Card) => ctx.isDone(c) || ctx.isAbandoned(c);
  const off = new Set(ctx.config.dailyHidden ?? []);
  const on = (part: DailyPart) => !off.has(part);
  // Ticking a task off never moves it: the list keeps the day's own order.
  const shown = plan;

  /** Quest chip/pill click: open the quest page and/or move the task to another quest. */
  const questMenu = (e: MouseEvent, c: Card) => {
    e.stopPropagation();
    const menu = new Menu();
    if (on("questLinks") && c.quest && ctx.quests.some((q) => q.name === c.quest)) {
      const name = c.quest;
      menu.addItem((i) => i.setTitle(`Open "${name}"`).setIcon("file-text").onClick(() => ctx.openQuest(name)));
    }
    if (on("questMove")) {
      menu.addSeparator();
      menu.addItem((i) => i.setTitle("Move to quest").setIsLabel(true));
      for (const q of ctx.quests) {
        if (q.name === c.quest) continue;
        menu.addItem((i) =>
          i.setTitle(q.name).setIcon(q.radiant ? "infinity" : "flag").onClick(() => ctx.moveToQuest(c, q.name))
        );
      }
      if (c.quest) menu.addItem((i) => i.setTitle("No quest").setIcon("inbox").onClick(() => ctx.moveToQuest(c, INBOX)));
    }
    menu.showAtMouseEvent(e);
  };
  const questClickable = on("questLinks") || on("questMove");

  const wrap = root.createDiv({ cls: "nk-daily" });

  // ---- Header: the day, navigation, a small tally
  const head = wrap.createDiv({ cls: "nk-dy-head" });
  const nav = head.createDiv({ cls: "nk-sp-nav" });
  const prev = nav.createDiv({ cls: "nk-icon-btn", attr: { "aria-label": "Previous day" } });
  setIcon(prev, "chevron-left");
  prev.addEventListener("click", () => ctx.setOffset(ctx.offset - 1));
  const title = nav.createDiv({ cls: "nk-sp-title" });
  title.createSpan({ cls: "nk-sp-name", text: WEEKDAYS[day.getDay()] });
  title.createSpan({ cls: "nk-sp-dates", text: formatDMY(day) });
  const next = nav.createDiv({ cls: "nk-icon-btn", attr: { "aria-label": "Next day" } });
  setIcon(next, "chevron-right");
  next.addEventListener("click", () => ctx.setOffset(ctx.offset + 1));
  if (ctx.offset === 0) {
    nav.createSpan({ cls: "nk-sp-badge", text: "Today" });
  } else {
    nav.createSpan({
      cls: "nk-dy-rel",
      text: ctx.offset === 1 ? "tomorrow" : ctx.offset === -1 ? "yesterday" : ctx.offset > 0 ? `in ${ctx.offset} days` : `${-ctx.offset} days ago`,
    });
    const back = withIcon(nav.createDiv({ cls: "nk-seg-solo", text: "Today" }), "locate-fixed");
    back.addEventListener("click", () => ctx.setOffset(0));
  }
  if (plan.length && on("stats")) {
    const doneN = plan.filter((c) => ctx.isDone(c)).length;
    const stats = head.createDiv({ cls: "nk-sp-stats" });
    const stat = (label: string, value: string) => {
      const s = stats.createDiv({ cls: "nk-sp-stat" });
      s.createDiv({ cls: "nk-sp-stat-val", text: value });
      s.createDiv({ cls: "nk-sp-stat-label", text: label });
    };
    stat("done", `${doneN}/${plan.length}`);
    const openN = plan.filter((c) => !closed(c)).length;
    if (openN) stat("to go", String(openN));
  }

  const body = wrap.createDiv({ cls: "nk-dy-body" });

  // ---- Left: every task, grouped by quest
  const tree = body.createDiv({ cls: "nk-dy-tree" });
  const tools = tree.createDiv({ cls: "nk-dy-tools" });
  const search = tools.createEl("input", {
    cls: "nk-dy-filter",
    attr: { type: "search", placeholder: "Filter tasks…" },
  });
  search.value = filterText;
  const showDone = !!ctx.config.dailyShowDone;
  const doneBtn = tools.createEl("button", { cls: "nk-dy-showdone" });
  doneBtn.toggleClass("is-on", showDone);
  setIcon(doneBtn.createSpan({ cls: "nk-jr-donetoggle-icon" }), showDone ? "eye" : "eye-off");
  doneBtn.createSpan({ text: "Done" });
  doneBtn.setAttr("aria-label", showDone ? "Hide done tasks" : "Show done tasks");
  doneBtn.addEventListener("click", () => ctx.setShowDone(!showDone));

  const groups = tree.createDiv({ cls: "nk-dy-groups" });
  const collapsed = new Set(ctx.config.dailyCollapsed ?? []);
  const keys = [...ctx.quests.map((q) => q.name), INBOX];
  const inTree = (c: Card) => !ctx.isArchived(c) && (showDone || !closed(c));
  const planned = new Set(plan.map((c) => c.path));

  // Planned on an earlier day, still open, not on this day's plan: floats to the top.
  const lastPlanned = (c: Card) => plannedDays(c).filter((d) => d < iso).pop();
  const unfinished = !on("unfinished") ? [] : ctx.cards
    .filter((c) => !closed(c) && !ctx.isArchived(c) && !ctx.isParked(c) && !planned.has(c.path) && lastPlanned(c))
    .sort((a, b) => (lastPlanned(b) ?? "").localeCompare(lastPlanned(a) ?? "") || a.title.localeCompare(b.title));
  const lifted = new Set(unfinished.map((c) => c.path));

  const renderRow = (list: HTMLElement, c: Card, key: string, from?: string) => {
    const row = list.createDiv({ cls: "nk-dy-trow" });
    row.setAttr("data-search", `${c.title} ${key === INBOX ? "" : key} ${ctx.statusText(c)}`.toLowerCase());
    row.toggleClass("is-closed", closed(c));
    row.toggleClass("is-planned", planned.has(c.path));
    const dot = row.createSpan({ cls: "nk-dy-dot" });
    applyColor(dot, ctx.statusColor(c) ?? "default");
    dot.setAttr("title", ctx.statusText(c) || "No status");
    const explicit = typeof c.props.icon === "string" ? c.props.icon.trim() : "";
    const icon = explicit || (ctx.config.randomIcons !== false ? randomIconFor(c.path) : "");
    if (icon) row.createSpan({ cls: "nk-dy-ticon", text: icon });
    row.createSpan({ cls: "nk-dy-ttitle", text: c.title });
    if (from) {
      // Which quest it belongs to, and when it was last planned.
      const qp = row.createSpan({ cls: "nk-dy-tquest", text: c.quest ?? "No quest" });
      applyColor(qp, (c.quest && ctx.questColor(c.quest)) ?? "default");
      if (questClickable) {
        qp.addClass("is-link");
        qp.setAttr("title", "Quest: open its page or move the task");
        qp.addEventListener("click", (e) => questMenu(e, c));
      }
      const fd = parseDate(from);
      if (fd) row.createSpan({ cls: "nk-dy-tfrom", text: shortDate(fd), attr: { title: `Last planned ${formatDMY(fd)}` } });
    }
    const due = on("dueDates") ? parseDate(c.props[TASK_DUE]) : null;
    if (due) {
      const d = row.createSpan({ cls: "nk-dy-tdue", text: shortDate(due) });
      d.toggleClass("is-overdue", !closed(c) && !ctx.isParked(c) && dayNum(due) < dayNum(now));
    }
    const add = row.createDiv({ cls: "nk-dy-add" });
    if (planned.has(c.path)) {
      setIcon(add, "check");
      add.setAttr("aria-label", "Planned — click to take it off");
      add.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.unplan(c, iso);
      });
    } else {
      setIcon(add, "plus");
      add.setAttr("aria-label", `Plan for ${ctx.offset === 0 ? "today" : formatDMY(day)}`);
      add.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.plan([c], iso);
      });
    }
    row.addEventListener("click", () => ctx.openCard(c));
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      ctx.cardMenu({ x: e.clientX, y: e.clientY }, c);
    });
    draggable(row, c, false, (p) => ctx.cardMenu(p, c));
  };

  if (unfinished.length) {
    const group = groups.createDiv({ cls: "nk-dy-group is-unfinished" });
    const isCollapsed = collapsed.has(UNFINISHED_KEY);
    group.toggleClass("is-collapsed", isCollapsed);
    const gh = group.createDiv({ cls: "nk-dy-ghead" });
    setIcon(gh.createSpan({ cls: "nk-dy-chev" }), isCollapsed ? "chevron-right" : "chevron-down");
    setIcon(gh.createSpan({ cls: "nk-dy-gicon" }), "history");
    gh.createSpan({ cls: "nk-col-pill nk-dy-unfinished-pill", text: "Unfinished" });
    gh.createSpan({ cls: "nk-col-count", text: String(unfinished.length) });
    gh.setAttr("title", "Planned on an earlier day and still open");
    gh.addEventListener("click", () => ctx.toggleQuest(UNFINISHED_KEY));
    const list = group.createDiv({ cls: "nk-dy-gtasks" });
    for (const c of unfinished) renderRow(list, c, c.quest ?? INBOX, lastPlanned(c));
  }

  for (const key of keys) {
    const tasks = ctx.cards
      .filter((c) => (c.quest ?? INBOX) === key && inTree(c) && !lifted.has(c.path))
      .sort((a, b) => a.title.localeCompare(b.title));
    if (!tasks.length) continue;
    const quest = ctx.quests.find((q) => q.name === key);
    const group = groups.createDiv({ cls: "nk-dy-group" });
    const isCollapsed = collapsed.has(key);
    group.toggleClass("is-collapsed", isCollapsed);
    const gh = group.createDiv({ cls: "nk-dy-ghead" });
    setIcon(gh.createSpan({ cls: "nk-dy-chev" }), isCollapsed ? "chevron-right" : "chevron-down");
    if (quest) {
      const qi = typeof quest.props.icon === "string" ? quest.props.icon.trim() : "";
      gh.createSpan({ cls: "nk-jr-qicon", text: qi || randomIconFor(quest.folderPath) });
    }
    const pill = gh.createSpan({ cls: "nk-col-pill", text: quest ? key : "No quest" });
    applyColor(pill, (quest && ctx.questColor(key)) ?? "default");
    if (quest && on("questLinks")) {
      // Like Journey: the quest's name opens its page; the rest of the header folds.
      pill.addClass("is-link");
      pill.setAttr("title", "Open quest page");
      pill.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.openQuest(key);
      });
    }
    if (quest?.radiant) gh.createSpan({ cls: "nk-jr-radiant", text: "∞" });
    gh.createSpan({ cls: "nk-col-count", text: String(tasks.length) });
    gh.addEventListener("click", () => ctx.toggleQuest(key));
    if (on("dragToQuest")) {
      // Drop a task on a quest's header to move it into that quest.
      gh.addEventListener("dragover", (e) => {
        if (!drag || (drag.card.quest ?? INBOX) === key) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        gh.addClass("is-drop-target");
      });
      gh.addEventListener("dragleave", () => gh.removeClass("is-drop-target"));
      gh.addEventListener("drop", (e) => {
        gh.removeClass("is-drop-target");
        if (!drag || (drag.card.quest ?? INBOX) === key) return;
        e.preventDefault();
        e.stopPropagation();
        const card = drag.card;
        drag = null;
        ctx.moveToQuest(card, key);
      });
    }

    const list = group.createDiv({ cls: "nk-dy-gtasks" });
    for (const c of tasks) renderRow(list, c, key);
  }
  if (!groups.childElementCount) {
    groups.createDiv({ cls: "nk-dy-empty", text: "No open tasks on this board." });
  }
  const applyFilter = () => {
    const q = filterText.trim().toLowerCase();
    groups.findAll(".nk-dy-group").forEach((g) => {
      let any = false;
      g.findAll(".nk-dy-trow").forEach((r) => {
        const hit = !q || (r.getAttr("data-search") ?? "").includes(q);
        r.toggleClass("is-filtered", !hit);
        if (hit) any = true;
      });
      g.toggleClass("is-filtered", !any);
      // A filter opens folded quests so matches are visible.
      g.toggleClass("is-searching", !!q);
    });
  };
  search.addEventListener("input", () => {
    filterText = search.value;
    applyFilter();
  });
  applyFilter();

  // ---- Right: the day's plan
  const side = body.createDiv({ cls: "nk-dy-plan" });
  const sideHead = side.createDiv({ cls: "nk-dy-phead" });
  sideHead.createSpan({ cls: "nk-dy-ptitle", text: ctx.offset === 0 ? "Today" : formatDMY(day) });
  sideHead.createSpan({ cls: "nk-col-count", text: String(plan.length) });

  // Yesterday's unfinished plan: offered, never carried over by itself.
  const leftovers = dayPlan(ctx.cards, yesterday, ctx.config.dailyOrder?.[yesterday]).filter(
    (c) => !closed(c) && !ctx.isArchived(c) && !planned.has(c.path)
  );
  if (leftovers.length && on("leftovers")) {
    const strip = side.createDiv({ cls: "nk-dy-leftover" });
    const top = strip.createDiv({ cls: "nk-dy-lhead" });
    setIcon(top.createSpan({ cls: "nk-dy-licon" }), "corner-down-right");
    top.createSpan({
      text: `${leftovers.length} unfinished from ${ctx.offset === 0 ? "yesterday" : formatDMY(addDays(day, -1))}`,
    });
    const carry = withIcon(top.createEl("button", { cls: "nk-dy-carry", text: "Carry over" }), "forward");
    carry.addEventListener("click", () => ctx.plan(leftovers, iso));
    const chips = strip.createDiv({ cls: "nk-dy-lchips" });
    for (const c of leftovers) {
      const chip = chips.createSpan({ cls: "nk-dy-lchip", text: c.title });
      chip.setAttr("title", "Add to this day");
      setIcon(chip.createSpan({ cls: "nk-dy-licon" }), "plus");
      chip.addEventListener("click", () => ctx.plan([c], iso));
    }
  }

  const listEl = side.createDiv({ cls: "nk-dy-list" });
  if (!plan.length) {
    listEl.createDiv({
      cls: "nk-dy-drophint",
      text: "Drag tasks here, or tap ＋ next to a task, to plan the day.",
    });
  }
  shown.forEach((c) => {
    const item = listEl.createDiv({ cls: "nk-dy-item" });
    if (!closed(c)) applyHighlight(item, ctx.config, c);
    item.setAttr("data-path", c.path);
    item.toggleClass("is-done", ctx.isDone(c));
    item.toggleClass("is-abandoned", ctx.isAbandoned(c));
    item.toggleClass("is-parked", ctx.isParked(c));

    // Blank → ✓ done → ✕ cancelled → blank.
    const box = item.createDiv({ cls: "nk-dy-check" });
    const done = ctx.isDone(c), dropped = ctx.isAbandoned(c);
    box.toggleClass("is-on", done);
    box.toggleClass("is-cancelled", dropped);
    if (done) setIcon(box, "check");
    else if (dropped) setIcon(box, "x");
    box.setAttr("aria-label", done ? "Mark cancelled" : dropped ? "Reopen" : "Mark done");
    box.addEventListener("click", (e) => {
      e.stopPropagation();
      ctx.toggleDone(c);
    });

    const main = item.createDiv({ cls: "nk-dy-imain" });
    const t = main.createDiv({ cls: "nk-dy-ititle" });
    const explicit = typeof c.props.icon === "string" ? c.props.icon.trim() : "";
    const icon = explicit || (ctx.config.randomIcons !== false ? randomIconFor(c.path) : "");
    if (icon) t.createSpan({ cls: "nk-dy-ticon", text: icon });
    t.createSpan({ text: c.title });
    const meta = main.createDiv({ cls: "nk-dy-imeta" });
    const q = meta.createSpan({ cls: "nk-chip nk-sp-quest" });
    applyColor(q, c.quest ? ctx.questColor(c.quest) ?? "default" : "default");
    q.setText(c.quest ?? "No quest");
    if (c.quest && ctx.isRadiant(c)) q.prepend("∞ ");
    if (questClickable) {
      q.addClass("is-link");
      q.setAttr("title", "Quest: open its page or move the task");
      q.addEventListener("click", (e) => questMenu(e, c));
    }
    const st = meta.createSpan({ cls: "nk-chip nk-dy-status", text: ctx.statusText(c) || "No status" });
    applyColor(st, ctx.statusColor(c) ?? "default");
    if (!closed(c) && on("priority")) highlightChip(meta, ctx.config, c);
    st.setAttr("title", "Change status");
    st.addEventListener("click", (e) => {
      e.stopPropagation();
      const menu = new Menu();
      for (const s of ctx.statuses) {
        menu.addItem((i) =>
          i
            .setTitle(s.name)
            .setChecked(s.name === ctx.statusText(c))
            .onClick(() => ctx.setStatus(c, s.name))
        );
      }
      menu.showAtMouseEvent(e);
    });
    const due = on("dueDates") ? parseDate(c.props[TASK_DUE]) : null;
    if (due) {
      const d = meta.createSpan({ cls: "nk-dy-tdue", text: `due ${shortDate(due)}` });
      d.toggleClass("is-overdue", !closed(c) && !ctx.isParked(c) && dayNum(due) < dayNum(now));
    }
    renderTimeChips(meta, ctx.config, c);
    const streak = on("streak") ? plannedDays(c).filter((d) => d < iso).length : 0;
    if (streak) {
      meta.createSpan({
        cls: "nk-dy-streak",
        text: `day ${streak + 1}`,
        attr: { title: `Also planned on ${streak} earlier day${streak > 1 ? "s" : ""}` },
      });
    }

    const move = item.createDiv({ cls: "nk-icon-btn nk-sm nk-dy-remove nk-dy-moveday" });
    setIcon(move, "calendar-days");
    move.setAttr("aria-label", "Move to another day");
    move.addEventListener("click", (e) => {
      e.stopPropagation();
      if (isCalendarOpenFor(move)) return;
      openCalendar({
        anchor: move,
        value: day,
        onPick: (d) => {
          if (d && toISO(d) !== iso) ctx.moveDay(c, iso, toISO(d));
        },
      });
    });

    const remove = item.createDiv({ cls: "nk-icon-btn nk-sm nk-dy-remove" });
    setIcon(remove, "x");
    remove.setAttr("aria-label", "Take off this day (the task stays)");
    remove.addEventListener("click", (e) => {
      e.stopPropagation();
      ctx.unplan(c, iso);
    });

    item.addEventListener("click", () => ctx.openCard(c));
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      ctx.cardMenu({ x: e.clientX, y: e.clientY }, c);
    });
    draggable(item, c, true, (p) => ctx.cardMenu(p, c));
  });

  // New task straight into this day: pick its quest, then it opens to edit.
  const add = on("addTask") ? listEl.createDiv({ cls: "nk-dy-newtask" }) : null;
  if (add) {
    setIcon(add.createSpan({ cls: "nk-footer-icon" }), "plus");
    add.createSpan({ text: ctx.offset === 0 ? " Add task for today" : ` Add task for ${formatDMY(day)}` });
    add.addEventListener("click", (e) => {
      const menu = new Menu();
      menu.addItem((i) => i.setTitle("New task in…").setIsLabel(true));
      for (const q of ctx.quests) {
        menu.addItem((i) =>
          i
            .setTitle(q.name)
            .setIcon(q.radiant ? "infinity" : "flag")
            .onClick(() => ctx.addTask(q.name, iso))
        );
      }
      if (ctx.quests.length) menu.addSeparator();
      menu.addItem((i) => i.setTitle("No quest").setIcon("inbox").onClick(() => ctx.addTask(INBOX, iso)));
      const r = add.getBoundingClientRect();
      menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
      e.stopPropagation();
    });
  }

  // Drop: from the tree → plan it; within the list → reorder.
  const indexAt = (y: number) => {
    const items = listEl.findAll(".nk-dy-item").filter((el) => el.getAttr("data-path") !== drag?.card.path);
    const i = items.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return { index: i < 0 ? items.length : i, items };
  };
  const clearMark = () => listEl.findAll(".nk-dy-dropline").forEach((n) => n.remove());
  side.addEventListener("dragover", (e) => {
    if (!drag) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    side.addClass("is-drop-target");
    clearMark();
    const { index, items } = indexAt(e.clientY);
    const line = createDiv({ cls: "nk-dy-dropline" });
    listEl.insertBefore(line, index < items.length ? items[index] : add);
  });
  side.addEventListener("dragleave", (e) => {
    if (!side.contains(e.relatedTarget as Node)) {
      side.removeClass("is-drop-target");
      clearMark();
    }
  });
  side.addEventListener("drop", (e) => {
    side.removeClass("is-drop-target");
    if (!drag) return;
    e.preventDefault();
    const { index, items } = indexAt(e.clientY);
    const before = items[index]?.getAttr("data-path") ?? null;
    clearMark();
    const d = drag;
    drag = null;
    if (d.fromDay || planned.has(d.card.path)) ctx.reorder(d.card.path, iso, before);
    else ctx.plan([d.card], iso, before);
  });
}

function draggable(el: HTMLElement, card: Card, fromDay: boolean, menu?: (p: Pos) => void): void {
  el.setAttr("draggable", "true");
  el.addEventListener("dragstart", (e) => {
    drag = { card, fromDay };
    el.addClass("is-dragging");
    e.dataTransfer?.setData("text/plain", card.path);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  });
  el.addEventListener("dragend", () => {
    drag = null;
    el.removeClass("is-dragging");
  });
  onHold(el, { drag: true, menu });
}
