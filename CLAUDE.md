# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
yarn dev          # Start dev server at http://localhost:3040
yarn build        # Build to dist/
yarn build:netlify  # Build to netlify/ (root) and netlify/markdown/ (sub-path)
yarn preview      # Preview the production build at :3041 with netlify.toml's headers
yarn format       # Prettier on all files
yarn format:check  # Prettier check (read-only — fails if any file needs reformatting)
yarn lint         # ESLint check on src/ (no auto-fix — fails on any error)
yarn lint:fix     # ESLint with auto-fix on src/
```

```bash
yarn test         # Vitest in watch mode
yarn test:run     # Vitest single run
yarn coverage     # Vitest with v8 coverage report
yarn test:e2e     # Playwright: chromium project (dev :3040) + csp project (preview :3041)
```

## Architecture

A vanilla TypeScript app (Vite 8) with a single page:

- **`index.html`** — Markdown Parser: three panels kept in sync (Markdown ⇄ HTML ⇄ Rich Text), editing any one updates the other two. Markdown and HTML use the [Ace editor](https://ace.c9.io/) loaded from CDN; Rich Text is a bundled [Quill 2](https://quilljs.com/) editor. [marked](https://marked.js.org/) does Markdown→HTML, [turndown](https://github.com/mixmark-io/turndown) + `@joplin/turndown-plugin-gfm` does HTML→Markdown, and [sanitize-html](https://github.com/apostrophecms/sanitize-html) sanitizes.

**Key source locations:**

- `src/utils/markdown.ts` — `cleanHtml` (sanitize-and-normalize), `markdownToHtml` (marked + cleanHtml), `htmlToMarkdown` (turndown + GFM), and the Quill adapters `htmlToRichText` (HTML → what Quill's clipboard accepts) / `richTextToHtml` (Quill's `getSemanticHTML()` → clean HTML); the primary unit-tested logic.
- `src/scripts/index.ts` — Ace + Quill wiring, cross-panel sync, and resize-handle logic.
- `src/styles/index.css` — All styles (grid layout, Ace sizing, Quill toolbar/editor fill and content styles).
- `src/types/globals.d.ts` — `vite/client` types, minimal `ace` global declaration (Ace is loaded from CDN, not bundled), and a module declaration for the untyped GFM plugin.
- `netlify.toml` — build command and security headers (CSP etc.); `vite.config.ts` reads the same headers into `preview.headers`.
- `tests/securityHeaders.test.ts` — fails if `index.html`'s inline script and the CSP's `sha256-` hash drift apart.

**Ace editor:** loaded from `https://cdnjs.cloudflare.com/ajax/libs/ace/1.4.13/ace.js` as a `<script>` tag in `index.html`. It is not bundled by Vite. The `AceStatic` / `AceEditor` interfaces in `src/types/globals.d.ts` declare the global `ace` variable for TypeScript.

**Rich Text sync:** Quill fires `text-change` with `source === "user"` only for real edits; programmatic updates go through `setRichText` with `"silent"` so they never echo back. `"silent"` does _not_ keep them out of Quill's history: Quill still emits `editor-change` for silent changes, and History records those. So the editor sets `history: { userOnly: true }`. Without it, undo in Rich Text replays the last Markdown/HTML sync as a `"user"` change and wipes the other panels. `setRichText` also calls `history.clear()`: the sync replaces the whole document, and History's `transform` rebases a stacked re-insert (undoing a deletion) to the end of the new text, so undo would append stale text. The cost is that Rich Text undo history is reset by every Markdown/HTML edit. `e2e/markdown-parser.spec.ts` has deterministic tests for both cases ("reverts only the rich-text edit", "doesn't restore text deleted before a Markdown edit"). The Ace panels listen to `session.on("change")` (not selection events, which fired twice per keystroke and on every cursor move) behind the `document.activeElement` guard to avoid loops. Editing in Rich Text rewrites the Markdown/HTML from Quill's limited model, so anything it can't represent (`<hr>`, `<br>`, fence info strings, list `start`, h4–h6) is lost on the first rich-text edit — an accepted trade-off, like the existing HTML→Markdown direction.

