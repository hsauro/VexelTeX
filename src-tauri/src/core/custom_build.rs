//! Projects with a build command of their own (`python tools/build.py --pdf`):
//! books written in Markdown, generated LaTeX, make files.
//!
//! The command comes with the request, never from the project's files alone:
//! the UI asks before it runs a command it hasn't been allowed to run. It is
//! started directly, without a shell, in the project folder. The PDF it makes
//! is shown and exported from where the command puts it, never from a copy: a
//! copy goes out of date when the command is run outside VexelTeX.

use super::buildinfo::BuildDetails;
use super::compile::{find_in_path, hide_window, read_lines, CancelHandle, CompileRequest, CompileResult, EngineChild, Progress};
use super::diagnostics::{self, Diagnostic, Severity};
use super::error::{AppError, ErrorSource, Result};
use super::output_pdf;
use super::project::{self, FileNode};
use super::settings;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant, SystemTime};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BuildCommand {
    /// Program and arguments, e.g. `python tools/build.py --pdf`.
    pub command: String,
    /// The PDF it makes, relative to the project folder.
    pub pdf: String,
}

/// The one PDF of `main_file` that is shown, searched and exported: the file the
/// project's own command makes, else the one beside the main file.
pub fn shown_pdf(root: &Path, main_file: &str) -> Result<PathBuf> {
    project::resolve(root, main_file)?;
    // On phones the command can't run: the UI compiles the main file there.
    let own = if cfg!(any(target_os = "android", target_os = "ios")) { None } else { settings::load(root).build };
    if let Some(build) = own.filter(|b| !b.command.trim().is_empty()) {
        return made_pdf(root, &build);
    }
    output_pdf::beside(root, main_file)
}

/// The PDF `build` makes; refused outside the project or when it isn't a PDF.
fn made_pdf(root: &Path, build: &BuildCommand) -> Result<PathBuf> {
    let made = project::resolve(root, build.pdf.trim())?;
    if !made.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) {
        return Err(AppError::new(ErrorSource::FileSystem, "The build command's PDF isn't set")
            .hint("Enter the PDF it makes in Settings → This project, e.g. build/latex/book.pdf."));
    }
    Ok(made)
}

/// Splits a command line at spaces; quotes (`"` or `'`) keep words together.
/// Backslashes are ordinary characters: Windows paths are full of them.
pub fn split_command(command: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word: Option<String> = None;
    let mut quote: Option<char> = None;
    for c in command.chars() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => word.get_or_insert_default().push(c),
            None if c == '"' || c == '\'' => {
                quote = Some(c);
                word.get_or_insert_default();
            }
            None if c.is_whitespace() => words.extend(word.take()),
            None => word.get_or_insert_default().push(c),
        }
    }
    words.extend(word);
    words
}

/// `python` from the PATH; `tools/make-book.bat` from the project.
fn find_program(root: &Path, name: &str) -> Option<PathBuf> {
    if name.contains(['/', '\\']) {
        let p = Path::new(name);
        let p = if p.is_absolute() { p.to_path_buf() } else { project::resolve(root, name).ok()? };
        return p.is_file().then_some(p);
    }
    find_in_path(name)
}

