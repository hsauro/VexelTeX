// Windows doesn't let anyone overwrite a program that runs, but it may be renamed:
// it runs on under its new name, and the old name is free. So a build can put a new
// exe in place while VexelTeX (or its helper for AI assistants) is open.
//
//   node scripts/in-use.mjs   before a release build: frees the programs in target/release
import { copyFileSync, existsSync, renameSync, openSync, closeSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const locked = (e) => ["EBUSY", "EPERM", "EACCES", "ETXTBSY"].includes(e.code);

/** Whether `file` is a running program (it can't be opened for writing). */
export function inUse(file) {
  if (!existsSync(file)) return false;
  try {
    closeSync(openSync(file, "r+"));
    return false;
  } catch (e) {
    if (locked(e)) return true;
    throw e;
  }
}

/** Renames the running `file` to `name.old.exe` (`.old2` … while earlier ones still run). Returns the new name. */
export function moveAside(file) {
  const [, stem, ext] = /^(.*?)(\.exe)?$/.exec(file);
  for (let n = 1; n < 20; n++) {
    const to = `${stem}.old${n === 1 ? "" : n}${ext ?? ""}`;
    try {
      renameSync(file, to); // replaces an earlier one that no longer runs
      return to;
    } catch (e) {
      if (!locked(e) || n === 19) throw e;
    }
  }
}

/** Puts `from` at `to`, also when the program at `to` is running. */
export function replaceProgram(from, to) {
  const running = inUse(to);
  if (running) moveAside(to);
  copyFileSync(from, to);
  return running;
}

/** Makes `file` writable for a build, with the same program still there under its name. */
export function free(file) {
  if (!inUse(file)) return false;
  copyFileSync(moveAside(file), file);
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const release = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "target", "release");
  const ext = process.platform === "win32" ? ".exe" : "";
  for (const dir of [release, join(release, "deps")]) {
    for (const name of ["vexeltex", "vexeltex-mcp", "vexeltex_mcp", "tectonic"]) {
      const file = join(dir, name + ext);
      if (free(file)) console.log(`in use, moved aside: ${file}`);
    }
  }
}