**Netlify build:** `build:netlify` runs two sequential Vite builds — one to `netlify/` (serves at the domain root) and one to `netlify/markdown/` (serves at the `/markdown/` sub-path). Both use `base: './'` for relative asset paths so they work at either location.

## ESLint + Prettier

Formatting is handled by Prettier (`.prettierrc` is `{}` — all defaults). Run `yarn format` to apply.

ESLint (`eslint.config.mjs`, ESLint 9 flat config) handles code quality only. Run `yarn lint` (read-only, fails on any error) or `yarn lint:fix`.

## Key decisions

- **Quill 2 for Rich Text** — free (BSD), widely used, and gives a working toolbar with no extra UI code (TipTap is headless; TinyMCE/CKEditor are GPL or need API keys). Its `formats` list is restricted to what survives conversion to Markdown (`cleanHtml` strips `<img>`), so pasted colors/fonts/images drop up front.
- **Quill 2.0.3 quirks handled in `src/utils/`** — `getSemanticHTML()` emits every space as `&nbsp;`, code blocks as `<pre data-language>` with no `<code>` (turndown won't fence them), and tables with an inline border and no header cells. `richTextToHtml` undoes all three and promotes each table's first row to `<thead>` (GFM tables need a header). Going in, `htmlToRichText` turns `<th>`→`<td>` and `<del>`→`<s>` and strips whitespace between table tags, since Quill's clipboard otherwise merges header cells, drops strikethrough, and splits tables in two.
- **turndown options** — `headingStyle: "atx"`, `codeBlockStyle: "fenced"`, `bulletListMarker: "-"`, plus the GFM plugin (tables, `~~strikethrough~~`); turndown's defaults (setext, indented, `*`, no tables/strike) read badly for pasted rich text.
- **CSP** — Ace needs `https://cdnjs.cloudflare.com` in `script-src` (it loads modes from there), `worker-src blob:` (HTML linter worker; verified a violation without it), and `'unsafe-inline'` in `style-src` (injected `<style>` tags). Only `vite preview` sends the headers: Vite's dev HMR client injects inline scripts the CSP would block. The `csp` Playwright project (`e2e/*.csp.spec.ts`) exercises all three editors under the production CSP.
- **`"type": "module"`** — avoids Vite 8's `configLoader: 'native'` warning; `vitest.config.ts` imports `./vite.config.ts` with its extension for the same reason (`allowImportingTsExtensions` in `tsconfig.node.json`).

- **`ace` from CDN** — Ace is not bundled; `src/types/globals.d.ts` declares a minimal global interface covering the methods actually used (`edit`, `getValue`, `setValue`, `clearSelection`, `resize`, `session.selection.on`).
- **`src/utils/` extracted for testability** — `cleanHtml`, `markdownToHtml`, and `htmlToMarkdown` live in `src/utils/` rather than inline in the script files so they can be unit-tested without a DOM or Ace dependency. `marked` and `TurndownService` are initialized as module-level singletons in `markdown.ts` so the singleton is shared and testable.
- **`marked` + `turndown` instead of `showdown`** — `showdown` had an unfixed ReDoS vulnerability (Dependabot alert, no upstream patch). `marked` handles MD→HTML (`breaks: true, gfm: true` maps 1:1 to the old `simpleLineBreaks`/`strikethrough`/`tables` options); `turndown` handles HTML→MD. `marked.parse()` is cast `as string` because the return type is `string | Promise<string>` when no async extensions are configured.
- **Column resize uses `clientX`, not `offsetX`** — `offsetX` is relative to the event _target_, which bubbles from Ace editor children and gives wrong results. `clientX >= markdown.getBoundingClientRect().right - HANDLE_SIZE` is viewport-relative and reliable regardless of which child element fired the event.
- **Column resize guarded by `numAreas === 2`** — `getComputedStyle(main).gridTemplateAreas.split('" ').length` returns 2 on desktop (two rows) and 3 on mobile (three rows). The handle and its JS logic are desktop-only; a window-resize handler clears the inline `gridTemplateColumns` when returning to mobile so the stacked CSS layout is not overridden.
- **CSS custom properties in `:root`** — 10 design tokens (`--handle-size`, `--handle-bg`, `--handle-bg-hover`, `--border-color`, `--text-color`, `--bg-subtle`, `--brand-color`, `--header-text`, `--header-bg`, `--header-border`) replace all repeated literal values. `HANDLE_SIZE` in `index.ts` must be kept in sync with `--handle-size` in `index.css`.
- **`base: './'`** — Both the local `dist/` build and the two Netlify builds use relative asset paths, so the same config works when served from the domain root or the `/markdown/` sub-path.
- **No React plugin** — This is a vanilla TypeScript app; `vite.config.ts` has no `@vitejs/plugin-react`.
- **Standalone Yarn 4 project** — an empty `yarn.lock` is required at the repo root; without it Yarn 4 walks up and finds a `package.json` at `~/` and errors with "not part of project".
- **`nonTextTags` hardcoded in `cleanHtml`** — `xmp` and `plaintext` are raw-text elements whose contents `htmlparser2` does not re-parse; `sanitize-html`'s default `discard` mode emits them unescaped, enabling XSS bypass (Dependabot #94, CVSS 9.3). Both are added to `nonTextTags` so their entire contents are dropped. The list is hardcoded because `sanitize.defaults.nonTextTags` is not exposed by the `IDefaults` type.

## Modernization status — COMPLETE (2026-04-30)

PR #58 merged into `main`. Branch protection applied.

### Completed

- Replaced Gulp + Browserify + Babel with Vite 8 multi-page build
- Switched npm → Yarn 4; deleted `package-lock.json`; bumped Node to v24
- Migrated ESLint 8 → ESLint 9 flat config; added Prettier
- Converted JS → TypeScript; extracted `src/utils/` for testability
- Added 23 Vitest unit tests — all passing, 100% statement/line coverage
- Added `.github/workflows/test.yml` (lint → build → coverage)
- Added `CLAUDE.md`, `.github/CODEOWNERS`, updated README
- Fixed `dayYmdHs` minute zero-padding in `nextMonday()`
- Fixed slug double-dash collapse: `replace('--','-')` → `replace(/-{2,}/g, '-')`
- PR #58 merged; CI passed
- Branch protection on `main`: require PR, 1 approval (owner bypass for `@craigmcn`), `test` status check required, stale reviews dismissed, force push + deletion blocked
- **PR #60** — Prettier reset to `{}`, Husky pre-commit hook, Yarn 4.14.1, `.editorconfig`, `tsconfig.tsbuildinfo` gitignored, `gulpfile.js` deleted, `.vscode/` gitignored
- **PR #61** — `format:check` script + CI step; CI order: format:check → lint → build → coverage
- **PR #62** — Replaced `showdown` (unfixed ReDoS) with `marked` + `turndown`; extracted `markdownToHtml`/`htmlToMarkdown` to `src/utils/`; 33 unit tests; `yarn test:run` in pre-commit hook
- **PR #63** — Vertical resize handle between Markdown/HTML panels (desktop, `ew-resize`, 20–80% clamps); 10 CSS custom properties in `:root`
- **PR #64** — Upgraded `sanitize-html` `2.17.3` → `2.17.4` (critical XSS, Dependabot #94); added `xmp` and `plaintext` to `nonTextTags` as defense-in-depth; 35 unit tests (2 regression tests added)
- **Music Monday removed** — the Music Monday Markdown Generator page (`music-monday.html`, `src/scripts/music-monday.ts`, `src/utils/music-monday.ts`, its unit/e2e tests) was retired as unrelated to the core Markdown Parser tool; `vite.config.ts` reverted to Vite's default single-entry-point build (Closes #83)

### Known follow-up items (non-blocking)

- Use American English in any future source comments (`sanitize` / `sanitization`, not `sanitise`)
- Remaining items (CSS/AlbertCSS review, leftover `new/` folder, drag `user-select`, GitHub Actions bump, axe tooling, Playwright E2E) tracked as issues in the [markdown GitHub Project](https://github.com/users/craigmcn/projects/6)
