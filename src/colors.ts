/**
 * Notion's tag color palette. Each key maps to a CSS class suffix used in
 * styles.css (e.g. `nk-color-blue`). The values here are only used for the
 * color-picker swatches; the actual rendered colors live in CSS so they adapt
 * to Obsidian's light / dark themes.
 */
export const NOTION_COLORS: Record<string, { label: string; swatch: string }> = {
  default: { label: "Default", swatch: "#e3e2e0" },
  gray: { label: "Gray", swatch: "#e3e2e0" },
  brown: { label: "Brown", swatch: "#eee0da" },
  orange: { label: "Orange", swatch: "#fadec9" },
  yellow: { label: "Yellow", swatch: "#fdecc8" },
  green: { label: "Green", swatch: "#dbeddb" },
  blue: { label: "Blue", swatch: "#d3e5ef" },
  purple: { label: "Purple", swatch: "#e8deee" },
  pink: { label: "Pink", swatch: "#f5e0e9" },
  red: { label: "Red", swatch: "#ffe2dd" },
};

export const COLOR_KEYS = Object.keys(NOTION_COLORS);

/** Deterministically pick a color for a freshly-created option/column. */
export function autoColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  // skip "default" so auto options get a visible tint
  const pickable = COLOR_KEYS.filter((c) => c !== "default");
  return pickable[h % pickable.length];
}

/**
 * A random palette colour for a new quest, preferring ones no other quest
 * uses yet so quests stay easy to tell apart.
 */
export function randomColor(used: readonly (string | undefined)[] = []): string {
  const pickable = COLOR_KEYS.filter((c) => c !== "default");
  const taken = new Set(used);
  const fresh = pickable.filter((c) => !taken.has(c));
  const pool = fresh.length ? fresh : pickable;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function colorClass(color: string | undefined): string {
  const key = color && NOTION_COLORS[color] ? color : "default";
  return `nk-color-${key}`;
}

/**
 * Extra named solid colours offered next to the palette (they're stored as
 * hex). Names differ from the palette's so every pill reads unambiguously.
 */
export const NAMED_COLORS: { name: string; hex: string }[] = [
  { name: "Coral", hex: "#eb5757" },
  { name: "Tangerine", hex: "#f2994a" },
  { name: "Sunflower", hex: "#f2c94c" },
  { name: "Mint", hex: "#6fcf97" },
  { name: "Emerald", hex: "#27ae60" },
  { name: "Sky", hex: "#56ccf2" },
  { name: "Azure", hex: "#2f80ed" },
  { name: "Violet", hex: "#9b51e0" },
  { name: "Orchid", hex: "#bb6bd9" },
  { name: "Magenta", hex: "#eb2f96" },
  { name: "Ink", hex: "#111827" },
  { name: "Slate", hex: "#6b7280" },
  { name: "Silver", hex: "#d1d5db" },
  { name: "White", hex: "#ffffff" },
];

/** @deprecated kept for anything still importing the old swatch list. */
export const COMMON_COLORS = NAMED_COLORS.map((c) => c.hex);

export interface HSV { h: number; s: number; v: number } // h 0–360, s/v 0–1

export function hexToHsv(hex: string): HSV {
  const n = parseInt((normalizeHex(hex) ?? "#000000").slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: HSV): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return "#" + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}

export function isHexColor(color?: string): boolean {
  return !!color && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color.trim());
}

/** Normalize user hex input (#abc, abc, #aabbcc, aabbcc) to #aabbcc, or null. */
export function normalizeHex(input: string): string | null {
  if (!input) return null;
  let v = input.trim().toLowerCase();
  if (!v.startsWith("#")) v = "#" + v;
  const short = /^#([0-9a-f]{3})$/.exec(v);
  if (short) {
    v = "#" + short[1].split("").map((c) => c + c).join("");
  }
  return /^#[0-9a-f]{6}$/.test(v) ? v : null;
}

/** Pick readable text color (near-black / white) for a hex background. */
export function contrastColor(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return "#ffffff";
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? "#1a1a1a" : "#ffffff";
}

/**
 * Apply a color (palette key OR hex) to an element that styles itself via the
 * `--nk-bg` / `--nk-fg` custom properties (chips, pills, swatches).
 */
export function applyColor(el: HTMLElement, color: string | undefined): void {
  for (const k of COLOR_KEYS) el.removeClass(`nk-color-${k}`);
  el.style.removeProperty("--nk-bg");
  el.style.removeProperty("--nk-fg");
  if (isHexColor(color)) {
    const hex = color as string;
    el.style.setProperty("--nk-bg", hex);
    el.style.setProperty("--nk-fg", contrastColor(hex));
  } else {
    el.addClass(colorClass(color));
  }
}
