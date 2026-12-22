import { TFile } from "obsidian";

/** The property types Notion databases support (subset we implement). */
export type PropertyType =
  | "text"
  | "number"
  | "select"
  | "multiselect"
  | "date"
  | "checkbox";

/** A single option for a select / multi-select property. */
export interface SelectOption {
  name: string;
  color: string; // one of NOTION_COLORS keys
}

/** Schema definition for one property. */
export interface PropertyDef {
  name: string; // the frontmatter key, also the display name
  type: PropertyType;
  options?: SelectOption[]; // for select / multiselect
}

/** A column in the board. For a select group-by, `id` is the option value. */
export interface ColumnDef {
  id: string; // the group value this column represents ("" = uncategorized)
  color: string; // one of NOTION_COLORS keys
  collapsed?: boolean;
  hidden?: boolean;
}

/** The persisted board config, stored as JSON in a `.kanban` file. */
export interface BoardConfig {
  version: number;
  /** Folder (vault-relative) holding the card notes. "" = vault root. */
  folder: string;
  /** Property name used to group cards into columns. */
  groupBy: string;
  /** Full property schema for this board. */
  properties: PropertyDef[];
  /** Ordered columns. */
  columns: ColumnDef[];
  /** Property names shown on the card face, in order. */
  cardProps: string[];
  /** Per-column ordered list of card file paths. */
  cardOrder: Record<string, string[]>;
  /** Whether new cards get a date-stamped unique suffix to avoid collisions. */
  uniqueSuffix?: boolean;
  /** When adding a card, open the full note editor instead of the peek modal. */
  openNewCardAsNote?: boolean;
  /** Show a stable random icon on cards that don't have one set. Default on. */
  randomIcons?: boolean;
  /** Column width in pixels. Default 300. */
  colWidth?: number;
  /** Column drop-shadow strength as a percentage (0 = flat, 100 = default). */
  colShadow?: number;
  /** Board columns come from quest folders ("quest") or the status property. */
  groupMode?: GroupMode;
  /** Which view is shown: the kanban board or the quest timeline. */
  viewMode?: ViewMode;
  /** Subfolder (inside `folder`) holding one folder per quest. */
  questsFolder?: string;
  /** Ordered quest columns (id = quest folder name). */
  questColumns?: ColumnDef[];
  /** Per-quest ordered card paths (key = quest name, or INBOX). */
  questCardOrder?: Record<string, string[]>;
  /** Timeline zoom level. */
  timelineZoom?: TimelineZoom;
  /** Expanded quests show one row per task ("rows") or week buckets ("weeks"). */
  timelineLayout?: TimelineLayout;
  /** Quest rows collapsed in the timeline (key = quest name, or INBOX). */
  timelineCollapsed?: string[];
  /** Quest rows collapsed in the journey view (key = quest name, or INBOX). */
  journeyCollapsed?: string[];
  /** Task paths that share a journey step with the task before them (branches). */
  journeyStacked?: string[];
  /** Width of the timeline's Quests pane, in pixels. */
  timelineLabelW?: number;
  /** First day (YYYY-MM-DD) of a known sprint, to line up with the team's cadence. */
  sprintStart?: string;
  /** The number of the sprint that starts on `sprintStart`. Default 1. */
  sprintNumber?: number;
  /** Sprint length in days. Default 14. */
  sprintDays?: number;
  /** Views put away from the toolbar switcher (still there, just out of sight). */
  hiddenViews?: ViewMode[];
  /** Set once the Parked status has been offered, so deleting it sticks. */
  parkedSeeded?: boolean;
  /** Set once the Backlog status has been offered, so deleting it sticks. */
  backlogSeeded?: boolean;
  /** Status new tasks start with. Missing = Backlog if the board has it, else the first option. */
  newTaskStatus?: string;
  /** Select property whose option colour tints cards (e.g. Priority). Unset = a "Priority" select if any; "" = off. */
  highlightBy?: string;
  /** Quests folded in the Daily view's task tree. */
  dailyCollapsed?: string[];
  /** Show done / abandoned tasks in the Daily view's task tree. */
  dailyShowDone?: boolean;
  /** Order of each day's plan (YYYY-MM-DD → task paths); the notes' Planned lists decide what's in it. */
  dailyOrder?: Record<string, string[]>;
  /** Journey elements switched off in board settings. */
  journeyHidden?: JourneyPart[];
  /** Daily view parts switched off (see DAILY_PARTS). */
  dailyHidden?: DailyPart[];
  /** Created / timer parts switched off (see TIME_PARTS in timer.ts). */
  timeHidden?: ("created" | "timer" | "autoTimer" | "autoProgress")[];
  /** Give every task a timer (else timers are opt-in per task). */
  timerAll?: boolean;
}

