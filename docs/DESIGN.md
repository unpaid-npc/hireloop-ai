# HireLoop AI — Design System & UI Craft Rules (`DESIGN.md`)

> **Mandatory Agent Instruction:** Before building or modifying any UI in `src/web/` or `src/extension/`, read this document and `src/web/src/index.css`. Every rule below is locked across the Public Landing Page, Sticky Navbar, Split-Screen Auth, Career Job Portal, Personal Document Vault, and Browser Extension Hub.

---

## 1. Color & Atmospheric Hierarchy

HireLoop AI uses a **Warm Parchment Editorial Tech Journal** palette. Never revert to generic SaaS pure-white `#ffffff` page canvases, cold Tailwind slate/gray (`slate-*`, `gray-*`, `zinc-*`), or neon purple/indigo gradients.

| Token (`src/web/src/index.css`) | Value | Role |
| :--- | :--- | :--- |
| `--color-parchment` | `#f6f3f1` | Root page canvas & primary editorial background |
| `--color-off-black` | `#242424` | Primary headings, primary ink, dark pill buttons (`.hl-btn-black`) |
| `--color-ink` | `#000000` | Dismissible top announcement strip only |
| `--color-graphite` | `#4e4d4d` | Body copy, descriptions, secondary labels |
| `--color-smoke` | `#797776` | Eyebrows, muted captions, placeholders, helper metadata |
| `--color-ash` | `#cecac8` | Legacy reference token; prefer hairline `rgba(36, 36, 36, 0.09–0.16)` borders on layered surfaces |
| `--color-lake-blue` | `#2b59d1` | Sole high-emphasis primary CTA fill (`.hl-btn-blue`), active nav dot, input `:focus` ring |
| `--color-periwinkle-mist` | `#cfdaf5` | Editorial spotlight surface (`.hl-editorial-periwinkle`), icon wells, subtle focus/hover washes |
| `--color-signal-green` | `#34c77b` | Verified / Connected / Approved signal dot & emerald border tint (paired with `#a7fccd` wash & `#125835` ink) |
| `--color-signal-event` | `#f5b324` | Pending Review / Amber caution border tint (paired with `#ecda98` / `#fef3c7` wash & `#92400e` ink) |
| `--color-signal-alert` | `#e5484d` | Error / Fact-Check Block / Destructive confirm action (`#9b2226` alert text on `rgba(229, 72, 77, 0.1)` fill) |

### Hard Color Rules

- **Reserve Lake Blue (`.hl-btn-blue`, `#2b59d1`) for at most ONE primary commitment CTA per active viewport surface.**
  Why: When every card has a blue button, nothing leads the eye. Secondary primary actions use Off-Black (`.hl-btn-black`), supporting actions use `.hl-btn-ghost`, and row-level tools use `.hl-btn-subtle`.
  <!-- 2026-12-27: Locked across GlassNavbar (SIGN UP), Career Job Portal (Find Jobs / + Add Application), Document Vault (Upload & Extract / Connect & Verify), and Extension Hub (Install / Connect Extension). -->

- **Use blurred pastel washes (`#a0b5eb`, `#a7fccd`, `#ff9473`, `#ecda98`, `#f37a0a`) strictly as decorative atmospheric accents (`filter: blur(34px–52px)` with `pointer-events: none`), never as solid text backgrounds without contrast-checked dark ink.**
  Why: Preserves WCAG AA legibility on `#242424` / `#125835` / `#1e429f` ink while retaining warm editorial depth.

---

## 2. Layered Parchment Surface System

Never stack flat `#f6f3f1` cards with heavy solid `#cecac8` borders inside `#f6f3f1` pages. Separate elevation tiers through subtle warm value steps, `1px` translucent ink hairlines (`rgba(36, 36, 36, 0.09–0.16)`), and a `1px` top inner highlight (`inset 0 1px 0 rgba(255, 255, 255, 0.78–0.92)`).

