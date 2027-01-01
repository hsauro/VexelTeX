//! Where a document's PDF is: beside its main file, as in other editors
//! (`thesis/main.tex` makes `thesis/main.pdf`). There is only this one. The engine
//! works in the output folder (`.vexeltex/out`, with its .aux and .log files) and the
//! PDF it finishes is moved from there, never copied: a copy goes out of date.
//!
//! One that is there already is replaced, as in other editors. The PDFs VexelTeX
//! made are listed in the output folder (for .gitignore).

use super::error::{AppError, Result};
use super::project::{self, BUILD_DIR};
use std::path::{Path, PathBuf};

const MADE: &str = "made-pdfs.txt";

/// `main_file` with the ending .pdf, relative to the project.
fn name(main_file: &str) -> String {
    Path::new(main_file).with_extension("pdf").to_string_lossy().replace('\\', "/")
}

/// The PDF of `main_file`.
pub fn beside(root: &Path, main_file: &str) -> Result<PathBuf> {
    project::resolve(root, &name(main_file))
}

fn list(root: &Path) -> PathBuf {
    root.join(BUILD_DIR).join("out").join(MADE)
}

/// The PDFs VexelTeX made in this project, relative to it.
pub fn made(root: &Path) -> Vec<String> {
    std::fs::read_to_string(list(root)).unwrap_or_default().lines().map(str::to_string).collect()
}

/// Renames; to another drive (a linked output folder) it copies, as a rename can't cross it.
fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::rename(from, to).or_else(|e| {
        if e.kind() != std::io::ErrorKind::CrossesDevices {
            return Err(e);
        }
        std::fs::copy(from, to).and_then(|_| std::fs::remove_file(from))
    })
}

/// Moves the finished PDF `from` beside the main file.
pub fn place(root: &Path, main_file: &str, from: &Path) -> Result<()> {
    let to = beside(root, main_file)?;
    move_file(from, &to).map_err(|e| {
        AppError::io("save the PDF as", &to, e)
            .hint("Another program may have it open (Acrobat locks the PDFs it shows). Close it there, then compile again.")
    })?;
    let mut all = made(root);
    if !all.contains(&name(main_file)) {
        all.push(name(main_file));
        // Not fatal: the entry only keeps the PDF out of Git.
        let _ = std::fs::write(list(root), all.join("\n") + "\n");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pdf_is_moved_beside_its_source_and_replaces_an_earlier_one() {
        let root = std::env::temp_dir().join(format!("vexeltex-beside-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let out = root.join(BUILD_DIR).join("out");
        std::fs::create_dir_all(&out).unwrap();
        std::fs::create_dir_all(root.join("thesis")).unwrap();
        let made_by_engine = out.join("main.v2.pdf");
        let main = "thesis/main.v2.tex";
        let pdf = root.join("thesis/main.v2.pdf");
        assert_eq!(beside(&root, main).unwrap(), pdf);

        std::fs::write(&pdf, "from another program").unwrap();
        for text in ["first", "second"] {
            std::fs::write(&made_by_engine, text).unwrap();
            place(&root, main, &made_by_engine).unwrap();
            assert_eq!(std::fs::read_to_string(&pdf).unwrap(), text);
            assert!(!made_by_engine.exists(), "one PDF, not two");
        }
        assert_eq!(made(&root), ["thesis/main.v2.pdf"]);
        assert!(beside(&root, "../x.tex").is_err());
        std::fs::remove_dir_all(root).ok();
    }
}
