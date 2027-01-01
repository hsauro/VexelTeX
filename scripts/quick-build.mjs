// A build for trying a change: minutes faster than a release, because it skips
// the heavy optimization (`[profile.quick]` in src-tauri/Cargo.toml) and the installer.
//
//   npm run build:quick             build, then put the exe where the release one is
//   npm run build:quick -- --place  only put the last one there (after closing VexelTeX)
//
// It builds beside the release (src-tauri/target/quick), so VexelTeX may stay open
// meanwhile; only the last step needs it closed. Releases are built with `tauri build`.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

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
  if (!existsSync(made)) {
    console.error("There is no quick build yet. Run: npm run build:quick");
    process.exit(1);
  }
  mkdirSync(join(target, "release"), { recursive: true });
  try {
    // Windows refuses this while the program runs.
    copyFileSync(made, place);
  } catch (e) {
    if (e.code !== "EBUSY" && e.code !== "EPERM" && e.code !== "EACCES") throw e;
    console.error(`\nVexelTeX is open, so ${place} is still the old one.\nClose it, then run: npm run build:quick -- --place`);
    process.exit(2);
  }
  // The engine and the helper for AI assistants stand beside it; the release build may not have run here.
  for (const name of ["tectonic", "vexeltex-mcp"]) {
    const file = process.platform === "win32" ? `${name}.exe` : name;
    const [from, to] = [join(target, "quick", file), join(target, "release", file)];
    if (!existsSync(to) && existsSync(from)) copyFileSync(from, to);
  }
  console.log(`Ready: ${place}`);
}

if (!process.argv.includes("--place")) build();
put();
