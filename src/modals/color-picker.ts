import { NkModal } from "./base";
import { iconBtn, withIcon } from "../icons";
import { App, Notice, Setting, setIcon } from "obsidian";
import {
  COLOR_KEYS,
  HSV,
  NAMED_COLORS,
  NOTION_COLORS,
  applyColor,
  hexToHsv,
  hsvToHex,
  isHexColor,
  normalizeHex,
  randomColor,
} from "../colors";

/**
 * Render a color picker into `container`: one "Color" list of named pills (the
 * palette, then extra solid colours), plus a Custom pill that opens a picker
 * (saturation/brightness square, hue bar, hex field). `onPick` fires with a
 * palette key or a normalized hex string.
 */
export function renderColorPicker(
  container: HTMLElement,
  current: string,
  onPick: (color: string) => void
): void {
  const wrap = container.createDiv({ cls: "nk-colorpicker" });
  wrap.createDiv({ cls: "nk-cp-label", text: "Color" });
  const list = wrap.createDiv({ cls: "nk-cp-list" });
  const cur = (current ?? "").toLowerCase();

  const pill = (text: string, color: string, selected: boolean) => {
    const chip = list.createSpan({ cls: "nk-chip nk-cp-chip", text });
    applyColor(chip, color);
    if (selected) chip.addClass("is-sel");
    chip.addEventListener("click", () => onPick(color));
    return chip;
  };
  for (const key of COLOR_KEYS) pill(NOTION_COLORS[key].label, key, cur === key);
  for (const c of NAMED_COLORS) pill(c.name, c.hex, cur === c.hex);

  // A custom hex that isn't one of the named ones shows as its own pill.
  const isCustom = isHexColor(current) && !NAMED_COLORS.some((c) => c.hex === cur);
  if (isCustom) pill(cur, cur, true).addClass("nk-cp-mono");

  const customBtn = list.createSpan({ cls: "nk-chip nk-cp-chip nk-cp-custom" });
  setIcon(customBtn.createSpan({ cls: "nk-cp-custom-icon" }), "pipette");
  customBtn.appendText("Custom…");
  const panelHost = wrap.createDiv();
  customBtn.addEventListener("click", () => {
    if (panelHost.hasChildNodes()) {
      panelHost.empty();
      customBtn.removeClass("is-open");
      return;
    }
    customBtn.addClass("is-open");
    customPanel(panelHost, isHexColor(current) ? cur : "#8b5cf6", onPick);
  });
}

/** The custom colour picker: drag the square and the hue bar, or type a hex. */
function customPanel(host: HTMLElement, start: string, onPick: (hex: string) => void): void {
  let hsv: HSV = hexToHsv(start);
  let hex = normalizeHex(start) ?? "#8b5cf6";
  const panel = host.createDiv({ cls: "nk-cp-panel" });
  const area = panel.createDiv({ cls: "nk-cp-area" });
  area.createDiv({ cls: "nk-cp-area-white" });
  area.createDiv({ cls: "nk-cp-area-black" });
  const areaKnob = area.createDiv({ cls: "nk-cp-knob" });
  const hue = panel.createDiv({ cls: "nk-cp-hue" });
  const hueKnob = hue.createDiv({ cls: "nk-cp-knob" });

  const row = panel.createDiv({ cls: "nk-cp-row" });
  const preview = row.createSpan({ cls: "nk-chip nk-cp-preview" });
  const input = row.createEl("input", {
    cls: "nk-cp-hexinput",
    attr: { type: "text", spellcheck: "false", maxlength: "7", placeholder: "#8b5cf6" },
  });
  const use = withIcon(row.createEl("button", { cls: "mod-cta", text: "Use colour" }), "check");

  const render = (fromHsv: boolean, keepInput = false) => {
    if (fromHsv) hex = hsvToHex(hsv);
    area.style.background = `hsl(${hsv.h}, 100%, 50%)`;
    areaKnob.style.left = `${hsv.s * 100}%`;
    areaKnob.style.top = `${(1 - hsv.v) * 100}%`;
    areaKnob.style.background = hex;
    hueKnob.style.left = `${(hsv.h / 360) * 100}%`;
    hueKnob.style.background = `hsl(${hsv.h}, 100%, 50%)`;
    applyColor(preview, hex);
    preview.setText(hex);
    if (!keepInput) {
      input.value = hex;
      input.removeClass("is-invalid");
    }
  };
  drag(area, (x, y) => {
    hsv = { ...hsv, s: x, v: 1 - y };
    render(true);
  });
  drag(hue, (x) => {
    hsv = { ...hsv, h: Math.min(x * 360, 359.9) };
    render(true);
  });
  input.addEventListener("input", () => {
    const v = normalizeHex(input.value);
    input.toggleClass("is-invalid", !v);
    if (!v) return;
    hex = v;
    hsv = hexToHsv(v);
    render(false, true);
  });
  const commit = () => {
    const v = normalizeHex(input.value) ?? hex;
    onPick(v);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (normalizeHex(input.value)) commit();
      else new Notice("Enter a valid hex color, e.g. #8b5cf6");
    }
  });
  use.addEventListener("click", commit);
  render(false);
}