pub fn run(
    req: &CompileRequest,
    build: &BuildCommand,
    cancel: &CancelHandle,
    on_progress: &mut (impl FnMut(Progress) + Send),
) -> Result<CompileResult> {
    let root = PathBuf::from(&req.root);
    let words = split_command(&build.command);
    let Some((program, args)) = words.split_first() else {
        return Err(
            AppError::new(ErrorSource::App, "The build command is empty").hint("Enter it in Settings → This project → Build command.")
        );
    };
    let made = made_pdf(&root, build)?;
    let exe = find_program(&root, program).ok_or_else(|| {
        AppError::new(ErrorSource::Engine, format!("“{program}” wasn't found"))
            .hint("The build command starts with a program: check its name in Settings → This project, and that it is installed and on your PATH (restart VexelTeX after installing it).")
    })?;
    let label = words.iter().take(2).cloned().collect::<Vec<_>>().join(" ");
    let start = Instant::now();
    let started_at = SystemTime::now();
    let progress = |stage: &str, detail: Option<String>| Progress {
        stage: stage.into(),
        detail,
        elapsed_ms: start.elapsed().as_millis() as u64,
        downloads: None,
    };
    on_progress(progress("Building", Some(label.clone())));

    let mut cmd = Command::new(&exe);
    cmd.args(args)
        .current_dir(&root)
        // Python holds its output back and writes the system's code page when it isn't in a console.
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut cmd);
    let child = cmd.spawn().map_err(|e| AppError::new(ErrorSource::Engine, format!("Couldn't start {label}")).detail(e.to_string()))?;

    let (stdout, stderr) = cancel.set_child(EngineChild::Plain(child));
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    let tx2 = tx.clone();
    let threads = [std::thread::spawn(move || read_lines(stdout, tx)), std::thread::spawn(move || read_lines(stderr, tx2))];
    let mut log = String::new();
    let mut take = |line: String, log: &mut String| {
        if !line.trim().is_empty() {
            on_progress(progress("Building", Some(line.trim().chars().take(120).collect())));
        }
        if log.len() < 4_000_000 {
            log.push_str(&line);
            log.push('\n');
        }
    };
    let status = loop {
        while let Ok(line) = rx.try_recv() {
            take(line, &mut log);
        }
        if let Some(status) = cancel.poll_child() {
            break status;
        }
        std::thread::sleep(Duration::from_millis(30));
    };
    for t in threads {
        let _ = t.join();
    }
    while let Ok(line) = rx.try_recv() {
        take(line, &mut log);
    }

    let duration_ms = start.elapsed().as_millis() as u64;
    let result = |ok, canceled, diagnostics, log| CompileResult {
        ok,
        canceled,
        pdf_path: made.is_file().then(|| made.display().to_string()),
        diagnostics,
        duration_ms,
        log,
        engine_label: label.clone(),
        details: BuildDetails {
            program: Some(build.command.clone()),
            engine_path: Some(exe.display().to_string()),
            out_dir: made.parent().map(|d| d.display().to_string()),
            ..Default::default()
        },
    };
    let killed = cancel.canceled.swap(false, Ordering::SeqCst);
    let status = match status {
        Ok(s) if !killed => s,
        _ => return Ok(result(false, true, vec![], log)),
    };

    let mut diags = parse_output(&log, &project::read_tree(&root).unwrap_or_default());
    if !status.success() {
        diags.extend(latex_errors(&root, &made, started_at));
    }
    let failed = diags.iter().any(|d| d.severity == Severity::Error);
    if !status.success() && !failed {
        let last = log.lines().rev().map(str::trim).find(|l| !l.is_empty()).unwrap_or("no message");
        diags.insert(0, note(Severity::Error, format!("The build command failed: {last}"), Some("Its full output is in the raw log.")));
    }
    if status.success() && !made.is_file() {
        diags.insert(
            0,
            note(
                Severity::Error,
                format!("The build command ran, but didn't make {}", build.pdf),
                Some("Check the PDF's path in Settings → This project, and that the command makes a PDF (some need an option such as --pdf)."),
            ),
        );
    }
    let ok = status.success() && made.is_file();
    Ok(result(ok, false, diags, log))
}

fn note(severity: Severity, message: String, hint: Option<&str>) -> Diagnostic {
    Diagnostic {
        severity,
        source: "Build command".into(),
        file: None,
        line: None,
        column: None,
        end_line: None,
        end_column: None,
        message,
        hint: hint.map(Into::into),
        fixes: vec![],
    }
}

/// `error: ch02.md:14: …`, `warning: …` and `chapter.md:14: …` in the output of
/// a build script. A bare file name is looked up in the project.
fn parse_output(log: &str, tree: &[FileNode]) -> Vec<Diagnostic> {
    let mut files = Vec::new();
    collect_files(tree, &mut files);
    let mut out: Vec<Diagnostic> = Vec::new();
    for line in log.lines().map(str::trim) {
        let lower = line.to_lowercase();
        let (severity, rest) = if lower.starts_with("error:") {
            (Some(Severity::Error), line[6..].trim())
        } else if lower.starts_with("warning:") {
            (Some(Severity::Warning), line[8..].trim())
        } else {
            (None, line)
        };
        let place = file_and_line(rest, &files);
        let (severity, message) = match (severity, &place) {
            (Some(s), Some((_, _, message))) => (s, message.clone()),
            (Some(s), None) if !rest.is_empty() => (s, rest.to_string()),
            // No word for how bad it is, but a place in the project.
            (None, Some((_, _, message))) => (Severity::Error, message.clone()),
            _ => continue,
        };
        let mut d = note(severity, message, None);
        if let Some((file, line, _)) = place {
            d.file = Some(file);
            d.line = Some(line);
        }
        if !out.iter().any(|o| o.message == d.message && o.file == d.file && o.line == d.line) {
            out.push(d);
        }
    }
    out
}

