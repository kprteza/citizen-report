/** Every civic report type in `service/config/issue-types.json`. */
export const ISSUE_ICON_TYPES = [
  "illegal_garbage_dumping",
  "noise_nuisance",
  "biker_gang",
  "accident",
  "barbecue_without_following_rules",
  "bear_sighting",
  "arson",
] as const;

export type IssueIconType = (typeof ISSUE_ICON_TYPES)[number];

/** Same palette as the Leaflet / issue-type catalog. Street icons only — not overlay dots. */
export const ISSUE_ICON_COLORS: Record<IssueIconType, string> = {
  illegal_garbage_dumping: "#16a34a",
  noise_nuisance: "#7c3aed",
  biker_gang: "#dc2626",
  accident: "#ea580c",
  barbecue_without_following_rules: "#d97706",
  bear_sighting: "#92400e",
  arson: "#b91c1c",
};

export const ISSUE_ICON_FALLBACK_COLOR = "#64748b";

/** White glyphs drawn inside a translucent type-colored disc. Paths use a 24×24 viewBox. */
export const ISSUE_ICON_GLYPHS: Record<IssueIconType, string> = {
  illegal_garbage_dumping:
    '<path d="M9.2 7.2h5.6l.6 1.3H16.8c.4 0 .7.3.7.7s-.3.7-.7.7h-.4l-.7 8.2c-.1.8-.8 1.4-1.6 1.4H9.9c-.8 0-1.5-.6-1.6-1.4L7.6 9.9h-.4c-.4 0-.7-.3-.7-.7s.3-.7.7-.7h1.4l.6-1.3zm1.2 3.2c-.3 0-.5.3-.5.6l.4 6.2c0 .3.3.5.6.5s.5-.2.5-.5l-.4-6.2c0-.3-.3-.6-.6-.6zm3.2 0c-.3 0-.6.3-.6.6l-.4 6.2c0 .3.2.5.5.5s.6-.2.6-.5l.4-6.2c0-.3-.2-.6-.5-.6zM10.4 6.4c0-.5.4-.9.9-.9h1.4c.5 0 .9.4.9.9v.3h-3.2V6.4z"/>',
  noise_nuisance:
    '<path d="M7.4 9.2h2.1l3.2-2.6c.4-.3 1-.1 1 .4v10c0 .5-.6.7-1 .4l-3.2-2.6H7.4c-.5 0-.9-.4-.9-.9v-3.8c0-.5.4-.9.9-.9zm9 1.1c.8.7.8 2.1 0 2.8-.2.2-.2.5 0 .7s.5.2.7 0c1.3-1.1 1.3-3.1 0-4.2-.2-.2-.5-.2-.7 0s-.2.5 0 .7z"/>',
  biker_gang:
    '<path d="M8.2 14.2a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zm7.6 0a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zM8.2 15.6a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm7.6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM10.2 16.2h3.6l1.1-3.1H9.4l.8 3.1zm6.6-4.6 1.4.6c.3.1.4.5.2.8l-.6 1.1h-1.8l.8-2.5zm-8.7.3 1.7-.8 1.2 1.5H9.1l-1-0.7zm2.2-3.4h3.1c.4 0 .7.3.8.6l.3 1.1H11.2l-.6-1.1c-.2-.4.1-.6.4-.6z"/>',
  accident:
    '<path d="M12 5.4c.4 0 .7.2.9.6l6.2 11.2c.4.7-.1 1.6-.9 1.6H5.8c-.8 0-1.3-.9-.9-1.6L11.1 6c.2-.4.5-.6.9-.6zm0 3.3c-.4 0-.7.3-.7.8v3.7c0 .4.3.7.7.7s.7-.3.7-.7V9.5c0-.5-.3-.8-.7-.8zm0 7.3a.85.85 0 1 0 0-1.7.85.85 0 0 0 0 1.7z"/>',
  barbecue_without_following_rules:
    '<path d="M8.2 13.2h7.6c.5 0 .8.4.7.9l-.4 1.8c-.1.6-.7 1-1.3 1H9.2c-.6 0-1.2-.4-1.3-1l-.4-1.8c-.1-.5.2-.9.7-.9zm.6 4.6h6.4c.3 0 .5.2.5.5v.6c0 .3-.2.5-.5.5H8.9c-.3 0-.5-.2-.5-.5v-.6c0-.3.2-.5.5-.5zM9 8.2c.3-.8.7-1.5 1.1-1.5.4 0 .5.5.8 1.3.3.7.6 1.2 1.1 1.2s.8-.5 1.1-1.2c.3-.8.4-1.3.8-1.3.4 0 .8.7 1.1 1.5.2.5.7.7 1.1.5s.6-.7.4-1.2C16.1 6.2 15.2 5 14 5c-.8 0-1.2.4-1.7.9C11.8 5.4 11.3 5 10.5 5 9.3 5 8.4 6.2 7.9 7.5c-.2.5 0 1 .5 1.2.4.2.9 0 1.1-.5zM8.6 11.4h6.8c.3 0 .5.2.5.5s-.2.5-.5.5H8.6c-.3 0-.5-.2-.5-.5s.2-.5.5-.5z"/>',
  bear_sighting:
    '<path d="M7.2 8.1a2.1 2.1 0 1 1 3.3-2.5c.5-.2 1-.3 1.5-.3s1 .1 1.5.3A2.1 2.1 0 1 1 16.8 8.1c.6.8.9 1.8.9 2.9 0 3.4-2.4 6.2-5.7 6.2S6.3 14.4 6.3 11c0-1.1.3-2.1.9-2.9zM9.4 11.1a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm5.2 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 15.8c1.4 0 2.4-.6 2.4-1.2S13.4 13.6 12 13.6s-2.4.4-2.4 1c0 .6 1 1.2 2.4 1.2z"/>',
  arson:
    '<path d="M12.2 4.8c.3 0 .6.2.7.5 1.2 2.3.4 3.7-.4 4.6-.3.3-.4.7-.1 1 .7.8 1.4 1.2 1.4 2.4 0 2.3-1.7 4.1-3.8 4.1S6.2 15.6 6.2 13.3c0-2.2 1.4-3.6 2.4-4.8.3-.4.9-.4 1.2 0 .6.8 1.1 1.4 1.6 1.4.3 0 .5-.3.5-.8 0-1.3-.6-2.8-.6-3.8 0-.3.2-.6.5-.6h.4zm5.2 6.3c.3-.1.6 0 .8.3.6.9.8 1.8.8 2.7 0 2.1-1.5 3.7-3.4 3.7-.4 0-.7-.3-.7-.7s.3-.7.7-.7c1 0 1.9-.8 1.9-2.3 0-.5-.1-1-.4-1.5-.2-.3-.1-.6.3-.8z"/>',
};

