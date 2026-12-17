import { applyColor, isHexColor } from "./colors";
import { getProperty } from "./store";
import { BoardConfig, Card, PropertyDef } from "./types";

/** Strong version of each palette colour, for tints (the palette itself is pastel). */
const ACCENTS: Record<string, string> = {
  gray: "#8b8d91",
  brown: "#a87a5c",
  orange: "#e8833a",
  yellow: "#e3b341",
  green: "#3fb950",
  blue: "#4493f8",
  purple: "#a371f7",
  pink: "#db61a2",
  red: "#f85149",
};

/**
 * The select property cards are highlighted by: the board's choice, else a
 * select named "Priority". `highlightBy: ""` switches it off.
 */
export function highlightProp(config: BoardConfig): PropertyDef | undefined {
  const name =
    config.highlightBy ??
    config.properties.find((p) => p.type === "select" && /^priority$/i.test(p.name))?.name;
  if (!name) return undefined;
  const def = getProperty(config, name);
  return def && def.type === "select" ? def : undefined;
}

/** A card's highlight value and colour, or null when it has none. */
export function highlightOf(config: BoardConfig, card: Card): { prop: string; value: string; color: string } | null {
  const def = highlightProp(config);
  if (!def) return null;
  const raw = card.props[def.name];
  const value = String(Array.isArray(raw) ? raw[0] ?? "" : raw ?? "").trim();
  if (!value) return null;
  const color = def.options?.find((o) => o.name === value)?.color;
  if (!color || color === "default") return null;
  return { prop: def.name, value, color };
}

/** Tint a card in its highlight colour (soft wash; see .nk-hl in styles.css). */
export function applyHighlight(el: HTMLElement, config: BoardConfig, card: Card): void {
  const hl = highlightOf(config, card);
  if (!hl) return;
  el.addClass("nk-hl");
  el.style.setProperty("--nk-hl", isHexColor(hl.color) ? hl.color : ACCENTS[hl.color] ?? ACCENTS.gray);
}

/** A coloured chip with the highlight value (e.g. HIGH), appended to `host`. */
export function highlightChip(host: HTMLElement, config: BoardConfig, card: Card): HTMLElement | null {
  const hl = highlightOf(config, card);
  if (!hl) return null;
  const chip = host.createSpan({ cls: "nk-chip nk-hl-chip", text: hl.value });
  applyColor(chip, hl.color);
  chip.setAttr("title", `${hl.prop}: ${hl.value}`);
  return chip;
}
