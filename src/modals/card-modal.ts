import { NkModal } from "./base";
import { withIcon } from "../icons";
import {
  App,
  Component,
  MarkdownFileInfo,
  MarkdownRenderer,
  MarkdownView,
  Menu,
  Modal,
  Notice,
  Scope,
  TFile,
  WorkspaceLeaf,
  setIcon,
} from "obsidian";
import { BoardConfig, PropertyDef, TASK_CREATED } from "../types";
import { formatSpan, hasBody, isTimed, setTimer, tickTimers, timerOf } from "../timer";
import { formatDMY, parseDateTime } from "../dates";
import { applyColor } from "../colors";
import { readBody, renameCard, writeBody, writeProp } from "../store";
import { promptText } from "./prompt";
import { NewGroupModal } from "./color-picker";
import { EmojiPickerModal, ICON_PROP, randomIconFor } from "./emoji-picker";
import { questContext, renderQuestBanner } from "../banner";
import { dateField } from "../dateinput";
import { exportMenu } from "../export";
import { Tx, undo } from "../undo";

const TYPE_ICON: Record<string, string> = {
  text: "text",
  number: "hash",
  select: "chevron-down-circle",
  multiselect: "tags",
  date: "calendar",
  checkbox: "check-square",
};

function readFrontmatter(app: App, file: TFile): Record<string, unknown> {
  // Prefer the metadata cache; fall back to parsing is handled by caller refresh.
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  return fm ? { ...fm } : {};
}

export class CardModal extends NkModal {
  private timerTick = 0;
  private props: Record<string, unknown> = {};
  /** Set once the user actually changes something (title, body, or a property). */
  private dirty = false;
  /** Lifecycle owner for rendered markdown (embeds, event cleanup). */
  private renderComp = new Component();
  private bannerEl: HTMLElement | null = null;
  /** Detached leaf hosting Obsidian's real editor inside the modal. */
  private editorLeaf: WorkspaceLeaf | null = null;
  /**
   * What `workspace.activeEditor` was before the modal's editor took focus.
   * Editor commands and their hotkeys (Ctrl+/ toggle comment, Ctrl+B bold, …)
   * act on `activeEditor`; the embedded editor lives in a detached leaf, so we
   * point `activeEditor` at it while it's focused and put the old one back.
   */
  private prevActiveEditor: MarkdownFileInfo | null | undefined = undefined;
  /** Persist any unsaved body before actions like "Open as note". */
  private flushBody: () => Promise<void> = async () => {};
  /** Kept so an undo/redo (or any outside edit) can refresh the open modal. */
  private propsEl: HTMLElement | null = null;
  private topEl: HTMLElement | null = null;
  private titleInput: HTMLInputElement | null = null;
  private redrawIcon: () => void = () => {};

  constructor(
    private appRef: App,
    private config: BoardConfig,
    private file: TFile,
    private onChange: () => void,
    private focusTitle = false,
    /** New card: if closed without any change, discard it instead of leaving an empty "Untitled" card. */
    private isNew = false,
    private onDiscard?: () => void
  ) {
    super(appRef);
  }

