# VexelTeX Privacy Policy

*Last updated: 14 December 2026 (German summary brought in line with the English text)*

VexelTeX is a LaTeX and Typst editor that runs entirely on your computer. It has no user accounts, no analytics, no telemetry, no ads and no tracking.

## What VexelTeX stores

- **Your documents** stay in the folders you open or create. VexelTeX reads and writes only there; build output goes to a `.vexeltex` folder inside your project.
- **Settings, the list of recent projects and the window's size and position** are stored locally on your computer.
- **Git sign-ins.** If Git needs a username and password or token that no credential helper has, VexelTeX asks you and hands the answer to Git, which sends it only to the Git server you push to or pull from. VexelTeX doesn't store it. If you tick *Remember*, Git saves it in your system's credential store (for example Git Credential Manager, the macOS Keychain or libsecret) — never in a VexelTeX file. The Android app has no system credential store for Git: there, sign-ins you add (a token you type in, or the one from *Sign in with GitHub*) are kept in the app's private storage on the device until you remove them.
- **Crash reports.** If VexelTeX crashes, it writes a short text report (version, operating system, error message and code location — no document contents) into a `crashes` folder in its local data folder; at most the last 10 are kept. On the next start VexelTeX offers to copy it to the clipboard. It is never sent anywhere.
- Nothing of this is sent anywhere by VexelTeX.

## Network connections

VexelTeX itself does not contact any server on its own. Four things can use the internet:

