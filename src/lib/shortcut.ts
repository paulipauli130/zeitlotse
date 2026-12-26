/** App shortcuts in public/manifest.webmanifest. They only open a question on the start page and book nothing themselves. */
const actions = { kommen: "clock_in", gehen: "clock_out" } as const;
export type Shortcut = keyof typeof actions;

export const shortcutAction = (shortcut: Shortcut) => actions[shortcut];

/** Accepts known values only, so nothing else from the address reaches a redirect. */
export const readShortcut = (value: unknown): Shortcut | null => value === "kommen" || value === "gehen" ? value : null;

/** Path of the sign-in or start page that keeps the shortcut. */
export const withShortcut = (path: "/" | "/login", shortcut: Shortcut | null) =>
  shortcut ? path + "?stempeln=" + shortcut + (path === "/" ? "#stempeln" : "") : path;
