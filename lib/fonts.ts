/**
 * Font class objects shared by components that previously used next/font/google.
 *
 * Google Fonts are loaded by the browser in globals.css. Keeping them out of
 * Next's build-time font loader avoids Turbopack failures on extensionless
 * Google font URLs while retaining stable className-based component APIs.
 */
export const cormorantGaramondFont = {
  className: "font-montserrat",
} as const;

export const montserratFont = {
  className: "font-montserrat",
} as const;

export const manropeFont = {
  className: "font-montserrat",
} as const;

export const dmSansFont = {
  className: "font-montserrat",
} as const;