1. **The built-in TeX engine (Tectonic)** downloads the LaTeX packages a document needs from the Tectonic project's package server — always on the first compile, later only for packages it hasn't downloaded yet. Like any web server, that server receives your IP address and the names of the requested package files. It does **not** receive your documents. The downloaded packages are cached on your computer. This is operated by the open-source Tectonic project ([tectonic-typesetting.github.io](https://tectonic-typesetting.github.io)), not by VexelTeX.
2. **Typst packages.** If a Typst document imports a package (`#import "@preview/…"`), the built-in Typst compiler downloads it once from Typst Universe (packages.typst.org) and caches it on your computer. That server receives your IP address and the package name, not your documents. Documents without such imports never go online.
3. **Sign in with GitHub** (Android, only when you tap it). VexelTeX asks github.com for a one-time code, you confirm it in your browser, and VexelTeX fetches the access token and your GitHub user name from GitHub. GitHub receives your IP address; nothing about your documents is sent. You can withdraw the access at any time under GitHub → Settings → Applications.
4. **Links you click** (for example "Look up on CTAN" or "VexelTeX on GitHub") open in your web browser; the browser's and the website's privacy policies apply.

**Zotero** (when Zotero with Better BibTeX is running): VexelTeX asks the Zotero program on your own computer (`127.0.0.1`) for references matching what you type after `\cite{`, opens its citation picker when you ask for it, and has it write the entries you cite into your project's `.bib` file. This connection never leaves your computer. It can be turned off in Settings → Zotero.

**Zotero online library** (optional, off until you connect it in Settings → Zotero): when Zotero isn't running on the device, VexelTeX searches your library on zotero.org and downloads the entries you cite. zotero.org then receives your IP address, your search terms and the API key you entered — not your documents. The key is stored only on your device (in VexelTeX's data folder, readable only by your user account) and is deleted when you disconnect; you can also revoke it at any time on zotero.org → Settings → Security. zotero.org's privacy policy applies to that service.

If you use your own TeX distribution (latexmk with TeX Live or MiKTeX), its own package manager decides when to go online.

## AI assistants (optional, off by default)

If you turn on *AI assistants* and connect one (for example Claude Code, Claude Desktop, Cursor or VS Code), that assistant can read and change files of the project open in VexelTeX. VexelTeX hands the data to the assistant on your computer only (through a local pipe, not the network). **The assistant itself may send what it reads to its AI service** — its provider's privacy policy applies to that. You can make assistants read-only, see everything they did in VexelTeX, and disconnect them with one click.

## Children

VexelTeX doesn't collect personal data from anyone, including children.

## Changes

Changes to this policy are published in this file in the VexelTeX repository, with a new date above.

## Contact

Questions: ask whoever gave you this copy of VexelTeX.

---

# Datenschutzerklärung (Deutsch)

VexelTeX ist ein LaTeX- und Typst-Editor, der vollständig auf deinem Computer läuft. Es gibt keine Benutzerkonten, keine Analyse, keine Telemetrie, keine Werbung und kein Tracking.

- **Deine Dokumente** bleiben in den Ordnern, die du öffnest oder anlegst. Einstellungen und die Liste zuletzt geöffneter Projekte werden nur lokal gespeichert. VexelTeX überträgt davon nichts.
- **Die eingebaute TeX-Engine (Tectonic)** lädt die LaTeX-Pakete, die ein Dokument braucht, vom Paketserver des Tectonic-Projekts herunter – immer beim ersten Kompilieren, später nur für noch fehlende Pakete. Dieser Server erhält dabei wie jeder Webserver deine IP-Adresse und die Namen der angeforderten Paketdateien, **nicht** deine Dokumente. Betreiber ist das Open-Source-Projekt Tectonic, nicht VexelTeX.
- **Typst-Pakete:** Importiert ein Typst-Dokument ein Paket (`#import "@preview/…"`), lädt der eingebaute Typst-Compiler es einmalig von Typst Universe (packages.typst.org) und speichert es lokal. Der Server erhält dabei deine IP-Adresse und den Paketnamen, nicht deine Dokumente.
- **KI-Assistenten (optional, standardmäßig aus):** Schaltest du *AI assistants* ein und verbindest einen Assistenten (z. B. Claude Code, Claude Desktop, Cursor oder VS Code), kann er Dateien des in VexelTeX geöffneten Projekts lesen und ändern. VexelTeX übergibt die Daten nur lokal auf deinem Computer, nicht über das Netzwerk. **Der Assistent selbst kann das Gelesene an seinen KI-Dienst senden** – dafür gilt die Datenschutzerklärung seines Anbieters. Du kannst Assistenten auf Nur-Lesen stellen, alles Getane in VexelTeX einsehen und sie mit einem Klick trennen.
- **Git-Anmeldung:** Braucht Git einen Benutzernamen und ein Passwort oder Token, das kein Credential Helper kennt, fragt VexelTeX dich und gibt die Antwort an Git weiter, das sie nur an den Git-Server sendet, mit dem du synchronisierst. VexelTeX speichert sie nicht. Setzt du das Häkchen *Remember*, speichert Git sie im Anmeldespeicher deines Systems (z. B. Git Credential Manager, macOS-Schlüsselbund oder libsecret) – nie in einer VexelTeX-Datei. Die Android-App hat keinen solchen Anmeldespeicher für Git: Dort liegen Anmeldungen, die du hinzufügst (ein eingegebenes Token oder das aus *Sign in with GitHub*), im privaten Speicher der App auf dem Gerät, bis du sie entfernst.
- **Sign in with GitHub** (Android, nur wenn du es antippst): VexelTeX fordert bei github.com einen Einmalcode an, du bestätigst ihn im Browser, und VexelTeX holt das Zugriffstoken und deinen GitHub-Benutzernamen von GitHub ab. GitHub erhält dabei deine IP-Adresse; über deine Dokumente wird nichts übertragen. Den Zugriff kannst du jederzeit unter GitHub → Settings → Applications widerrufen.
- **Zotero** (wenn Zotero mit Better BibTeX läuft): VexelTeX fragt das Zotero-Programm auf deinem eigenen Computer (`127.0.0.1`) nach Literatur, die zu dem passt, was du nach `\cite{` tippst, öffnet auf Wunsch dessen Zitierauswahl und lässt die zitierten Einträge in die `.bib`-Datei deines Projekts schreiben. Diese Verbindung verlässt deinen Computer nicht. Abschalten lässt sie sich unter Settings → Zotero.
- **Zotero-Online-Bibliothek** (optional, aus, bis du sie unter Settings → Zotero verbindest): Läuft Zotero auf dem Gerät nicht, durchsucht VexelTeX deine Bibliothek auf zotero.org und lädt die zitierten Einträge herunter. zotero.org erhält dabei deine IP-Adresse, deine Suchbegriffe und den eingegebenen API-Schlüssel, nicht deine Dokumente. Der Schlüssel liegt nur auf deinem Gerät (im Datenordner von VexelTeX, nur für dein Benutzerkonto lesbar) und wird beim Trennen gelöscht; du kannst ihn außerdem jederzeit auf zotero.org → Settings → Security widerrufen. Für diesen Dienst gilt die Datenschutzerklärung von zotero.org.
- **Absturzberichte:** Stürzt VexelTeX ab, schreibt es einen kurzen Textbericht (Version, Betriebssystem, Fehlermeldung und Stelle im Code, keine Dokumentinhalte) in einen Ordner `crashes` in seinem lokalen Datenordner; höchstens die letzten 10 bleiben erhalten. Beim nächsten Start bietet VexelTeX an, damit ein vorausgefülltes GitHub-Issue zu öffnen, das du vor dem Absenden lesen, ändern oder verwerfen kannst. Von selbst überträgt VexelTeX nichts davon.
- **Eigene TeX-Distribution:** Nutzt du latexmk mit TeX Live oder MiKTeX, entscheidet deren Paketverwaltung, wann sie online geht.
- **Links**, die du anklickst (z. B. zu CTAN oder GitHub), öffnen sich in deinem Browser; dort gelten die Datenschutzbestimmungen des Browsers und der Website.

VexelTeX erhebt von niemandem personenbezogene Daten, auch nicht von Kindern. Änderungen an dieser Erklärung erscheinen in dieser Datei im VexelTeX-Repository, mit neuem Datum oben.

Fragen: an die Person, von der diese VexelTeX-Kopie stammt.