  async onOpen(): Promise<void> {
    this.modalEl.addClass("nk-card-modal");
    this.timerTick = window.setInterval(() => tickTimers(this.contentEl), 30_000);
    // Export button, in the modal's top-right (outside contentEl, so it survives re-renders).
    this.modalEl.querySelector(".nk-modal-actions")?.remove();
    const actionsEl = this.modalEl.createDiv({ cls: "nk-modal-actions" });
    // Insert a table into the embedded note editor — provided by the SlashCommands plugin.
    const tableBtn = actionsEl.createDiv({ cls: "nk-icon-btn", attr: { "aria-label": "Insert table" } });
    setIcon(tableBtn, "table");
    tableBtn.addEventListener("click", () => {
      const editor = (this.editorLeaf?.view as MarkdownView | undefined)?.editor;
      const slash = (this.appRef as unknown as {
        plugins?: { plugins?: Record<string, { api?: { openTablePicker(e: unknown): void } } | undefined> };
      }).plugins?.plugins?.slashcommands?.api;
      if (!slash) new Notice("Insert table comes from the SlashCommands plugin — enable it in Community plugins.");
      else if (!editor) new Notice("The note editor isn't ready — try again in a moment.");
      else slash.openTablePicker(editor);
    });
    const exportBtn = actionsEl.createDiv({ cls: "nk-icon-btn", attr: { "aria-label": "Export" } });
    setIcon(exportBtn, "share");
    exportBtn.addEventListener("click", (e) =>
      exportMenu(this.appRef, this.file, () => this.flushBody()).showAtMouseEvent(e)
    );
    this.renderComp.load();
    // Reflect frontmatter / title changes made outside the modal (e.g. Ctrl+Z).
    this.renderComp.registerEvent(
      this.appRef.metadataCache.on("changed", (f) => {
        if (f.path !== this.file.path) return;
        this.props = readFrontmatter(this.appRef, this.file);
        this.refreshProps();
        this.redrawIcon();
        this.redrawBanner();
      })
    );
    this.renderComp.registerEvent(
      this.appRef.vault.on("rename", (f) => {
        const t = this.titleInput;
        if (f === this.file && t && document.activeElement !== t) t.value = this.file.basename;
      })
    );
    this.props = readFrontmatter(this.appRef, this.file);
    const body = await readBody(this.appRef, this.file);
    this.renderAll(body);
  }

  async onClose(): Promise<void> {
    window.clearInterval(this.timerTick);
    this.detachEditor();
    this.renderComp.unload();
    this.contentEl.empty();
    // Fresh card the user never touched → clean it up.
    if (this.isNew && !this.dirty) {
      const body = await readBody(this.appRef, this.file).catch(() => "");
      if (!body.trim()) {
        await this.appRef.fileManager.trashFile(this.file).catch(() => {});
        this.onDiscard?.();
      }
    }
  }

  private detachEditor(): void {
    this.releaseActiveEditor();
    if (this.editorLeaf) {
      this.editorLeaf.detach();
      this.editorLeaf = null;
    }
  }

  /** What we registered as `activeEditor` (see claimActiveEditor). */
  private editorInfo: MarkdownFileInfo | null = null;
  /** The modal scope's own parent, while we've chained it to the app's hotkeys. */
  private prevScopeParent: Scope | undefined | null = null;

  /**
   * Make the modal's editor the one editor commands and hotkeys act on.
   * Obsidian ignores a MarkdownView assigned to `activeEditor` (views count
   * only through the active leaf), so register it the way embedded editors
   * are: a plain MarkdownFileInfo with the app, the file and the editor.
   */
  private claimActiveEditor(view: MarkdownView): void {
    const ws = this.appRef.workspace;
    if (this.editorInfo && ws.activeEditor === this.editorInfo) return;
    if (this.prevActiveEditor === undefined) this.prevActiveEditor = ws.activeEditor;
    const app = this.appRef;
    // getMode: Obsidian's editor commands check it (no commands in Reading view).
    this.editorInfo = {
      app,
      get file() { return view.file; },
      get editor() { return view.editor; },
      getMode: () => view.getMode(),
    } as unknown as MarkdownFileInfo;
    ws.activeEditor = this.editorInfo;
    // A modal's key scope swallows every key, so app hotkeys never run. While
    // the editor has focus, let keys the modal doesn't handle fall through to
    // the app scope, where Obsidian's hotkeys live (Esc still closes the modal).
    const sc = this.scope as Scope & { parent?: Scope };
    if (this.prevScopeParent === null) {
      this.prevScopeParent = sc.parent;
      sc.parent = this.appRef.scope;
    }
  }

  /** Give `activeEditor` back to whatever had it before (if we still hold it). */
  private releaseActiveEditor(): void {
    if (this.prevActiveEditor === undefined) return;
    const ws = this.appRef.workspace;
    if (ws.activeEditor === this.editorInfo) ws.activeEditor = this.prevActiveEditor;
    this.prevActiveEditor = undefined;
    this.editorInfo = null;
    if (this.prevScopeParent !== null) {
      (this.scope as Scope & { parent?: Scope }).parent = this.prevScopeParent;
      this.prevScopeParent = null;
    }
  }

