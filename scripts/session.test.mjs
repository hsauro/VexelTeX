// node --test scripts/
// The open project and its tabs across restarts (src/lib/session.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readSession, withTabs } from "../src/lib/session.ts";

const tabs = (...paths) => ({ tabs: paths.map((path) => ({ path, line: 3 })), active: paths[0] ?? null });

test("each project keeps its own tabs; the start screen forgets only which one was open", () => {
  let s = readSession(null);
  s = withTabs(s, "D:\\a", tabs("main.tex", "ch1.tex"));
  s = withTabs(s, "D:\\b", tabs("x.md"));
  s = withTabs(s, "D:\\a", tabs("main.tex"));
  assert.equal(s.open, "D:\\a");
  assert.deepEqual(s.projects.map(([r, t]) => [r, t.tabs.length]), [["D:\\b", 1], ["D:\\a", 1]]);
  s = withTabs(s, null, null);
  assert.equal(s.open, null);
  assert.equal(s.projects.length, 2);
  assert.deepEqual(readSession(JSON.stringify(s)), s);
});

test("damaged storage is no reason not to start", () => {
  for (const raw of ["", "{", "3", "{}", '{"open":5,"projects":[1,["r"],["r",{"tabs":[{}]}]]}']) assert.deepEqual(readSession(raw), { open: null, projects: [] }, raw);
});

test("old projects drop out", () => {
  let s = readSession(null);
  for (let i = 0; i < 70; i++) s = withTabs(s, `p${i}`, tabs("m.tex"));
  assert.deepEqual([s.projects.length, s.projects[0][0]], [50, "p20"]);
});
