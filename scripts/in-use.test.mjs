// node --test scripts/
// Replacing a program that is running (scripts/in-use.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { free, inUse, replaceProgram } from "./in-use.mjs";

test("a running program is replaced and runs on; a build can write where it was", { skip: process.platform !== "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "vexeltex-inuse-"));
  const exe = join(dir, "app.exe");
  const next = join(dir, "next.bin");
  copyFileSync(process.execPath, exe);
  writeFileSync(next, "new one");
  const child = spawn(exe, ["-e", "setTimeout(() => {}, 20000)"], { stdio: "ignore" });
  await new Promise((r) => child.once("spawn", r));
  assert.ok(inUse(exe));
  assert.ok(free(exe), "the same program, writable");
  assert.ok(!inUse(exe) && !free(exe));
  assert.equal(replaceProgram(next, exe), false);
  assert.equal(readFileSync(exe, "utf8"), "new one");
  assert.equal(child.exitCode, null, "still running");
  const gone = new Promise((r) => child.once("exit", r));
  child.kill();
  await gone;
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
