# NoteBoard

A Notion-style **board for Obsidian where every card is a real markdown note** — grouped into
**quests**, viewed as a Board, a Journey or a Timeline.

Cards are plain `.md` files (frontmatter = properties), so everything stays searchable,
linkable and syncable like any other note.

## Views

Switch with **Board · Journey · Timeline · Sprint · Daily** in the toolbar. Views you don't use can be
**archived** in Board settings → Views: they leave the switcher (nothing is deleted) and you can turn
them back on any time. With one view left, the switcher disappears.

- **Board** — kanban columns, grouped by **Quests** (default) or by **Status**. Drag cards between
  columns and reorder; moving a card between quests moves the note into that quest's folder.
- **Journey** — one line per quest with its tasks hanging below it as ordered steps. The line fills up
  as steps are done. Tasks that run in parallel stack under one stop (a *branch*). Each quest shows its
  goal and scrolls sideways on its own. A collapsed quest shows only its header. **Board settings →
  Journey** switches parts on and off: the quest line, branch markers, finish flag, progress bar,
  counts, radiant tag, archived count, goal, card icons/status/dates, the add-task card, the New quest
  button and the lane scrollbar.
- **Timeline** — one shared date axis, one row per quest (Start → Target, 🏁 at the end), tasks placed by
  their `Due` date. *Rows* or *Weeks* layout, week/month/quarter zoom, a Today marker, resizable quest
  pane. Drag a task to reschedule it; double-click to add one on a date. In *Rows* layout, days a task
  was planned in **Daily** show as small ticks on its row (today's in the accent colour).
- **Sprint** — one sprint at a time (two weeks by default), filled from dates with no planning step.
  A task is in a sprint if it was **closed** in it (`Closed`), is **due** in it, or was **logged** in it
  (`Created`), or was **planned** for a day in it from **Daily**. The current sprint also holds open tasks that are **in progress** or **carried over**
  (overdue from an earlier sprint). Columns are statuses, so drag a card to change its status.
  The header shows the sprint number and dates, days left, done/open/carried-over/logged counts,
  the share of ad-hoc work (tasks in radiant quests) and, if the board has an `Entity` field, a count per
  entity. ◀ ▶ step through past and future sprints. Set a known sprint's first day, its number and the
  sprint length in **Board settings → Sprints** to line up with your team.
- **Daily** — today's date on top and ◀ ▶ to step through days. On the left, every task in a tree
  grouped by quest (filter box, collapsible quests, an eye toggle for done tasks). Drag tasks into the
  **Today** list on the right, or tap ＋. In the list: the checkbox cycles blank → ✓ done → ✕ cancelled (Abandoned) → open again, click the
  status chip to pick any status, drag to reorder (ticking a task off never moves it), ✕ to take it off the day (the task stays). Yesterday's
  unfinished tasks show in a strip with **Carry over**; nothing moves on its own. Planned days are stored
  in each note as a `Planned` list (`Planned: [2026-12-16, 2026-12-17]`), so `Due` is never touched.
  Only the order of each day's list lives in the board file (last 60 days).
  Tasks planned on an earlier day that are still open float to an **Unfinished** group at the top of
  the tree (with the day they were last planned), until you plan them again or finish them.
  **＋ Add task for today** under the list asks which quest, then creates the task already planned for that day.

Quests in Daily work like in Journey: click a quest's name in the left tree to open its page. Click the quest chip
on a task (in the list or the Unfinished group) to open that quest or move the task to another quest, or drag a task
onto a quest's header in the tree. Every Daily part can be switched off in **Board settings → Daily**: header stats,
Unfinished group, yesterday's leftovers, open quest page, move to quest, drag onto a quest, priority chip, due dates,
day streak, the ✕ cancelled step and the add-task button.

To move a task to another day (say you planned it on the wrong one), hover it in the Today list and click the
📅 button, then pick the day. If the task was finished on the day it leaves, its Closed date moves with it, so
Sprint counts it on the right day.

### Created time and timer

Every card shows when it was created (🕒 `17/12 14:02`).

**Timers are opt-in.** Start one from a task's menu (**Start timer**) or the **Timer** row in its card editor.
If the note already has text, the timer starts right away. Otherwise it starts at the first character you type
(stamped as `Started`). It stops at the task's next status change (`Stopped`). The chip ticks live while it runs
and shows the total once stopped. **Remove timer** (menu, or ✕ in the Timer row) clears it.
Turn on **Timer on every task** in **Board settings → Created & timer** to time all tasks instead; you can still
remove the timer from any one of them (it gets `Timer: false`).

The first keystroke in an empty note also moves a Not started / To do / Backlog task to **In progress**, timer or
not (a Meeting or any other status is left alone). Switch any of these off per board in
**Board settings → Created & timer**.

## Quests

A quest is a folder with a same-named note inside it:

```
Work/
├── Work.kanban                     ← the board
├── Quests/
│   ├── Operation Pineapple/
│   │   ├── Operation Pineapple.md  ← quest note (Start, Target, Type, ## Goal)
│   │   └── Set up staging.md       ← tasks
│   └── Ad-hoc requests/
└── Loose note.md                   ← "No quest" inbox
```

- **Definite quests** have a goal and an end: Start/Target dates, progress, numbered steps, branches.
- **Radiant quests** (`Type: radiant`) are endless logs for ad-hoc work: tasks in the order they were
  logged, no end. Finished ones are folded away; the **✓ N done** button in the quest header
  shows or hides them. Cards line up with the other quests either way.
- **Quest status**: pick one from the quest's menu (**Set quest status…**) and every task in the quest
  is treated as that status on every view, in progress and in the banner. The tasks' own statuses stay
  in their notes and come back when you choose **None**. While it's set, those tasks can't change
  status on their own (you get a notice). A chip next to the quest name shows it; inherited status
  chips get a dashed outline.
- Renaming a quest's note **or** its folder renames the other; colour, order and branches follow.
- A new quest starts with a random colour that no other quest on the board uses yet; change it
  in the dialog or later from the quest's menu.

## Statuses

Group-by status is a normal select property. Five names get special treatment:
**Done** (✓), **Abandoned** / Cancelled / Dropped / Won't do (red ✕, left out of progress),
**Parked** / Paused / On hold, **Backlog** (on the Board, never in the Sprint view) and **Archived**
(hidden from Journey and Timeline, still on the Board).

**Backlog** holds tasks that are waiting for a sprint. They keep their own column on the Board (every
board gets it once, as the first column) but never show in the Sprint view, even when they're due or
logged inside the sprint. Change the status to pull one into the sprint. New tasks start as **Not started** when the board has
it (else the first open status); pick another, e.g. Backlog, in **Board settings → New tasks start as**.

**Priority highlight.** Give the board a select called `Priority` (e.g. HIGH red, MEDIUM yellow, LOW green,
SOMEDAY blue) and open cards get a soft tint in that colour plus a chip, in every view. Done and
abandoned tasks stay untinted. Pick another select (or Off) in **Board settings → Highlight cards by**.

**Option colours.** In **Board settings → Properties → Options**, click a swatch for the full colour picker:
the palette, named colours, or any hex (**Custom…**).

**Parked** is for work you paused on purpose, as opposed to work you dropped. A parked task stays
open and still counts toward progress, but it is never marked overdue: it shows dashed amber with a
⏸, and quest headers count it (`⏸ 2`). Every board gets a Parked option once (placed before Done;
delete it and it stays gone), and the card menu has **Park** / **Resume** (back to In progress).

## Quick add & intake fields

Log a task without opening the board, which suits ad-hoc requests that turn up mid-flow:

- **Quick add task…** (command palette, or the ribbon's list-plus icon) asks for a title, the quest
  (defaults to the last one used, else the first radiant quest), the status and the board's own
  fields. The note goes into the quest's folder with a `Created` stamp. `Enter` adds it;
  `Ctrl/Cmd+Enter` adds it and opens the note.
- **Add intake fields to board** (command) adds `Ticket`, `Requester`, `Entity` (a select; add your
  own options from any card) and `Closed` to the open board.
- **Closed** is stamped with today's date when a task's status *changes* to Done or Abandoned, and
  cleared if it's reopened. Archiving keeps the stamp, and editing an old Done note never re-stamps it.
  Boards without a `Closed` property are left alone.

## Cards & notes

- **Card modal**: title, icon, properties (in two columns, one when the card is narrow), and
  Obsidian's own editor for the body. Footer: Delete · Open as note · OK. New cards you close
  untouched are discarded.
- **Created**: every new card gets a `Created` stamp (date and time) in its frontmatter. The card
  shows it read-only, like Notion's "Created time"; cards made before 1.2.0 show the file's creation
  time instead. A board that defines its own `Created` property gets an ordinary editable field.
- **Quest banner** under the title of every task note: quest, progress, a **status chip** you can click
  to change the status (Obsidian's Properties panel has no dropdown type), dates, last edited, and a
  mini quest line with this task highlighted. The Properties panel's suggestions for the status (and
  any other select property) also list every board option, not just values other notes already use.
- **Export** (card menus, the modal, a note's ⋯ menu, command palette): copy markdown, body only, rich
  text, the `.md` file itself, save as `.md`, or copy an `obsidian://` link.
- **Undo / redo** across the board, timeline, card modal and settings: `Ctrl/Cmd+Z`, `Ctrl+Shift+Z`
  or `Ctrl+Y`.
- **Colours** for tags, columns and quests: one list of named pills (the Notion palette plus extra
  solid colours like Coral, Emerald or Azure), and **Custom…** for any colour: drag the square and
  hue bar, or type a hex.
- **Dates**: a dd/mm/yyyy field with a calendar drawn from your theme (accent, surfaces), weeks
  starting Monday. Arrows move by day/week, PageUp/PageDown by month (Shift = year), Enter picks,
  Esc closes just the calendar.
- **Hotkeys inside the card modal**: editor commands such as `Ctrl+/` (comment) or `Ctrl+B` act on
  the card body while you're typing in it.
- Random icons, light and dark themes, adjustable column width and shadow.

## Touch / iPad

Buttons stay visible, menus open on long-press, and there are undo/redo buttons. To move something,
**hold ~0.4 s** until a ring appears, then drag; release in place for the menu.
*Touch support is new and has had little testing on real devices.*

## Install

**From a release** — download `main.js`, `manifest.json` and `styles.css` from the latest
[release](../../releases) into `<vault>/.obsidian/plugins/noteboard/`, then enable **NoteBoard** under
Settings → Community plugins.

**With [BRAT](https://github.com/TfTHacker/obsidian42-brat)** — add this repository; BRAT keeps it updated.

Requires Obsidian 1.4.0 or newer. The first board: ribbon icon or **NoteBoard: Create new kanban board**.

## Install on iPad (with BRAT)

You'll need Obsidian **1.11.4 or newer** on the iPad (Settings → About) and your vault open.

1. **Open Settings.** Pull down from the top of the app (this opens the command palette), type
   `settings` and pick **Open settings**. The gear is usually at the bottom of the left sidebar too.
2. **Settings → Community plugins → Turn on community plugins.**
3. **Browse**, search **BRAT** (by TfTHacker), then **Install** and **Enable**.
4. Pull down again for the command palette and run **"BRAT: Add a beta plugin for testing"**.
   Paste `sennafaris28/noteboard` and confirm. Run it again with `sennafaris28/slashcommands`.
5. **Settings → Community plugins → Installed plugins** and switch **NoteBoard** and **SlashCommands** on
   (BRAT may already have done it).
6. Try it: run **"NoteBoard: Create new kanban board"**, and type `/` at the start of a line in a note.

**Updating later:** run BRAT's **Check for updates**. BRAT only sees *releases*, so a change isn't picked
up until a new release is published (see [Releasing](#releasing)).

**If something goes wrong**

- *BRAT says it can't find a release or manifest* — check the spelling of the repo path.
- *Plugins disappear after reopening the app* — a sync tool may be overwriting `.obsidian`;
  exclude it from sync.
- *Dragging doesn't work* — hold an item about 0.4 s until a ring appears, then drag.
  Touch support has had little testing on real devices, so please report what you see.

## Theming

NoteBoard ships function only. Every surface, border and colour comes from your Obsidian theme's own
variables (`--background-primary` / `-secondary`, `--background-modifier-border`, `--text-*`,
`--interactive-accent`, and `--color-red` / `--color-green` / … for option colours, overdue and done ticks).
There are no drop shadows, so the board looks at home in any theme, light or dark.

A theme that wants a richer look styles the `.nk-*` classes itself. Pizdec Dark does: it adds the raised,
shadowed cards, the Notion option palette, mint "create" buttons and coloured view tabs. Handy hooks for themes
and snippets:

| Variable | Used for |
|---|---|
| `--nk-bg`, `--nk-fg` on `.nk-color-<name>` | fill and text of an option colour (gray, brown, orange, yellow, green, blue, purple, pink, red) |
| `--nk-tint-<name>` | strong colour for the priority highlight wash |
| `--nk-add`, `--nk-add-box`, `--nk-add-box-hover`, `--nk-add-line` | "create" buttons (＋ New, New quest, Add task…) |
| `--nk-parked` | Parked tasks' stripe and dashed markers |
| `--nk-col-shadow` | column shadow strength from Board settings (only themes that draw column shadows use it) |

## Companion plugin

The Notion-style `/` menu (headings, to-do, lists, tables…) lives in a separate plugin,
**SlashCommands**. NoteBoard's card modal uses it for its *Insert table* button when it's enabled.

## Build

```bash
npm install
npm run build   # type-check + bundle to main.js
npm run dev     # watch mode
```

## Releasing

BRAT and Obsidian install from GitHub *releases*, not from plain pushes.

1. Bump `version` in `manifest.json` and add it to `versions.json`.
2. `npm run build`, then commit and `git push`.
3. Create the release — the tag must equal the manifest version exactly, with no `v`:

```bash
gh release create 1.0.1 main.js manifest.json styles.css --title "1.0.1" --notes "What changed"
```

## Notes & limits

- Column order, card order, colours, branches and the property schema live in the `.kanban` JSON.
- *Copy file* puts the real `.md` on the clipboard where the Electron build allows it; otherwise it
  copies the text and says why.
- Renames sync as delete + create on some sync tools, so a quest rename re-uploads its files.
