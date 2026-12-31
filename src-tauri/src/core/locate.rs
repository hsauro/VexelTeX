//! Which project a single source file belongs to, for a file dropped on the
//! window: VexelTeX works in folders, but people have files.

use super::error::{AppError, ErrorSource, Result};
use super::project::{has_command, to_rel};
use super::settings;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Located {
    pub root: String,
    /// The file, relative to `root`.
    pub file: String,
    /// The document to compile for it: the file itself, or the one that includes
    /// it. `None`: the file doesn't say (the project's own choice stays).
    pub main: Option<String>,
}

/// How many folders up a project or a main file is looked for.
const LEVELS: usize = 3;

pub fn locate(file: &Path) -> Result<Located> {
    let Some(dir) = file.parent().filter(|_| file.is_file()) else {
        return Err(AppError::new(ErrorSource::FileSystem, "The file wasn't found").detail(file.display().to_string()));
    };
    // Lossy: an old file in another encoding still has its \documentclass.
    let text = std::fs::read(file).map(|b| String::from_utf8_lossy(&b).into_owned()).map_err(|e| AppError::io("open", file, e))?;
    let is = |exts: &[&str]| file.extension().is_some_and(|e| exts.iter().any(|x| e.eq_ignore_ascii_case(x)));
    let latex = is(&["tex", "ltx"]);
    let complete = is(&["typ"]) || (latex && has_command(&text, "\\documentclass"));
    let found = |root: &Path, main: Option<PathBuf>| -> Option<Located> {
        Some(Located {
            root: root.display().to_string(),
            file: to_rel(root, file)?,
            main: match main {
                Some(m) => Some(to_rel(root, &m)?),
                None => complete.then(|| to_rel(root, file)).flatten(),
            },
        })
    };

    // A project the user has set up: its main file or build command is known.
    for root in dir.ancestors().take(LEVELS + 1) {
        let s = settings::load(root);
        if s.main_file.is_some() || s.build.is_some() {
            if let Some(l) = found(root, None) {
                return Ok(l);
            }
        }
    }
    if latex && !complete {
        // `% !TEX root = ../main.tex`, else a document above that includes this file.
        let named = settings::magic_comment(&text, "root").and_then(|r| dir.join(r.replace('\\', "/")).canonicalize().ok());
        for root in dir.ancestors().take(LEVELS + 1) {
            let main = match &named {
                Some(m) => {
                    root.canonicalize().ok().filter(|r| m.parent() == Some(r.as_path())).and_then(|_| Some(root.join(m.file_name()?)))
                }
                None => to_rel(root, file).and_then(|rel| document_including(root, &rel)),
            };
            if let Some(l) = main.and_then(|m| found(root, Some(m))) {
                return Ok(l);
            }
        }
    }
    found(dir, None).ok_or_else(|| AppError::new(ErrorSource::App, "The file's folder can't be opened").detail(file.display().to_string()))
}

/// A complete document directly in `dir` that `\input`s or `\include`s `rel`.
fn document_including(dir: &Path, rel: &str) -> Option<PathBuf> {
    let bare = rel.strip_suffix(".tex").unwrap_or(rel);
    let names = [format!("{{{bare}}}"), format!("{{{rel}}}"), format!("{{./{bare}}}"), format!("{{./{rel}}}")];
    let mut documents: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("tex")))
        .filter(|p| p.metadata().is_ok_and(|m| m.is_file() && m.len() < 4 * 1024 * 1024))
        .filter(|p| {
            let text = std::fs::read(p).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
            has_command(&text, "\\documentclass") && names.iter().any(|n| has_command(&text, n))
        })
        .collect();
    documents.sort();
    documents.into_iter().next()
}

#[cfg(test)]
mod tests {
    use super::super::project::write_text;
    use super::super::settings::{save, ProjectSettings};
    use super::*;

    #[test]
    fn a_dropped_file_finds_its_project() {
        let base = std::env::temp_dir().join(format!("vexeltex-locate-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let doc = "\\documentclass{article}\n\\begin{document}x\\end{document}\n";
        let at = |file: &str| {
            let l = locate(&base.join(file)).unwrap();
            let root = to_rel(&base, Path::new(&l.root)).unwrap();
            (root, l.file, l.main)
        };
        let is = |root: &str, file: &str, main: Option<&str>| (root.to_string(), file.to_string(), main.map(String::from));

        // On its own: its folder, and it is what gets compiled.
        write_text(&base, "loose/letter.tex", doc).unwrap();
        write_text(&base, "loose/other.tex", doc).unwrap();
        write_text(&base, "loose/notes.md", "# Notes\n").unwrap();
        write_text(&base, "loose/slides.typ", "= Slides\n").unwrap();
        assert_eq!(at("loose/letter.tex"), is("loose", "letter.tex", Some("letter.tex")));
        assert_eq!(at("loose/notes.md"), is("loose", "notes.md", None));
        assert_eq!(at("loose/slides.typ"), is("loose", "slides.typ", Some("slides.typ")));

        // A chapter: the document that includes it, or that it names.
        write_text(&base, "thesis/main.tex", "\\documentclass{book}\n\\include{chapters/one}\n% \\include{chapters/old}\n").unwrap();
        write_text(&base, "thesis/chapters/one.tex", "\\chapter{One}\n").unwrap();
        write_text(&base, "thesis/chapters/old.tex", "\\chapter{Old}\n").unwrap();
        write_text(&base, "thesis/chapters/two.tex", "% !TEX root = ../main.tex\n\\chapter{Two}\n").unwrap();
        assert_eq!(at("thesis/chapters/one.tex"), is("thesis", "chapters/one.tex", Some("main.tex")));
        assert_eq!(at("thesis/chapters/two.tex"), is("thesis", "chapters/two.tex", Some("main.tex")));
        assert_eq!(at("thesis/chapters/old.tex"), is("thesis/chapters", "old.tex", None), "commented out");

        // A project that is set up already, from a folder inside it; opening `src` once doesn't make that one.
        write_text(&base, "book/src/ch01.md", "@frame a\n").unwrap();
        let book = base.join("book");
        save(&book, &ProjectSettings { main_file: Some("src/ch01.md".into()), ..Default::default() }).unwrap();
        save(&book.join("src"), &ProjectSettings::default()).unwrap();
        assert_eq!(at("book/src/ch01.md"), is("book", "src/ch01.md", None));

        assert!(locate(&base.join("gone.tex")).is_err());
        assert!(locate(&base).is_err(), "a folder");
        std::fs::remove_dir_all(base).ok();
    }
}