| Elevation Tier | CSS Class | Fill & Border | Where to Use |
| :--- | :--- | :--- | :--- |
| **0 · Page Canvas** | `bg-[#f6f3f1]` | `#f6f3f1` | `html`, `body`, page backgrounds |
| **1 · Recessed Well** | `.hl-portal-well` | `#f1ede9`, `1px solid rgba(36, 36, 36, 0.09)`, inset shadow | Prerequisite rails, filter/status bars, empty states, manual code boxes, practice callout strips |
| **1b · Segmented Track** | `.hl-segmented-track` | `#ece7e3`, `1px solid rgba(36, 36, 36, 0.10)`, inset shadow | Tab switchers (Career Job Portal tabs, Auth Sign In / Create Account toggle) |
| **1c · Input / Dropzone Well** | `.hl-input-well` / `.hl-dropzone` | `#f7f4f2` / `#f4f0ed`, lifts to `#ffffff` + Lake-Blue ring on focus/drag | All text inputs, selects, textareas, and file upload dropzones |
| **2 · Section Surface** | `.hl-portal-surface` / `.hl-editorial-card` | `#faf8f6`, `1px solid rgba(36, 36, 36, 0.11–0.12)`, `28px` mobile / `34px` desktop radius, top white inset + soft diffused shadow | Primary workspace cards, Vault panels, Extension Hub cards, Landing bento cards |
| **3 · Interactive Item Row** | `.hl-job-row` | `#fcfbfa` → `#ffffff` on fine-pointer hover, `1px solid rgba(36, 36, 36, 0.11)`, `20px` radius | Job result rows, Uploaded Document rows, Pending Fact review items, 4-step install cards |
| **4 · Floating Overlay** | `.hl-popover-menu` / `.hl-modal-surface` | `#fcfbfa` / `#faf8f6`, `1px solid rgba(36, 36, 36, 0.14)`, elevated multi-layer shadow | Origin-aware dropdown menus (`transform-origin: top right`) and centered accessible dialogs |

### Hard Surface Rules

- **Always place `.hl-job-row` items or `.hl-portal-well` wells inside `.hl-portal-surface` containers—never nest `.hl-portal-surface` inside `.hl-portal-surface`.**
  Why: Three distinct luminance steps (`#f6f3f1` canvas → `#faf8f6` card → `#fcfbfa` raised row or `#f1ede9` recessed well) read immediately as physical paper layers without heavy drop shadows.
  <!-- 2026-12-27: Unified DocumentVaultSection, ExtensionHubPage, and ExtensionInstallGuide with Career Job Portal layered parchment depth. -->

---

## 3. Typography & Numeric Stability

- **Headings (`h1`–`h4`, `.hl-serif`) ALWAYS use `Newsreader` at locked weight `400` (`font-weight: 400`), tight tracking (`-0.02em` to `-0.025em`), and `text-balance` on multi-word display titles.**
  Why: Bold (`600`/`700`) serif headings destroy the calm editorial voice; hierarchy comes from scale (`22px` → `32px` → `44px` → `76px`) and contrast against crisp monospace metadata.

- **Body copy, form controls, buttons, tables, and micro-tags ALWAYS use `JetBrains Mono` (`--font-mono`) at `400` (regular) or `500` (medium key labels).**
  Why: Gives candidate facts, ATS identifiers, byte sizes, and confidence states scannable technical precision.

- **Every dynamic or comparable number MUST carry `.hl-tabular` (`font-variant-numeric: tabular-nums`).**
  Apply `.hl-tabular` to: job counts, match scores, OTP digits & countdown timers, step numbers (`01`–`04`, `1`–`3`), extension version strings (`v0.1.0`), file byte sizes (`formatBytes`), and approved/pending fact counts.
  Why: Proportional glyph widths shift surrounding labels horizontally whenever a count ticks from `9` to `10` or a timer counts down.
  <!-- 2026-12-27: Enforced hl-tabular across OTP countdowns, Job Portal counts, Vault file sizes/fact counts, and Extension Hub stats. -->

---

## 4. Badges vs. Buttons (`7px` Micro-Tags vs. `100px` Pill CTAs)

- **Passive metadata and status indicators ALWAYS use `7px`-radius `.hl-meta-tag` chips (`border-radius: 7px; padding: 2px 8px; font-size: 11px; flex-shrink: 0; white-space: nowrap`), NEVER `rounded-full` pills.**
  Variants:
  - `.hl-meta-tag` — neutral metadata (`STEP 01`, `MANIFEST V3`, `GATE 3 OF 3`, source filename chip)
  - `.hl-meta-tag.hl-meta-tag-blue` — structural/category classification (`Resume`, `Cover Letter`, `Academic`, `ATS`, `CHROME EXTENSION`)
  - `.hl-meta-tag.hl-meta-tag-green` — verified/active state (`Connected`, `Approved`, `Approved Only`, `Synced`, `DETECTED v0.1.0`)
  - `.hl-meta-tag.hl-meta-tag-amber` — human review required (`Pending Review`, `Review Required (N)`, `Installed · Not Linked`)
  Why: Styling non-clickable badges as `rounded-full` pills makes them indistinguishable from clickable pill buttons.
  <!-- 2026-12-27: "crisp 7px .hl-meta-tag status chips (Approved, Pending Review, document types)" vs pill CTAs. -->

