// A build for trying a change: minutes faster than a release, because it skips
// the heavy optimization (`[profile.quick]` in src-tauri/Cargo.toml) and the installer.
//
//   npm run build:quick   build, then put the exe where the release one is
//
// VexelTeX may stay open: it runs on, and the next start is the new one (see
// in-use.mjs). Releases are built with `tauri build`.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { replaceProgram } from "./in-use.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = join(root, "src-tauri", "target");
const exe = process.platform === "win32" ? "vexeltex.exe" : "vexeltex";
const made = join(target, "quick", exe);
const place = join(target, "release", exe);

function build() {
  const start = Date.now();
  const tauri = join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");
  const args = [tauri, "build", "--no-bundle", "--config", "src-tauri/tauri.tectonic.conf.json", "--", "--profile", "quick"];
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  // Success is a new file, not only an exit code.
  if (r.status !== 0 || !existsSync(made) || statSync(made).mtimeMs < start) {
    console.error(`\nBUILD FAILED (exit ${r.status}). ${place} is unchanged.`);
    process.exit(1);
  }
  console.log(`\nBuilt in ${Math.round((Date.now() - start) / 1000)} s.`);
}

function put() {
  mkdirSync(join(target, "release"), { recursive: true });
  const running = replaceProgram(made, place);
  // The engine and the helper for AI assistants stand beside it; the release build may not have run here.
  for (const name of ["tectonic", "vexeltex-mcp"]) {
    const file = process.platform === "win32" ? `${name}.exe` : name;
    const [from, to] = [join(target, "quick", file), join(target, "release", file)];
    if (!existsSync(to) && existsSync(from)) copyFileSync(from, to);
  }
  console.log(`Ready: ${place}${running ? "\nVexelTeX is open: the next start is the new one." : ""}`);
}

build();
put();
