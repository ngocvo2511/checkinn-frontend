import localFont from "next/font/local";

// The files are in the repository, so a build needs no access to Google Fonts. Source and version: ./roboto/README.md
const latin = localFont({
  variable: "--font-roboto-latin",
  src: [
    { path: "./roboto/roboto-latin-400-normal.woff2", weight: "400" },
    { path: "./roboto/roboto-latin-500-normal.woff2", weight: "500" },
    { path: "./roboto/roboto-latin-600-normal.woff2", weight: "600" },
  ],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0, U+D, U+20-7E, U+A0-FF, U+131, U+152-153, U+1FA-1FB, U+2BC, U+2C6, U+2DA, U+2DC, U+300-301, U+303, U+309, U+323, U+1EA0-1EA1, U+1EA4-1EAD, U+1EB8-1EB9, U+1EBE-1EC7, U+1ECC-1ECD, U+1ED0-1ED9, U+2002, U+2009, U+200B, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD",
    },
  ],
});

// Listed before the latin family in globals.css, so no fallback of its own: it would hide the latin files.
const vietnamese = localFont({
  variable: "--font-roboto-vietnamese",
  adjustFontFallback: false,
  src: [
    { path: "./roboto/roboto-vietnamese-400-normal.woff2", weight: "400" },
    { path: "./roboto/roboto-vietnamese-500-normal.woff2", weight: "500" },
    { path: "./roboto/roboto-vietnamese-600-normal.woff2", weight: "600" },
  ],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0, U+D, U+20, U+A0, U+102-103, U+110-111, U+128-129, U+168-169, U+1A0-1A1, U+1AF-1B0, U+300-301, U+303, U+309, U+323, U+1EA0-1EF9, U+20AB",
    },
  ],
});

/** Defines the two variables that `--font-roboto` in globals.css combines. */
export const robotoVariables = `${latin.variable} ${vietnamese.variable}`;
