<script lang="ts">
  import Modal from "./Modal.svelte";
  import { ui } from "../lib/commands.svelte";
  import { openUrl } from "../lib/api";
  import { APP_VERSION, CREDITS, ORIGINAL } from "../lib/about";
  import logoSvg from "../../assets/logo/logo.svg?raw";
  import license from "../../LICENSE?raw";
</script>

<Modal title="About VexelTeX" width={480} onClose={() => (ui.about = false)}>
  <div class="body">
    <header>
      <span class="logo" aria-hidden="true">{@html logoSvg}</span>
      <div>
        <h3>VexelTeX <span class="ver">{APP_VERSION}</span></h3>
        <p class="muted">A fast, modern, local LaTeX editor. Free and open source, written in Rust.</p>
      </div>
    </header>

    <p class="origin">
      VexelTeX is derived from <button class="link" onclick={() => openUrl(ORIGINAL.url)}>{ORIGINAL.name}</button> by {ORIGINAL.author}.
      It is developed independently and isn't affiliated with or endorsed by the original project.
    </p>

    <section>
      <h4>Built with</h4>
      <ul>
        {#each CREDITS as c}
          <li>
            <button class="link" onclick={() => openUrl(c.url)}>{c.name}</button>
            <span class="muted">{c.what} · {c.license}</span>
          </li>
        {/each}
      </ul>
    </section>

    <details class="license">
      <summary>MIT License</summary>
      <pre>{license}</pre>
    </details>
  </div>
</Modal>

<style>
  .body {
    padding: var(--space-1) var(--space-6) var(--space-5);
    user-select: text;
  }
  header {
    display: flex;
    gap: var(--space-4);
    align-items: center;
  }
  .logo {
    flex: none;
    width: 72px;
    height: 72px;
  }
  .logo :global(svg) {
    width: 72px;
    height: 72px;
  }
  h3 {
    margin: 0;
    font-size: var(--text-xl);
  }
  .ver {
    font-size: var(--text-md);
    font-weight: var(--weight-medium);
    color: var(--text-muted);
    margin-left: var(--space-1);
  }
  header p {
    margin: var(--space-1) 0 0;
    line-height: 1.45;
  }
  .origin {
    margin: var(--space-4) 0 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    line-height: 1.5;
  }
  .origin .link {
    text-decoration: underline;
  }
  section {
    margin-top: var(--space-4);
    padding-top: var(--space-3);
    border-top: 1px solid var(--border);
  }
  h4 {
    margin: 0 0 var(--space-1_5);
    font-size: var(--text-sm);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-1) var(--space-4);
  }
  li {
    display: flex;
    flex-direction: column;
    font-size: var(--text-md);
  }
  li .muted {
    font-size: var(--text-sm);
  }
  .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
    text-align: left;
  }
  .link:hover {
    text-decoration: underline;
  }
  .license {
    margin-top: var(--space-4);
    font-size: var(--text-sm);
  }
  .license summary {
    cursor: pointer;
    color: var(--text-muted);
  }
  .license pre {
    white-space: pre-wrap;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
</style>