const DEFAULT_GLYPH =
  '<circle cx="12" cy="12" r="3.2"/>';

export const ISSUE_ICON_SIZE = 22;
export const ISSUE_ICON_SIZE_SELECTED = 24;

function isIssueIconType(value: string): value is IssueIconType {
  return (ISSUE_ICON_TYPES as readonly string[]).includes(value);
}

export function issueIconGlyph(type: string): string {
  return isIssueIconType(type) ? ISSUE_ICON_GLYPHS[type] : DEFAULT_GLYPH;
}

export function issueIconColor(type: string, override?: string): string {
  if (override) return override;
  return isIssueIconType(type) ? ISSUE_ICON_COLORS[type] : ISSUE_ICON_FALLBACK_COLOR;
}

/** Compact translucent disc + glyph. No ring — readable on the light street sheet. */
export function issueIconSvg(
  type: string,
  color?: string,
  size = ISSUE_ICON_SIZE,
  selected = false,
): string {
  const fill = issueIconColor(type, color);
  const opacity = selected ? 0.94 : 0.8;
  const glyph = issueIconGlyph(type);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.6" fill="${fill}" fill-opacity="${opacity}"/><g fill="#fff">${glyph}</g></svg>`;
}

export function issueIconHtml(
  type: string,
  color: string,
  selected = false,
): string {
  const size = selected ? ISSUE_ICON_SIZE_SELECTED : ISSUE_ICON_SIZE;
  return issueIconSvg(type, color, size, selected);
}

export function issueIconImageId(type: string, selected = false): string {
  return `cr-icon-${type}${selected ? "-sel" : ""}`;
}
