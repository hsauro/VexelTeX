//! `vexeltex-mcp`: the command AI agents start to talk to VexelTeX.
//!
//! It speaks MCP over stdio and forwards messages to the running VexelTeX app
//! (see `lib.rs` for where the app listens). All MCP logic lives in the app.
//! Until the agent first calls a tool, this program answers the requests about
//! the server itself (see `offline.rs`), so starting the agent doesn't open
//! VexelTeX; the first tool call starts it if it isn't running (`proxy.rs`).
//! Log messages go to stderr, as MCP requires.

mod offline;
mod proxy;

use interprocess::local_socket::tokio::{prelude::*, Stream};
use std::io;
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::{Duration, Instant};
use vexeltex_mcp::{Endpoint, APP_PATH_FILE};

const HELP: &str = "vexeltex-mcp — connects AI assistants (MCP clients) to the VexelTeX app

Usage: vexeltex-mcp [--no-launch]

Add this command as a local (stdio) MCP server in your AI assistant, e.g.
  claude mcp add --scope user vexeltex -- vexeltex-mcp
VexelTeX → Command palette → “AI assistants” shows the exact setup for your system.

VexelTeX is started when the assistant first uses one of its tools, not when
the assistant starts.

Options:
  --no-launch   Don't start VexelTeX if it isn't running
  --version     Print the version
  --help        Print this help";

/// How long to wait for a freshly started VexelTeX to accept connections.
const LAUNCH_WAIT: Duration = Duration::from_secs(30);

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--help" || a == "-h") {
        println!("{HELP}");
        return ExitCode::SUCCESS;
    }
    if args.iter().any(|a| a == "--version" || a == "-V") {
        println!("vexeltex-mcp {}", env!("CARGO_PKG_VERSION"));
        return ExitCode::SUCCESS;
    }
    let launch = !args.iter().any(|a| a == "--no-launch");

    let endpoint = match Endpoint::for_current_user() {
        Ok(e) => e,
        Err(e) => return fail(&format!("Couldn't determine where VexelTeX listens: {e}")),
    };
    let runtime = match tokio::runtime::Builder::new_current_thread().enable_all().build() {
        Ok(r) => r,
        Err(e) => return fail(&format!("Couldn't start: {e}")),
    };
    let result = runtime.block_on(async {
        let (stdin, stdout) = (tokio::io::stdin(), tokio::io::stdout());
        match try_connect(&endpoint).await {
            Ok(app) => proxy::forward(stdin, stdout, app).await,
            Err(_) => proxy::run(stdin, stdout, async || connect(&endpoint, launch).await).await,
        }
    });
    if let Err(e) = result {
        eprintln!("vexeltex-mcp: {e}");
    }
    // Reading stdin blocks a thread that would keep the runtime from shutting down.
    std::process::exit(0)
}

fn fail(msg: &str) -> ExitCode {
    eprintln!("vexeltex-mcp: {msg}");
    ExitCode::FAILURE
}

async fn try_connect(endpoint: &Endpoint) -> io::Result<Stream> {
    Stream::connect(endpoint.name()?).await
}

/// Connects to VexelTeX, starting it first if it isn't running and `launch` is set.
async fn connect(endpoint: &Endpoint, launch: bool) -> Result<Stream, String> {
    if let Ok(s) = try_connect(endpoint).await {
        return Ok(s);
    }
    let not_running = "VexelTeX isn't running. Open VexelTeX, then try again.";
    if !launch {
        return Err(not_running.into());
    }
    let Some(app) = find_app() else {
        return Err(format!("{not_running} (The VexelTeX app wasn't found next to vexeltex-mcp, so it can't be started automatically.)"));
    };
    eprintln!("vexeltex-mcp: starting VexelTeX ({})…", app.display());
    if let Err(e) = start_detached(&app) {
        return Err(format!("{not_running} (Starting {} failed: {e})", app.display()));
    }
    let deadline = Instant::now() + LAUNCH_WAIT;
    while Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(300)).await;
        if let Ok(s) = try_connect(endpoint).await {
            return Ok(s);
        }
    }
    Err(format!(
        "VexelTeX was started but didn't answer within {} s (listening at {}). Check that it opened, then try again.",
        LAUNCH_WAIT.as_secs(),
        endpoint.display()
    ))
}

/// The VexelTeX app: next to this program, or named in `vexeltex-app-path`.
fn find_app() -> Option<PathBuf> {
    let me = std::env::current_exe().ok()?;
    let dir = me.parent()?;
    let sibling = dir.join(format!("vexeltex{}", std::env::consts::EXE_SUFFIX));
    if sibling.is_file() {
        return Some(sibling);
    }
    let named = std::fs::read_to_string(dir.join(APP_PATH_FILE)).ok()?;
    let p = PathBuf::from(named.trim());
    p.is_file().then_some(p)
}

/// Starts the app so it keeps running after the agent ends this process.
fn start_detached(app: &PathBuf) -> io::Result<()> {
    let mut cmd = std::process::Command::new(app);
    cmd.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        cmd.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
    cmd.spawn().map(|_| ())
}