fn collect_files(nodes: &[FileNode], out: &mut Vec<String>) {
    for n in nodes {
        if n.is_dir {
            collect_files(&n.children, out);
        } else {
            out.push(n.path.clone());
        }
    }
}

/// `path:12: message` when `path` is a file of the project (the whole path, or
/// the end of exactly one).
fn file_and_line(text: &str, files: &[String]) -> Option<(String, u32, String)> {
    let mut from = 0;
    while let Some(i) = text[from..].find(':').map(|i| i + from) {
        from = i + 1;
        let digits = text[from..].bytes().take_while(u8::is_ascii_digit).count();
        if digits == 0 {
            continue;
        }
        let after = &text[from + digits..];
        let Some(message) = after.strip_prefix(':') else { continue };
        let line = text[from..from + digits].parse().ok()?;
        let name = text[..i].trim().replace('\\', "/");
        let tail = format!("/{name}");
        let mut hits = files.iter().filter(|f| **f == name || f.ends_with(&tail));
        let file = files.iter().find(|f| **f == name).or_else(|| hits.next().filter(|_| hits.next().is_none()))?;
        return Some((file.clone(), line, message.trim().to_string()));
    }
    None
}

/// LaTeX errors from the log beside the PDF, if this build wrote it.
fn latex_errors(root: &Path, made: &Path, since: SystemTime) -> Vec<Diagnostic> {
    let log = made.with_extension("log");
    // Some file systems keep times to two seconds only.
    let fresh = std::fs::metadata(&log).and_then(|m| m.modified()).is_ok_and(|t| t + Duration::from_secs(2) >= since);
    let (true, Ok(bytes), Some(dir)) = (fresh, std::fs::read(&log), made.parent()) else { return vec![] };
    let mut diags = diagnostics::parse_tex_log_in(&diagnostics::decode_tex_log(&bytes), Some(dir));
    diags.retain(|d| d.severity == Severity::Error);
    for d in &mut diags {
        // The log names files relative to the folder LaTeX ran in.
        if let Some(f) = d.file.take() {
            let abs = if Path::new(&f).is_absolute() { PathBuf::from(&f) } else { dir.join(f.trim_start_matches("./")) };
            d.file = abs.is_file().then(|| project::to_rel(root, &abs)).flatten();
            if d.file.is_none() {
                d.line = None;
            }
        }
    }
    diags
}

#[cfg(test)]
mod tests {
    use super::super::compile::{compile, Engine, TexFlavor};
    use super::*;

