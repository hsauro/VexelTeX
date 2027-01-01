// Where the user was: the project that was open, and the tabs of each project
// with their cursor lines, so a restart goes on from there. Kept on this
// computer, apart from the settings.
//
// Free of imports, so scripts/session.test.mjs can load it.

export interface SavedTabs {
  tabs: { path: string; line: number }[];
  active: string | null;
}

interface Session {
  /** The project that is open; null on the start screen. */
  open: string | null;
  /** Newest last. */
  projects: [root: string, tabs: SavedTabs][];
}

const KEY = "vexeltex.session.v1";
const MAX_PROJECTS = 50;

/** What is stored, without anything that isn't as expected. */
export function readSession(raw: string | null): Session {
  const empty: Session = { open: null, projects: [] };
  try {
    const s = JSON.parse(raw ?? "null");
    if (!s || !Array.isArray(s.projects)) return empty;
    const projects = s.projects.filter(
      (p: unknown): p is [string, SavedTabs] => Array.isArray(p) && typeof p[0] === "string" && Array.isArray(p[1]?.tabs) && p[1].tabs.every((t: { path?: unknown }) => typeof t?.path === "string"),
    );
    return { open: typeof s.open === "string" ? s.open : null, projects };
  } catch {
    return empty;
  }
}

/** `session` with the tabs of the open project (null: none is open). */
export function withTabs(session: Session, root: string | null, tabs: SavedTabs | null): Session {
  if (!root || !tabs) return { ...session, open: root };
  return { open: root, projects: [...session.projects.filter(([r]) => r !== root), [root, tabs] as [string, SavedTabs]].slice(-MAX_PROJECTS) };
}

const load = () => readSession(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));

/** The project to open at the start: the one that was open when the app was closed. */
export function lastProject(): string | null {
  return load().open;
}

export function savedTabs(root: string): SavedTabs | null {
  return load().projects.find(([r]) => r === root)?.[1] ?? null;
}

export function saveTabs(root: string | null, tabs: SavedTabs | null) {
  try {
    localStorage.setItem(KEY, JSON.stringify(withTabs(load(), root, tabs)));
  } catch {
    /* no storage: the next start begins at the start screen */
  }
}