export type GroupMode = "quest" | "status";
/** Journey elements that can be switched off, in settings order. */
export const JOURNEY_PARTS = [
  ["line", "Quest line"],
  ["branches", "Branch markers"],
  ["flag", "Finish flag"],
  ["progress", "Progress bar"],
  ["counts", "Counts"],
  ["radiantTag", "∞ radiant tag"],
  ["archived", "Archived count"],
  ["goal", "Goal"],
  ["icons", "Card icons"],
  ["status", "Card status"],
  ["dates", "Card dates"],
  ["addCard", "Add-task card"],
  ["newQuest", "New quest button"],
  ["scrollbar", "Lane scrollbar"],
] as const;
export type JourneyPart = (typeof JOURNEY_PARTS)[number][0];

/** Parts of the Daily view that can be switched off in Board settings → Daily. */
export const DAILY_PARTS = [
  ["stats", "Header stats"],
  ["unfinished", "Unfinished group"],
  ["leftovers", "Yesterday's leftovers"],
  ["questLinks", "Open quest page"],
  ["questMove", "Move to quest"],
  ["dragToQuest", "Drag onto a quest"],
  ["priority", "Priority chip"],
  ["dueDates", "Due dates"],
  ["streak", "Day streak"],
  ["cancelStep", "✕ cancelled step"],
  ["addTask", "Add-task button"],
] as const;
export type DailyPart = (typeof DAILY_PARTS)[number][0];

export type ViewMode = "board" | "journey" | "timeline" | "sprint" | "daily";
export const VIEW_MODES: [ViewMode, string][] = [
  ["board", "Board"],
  ["journey", "Journey"],
  ["timeline", "Timeline"],
  ["sprint", "Sprint"],
  ["daily", "Daily"],
];
export type TimelineZoom = "week" | "month" | "quarter";
export type TimelineLayout = "rows" | "weeks";

/** Appearance defaults, used when a board hasn't set its own. */
export const COL_WIDTH_DEFAULT = 300;
export const COL_SHADOW_DEFAULT = 100;

/** A runtime card, derived from scanning the folder — not persisted here. */
export interface Card {
  file: TFile;
  path: string;
  title: string; // file basename
  props: Record<string, unknown>; // frontmatter
  /** Quest folder this task lives in, or null for the "No quest" inbox. */
  quest: string | null;
  /** Set when the quest has a status of its own: the task shows that status
   *  instead of its own (`own`, kept untouched in the note). */
  inherited?: { quest: string; own: string };
}

/** A quest: a folder under `Quests/` plus its same-named quest note. */
export interface Quest {
  name: string;
  folderPath: string;
  /** `Quests/<name>/<name>.md` — holds Start / Target / goal. */
  note: TFile | null;
  props: Record<string, unknown>;
  /** Radiant quests are endless logs (ad-hoc work); definite ones have a goal and an end. */
  radiant: boolean;
}

export const BOARD_VERSION = 1;
export const KANBAN_EXT = "kanban";
export const KANBAN_VIEW_TYPE = "noteboard-view";

/** The value used internally for cards with no group value. */
export const UNCATEGORIZED = "__uncategorized__";

/** Key for tasks that sit in the board folder itself (no quest). */
export const INBOX = "__inbox__";
export const QUESTS_FOLDER_DEFAULT = "Quests";
/** Frontmatter keys on a quest note. */
export const QUEST_START = "Start";
export const QUEST_TARGET = "Target";
/** Task date that places a card on the timeline. */
export const TASK_DUE = "Due";
/** Quest note property: "radiant" for an endless quest (missing = definite). */
export const QUEST_TYPE = "Type";
/** When a task was logged (stamped on tasks created in radiant quests). */
export const TASK_CREATED = "Created";
/** Days a task was planned for in the Daily view (list of YYYY-MM-DD). */
export const TASK_PLANNED = "Planned";

export function defaultBoard(folder: string): BoardConfig {
  return {
    version: BOARD_VERSION,
    folder,
    groupBy: "Status",
    properties: [
      {
        name: "Status",
        type: "select",
        options: [
          { name: "Backlog", color: "brown" },
          { name: "Not started", color: "gray" },
          { name: "In progress", color: "blue" },
          { name: "Parked", color: "orange" },
          { name: "Done", color: "green" },
        ],
      },
      { name: "Tags", type: "multiselect", options: [] },
      { name: "Due", type: "date" },
    ],
    columns: [
      { id: "Backlog", color: "brown" },
      { id: "Not started", color: "gray" },
      { id: "In progress", color: "blue" },
      { id: "Parked", color: "orange" },
      { id: "Done", color: "green" },
    ],
    cardProps: ["Tags", "Due"],
    cardOrder: {},
    uniqueSuffix: false,
    openNewCardAsNote: false,
    randomIcons: true,
    colWidth: COL_WIDTH_DEFAULT,
    colShadow: COL_SHADOW_DEFAULT,
    groupMode: "quest",
    viewMode: "board",
    questsFolder: QUESTS_FOLDER_DEFAULT,
    questColumns: [],
    questCardOrder: {},
    timelineZoom: "month",
    timelineLayout: "rows",
    timelineCollapsed: [],
    journeyCollapsed: [],
    journeyStacked: [],
    parkedSeeded: true,
    backlogSeeded: true,
  };
}
