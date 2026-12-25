/**
 * Fixed 4-color palette for the first-impression brand screens (splash,
 * onboarding, auth welcome/terms) — deliberately NOT theme-adaptive, unlike
 * the rest of the app which follows day/night. Keep this list at exactly
 * four colors; do not reach for gold/sky/accent on these screens.
 */
/** Brand blue — same value as the app-wide --accent token in src/styles.css. */
export const BRAND_BLUE = "#1f95bc";
export const BRAND_TEXT = "#111318";
export const BRAND_TEXT_SOFT = "#6f737a";
export const BRAND_BG = "#ffffff";
/** Very light halo tint for background zones — barely-there, not a gradient. */
export const BRAND_HALO = "color-mix(in srgb, #1f95bc 6%, white)";
/** Neutral, non-warm shadow for the logo mark. */
export const BRAND_SHADOW = "0 8px 30px rgba(0,0,0,0.08)";
/** Blue-tinted lift for the Primary CTA on brand screens (mirrors --shadow-fab). */
export const BRAND_CTA_SHADOW =
  "0 6px 16px -4px rgb(31 149 188 / 0.35), 0 2px 6px rgb(31 149 188 / 0.16)";