  /**
   * Embed Obsidian's real markdown editor (live preview) in the modal by moving
   * a detached leaf's DOM into it. Edits autosave to the note, exactly like
   * opening the page. Falls back to a render/edit toggle if the internal API
   * isn't available.
   */
  private async mountEditor(host: HTMLElement, body: string): Promise<void> {
    this.detachEditor();
    const top = this.topEl; // the header block rendered with this host
    try {
      // WorkspaceLeaf's constructor is internal; create a detached leaf to host
      // the editor without attaching it to the workspace.
      const LeafCtor = WorkspaceLeaf as unknown as new (app: App) => WorkspaceLeaf;
      const leaf = new LeafCtor(this.appRef);
      this.editorLeaf = leaf;
      await leaf.openFile(this.file, {
        active: false,
        state: { mode: "source", source: false }, // live preview
      });
      host.addClass("nk-card-editor-host");
      const leafEl = (leaf as unknown as { containerEl: HTMLElement }).containerEl;
      host.appendChild(leafEl);
      this.moveTopIntoEditor(leafEl, top);
      // Hotkeys for editor commands follow focus into (and out of) this editor.
      const cmEl = leafEl.querySelector(".cm-editor");
      cmEl?.addEventListener("focusin", () => this.claimActiveEditor(leaf.view as MarkdownView));
      cmEl?.addEventListener("focusout", (e) => {
        if (!cmEl.contains((e as FocusEvent).relatedTarget as Node | null)) this.releaseActiveEditor();
      });
      this.flushBody = async () => {
        const view = leaf.view as MarkdownView;
        await view?.save?.();
      };
      window.setTimeout(() => {
        const view = leaf.view as MarkdownView;
        (leaf as unknown as { onResize?: () => void }).onResize?.();
        // New cards start in the title; don't let the editor steal focus.
        if (!this.isNew) view?.editor?.focus?.();
        // Focusing the editor may scroll its body into view; start at the top.
        const scroller = leafEl.querySelector(".cm-scroller");
        if (scroller) scroller.scrollTop = 0;
      }, 0);
    } catch (e) {
      console.error("NoteBoard: embedded editor unavailable, using fallback.", e);
      this.detachEditor();
      this.mountFallback(host, body);
    }
  }

  /**
   * Put the header block inside the editor's scroll area, where Obsidian keeps
   * a note's own title and Properties (.cm-sizer, before the text). If the
   * editor's DOM isn't what we expect, the block stays above the editor.
   */
  private moveTopIntoEditor(leafEl: HTMLElement, top: HTMLElement | null): void {
    const sizer = leafEl.querySelector(".cm-sizer");
    if (!top || !sizer) return;
    const content = sizer.querySelector(":scope > .cm-contentContainer");
    if (content) sizer.insertBefore(top, content);
    else sizer.prepend(top);
    top.addClass("is-in-editor");
    this.modalEl.addClass("nk-single-scroll");
  }