/** Pointer dragging inside `el`, reporting x/y as 0–1 fractions of its size. */
function drag(el: HTMLElement, onMove: (x: number, y: number) => void): void {
  const report = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    onMove(
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    );
  };
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    el.addClass("is-dragging");
    report(e);
    e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (el.hasPointerCapture(e.pointerId)) report(e);
  });
  const stop = (e: PointerEvent) => {
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    el.removeClass("is-dragging");
  };
  el.addEventListener("pointerup", stop);
  el.addEventListener("pointercancel", stop);
}

/** Modal to create a new group: name + color picker. */
export class NewGroupModal extends NkModal {
  private name = "";
  private color = "blue";
  private pickerEl!: HTMLElement;

  constructor(
    app: App,
    private onSubmit: (name: string, color: string) => void,
    private title = "New group",
    private placeholder = "Group name"
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.title);
    const { contentEl } = this;

    new Setting(contentEl).setName("Name").addText((t) => {
      t.setPlaceholder(this.placeholder).onChange((v) => (this.name = v));
      t.inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.submit();
        }
      });
      window.setTimeout(() => t.inputEl.focus(), 0);
    });

    this.pickerEl = contentEl.createDiv();
    this.drawPicker();

    new Setting(contentEl)
      .addButton((b) => iconBtn(b.setButtonText("Cancel").onClick(() => this.close()), "x"))
      .addButton((b) => iconBtn(b.setButtonText("Create").setCta().onClick(() => this.submit()), "plus"));
  }

  private drawPicker(): void {
    this.pickerEl.empty();
    renderColorPicker(this.pickerEl, this.color, (c) => {
      this.color = c;
      this.drawPicker();
    });
  }

  private submit(): void {
    const n = this.name.trim();
    if (!n) {
      new Notice("Enter a name.");
      return;
    }
    this.close();
    this.onSubmit(n, this.color);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** Modal to change an existing group's color (applies live). */
export class GroupColorModal extends NkModal {
  constructor(
    app: App,
    private current: string,
    private onPick: (color: string) => void,
    private title = "Group color"
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.title);
    this.draw();
  }

  private draw(): void {
    this.contentEl.empty();
    renderColorPicker(this.contentEl, this.current, (c) => {
      this.current = c;
      this.onPick(c);
      this.draw();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** Modal to create a quest: name, type (definite / radiant) and color. */
export class NewQuestModal extends NkModal {
  private name = "";
  private color: string;
  private radiant = false;
  private typeEl!: HTMLElement;
  private pickerEl!: HTMLElement;

  constructor(
    app: App,
    private onSubmit: (name: string, color: string, radiant: boolean) => void,
    /** Colours other quests already use; the random pick avoids them. */
    usedColors: readonly (string | undefined)[] = []
  ) {
    super(app);
    this.color = randomColor(usedColors);
  }

  onOpen(): void {
    this.titleEl.setText("New quest");
    const { contentEl } = this;

    const nameRow = new Setting(contentEl).setName("Name").addText((t) => {
      t.setPlaceholder("e.g. Operation Pineapple, Odds & ends").onChange((v) => (this.name = v));
      t.inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.submit();
        }
      });
      window.setTimeout(() => t.inputEl.focus(), 0);
    });
    nameRow.settingEl.addClass("nk-name-row");

    this.typeEl = contentEl.createDiv({ cls: "nk-qtype-row" });
    this.drawType();

    this.pickerEl = contentEl.createDiv();
    this.drawPicker();

    new Setting(contentEl)
      .addButton((b) => iconBtn(b.setButtonText("Cancel").onClick(() => this.close()), "x"))
      .addButton((b) => iconBtn(b.setButtonText("Create").setCta().onClick(() => this.submit()), "plus"));
  }

  private drawType(): void {
    this.typeEl.empty();
    const options: { radiant: boolean; icon: string; title: string; desc: string }[] = [
      {
        radiant: false,
        icon: "🏁",
        title: "Definite",
        desc: "Has a goal and an end: ordered steps, progress, start / target dates.",
      },
      {
        radiant: true,
        icon: "∞",
        title: "Radiant",
        desc: "Endless log of mostly unrelated tasks — e.g. ad-hoc requests.",
      },
    ];
    for (const o of options) {
      const card = this.typeEl.createDiv({ cls: "nk-qtype" });
      card.toggleClass("is-sel", o.radiant === this.radiant);
      const head = card.createDiv({ cls: "nk-qtype-head" });
      head.createSpan({ cls: "nk-qtype-icon", text: o.icon });
      head.createSpan({ text: o.title });
      card.createDiv({ cls: "nk-qtype-desc", text: o.desc });
      card.addEventListener("click", () => {
        this.radiant = o.radiant;
        this.drawType();
      });
    }
  }

  private drawPicker(): void {
    this.pickerEl.empty();
    renderColorPicker(this.pickerEl, this.color, (c) => {
      this.color = c;
      this.drawPicker();
    });
  }

  private submit(): void {
    const n = this.name.trim();
    if (!n) {
      new Notice("Enter a name.");
      return;
    }
    this.close();
    this.onSubmit(n, this.color, this.radiant);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
