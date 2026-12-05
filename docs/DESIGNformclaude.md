# Monad — Style & Motion Reference (v2)
> editorial tech journal on warm parchment, with a living data-pipeline diagram

**Theme:** light
**Source:** monad.com (home, /product, /embedded, /about), reconstructed from computed styles plus a screen recording of the live site.
**Confidence labels:** `[observed]` = seen in the recording. `[estimated]` = timing, easing or exact hex inferred from video, tune by eye. `[recommended]` = not seen, added so the build feels complete.

---

## 1. Brand Essence

Monad feels like a technical manual typeset for a literary magazine, with one living diagram at its heart.

- **The serif announces, the mono instructs.** Headlines: Untitled Serif, weight 400, never bold. Everything functional: ABC Diatype Mono.
- **Warm parchment (#f6f3f1) canvas.** Never pure white.
- **Calm, spacious, hairline-bordered.** 1px borders, 40px radii, pill buttons, no card shadows.
- **Color is atmosphere, not UI.** Soft blurred pastel washes (coral, sky, mint, gold, orange) appear as halos behind content. Saturated color is reserved for the primary action and for meaningful data signals (green = delivered, red = alert, amber = event).
- **Motion is quiet and continuous.** Data packets glide, logos drift, glows breathe. Nothing bounces, nothing shouts. If an animation draws attention to itself, it is too much.

---

## 2. Tokens — Colors

### Core palette

| Name | Value | Token | Role |
|---|---|---|---|
| Parchment | `#f6f3f1` | `--color-parchment` | Page canvas and default surface. |
| Off-Black | `#242424` | `--color-off-black` | Primary text, **hero "Start Free Trial" button fill**, "Login" button fill, ghost-button border. |
| Ink | `#000000` | `--color-ink` | Announcement bar only. |
| Graphite | `#4e4d4d` | `--color-graphite` | Body copy, secondary text. |
| Smoke | `#797776` | `--color-smoke` | Helper text, eyebrow labels ("TRUSTED BY SECURITY TEAMS AT"), inactive nav link. |
| Ash | `#cecac8` | `--color-ash` | All 1px borders and dividers, diagram lines at rest. |
| Lake Blue | `#2b59d1` | `--color-lake-blue` | **Nav "Get a Demo" pill** (the one saturated button). Also: logic chips (`Always / AND / OR`) inside product illustrations, link/accent text in mock UI. |
| Periwinkle Mist | `#cfdaf5` | `--color-periwinkle-mist` | The one colored card surface ("Connect Everything, Effortlessly"). |
| Sky Blue | `#a0b5eb` | `--color-sky-blue` | Gradient stop, diagram glow on product hero. |
| Mint | `#a7fccd` | `--color-mint` | Gradient stop, hub glow, FAQ hover wash. |
| Coral | `#ff9473` | `--color-coral` | Gradient stop, code-editor keywords. |
| Gold | `#ecda98` | `--color-gold` | Gradient stop (yellow card wash, CTA banner top glow). |
| Crimson / Orange | `#f37a0a` | `--color-crimson` | Gradient stop (CTA banner bottom glow), eyebrow label ("MONAD EMBEDDED"). |

### Data-signal colors `[observed, hex estimated]`
Used only inside the pipeline diagram and product illustrations.

| Name | Value | Token | Role |
|---|---|---|---|
| Signal Green | `#34c77b` | `--signal-green` | Output lines, active destination pill border/text, success check badges. |
| Signal Green Glow | `rgba(167,252,205,.75)` | `--signal-glow` | Hub radial glow (mint blurred). |
| Alert Red | `#e5484d` | `--signal-alert` | Alert packets (triangle icon), red streaks on input lines entering the hub. |
| Event Amber | `#f5b324` | `--signal-event` | "EVENT" diamond packets. |
| Finding Slate | `#7d8aa6` | `--signal-finding` | "FINDING" shield packets. |

### Card wash recipes `[observed]`
Each "Why Monad" feature card has a soft corner wash (top-left, ~60% of card width, blurred 60px, fading to transparent):

| Card | Wash |
|---|---|
| Security Without Vendor Lock-In | Sky Blue → Lavender `#c9c2f2` |
| Cut SIEM Costs | Orange `#f6b26b` → Gold |
| Schema Drift Detection | Gold `#ecda98` → transparent |
| AI Audit Trails | Lavender `#d5c8f0` → Pink `#f3c6d8` |

### Surfaces

| Level | Name | Value | Purpose |
|---|---|---|---|
| 1 | Parchment | `#f6f3f1` | Page canvas |
| 2 | Periwinkle Mist | `#cfdaf5` | Hero feature card |
| 3 | Off-Black | `#242424` | Buttons |
| 4 | Ink | `#000000` | Announcement bar |
| 5 | Code Dark | `#1b1b1d` | Code window (Embedded page) |
| 6 | Paper Card | `#ffffff` | Mini UI mock cards inside illustrations only (never a page surface) |

---

## 3. Tokens — Typography

**Licensed fonts.** The real site uses *Untitled Serif* and *ABC Diatype Mono* (both paid). For an open build use:
- Serif: **Newsreader** (Google Fonts, weight 400, optical size auto) → fallback Georgia
- Mono: **JetBrains Mono** (400/500) or **DM Mono** → fallback `ui-monospace`

```css
--font-serif: 'Untitled Serif', 'Newsreader', Georgia, 'Times New Roman', serif;
--font-mono:  'ABC Diatype Mono', 'JetBrains Mono', 'DM Mono', ui-monospace, Menlo, monospace;
```

### Rules
- Headings: serif, **weight 400 always**, letter-spacing -0.02em, line-height 1.2.
- Body, nav, buttons, tags, FAQ chevrons, footer: mono.
- Nav, buttons, badges, tags, footer column titles: **uppercase** mono.
- Body paragraphs: sentence case mono, never uppercase.
- Eyebrow labels (`TRUSTED BY SECURITY TEAMS AT`, `MONAD EMBEDDED`, `STEP 02`): 12-14px mono uppercase, Smoke (or Crimson for product eyebrows).

### Scale

| Role | Family | Size | Line height | Tracking | Token |
|---|---|---|---|---|---|
| caption | mono | 12px | 1.2 | -0.4px | `--text-caption` |
| body-sm | mono | 14px | 1.35 | -0.28px | `--text-body-sm` |
| body | mono | 16px | 1.35 | -0.4px | `--text-body` |
| label | mono | 18px | 1.2 | -0.4px | `--text-label` |
| body-lg | mono | 20px | 1.35 | -0.4px | `--text-body-lg` |
| subheading | serif | 24px | 1.2 | -0.48px | `--text-subheading` |
| heading-sm | serif | 32px | 1.2 | -0.64px | `--text-heading-sm` |
| heading | serif | 40px | 1.2 | -0.8px | `--text-heading` |
| heading-lg | serif | 48px | 1.2 | -0.96px | `--text-heading-lg` |
| display | serif | 80px | 1.2 | -1.6px | `--text-display` |

Responsive: display 80 → 56 (≤1024px) → 40 (≤640px). Heading-lg 48 → 36 → 30.

---

## 4. Spacing, Shape, Layout

- **Base unit:** 8px. Scale: 8, 16, 24, 32, 40, 64, 72, 80, 200, 216.
- **Page max-width:** 1432px, side padding 40px (20px on mobile).
- **Section gap:** 64px between blocks, 160-216px between major sections.
- **Card padding:** 40px. **Element gap:** 16px.
- **Radius:** cards 40px, buttons 100px, tags/pills 9999px, inner mock cards 12-16px, code window 16px.
- **Shadow:** none on cards. Only exception: `0 0 10px rgba(0,0,0,.1)` on floating mini UI mocks inside illustrations.
- **Borders:** 1px solid Ash everywhere.

---

## 5. Motion System

### 5.1 Principles
1. **Slow, smooth, continuous.** Ambient loops 3-24s. UI transitions 200-500ms.
2. **Ease out, not spring.** No overshoot, no bounce.
3. **Motion explains the product.** Data moves left → right, source → hub → destination. Always that direction.
4. **Hover = a wash, not a lift.** Hover changes color/opacity/translate by a few px. Never scale cards, never add shadows.
5. **One focal animation per viewport.**
6. **Respect `prefers-reduced-motion`**: stop loops, show final static state, keep opacity fades only.

### 5.2 Motion tokens `[estimated]`

```css
:root {
  --ease-out: cubic-bezier(.22, 1, .36, 1);     /* default */
  --ease-in-out: cubic-bezier(.65, 0, .35, 1);  /* loops, glows */
  --dur-fast: 200ms;     /* hover color, arrow nudge */
  --dur-base: 400ms;     /* accordion, wash fade */
  --dur-slow: 800ms;     /* scroll reveal */
  --dur-ambient: 4s;     /* glow breathing */
  --stagger: 80ms;       /* sibling reveal offset */
}
```

### 5.3 Animation catalog

#### M1 · Hero + announcement `[observed static / recommended entrance]`
- Black announcement bar: text left-center, white-outline pill "READ THE BLOG", × at far right. Dismiss: height collapses to 0 over 300ms, page content slides up.
- Hero headline (80px serif, centered, two lines): `[recommended]` on load, each line fades up 16px → 0 over 800ms ease-out, 100ms stagger. Subtext follows, then the CTA.
- Hero CTA: Off-Black pill "START FREE TRIAL".

#### M2 · Living pipeline diagram (hero centerpiece) `[observed]`
Sits directly under the hero CTA, full container width, ~480px tall. Left → hub → right.

**Layout**
- **Left column, 7 source pills** (stacked, 16px gap): ANY SOURCE, CLOUD LOGS, VULNERABILITIES, IAM ACTIVITY, EDR ALERTS, SAAS AUDIT LOGS, ASSET INVENTORY. Pills are staggered horizontally (alternating ±24px offset) so the column has a gentle zigzag. Each pill: Parchment fill, 1px Ash border, 12px icon + 14px uppercase mono.
- **Center hub:** a rounded diamond (rotated 45° square, 24px radius, white-parchment fill, soft inner border) with four mono labels at its corners: INGEST (left), REDUCE (top), ROUTE (right), NORMALIZE (bottom). In its middle a **dotted circle mark** (≈20 dots, 2px each, forms a ring).
- **Glow:** large blurred mint-green radial (≈320px, blur 60px) behind the hub, with a faint gold/yellow tint at the bottom edge.
- **Right column, 5 destination pills:** SIEM, CLOUD STORAGE, XDR, DATA LAKE, ANY DESTINATION. Same pill style but with a **green-tinted border and text** (`--signal-green` at ~60%).
- **Lines:** thin (1px) Ash curved bezier paths. Left paths converge into the hub's left edge (a fan, like a funnel). Right paths fan out from the hub to each destination.

**Behavior (all looping, independent timers)**
1. **Packets on input lines.** Small chips travel along each left path toward the hub: a red triangle chip `ALERTS`, an amber diamond `EVENT`, a slate shield `FINDING`. Each is a 12px icon + 10px uppercase label, tiny pill, white fill, 1px Ash border. They fade in near the source pill (opacity 0 → 1 in first 10% of the path), travel ~3-4s with ease-in-out, and fade out as they reach the hub. Spawn randomly every 0.6-1.4s, max ~6 on screen.
2. **Red streaks.** As packets enter the hub, short red (`--signal-alert`) gradient streaks overlay the convergence zone on the left lines (dash segments ~40px long, 1.5px, with glow). They flicker, not pulse.
3. **Hub breathing.** Glow scale 1 → 1.12 and opacity .7 → 1, 4s ease-in-out alternate infinite. The dotted circle rotates 360° every ~24s linear. Optionally the four labels dim/brighten in sequence (INGEST → NORMALIZE → REDUCE → ROUTE, 1s each).
4. **Output streaks.** On the right paths, bright green gradient segments (`--signal-green`, 2px, ~60px long) travel hub → destination (1.6-2.4s). When a streak reaches a destination pill, the pill's border/text flashes green for ~900ms (a small `EVENT`/`ALERT` chip with a green check may appear beside the ROUTE label near the hub).
5. **Scroll interaction.** Normal scroll, not pinned. The CTA button slides under the sticky nav (see M3).
6. **Mobile (<768px):** collapse to a vertical flow (sources on top, hub, destinations below) or show 3 sources / 3 destinations only. Keep packets.

#### M3 · Sticky navigation `[observed]`
- Position sticky/fixed under the announcement bar. Transparent background with **backdrop-filter: blur(12px)**: content that scrolls underneath (buttons, headings) is visibly softened/ghosted behind the nav, never cut off sharply.
- Left: wordmark `monad` + dotted-circle mark. Center-left: PLATFORM, SOLUTIONS ⌄, INTEGRATIONS, RESOURCES ⌄, ABOUT US ⌄ (18px uppercase mono). Right: LOGIN › (Off-Black pill), GET A DEMO › (Lake Blue pill).
- **Active page link is dimmed** (Smoke / 45% opacity), others full Off-Black.
- Hover: link opacity .6 → 1 or underline draws left→right (200ms).
- Dropdown chevrons rotate 180° when open. `[recommended]` panel: Parchment, 1px Ash, 24px radius, fades + translateY(-8px → 0) in 200ms.

#### M4 · Logo marquee `[observed]`
- Label above: `TRUSTED BY SECURITY TEAMS AT` (12px mono, Smoke).
- Single row of logos in **their native colors** (Lambda black, Upstart teal, Ironclad black, Saviynt black, Greenlight mint-green, etc.). They are not desaturated.
- Infinite horizontal scroll, right → left, linear, ~40s per loop. Last logo is clipped by the container's right edge (use a mask fade, 48px, on the right).
- Pause on hover `[recommended]`.

#### M5 · "How Monad Works" bento `[observed]`
- Section heading: 40px serif, left-aligned. Grid: one narrow card (Managed Data Pipelines) + one wide card (In-flight Data Transforms), then wide card (Rule-Based Data Routing) + wide card (Deploy Your Way), 16px gap, 40px radius, 1px Ash border.
- Each card has a 20px mono icon top-left, a 24px serif title, 16px Graphite mono description, and a live illustration:
  - **Managed Data Pipelines:** vertical node graph on a red→lavender→blue gradient column. White mini-nodes (`Cloudtrail-EU-W1 · AWS Cloudtrail`), connector rails, blue chips `Always`, `OR`, nodes `Drop Noise`, `Flatten`, branching to `Splunk-EU` and `S3-ML-Datasets`. Animation: a small dot travels down the rail, nodes get a 1px blue ring as it passes.
  - **In-flight Data Transforms:** a squarish gradient shape (periwinkle top → coral bottom, notched sides) with a dotted-circle spinner in the middle, green blurred glow behind. Small shapes (hexagon, pentagon, triangle outlines; blue, orange and brown filled circles) **drift slowly** in orbit-like paths around it, 8-14s loops, ±12px.
  - **Rule-Based Routing:** mint/sky gradient background, white "Current rules" mock panel with code-style chips (`ip_address`, `192.168.1.1`), a trash icon, and logic chips `Always / AND / OR`. Rows fade in one-by-one; last row fades out at the bottom (mask).
  - **Deploy Your Way:** three overlapping white mini-cards (SaaS, Hybrid, On-Premises), each with a blue circular icon, a green check badge top-right and 2-3 tag chips. On hover they fan out 8px and the dashed connector lines draw.
- Scroll reveal on each card (see M10).

#### M6 · Integrations card `[observed]`
- Periwinkle Mist, 40px radius, full-width, ~520px tall. Left: 40px serif "Connect Everything, Effortlessly", mono body, black pill "EXPLORE INTEGRATIONS ›".
- Right: **vertical infinite scroll** of integration rows (round icon chip + 28px serif-ish name): OpenAI Codex, Slack, Anthropic, Syslog, Cloudflare, Vercel, ServiceNow, Salesforce, ... Names are muted (opacity ~.55); the item nearest the vertical center is highlighted (opacity 1, slight x-offset -8px). Top and bottom edges fade via mask.
- Behind the list: concentric chevron/angle outline lines (`<` shapes) in white at ~35% opacity, offset left of the list.
- Coral/pink glow on the right edge of the card; soft gradient at the card's top-right.
- Loop ~30s linear. Rows alternate horizontal indent (±16px) to feel hand-placed.

#### M7 · Feature cards with washes `[observed]`
- 2×2 grid, 40px radius, 1px Ash. Corner wash described in §2. Icon (20px) top-left, serif 24px title, mono 16px body.
- Hover `[recommended]`: wash opacity +20% and drifts 12px toward the cursor (parallax), 400ms ease-out. Border stays Ash.

#### M8 · FAQ accordion `[observed]`
- Rows: 40px vertical padding, bottom border only, 24px serif question, chevron ↓ at right.
- **Hover:** a horizontal gradient wash fades in behind the row (peach/orange from left to transparent; mint-green on some rows; blue on others), 400ms. The row's rounded ends (≈12px) are visible; the wash doesn't touch the borders.
- Open: chevron rotates 180° (300ms), answer expands with height + opacity (400ms ease-out), body text 16px Graphite mono, max-width ~720px.
- Only one row open at a time `[recommended]`.

#### M9 · CTA banner + footer `[observed]`
- Card: 40px radius, 1px Ash border, Parchment fill, huge blurred gradient glow rising from the bottom edge (Crimson `#f37a0a` → Gold, with gold glow at the top edge too). Serif 48px centered title "Ship your first pipeline in minutes.", two buttons below.
- Footer: monad logo left, "FOLLOW US ON:" + LinkedIn icon. Four link columns (PLATFORM, SOLUTIONS, RESOURCES, ABOUT) with 12px Smoke uppercase headers and 14px Off-Black links. **Live local time** at bottom right of columns: `12:28 GMT+5:30 AT YOUR LOCATION`, updating each minute. Bottom row: © 2026 Monad. All rights reserved. + legal links.

#### M10 · Scroll reveal `[recommended]`
- IntersectionObserver, threshold .15, once. Elements start `opacity: 0; transform: translateY(24px)`, transition 800ms ease-out. Siblings stagger 80ms. Illustrations start their loops only when visible (pause when offscreen to save CPU).

#### M11 · Product page hero: wireframe ellipsoid `[observed]`
- Left: 40px serif "A Smarter Way to Manage Security Data", mono subtext, Off-Black pill "TRY MONAD TODAY".
- Right: a **wireframe sphere built from ~9 concentric ellipses** (all same height, varying widths, 1px Off-Black strokes) that converge at top and bottom poles, with a blue (`#9fb4f0`) radial glow behind. A dotted-circle mark sits at center.
- **Orbiting dots** (6-7, 10-14px: orange `#f37a0a`, green `#2fb36d`, tan `#d9c98f`, brown `#8a5a3b`) travel along the ellipse paths at different speeds (8-20s), some moving up, others down. The whole figure sways ~±3° on Y (pseudo-3D) `[estimated]`.

#### M12 · Embedded page `[observed]`
- Orange mono eyebrow `MONAD EMBEDDED`, 64px serif "Ship hundreds of integrations, instantly.", mono body.
- Right: white mock card "Connect your data" with `LIVE` green pill, grid of connector tiles (Okta System Log, GitHub Audit, CrowdStrike FDR, AWS CloudTrail, Cloudflare, Wiz), each with a `SOURCE` green tag and a `Connect` ghost button (becomes `● Connected` green).
- **Step cards** (`STEP 02`): left text column + dark code window (Code Dark, 16px radius, macOS dots, tabs `CODE` / `EXAMPLE`, filename chip `CONNECTORS.TS`). Syntax: comments gray `#7d7d85`, keywords coral `#ff9473`, strings mint `#a7fccd`, identifiers off-white `#f6f3f1`. Inline code in text: Off-Black text on `#ece8e5` chip, 6px radius. Copy button inside terminal snippet.
- Code lines reveal with a typewriter or 30ms-stagger fade `[recommended]`.

#### M13 · Buttons & links `[recommended]`
- Primary/secondary pills: hover background shifts ±6% lightness, trailing `›` nudges 3px right, 200ms. Active: scale .98.
- Text links with arrow: arrow translateX 4px on hover.
- Focus ring: 2px Lake Blue, 2px offset.

#### M14 · About page `[observed]`
- 64px serif "Our Story" centered, followed by a rounded (24-40px) team photo, the only photography on the site.

---

## 6. Components

### Buttons
| Variant | Fill | Text | Border | Notes |
|---|---|---|---|---|
| Primary Blue | `#2b59d1` | white | none | Nav "GET A DEMO ›". 14px mono uppercase, 16px 28px padding, 100px radius, ~44px tall. |
| Primary Black | `#242424` | `#f6f3f1` | none | Hero "START FREE TRIAL", "LOGIN ›", "TRY MONAD TODAY", "EXPLORE INTEGRATIONS ›". |
| Ghost | transparent | `#242424` | 1px `#242424` | Secondary actions. |
| Pill (tiny) | transparent | white | 1px white | "READ THE BLOG" on black bar. 12px uppercase. |

> Hierarchy rule: **one blue button per viewport** (nav demo). Heroes use black.

### Pipeline node pill
Parchment fill, 1px Ash border (green-tinted for destinations), 9999px radius, 12px 20px padding, 12px icon + 14px uppercase mono, text Off-Black.

### Packet chip
Same pill, 10px uppercase text, 6px 8px padding, 12px colored icon (red triangle / amber diamond / slate shield), white fill.

### Logic chip (illustrations)
`#e8eefc` fill, 1px `#2b59d1` at 40%, 6px radius, 12px Lake Blue mono text with link icon (`Always`, `AND`, `OR`).

### Feature card
Parchment (or transparent), 1px Ash, 40px radius, 40px padding, corner wash, 20px mono icon, 24px serif title, 16px Graphite mono body.

### Periwinkle card
`#cfdaf5`, 40px radius, 40px padding, no border, gradient glow right edge.

### FAQ row
See M8.

### Eyebrow
12-14px uppercase mono, Smoke (Crimson on product pages), tracking -0.02em.

---

## 7. Do's and Don'ts

### Do
- Serif 400 for every heading; mono for everything else.
- Parchment canvas; hairline Ash borders; 40px card radius; 100px button radius.
- One blue button per viewport; black pills elsewhere.
- Use pastel washes as blurred, low-opacity atmosphere behind content.
- Keep the diagram flow direction left → right; use green only for "delivered", red only for "alert".
- Keep partner logos in native colors.
- Honor `prefers-reduced-motion`.

### Don't
- No bold headings, no sans-serif body, no pure white page background.
- No drop shadows on cards; no hover lifts or scale-ups on cards.
- No bounce/spring easing; no autoplay animation faster than ~1s per cycle.
- No sharp-edged gradients; blur or fade every wash.
- No new accent colors outside the palette and signal colors.
- Don't animate layout properties (width/height/top/left) for loops. Use `transform` and `opacity` only (accordion height is the exception).

---

## 8. Reference Implementation Snippets

### 8.1 CSS variables

```css
:root {
  --color-parchment:#f6f3f1; --color-off-black:#242424; --color-ink:#000;
  --color-graphite:#4e4d4d;  --color-smoke:#797776;    --color-ash:#cecac8;
  --color-lake-blue:#2b59d1; --color-periwinkle-mist:#cfdaf5; --color-sky-blue:#a0b5eb;
  --color-mint:#a7fccd; --color-coral:#ff9473; --color-gold:#ecda98; --color-crimson:#f37a0a;
  --signal-green:#34c77b; --signal-alert:#e5484d; --signal-event:#f5b324; --signal-finding:#7d8aa6;
  --radius-card:40px; --radius-btn:100px; --radius-pill:9999px;
  --page-max:1432px; --pad-card:40px;
  --ease-out:cubic-bezier(.22,1,.36,1); --ease-in-out:cubic-bezier(.65,0,.35,1);
}
body { background:var(--color-parchment); color:var(--color-off-black);
       font-family:var(--font-mono); font-size:16px; line-height:1.35; letter-spacing:-.025em; }
h1,h2,h3 { font-family:var(--font-serif); font-weight:400; letter-spacing:-.02em; line-height:1.2; }
```

### 8.2 Sticky nav with backdrop blur

```css
.nav { position:sticky; top:0; z-index:50; height:80px; display:flex; align-items:center;
  background:rgba(246,243,241,.55); backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px); }
.nav a[aria-current="page"] { opacity:.45; }
```

### 8.3 Scroll reveal

```js
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
}, { threshold: .15 });
document.querySelectorAll('[data-reveal]').forEach((el, i) => {
  el.style.transitionDelay = `${(i % 4) * 80}ms`; io.observe(el);
});
```
```css
[data-reveal]{ opacity:0; transform:translateY(24px); transition:opacity .8s var(--ease-out), transform .8s var(--ease-out); }
[data-reveal].in{ opacity:1; transform:none; }
```

### 8.4 Marquees (horizontal and vertical)

```css
.marquee{ overflow:hidden; mask-image:linear-gradient(90deg,#000 85%,transparent); }
.marquee-track{ display:flex; gap:64px; width:max-content; animation:slide-x 40s linear infinite; }
.marquee:hover .marquee-track{ animation-play-state:paused; }
@keyframes slide-x{ to{ transform:translateX(-50%); } }  /* duplicate the logo set once inside the track */

.vmarquee{ height:420px; overflow:hidden;
  mask-image:linear-gradient(180deg,transparent,#000 20%,#000 80%,transparent); }
.vmarquee-track{ display:flex; flex-direction:column; gap:20px; animation:slide-y 30s linear infinite; }
@keyframes slide-y{ to{ transform:translateY(-50%); } }
```

### 8.5 Pipeline diagram (core engine)

```html
<svg id="pipe" viewBox="0 0 1432 480" role="img" aria-label="Data flowing from sources through Monad to destinations">
  <defs>
    <radialGradient id="hubGlow"><stop offset="0" stop-color="#a7fccd" stop-opacity=".85"/><stop offset="1" stop-color="#a7fccd" stop-opacity="0"/></radialGradient>
    <linearGradient id="greenStreak" x1="0" x2="1"><stop offset="0" stop-color="#34c77b" stop-opacity="0"/><stop offset="1" stop-color="#34c77b"/></linearGradient>
  </defs>
  <circle class="hub-glow" cx="716" cy="240" r="170" fill="url(#hubGlow)"/>
  <g id="paths"></g>   <!-- bezier lines, generated -->
  <g id="packets"></g> <!-- animated chips, generated -->
  <!-- hub diamond, labels and dotted ring are static markup placed at (716,240) -->
</svg>
```
```js
const NS = 'http://www.w3.org/2000/svg';
const HUB = { x: 716, y: 240 };
const sources = [90, 140, 190, 240, 290, 340, 390].map(y => ({ x: 215, y }));   // right edge of source pills
const dests   = [110, 175, 240, 305, 370].map(y => ({ x: 1215, y }));             // left edge of destination pills
const curve = (a, b) => { const dx = (b.x - a.x) * .5; return `M${a.x},${a.y} C${a.x+dx},${a.y} ${b.x-dx},${b.y} ${b.x},${b.y}`; };

const paths = document.getElementById('paths');
const make = (d, cls) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); paths.append(p); return p; };
const inPaths  = sources.map(s => make(curve(s, { x: HUB.x - 70, y: HUB.y }), 'line'));
const outPaths = dests.map(d => make(curve({ x: HUB.x + 70, y: HUB.y }, d), 'line out'));

// Packets: HTML chips positioned along a path with offset-path (Chrome/Safari/Firefox support it).
function spawnPacket(path, kind) {
  const chip = document.createElement('div');
  chip.className = `packet ${kind}`; chip.textContent = kind.toUpperCase();
  chip.style.offsetPath = `path("${path.getAttribute('d')}")`;
  document.getElementById('stage').append(chip);
  chip.animate(
    [{ offsetDistance:'0%', opacity:0 }, { opacity:1, offset:.12 }, { opacity:1, offset:.85 }, { offsetDistance:'100%', opacity:0 }],
    { duration: 3200 + Math.random()*800, easing:'ease-in-out' }
  ).onfinish = () => chip.remove();
}
const kinds = ['alerts','event','finding'];
setInterval(() => spawnPacket(inPaths[Math.random()*inPaths.length|0], kinds[Math.random()*3|0]), 900);

// Output streaks + destination activation
function streak(i) {
  const p = outPaths[i], len = p.getTotalLength();
  p.style.strokeDasharray = `60 ${len}`;
  p.animate([{ strokeDashoffset: 60 }, { strokeDashoffset: -len }], { duration: 2000, easing:'ease-in-out' })
   .onfinish = () => { const el = document.querySelectorAll('.dest')[i]; el.classList.add('active'); setTimeout(() => el.classList.remove('active'), 900); };
}
setInterval(() => streak(Math.random()*outPaths.length|0), 1100);
```
```css
.line{ fill:none; stroke:var(--color-ash); stroke-width:1; }
.line.out{ stroke:url(#greenStreak); }
.hub-glow{ transform-origin:716px 240px; animation:breathe 4s var(--ease-in-out) infinite alternate; }
@keyframes breathe{ from{ transform:scale(1); opacity:.7; } to{ transform:scale(1.12); opacity:1; } }
.hub-ring{ animation:spin 24s linear infinite; transform-origin:center; }
@keyframes spin{ to{ transform:rotate(360deg); } }
.packet{ position:absolute; font:10px/1 var(--font-mono); text-transform:uppercase; padding:6px 8px;
  background:#fff; border:1px solid var(--color-ash); border-radius:9999px; offset-rotate:0deg; }
.dest{ border-color:rgba(52,199,123,.6); color:#1f8f5a; transition:background .3s, border-color .3s; }
.dest.active{ background:rgba(167,252,205,.45); border-color:var(--signal-green); }
```

### 8.6 Wireframe ellipsoid with orbiting dots

```js
const svg = document.getElementById('globe'), cx = 200, cy = 200, R = 180, N = 9;
for (let i = 0; i < N; i++) {
  const rx = R * Math.cos((i / (N - 1)) * Math.PI / 2 * .98 + .02);   // widths from full to near-zero
  [[-1],[1]].forEach(([s]) => {                                       // mirror for left/right
    const e = document.createElementNS(NS, 'ellipse');
    Object.entries({ cx, cy, rx: Math.max(rx, 4), ry: R, fill:'none', stroke:'#242424', 'stroke-width':1 }).forEach(([k,v]) => e.setAttribute(k, v));
    svg.append(e);
  });
}
// Dots: <circle><animateMotion dur="14s" repeatCount="indefinite" path="M... (ellipse path)"/></circle>, vary dur 8-20s and direction.
```
```css
#globe{ filter:drop-shadow(0 0 0 transparent); animation:sway 12s var(--ease-in-out) infinite alternate; }
@keyframes sway{ from{ transform:perspective(900px) rotateY(-4deg); } to{ transform:perspective(900px) rotateY(4deg); } }
.globe-glow{ background:radial-gradient(closest-side,#9fb4f0 0%,rgba(159,180,240,0) 70%); filter:blur(30px); }
```

### 8.7 FAQ hover wash + accordion

```css
.faq-row{ position:relative; padding:40px 0; border-bottom:1px solid var(--color-ash); cursor:pointer; }
.faq-row::before{ content:""; position:absolute; inset:8px -16px; border-radius:16px; opacity:0;
  background:linear-gradient(90deg,rgba(255,148,115,.35),rgba(255,148,115,0) 70%); transition:opacity .4s var(--ease-out); }
.faq-row:nth-child(3n+2)::before{ background:linear-gradient(90deg,rgba(167,252,205,.45),rgba(167,252,205,0) 70%); }
.faq-row:hover::before{ opacity:1; }
.faq-row .chev{ transition:transform .3s var(--ease-out); } .faq-row[open] .chev{ transform:rotate(180deg); }
.faq-a{ display:grid; grid-template-rows:0fr; transition:grid-template-rows .4s var(--ease-out), opacity .4s; opacity:0; }
.faq-row[open] .faq-a{ grid-template-rows:1fr; opacity:1; } .faq-a > div{ overflow:hidden; }
```

### 8.8 Reduced motion

```css
@media (prefers-reduced-motion: reduce) {
  *,*::before,*::after{ animation-duration:.001ms !important; animation-iteration-count:1 !important; transition-duration:.001ms !important; }
  [data-reveal]{ opacity:1; transform:none; }
}
```

---

## 9. Page Blueprint (home)

1. Announcement bar (black, dismissible)
2. Sticky nav
3. Hero: 80px serif two-line headline, 20px mono subtext (max-width 640px), black CTA
4. Living pipeline diagram (M2)
5. Logo marquee (M4)
6. "How Monad Works": 4-card bento (M5)
7. Periwinkle "Connect Everything, Effortlessly" card with vertical marquee (M6)
8. 2×2 "Why Monad" feature cards with corner washes (M7)
9. "Frequently Asked Questions" accordion (M8)
10. Gradient CTA banner "Ship your first pipeline in minutes." (M9)
11. Footer with live local time (M9)

Section vertical rhythm: 160-216px between sections, 40px between a section title and its content.

---

## 10. Agent Prompt Guide

**Quick reference:** text `#242424` · bg `#f6f3f1` · border `#cecac8` · primary action (nav) `#2b59d1` · hero CTA `#242424`.

Example prompts:

1. *Hero:* "Parchment background. Centered two-line headline in Newsreader 80px/1.2, weight 400, `#242424`, tracking -1.6px. Below it, 20px JetBrains Mono `#4e4d4d`, max-width 640px, centered. One Off-Black pill button 'START FREE TRIAL', uppercase 14px mono, 100px radius, 16px 32px padding. Stagger fade-up on load (800ms, 100ms apart)."
2. *Feature card:* "1px solid `#cecac8`, 40px radius, 40px padding, no shadow. A blurred orange-to-gold radial wash in the top-left corner (60px blur, 45% opacity). 20px icon, 24px serif title, 16px Graphite mono body. On hover the wash brightens and drifts 12px toward the cursor."
3. *Pipeline diagram:* see §5.3 M2 and §8.5.
4. *Integrations card:* "`#cfdaf5` card, 40px radius. Right half: vertical infinite scroll of integration chips with top/bottom mask fades, center item highlighted."
5. *FAQ row:* see §8.7.

---

## 11. Quality Checklist (self-review before shipping)

- [ ] No pure white page background; no bold headings; no card shadows.
- [ ] Only one blue button in the viewport.
- [ ] Pipeline diagram loops smoothly, flows left → right, respects reduced-motion.
- [ ] All loops pause when offscreen.
- [ ] Marquee seams are invisible (content duplicated exactly once).
- [ ] FAQ hover wash and chevron rotation work, keyboard-accessible (`<details>` or `aria-expanded`).
- [ ] Contrast: body text ≥ 4.5:1 on Parchment; Smoke only for non-essential labels.
- [ ] Layout holds at 1440, 1024, 768, 390px widths; diagram degrades gracefully.
- [ ] Lighthouse performance ≥ 90 (animate transform/opacity only).
