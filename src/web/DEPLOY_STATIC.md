# HireLoop AI Landing Page — $0 Static Deployment Guide (`src/web/`)

This guide walks through verifying the production Vite build locally and deploying `src/web/` at **$0 cost** on Cloudflare Pages or GitHub Pages. `src/web/vite.config.js` already sets `base: './'`, so all asset paths work cleanly on both root domains and subpath URLs.

---

## 1. Local Production Build & Responsive QA

Run these commands inside `src/web/` before deploying or opening your PR:

```bash
cd src/web
npm install
npm run lint
npm run build
```

Verify that `src/web/dist/` contains:
- `dist/index.html`
- `dist/assets/*.css`
- `dist/assets/*.js`

To preview the production bundle locally across desktop (`1440px`), tablet (`768px`), and mobile (`375px`) viewports in Chrome DevTools:

```bash
npm run preview
```

---

## 2. Option A: Free Cloudflare Pages ($0 Tier — Recommended)

1. Sign in to [Cloudflare Pages](https://pages.cloudflare.com/) (free plan — unlimited static bandwidth).
2. Click **Create a project -> Connect to Git** and select **`unpaid-npc/hireloop-ai`**.
3. Select branch **`main`** (or **`dev`** for staging preview).
4. Configure build settings exactly as follows:
   - **Root directory:** `src/web`
   - **Framework preset:** `Vite` (or `None`)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables:** None required (zero secrets in `src/web/`!)
5. Click **Save and Deploy**. Cloudflare builds and publishes a live `https://<project>.pages.dev` URL automatically on every push.

---

## 3. Option B: Free GitHub Pages ($0 Tier)

Because `vite.config.js` already sets `base: './'`, `src/web/dist/` works directly under `https://<username>.github.io/hireloop-ai/` without changing any asset URLs.

### Quick GitHub Actions Setup (No Manual Upload)
1. In GitHub repo settings (`unpaid-npc/hireloop-ai`), open **Settings -> Pages** and set **Source** to **GitHub Actions**.
2. Once Parth approves a workflow (`.github/workflows/deploy-web.yml`) that runs `npm ci && npm run build` inside `src/web/` and uploads `src/web/dist` via `actions/upload-pages-artifact` + `actions/deploy-pages`, pushes to `main` publish automatically.

### Direct `dist/` Static Preview Upload (Alternative)
If deploying to a personal preview repository or Cloudflare Pages Direct Upload:
1. Run `npm run build` inside `src/web/`.
2. Drag and drop the generated **`src/web/dist/`** folder directly into **Cloudflare Pages -> Direct Upload** (or upload `dist/` contents to a static GitHub Pages branch).

---

## 4. Pre-Deployment Security & Branding Checklist

- Zero `.env` files, API keys, or backend secrets exist inside `src/web/`.
- Zero `.ts` / `.tsx` files or `tsconfig.json` exist inside `src/web/`.
- All interactive preview fields use 100% synthetic data (**Aarav Sharma**, fake email/resume only).
- `npm run lint` and `npm run build` both exit with code `0`.