    #[test]
    fn commands_are_split_without_a_shell() {
        assert_eq!(split_command("python tools/build.py --pdf"), ["python", "tools/build.py", "--pdf"]);
        assert_eq!(split_command(r#""C:\Program Files\x\make.exe"  'a b' "" c"#), [r"C:\Program Files\x\make.exe", "a b", "", "c"]);
        assert_eq!(split_command("make && del *"), ["make", "&&", "del", "*"]);
        assert!(split_command("  ").is_empty());
    }

    #[test]
    fn output_names_files_of_the_project() {
        let file = |path: &str| path.to_string();
        let files = [file("src/ch02-feedback.md"), file("src/a/x.md"), file("src/b/x.md")];
        assert_eq!(
            file_and_line("ch02-feedback.md:14: frame 'a' links to unknown frame 'b'", &files),
            Some(("src/ch02-feedback.md".into(), 14, "frame 'a' links to unknown frame 'b'".into()))
        );
        assert_eq!(file_and_line(r"src\a\x.md:3: y", &files), Some(("src/a/x.md".into(), 3, "y".into())));
        assert_eq!(file_and_line("x.md:3: which one?", &files), None);
        assert_eq!(file_and_line("Time 12:30:45: started", &files), None);

        let d = parse_output("18 chapters, 0 error(s)\nwarning: something odd\nerror: pandoc not found on PATH\nwrote x.html\n", &[]);
        assert_eq!(d.len(), 2, "{d:?}");
        assert_eq!((d[0].severity, d[0].message.as_str()), (Severity::Warning, "something odd"));
        assert_eq!((d[1].severity, d[1].message.as_str()), (Severity::Error, "pandoc not found on PATH"));
    }

    /// A project whose build script is a batch file or shell script with `lines`.
    fn script_project(name: &str, windows: &str, unix: &str) -> (PathBuf, CompileRequest) {
        let root = std::env::temp_dir().join(format!("vexeltex-build-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        project::write_text(&root, "src/ch01.md", "Hello\n").unwrap();
        let command = if cfg!(windows) {
            project::write_text(&root, "tools/build.bat", &format!("@echo off\r\n{windows}\r\n")).unwrap();
            "tools/build.bat --pdf"
        } else {
            project::write_text(&root, "tools/build.sh", &format!("{unix}\n")).unwrap();
            "sh tools/build.sh --pdf"
        };
        let req = CompileRequest {
            root: root.display().to_string(),
            main_file: "src/ch01.md".into(),
            engine: Engine::Tectonic,
            flavor: TexFlavor::Pdflatex,
            shell_escape: false,
            build: Some(BuildCommand { command: command.into(), pdf: "build/book.pdf".into() }),
        };
        (root, req)
    }

    #[test]
    fn a_build_command_makes_the_pdf_that_is_shown() {
        let (root, req) = script_project(
            "ok",
            "mkdir build\r\necho made with %1> build\\book.pdf\r\necho warning: ch01.md:1: short",
            "mkdir build\necho made with $1 > build/book.pdf\necho 'warning: ch01.md:1: short'",
        );
        let mut stages = vec![];
        let res = compile(&req, &CancelHandle::default(), |p| stages.push(p.detail)).unwrap();
        assert!(res.ok && !res.canceled, "{:?}\n{}", res.diagnostics, res.log);
        let shown = || shown_pdf(&root, &req.main_file).unwrap();
        assert_eq!(shown(), root.join("src/ch01.pdf"), "no command set: beside the main file");
        settings::save(&root, &settings::ProjectSettings { build: req.build.clone(), ..Default::default() }).unwrap();
        // The command's own file, not a copy: a build outside VexelTeX is what is shown next.
        assert_eq!(shown(), root.join("build/book.pdf"));
        assert_eq!(res.pdf_path, Some(shown().display().to_string()));
        assert!(std::fs::read_to_string(shown()).unwrap().contains("made with --pdf"));
        assert!(!root.join("src/ch01.pdf").exists() && !root.join(project::BUILD_DIR).join("out").exists(), "no second copy");
        assert_eq!((res.diagnostics[0].file.as_deref(), res.diagnostics[0].line), (Some("src/ch01.md"), Some(1)));
        std::fs::remove_dir_all(root).ok();
    }

    #[test]
    fn a_failing_build_command_says_why() {
        let (root, mut req) =
            script_project("fail", "echo error: ch01.md:1: no such frame\r\nexit /b 1", "echo 'error: ch01.md:1: no such frame'\nexit 1");
        let res = compile(&req, &CancelHandle::default(), |_| {}).unwrap();
        assert!(!res.ok);
        assert_eq!(res.diagnostics.len(), 1, "{:?}", res.diagnostics);
        assert_eq!((res.diagnostics[0].message.as_str(), res.diagnostics[0].line), ("no such frame", Some(1)));
        // An unknown program, and a PDF outside the project.
        req.build = Some(BuildCommand { command: "no-such-program-here x".into(), pdf: "build/book.pdf".into() });
        assert!(compile(&req, &CancelHandle::default(), |_| {}).unwrap_err().title.contains("no-such-program-here"));
        req.build = Some(BuildCommand { command: "python x.py".into(), pdf: "../book.pdf".into() });
        assert!(compile(&req, &CancelHandle::default(), |_| {}).is_err());
        std::fs::remove_dir_all(root).ok();
    }

    #[test]
    fn a_build_command_that_makes_no_pdf_is_an_error() {
        let (root, req) = script_project("nopdf", "echo done", "echo done");
        let res = compile(&req, &CancelHandle::default(), |_| {}).unwrap();
        assert!(!res.ok);
        assert!(res.diagnostics[0].message.contains("didn't make build/book.pdf"), "{:?}", res.diagnostics);
        std::fs::remove_dir_all(root).ok();
    }

    #[test]
    fn a_build_command_can_be_stopped() {
        let (root, req) = script_project("stop", "ping -n 30 127.0.0.1 > nul", "sleep 30");
        let cancel = CancelHandle::default();
        let stop = cancel.clone();
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(700));
            stop.cancel()
        });
        let start = Instant::now();
        let res = compile(&req, &cancel, |_| {}).unwrap();
        assert!(t.join().unwrap() && res.canceled);
        assert!(start.elapsed() < Duration::from_secs(15), "{:?}", start.elapsed());
        std::fs::remove_dir_all(root).ok();
    }
}