- **Interactive actions ALWAYS use `100px`-radius pill buttons (`.hl-btn-blue`, `.hl-btn-black`, `.hl-btn-ghost`, `.hl-btn-subtle`, `.hl-btn-approve`, `.hl-btn-danger`, `.hl-btn-danger-subtle`).**
  Why: Radius encodes interactivity across the entire product—`7px` means "read this status", `100px` pill means "press this action".

- **Never render duplicate primary or utility action buttons on the same page.**
  When embedding a reusable section inside a hub page (such as `<ExtensionInstallGuide compact showHeaderActions={false} />` inside `ExtensionHubPage`), suppress duplicate header CTAs so `Install Extension`, `Download Extension (.zip)`, and `Refresh Status` each appear **once**.
  Why: Duplicate CTAs split attention and create conflicting scroll/action targets.

---

## 5. Motion, Interruptibility & Accessibility

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default curve for every UI press, hover, popover, modal, and disclosure |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Ambient SVG loops only (hub breathe, ellipsoid sway) |
| `--dur-press` | `150ms` | Button `:active` scale (`0.98`), focus rings, micro-tag/row hover, disclosure collapse |
| `--dur-fast` | `200ms` | Button color transitions, disclosure expand (`0fr → 1fr`), modal/popover entrance |

### Hard Motion & Interruptibility Rules

1. **Every pressable control MUST give `150ms var(--ease-out)` tactile `:active:not(:disabled)` feedback (`transform: scale(0.98)` via `.hl-btn-*` or `.hl-press`).**
   Why: Buttons without physical press response feel dead; `scale(0.98)` confirms input immediately on pointer down.
2. **Never use `transition: all` and never use `ease-in` on UI elements.**
   Always list exact properties (`transform`, `opacity`, `background-color`, `border-color`, `box-shadow`, `grid-template-rows`).
   Why: `transition: all` animates unintended layout properties during responsive reflow, and `ease-in` delays initial movement when the user is watching most closely.
3. **Keep interactive UI transitions within `150–200ms` (modals/page entrances under `280ms`), and never animate high-frequency keyboard actions (such as arrow-key tab switching).**
   Why: Fast `ease-out` motion elevates perceived performance without ever making the user wait for an animation.
4. **Collapsible drawers, accordions, and fallback panels MUST stay mounted and transition via CSS grid rows (`.hl-disclosure`, `.hl-faq-answer`, `.hl-mobile-drawer`: `grid-template-rows: 0fr` ↔ `1fr` + `opacity`, with `aria-hidden` and `inert` when closed).**
   Asymmetric timing: expand in `200ms var(--ease-out)`, collapse faster in `150ms var(--ease-out)`.
   Why: CSS transitions retarget smoothly from their exact mid-flight position if the user clicks twice rapidly, whereas conditional mount/unmount or `@keyframes` jump or restart from zero.
5. **Gate all pointer hover effects behind `@media (hover: hover) and (pointer: fine)`.**
   Why: Prevents sticky false-positive hover states after tapping on iOS and Android touch screens.
6. **Make popovers origin-aware (`transform-origin: top right` on right-anchored menus) and never animate from `scale(0)` (start from `scale(0.97–0.98)` + `opacity: 0`).**
   Why: Anchored menus should emerge from their trigger rather than floating from nowhere.
7. **Respect `@media (prefers-reduced-motion: reduce)` and pause offscreen ambient loops (`[data-paused='true']`).**
   In reduced-motion mode, collapse durations to `0.001ms`, disable active scale transforms, stop marquee/caret animations, and switch programmatic `scrollIntoView` / `scrollTo` to `behavior: 'auto'`. Pause continuous marquees and SVG loops via `IntersectionObserver` whenever scrolled out of view.

---

## 6. Truncation, Worst-Case Data & Zero-Layout-Shift Guardrails

Design every row against realistic worst-case candidate data: a `95`-character PDF filename (`Aleksandra_Wisniewska_Kowalczyk_Senior_Distributed_Systems_Resume_2026_Final_v14.pdf`), an unbreakable `70`-character corporate email, a `220`-character extracted permanent address, `0` items, `1` item, and `360px` mobile viewports.