  /** Render/edit toggle used when the embedded editor can't be created. */
  private mountFallback(host: HTMLElement, body: string): void {
    const preview = host.createDiv({ cls: "nk-card-render markdown-rendered" });
    const ta = host.createEl("textarea", {
      cls: "nk-card-body nk-hidden",
      attr: { placeholder: "Write something, or press 'Open as note' for the full editor…" },
    });
    ta.value = body;

    const renderPreview = async (md: string) => {
      preview.empty();
      if (md.trim()) {
        await MarkdownRenderer.render(this.appRef, md, preview, this.file.path, this.renderComp);
      } else {
        preview.createDiv({
          cls: "nk-render-empty",
          text: "Write something, or press 'Open as note' for the full editor…",
        });
      }
    };
    const toEdit = () => {
      preview.addClass("nk-hidden");
      ta.removeClass("nk-hidden");
      ta.focus();
    };
    const toView = async () => {
      if (ta.value.trim()) this.dirty = true;
      await writeBody(this.appRef, this.file, ta.value);
      ta.addClass("nk-hidden");
      preview.removeClass("nk-hidden");
      await renderPreview(ta.value);
    };
    preview.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("a, input, .task-list-item-checkbox")) return;
      toEdit();
    });
    ta.addEventListener("blur", () => void toView());
    this.flushBody = async () => {
      await writeBody(this.appRef, this.file, ta.value);
    };
    void renderPreview(body);
  }

  private renderAll(body: string): void {
    const { contentEl } = this;
    contentEl.empty();

    // Everything above the body (icon, title, banner, properties) lives in one
    // block. With the embedded editor it moves into the editor's own scroller,
    // so the card scrolls as a single page, like a real note: no second scroll
    // area, and the note isn't squeezed by a long property list.
    this.modalEl.removeClass("nk-single-scroll");
    const top = contentEl.createDiv({ cls: "nk-card-modal-top" });
    this.topEl = top;

    // --- icon ---
    this.renderIcon(top);

    // --- title ---
    const titleInput = top.createEl("input", {
      cls: "nk-card-modal-title",
      attr: { type: "text", placeholder: "New note" },
    });
    this.titleInput = titleInput;
    // New / still-untitled cards open empty so the "New note" placeholder shows
    // and you can just type the title; named cards show their current name.
    const isUntitled = /^Untitled( \d+)?$/.test(this.file.basename);
    titleInput.value = this.focusTitle || isUntitled ? "" : this.file.basename;
    const commitTitle = async () => {
      const v = titleInput.value.trim();
      if (v && v !== this.file.basename) {
        this.dirty = true;
        await undo.record("Rename card", async (tx) => {
          const from = this.file.path;
          await renameCard(this.appRef, this.file, v);
          tx.moved(from, this.file.path);
        });
        this.onChange();
      }
    };
    titleInput.addEventListener("blur", commitTitle);
    titleInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        titleInput.blur();
      }
    });
    if (this.focusTitle) {
      window.setTimeout(() => {
        titleInput.focus();
        titleInput.select();
      }, 0);
      this.focusTitle = false; // only on first render
    }

    // --- properties ---
    // --- quest banner (quest line + last edited) ---
    this.bannerEl = top.createDiv();
    this.redrawBanner();

    // Properties sit on a quiet panel (like a board column); each value is a
    // raised field on top of it (like a card).
    const panel = top.createDiv({ cls: "nk-card-modal-panel" });
    this.propsEl = panel.createDiv({ cls: "nk-card-modal-props" });
    this.refreshProps();

    const addProp = panel.createDiv({ cls: "nk-add-prop" });
    setIcon(addProp.createSpan({ cls: "nk-footer-icon" }), "plus");
    addProp.createSpan({ text: " Add a property" });
    addProp.addEventListener("click", () => this.addProperty());

    // --- body: embed Obsidian's own editor so it reads + edits like a page ---
    const bodyWrap = contentEl.createDiv({ cls: "nk-card-body-wrap" });
    void this.mountEditor(bodyWrap, body);

    // --- footer: Delete on the left; Open as note + OK on the right ---
    const footer = contentEl.createDiv({ cls: "nk-card-modal-footer" });
    const delBtn = withIcon(footer.createEl("button", { cls: "nk-btn nk-btn-red", text: "Delete" }), "trash-2");
    delBtn.addEventListener("click", async () => {
      this.dirty = true; // already trashing here; skip the auto-discard path
      await undo.record("Delete card", async (tx) => {
        tx.configOf(this.config);
        await tx.deleted(this.file);
        await this.appRef.fileManager.trashFile(this.file);
      });
      new Notice(`Moved "${this.file.basename}" to trash. Ctrl+Z on the board to undo.`);
      this.onChange();
      this.close();
    });
    footer.createDiv({ cls: "nk-card-modal-footer-spacer" });
    const openBtn = withIcon(footer.createEl("button", { cls: "nk-btn nk-btn-green", text: "Open as note" }), "file-text");
    openBtn.addEventListener("click", async () => {
      this.dirty = true; // opening the note means they want to keep it
      await this.flushBody();
      this.close();
      this.appRef.workspace.getLeaf("tab").openFile(this.file);
    });
    const okBtn = withIcon(footer.createEl("button", { cls: "nk-btn nk-btn-blue", text: "OK" }), "check");
    okBtn.addEventListener("click", async () => {
      await this.flushBody(); // edits autosave; make sure the body is written
      this.close();
    });
  }

  /** (Re)draw the property rows, unless the user is typing in one. */
  private refreshProps(): void {
    const el = this.propsEl;
    if (!el || el.contains(document.activeElement)) return;
    el.empty();
    for (const def of this.config.properties) this.renderPropRow(el, def);
    // Created is read-only, like Notion's "Created time": the stamp written when
    // the card was made, else the file's creation time. Skipped if the board
    // defines its own Created property (then it's an ordinary, editable row).
    if (!this.config.properties.some((p) => p.name === TASK_CREATED)) this.renderCreatedRow(el);
    this.renderTimerRow(el);
  }

  /**
   * Timer row. Timers are opt-in: an untimed task shows "Start timer"; a timed one
   * shows its time (from the first character typed in the body to the next status
   * change) and a button to remove it.
   */
  private renderTimerRow(parent: HTMLElement): void {
    const timed = isTimed(this.config, this.props);
    const t = timed ? timerOf(this.props) : null;
    const row = parent.createDiv({ cls: "nk-prop-row nk-prop-readonly nk-timer-row" });
    const label = row.createDiv({ cls: "nk-prop-label" });
    setIcon(label.createSpan({ cls: "nk-prop-type-icon" }), t?.stop ? "timer-off" : "timer");
    label.createSpan({ text: "Timer" });
    const value = row.createDiv({ cls: "nk-prop-value" });
    const toggle = (on: boolean) => async () => {
      await this.flushBody();
      const body = await hasBody(this.appRef, this.file);
      await this.appRef.fileManager.processFrontMatter(this.file, setTimer(this.config, on, body));
    };
    if (!timed) {
      const btn = value.createEl("button", { cls: "nk-timer-btn", text: "Start timer" });
      withIcon(btn, "timer");
      btn.addEventListener("click", toggle(true));
      return;
    }
    if (t) {
      const chip = value.createSpan({ cls: "nk-time-chip nk-timer" });
      chip.toggleClass("is-running", !t.stop);
      if (!t.stop) chip.setAttr("data-start", String(t.start.getTime()));
      const end = t.stop ?? new Date();
      chip.createSpan({ cls: "nk-timer-text", text: formatSpan(end.getTime() - t.start.getTime()) });
      const p = (n: number) => String(n).padStart(2, "0");
      const hm = (d: Date) => `${p(d.getHours())}:${p(d.getMinutes())}`;
      // Short on purpose (the field is narrow): today → time, other days → date.
      const today = new Date().toDateString();
      const at = (d: Date) => (d.toDateString() === today ? hm(d) : `${p(d.getDate())}/${p(d.getMonth() + 1)}`);
      const full = (d: Date) => `${formatDMY(d)} ${hm(d)}`;
      value.createSpan({
        cls: "nk-muted nk-timer-since",
        text: t.stop ? `${at(t.start)} → ${at(t.stop)}` : `since ${at(t.start)}`,
        attr: {
          title: t.stop
            ? `Ran ${full(t.start)} → ${full(t.stop)}`
            : `Running since ${full(t.start)}; stops at the next status change`,
        },
      });
    } else {
      value.createSpan({ cls: "nk-muted nk-timer-since", text: "starts when you type in the note" });
    }
    const off = value.createSpan({ cls: "nk-icon-btn nk-sm nk-timer-off", attr: { "aria-label": "Remove timer" } });
    setIcon(off, "x");
    off.addEventListener("click", toggle(false));
  }

  /** Quest strip (quest line, status chip, last edited): redrawn on every frontmatter change. */
  private redrawBanner(): void {
    const el = this.bannerEl;
    if (!el) return;
    el.empty();
    const qctx = questContext(this.config, this.file);
    if (qctx) renderQuestBanner(el, this.appRef, this.config, this.file, qctx);
  }

  private renderCreatedRow(parent: HTMLElement): void {
    const stamped = parseDateTime(this.props[TASK_CREATED]);
    const d = stamped ?? new Date(this.file.stat.ctime);
    const row = parent.createDiv({ cls: "nk-prop-row nk-prop-readonly" });
    const label = row.createDiv({ cls: "nk-prop-label" });
    setIcon(label.createSpan({ cls: "nk-prop-type-icon" }), "clock");
    label.createSpan({ text: TASK_CREATED });
    const p = (n: number) => String(n).padStart(2, "0");
    const hasTime = !stamped || /T\d{2}:\d{2}/.test(String(this.props[TASK_CREATED]));
    row.createDiv({
      cls: "nk-prop-value",
      text: formatDMY(d) + (hasTime ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : ""),
      attr: { "aria-label": stamped ? "Set when the card was created" : "From the file's creation time" },
    });
  }

  private renderIcon(parent: HTMLElement): void {
    const wrap = parent.createDiv({ cls: "nk-icon-zone" });
    const draw = () => {
      wrap.empty();
      const explicit = typeof this.props[ICON_PROP] === "string"
        ? (this.props[ICON_PROP] as string).trim()
        : "";
      const random =
        this.config.randomIcons !== false ? randomIconFor(this.file.path) : "";
      if (explicit) {
        const btn = wrap.createDiv({ cls: "nk-icon-big", text: explicit });
        btn.setAttr("aria-label", "Change icon");
        btn.addEventListener("click", () => this.pickIcon(draw));
      } else if (random) {
        // Showing the auto-random icon — faded, click to pick a real one.
        const btn = wrap.createDiv({ cls: "nk-icon-big nk-icon-random", text: random });
        btn.setAttr("aria-label", "Random icon — click to choose one");
        btn.addEventListener("click", () => this.pickIcon(draw));
      } else {
        const add = wrap.createDiv({ cls: "nk-icon-add" });
        setIcon(add.createSpan({ cls: "nk-footer-icon" }), "smile");
        add.createSpan({ text: " Add icon" });
        add.addEventListener("click", () => this.pickIcon(draw));
      }
    };
    this.redrawIcon = draw;
    draw();
  }

  private pickIcon(redraw: () => void): void {
    const current = typeof this.props[ICON_PROP] === "string"
      ? (this.props[ICON_PROP] as string)
      : "";
    new EmojiPickerModal(this.appRef, current, async (emoji) => {
      this.dirty = true;
      this.props[ICON_PROP] = emoji;
      await undo.record("Change icon", async (tx) => {
        await tx.frontmatter(this.file);
        await writeProp(this.appRef, this.file, ICON_PROP, emoji);
      });
      this.onChange();
      redraw();
    }).open();
  }

  private renderPropRow(parent: HTMLElement, def: PropertyDef): void {
    const row = parent.createDiv({ cls: "nk-prop-row" });
    const label = row.createDiv({ cls: "nk-prop-label" });
    setIcon(label.createSpan({ cls: "nk-prop-type-icon" }), TYPE_ICON[def.type] ?? "text");
    label.createSpan({ text: def.name });

    const valueEl = row.createDiv({ cls: "nk-prop-value" });
    this.renderValueEditor(valueEl, def);
  }

  private renderValueEditor(host: HTMLElement, def: PropertyDef): void {
    host.empty();
    const value = this.props[def.name];

    switch (def.type) {
      case "select":
        this.renderSelect(host, def, false);
        break;
      case "multiselect":
        this.renderSelect(host, def, true);
        break;
      case "checkbox": {
        const cb = host.createEl("input", { attr: { type: "checkbox" } });
        cb.checked = value === true || value === "true";
        cb.addEventListener("change", () => this.setValue(def, cb.checked));
        break;
      }
      case "date": {
        // dd/mm/yyyy field (the native date input follows the OS locale).
        dateField(host, value ? String(value) : "", (iso) => void this.setValue(def, iso));
        break;
      }
      case "number": {
        const n = host.createEl("input", {
          cls: "nk-prop-input",
          attr: { type: "number", placeholder: "Empty" },
        });
        if (value !== undefined && value !== null) n.value = String(value);
        n.addEventListener("blur", () =>
          this.setValue(def, n.value === "" ? "" : Number(n.value))
        );
        break;
      }
      default: {
        const t = host.createEl("input", {
          cls: "nk-prop-input",
          attr: { type: "text", placeholder: "Empty" },
        });
        if (value !== undefined && value !== null) t.value = String(value);
        t.addEventListener("blur", () => this.setValue(def, t.value));
      }
    }
  }

  private renderSelect(host: HTMLElement, def: PropertyDef, multi: boolean): void {
    const current: string[] = multi
      ? Array.isArray(this.props[def.name])
        ? (this.props[def.name] as unknown[]).map(String)
        : this.props[def.name]
        ? [String(this.props[def.name])]
        : []
      : this.props[def.name]
      ? [String(this.props[def.name])]
      : [];

    const box = host.createDiv({ cls: "nk-select-box" });
    if (!current.length) {
      box.createSpan({ cls: "nk-select-empty", text: "Empty" });
    }
    for (const v of current) {
      const opt = def.options?.find((o) => o.name === v);
      const chip = box.createSpan({ cls: "nk-chip" });
      applyColor(chip, opt?.color);
      chip.createSpan({ text: v });
      if (multi) {
        const x = chip.createSpan({ cls: "nk-chip-x" });
        setIcon(x, "x");
        x.addEventListener("click", (e) => {
          e.stopPropagation();
          const next = current.filter((c) => c !== v);
          this.setValue(def, next);
          this.renderSelect(host, def, true);
        });
      }
    }

    box.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openSelectMenu(e, host, def, multi, current);
    });
  }

  private openSelectMenu(
    e: MouseEvent,
    host: HTMLElement,
    def: PropertyDef,
    multi: boolean,
    current: string[]
  ): void {
    const menu = new Menu();
    const opts = def.options ?? [];
    for (const opt of opts) {
      const selected = current.includes(opt.name);
      menu.addItem((i) =>
        i
          .setTitle(opt.name)
          .setChecked(selected)
          .onClick(() => {
            let next: string[];
            if (multi) {
              next = selected
                ? current.filter((c) => c !== opt.name)
                : [...current, opt.name];
            } else {
              next = selected ? [] : [opt.name];
            }
            this.setValue(def, multi ? next : next[0] ?? "");
            this.renderSelect(host, def, multi);
          })
      );
    }
    if (!multi && current.length) {
      menu.addSeparator();
      menu.addItem((i) =>
        i.setTitle("Clear").setIcon("x").onClick(() => {
          this.setValue(def, "");
          this.renderSelect(host, def, multi);
        })
      );
    }
    menu.addSeparator();
    menu.addItem((i) =>
      i
        .setTitle("New option…")
        .setIcon("plus")
        .onClick(() => {
          // Name + color, same picker as a new board group.
          new NewGroupModal(
            this.appRef,
            async (name, color) => {
              await undo.record("Add option", async (tx) => {
                tx.configOf(this.config);
                if (!def.options) def.options = [];
                if (!def.options.some((o) => o.name === name)) {
                  def.options.push({ name, color });
                }
                const next = multi ? [...current, name] : [name];
                await this.setValue(def, multi ? next : name, tx);
              });
              this.onChange(); // persist new option into board config
              this.renderSelect(host, def, multi);
            },
            `New ${def.name.toLowerCase()} option`,
            "Option name"
          ).open();
        })
    );
    menu.showAtMouseEvent(e);
  }

  private async setValue(def: PropertyDef, value: unknown, tx?: Tx): Promise<void> {
    this.dirty = true;
    this.props[def.name] = value;
    const write = async (t: Tx) => {
      await t.frontmatter(this.file);
      await writeProp(this.appRef, this.file, def.name, value);
    };
    if (tx) await write(tx);
    else await undo.record(`Edit ${def.name}`, write);
    this.onChange();
  }

  private async addProperty(): Promise<void> {
    const name = await promptText(this.appRef, "Add a property", "Property name");
    if (!name) return;
    if (this.config.properties.some((p) => p.name === name)) {
      new Notice("A property with that name already exists.");
      return;
    }
    await undo.record("Add property", async (tx) => {
      tx.configOf(this.config);
      this.config.properties.push({ name, type: "text" });
    });
    this.dirty = true;
    this.onChange();
    // re-render props section
    this.props = readFrontmatter(this.appRef, this.file);
    const body = await readBody(this.appRef, this.file);
    this.renderAll(body);
  }
}