### Truncation & Wrapping Matrix

- **Flex & Grid Text Containers:** Always put `min-w-0` (`min-width: 0`) on every flex/grid column holding user text, and `shrink-0` (`flex-shrink: 0`) on icons, avatars, `.hl-meta-tag` chips, and trailing action clusters.
  Why: Without `min-w-0`, CSS flex items default to `min-width: auto` and push trailing action buttons (`Approve`, `Delete`, `Synced`) off-screen at `360px`.
- **Single-Line Filenames & Source Chips (`doc.filename`, `selectedFile.name`, `fact.source_filename`):** Use `min-w-0 max-w-full truncate` **and always pair with `title={fullValue}`**.
  Why: Preserves predictable row heights while keeping the full filename accessible on hover/inspection.
- **Emails, URLs, Error Banners & Multi-Line Fact Excerpts:** Use `[overflow-wrap:anywhere]` (paired with `line-clamp-2` + `title` on secondary excerpts). Never use `word-break: break-all` on headings.
  Why: Breaks unbreakable tokens only when necessary without mangling ordinary words.
- **Numbers, Dates, Counts & Status Tags:** Never truncate numbers, byte sizes, match scores, or status chips—give them `shrink-0`, `whitespace-nowrap`, and `.hl-tabular`.
- **`360px` Mobile Viewport Rule:** Action button bars stack (`flex-col items-stretch sm:flex-row sm:items-center`) with `w-full sm:w-auto` when labels exceed ~18 characters; wide data tables stack cleanly via `block sm:table` (`sm:table-fixed`) so `360px` viewports never produce unintended horizontal scrollbars; fixed-dimension SVG illustrations clamp with `width: min(100%, 320px); aspect-ratio: 1 / 1`.

### Zero-Layout-Shift (Anti-CLS) Rules

- **Fixed-Slot Indicators in Prerequisite & Status Strips:** When a leading step indicator swaps between a digit (`2`), a spinner (`<Loader2 />`), and a checkmark (`<Check />`), house it inside a fixed `18×18` box (`h-[18px] w-[18px] shrink-0`) with `.hl-tabular`.
  Why: Guarantees `0px` horizontal jitter while async extension/backend probes settle.
- **Calm Initial Async Probe Copy:** While initial `detectExtension()` / `getExtensionLinkStatus()` is in flight, show a calm `Checking...` `.hl-meta-tag-blue` state (`min-w` reserved) rather than flashing a false `Not Detected` warning that flips `80ms` later.
- **Stable Widths on Label-Toggling Buttons:** Buttons whose labels swap on click (`Copy` ↔ `Copied`, `Sync Now` ↔ `Syncing...`, `Re-extract` ↔ `Scanning...`, `Inspect Facts` ↔ `Hide Facts`, `Re-check Extension` ↔ `Checking...`) MUST carry an explicit `min-w-[...]` so neighboring buttons never shift horizontally under the user's pointer.

---

## 7. Automated & Grep-Verifiable Regression Checks

Run all 5 checks inside `src/web/` before marking any frontend change complete:

```powershell
cd src/web
npm run lint          # 0 warnings, 0 errors (oxlint)
npm run test:auth     # Auth adapter, OTP rate-limits & secret/plain-JS hygiene
npm run test:vault    # Vault allowlist, pending_review gate, cascade delete & postMessage origin hygiene
npm run test:phase-b  # Gateway :8002 isolation, Fact Gate 422, single-CTA deduplication & no-innerHTML hygiene
npm run build         # Clean Vite production bundle
```

### Fast Code-Review Grep Invariants

| Check | Requirement |
| :--- | :--- |
| Plain ES2022 JS/JSX only | Zero `.ts` or `.tsx` files anywhere under `src/web/` |
| Safe DOM rendering | Zero raw HTML string injection properties anywhere in `src/web/src/` |
| Motion specificity | Zero `transition-all` or `transition: all` and zero `ease-in` on interactive UI controls |
| Badge-vs-button clarity | Passive status/category chips use `.hl-meta-tag` (`7px` radius), never `rounded-full` |
| Truncation completeness | Every `.truncate` on user-supplied data (`filename`, `fact_value`, `email`) has a `min-w-0` ancestor and a `title={...}` attribute |
| Vault & Extension invariants | Preserve `isAuthenticated && extensionState.installed && linkStatus.linked`, `Never used to train AI models`, and single instances of `Install Extension`, `Download Extension (.zip)`, and `Refresh Status` on `ExtensionHubPage` |
