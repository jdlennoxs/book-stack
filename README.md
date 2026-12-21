# Book Stack

A 3D visualisation of how much you've read: your finished books for a
year are stacked into a physical pile (with Rapier physics — they drop
in and settle), sized by real page counts, so the total height in
metres is the headline stat. Hover a book for its card, click to pin
it, and share a screenshot of the stack.

Book data comes from [Hardcover](https://hardcover.app) over GraphQL.
With no `?username=` the app falls back to the bundled dataset in
`src/BookData.tsx` (default user `jdlennoxs`).

## Live site & hosting

| | |
| --- | --- |
| **Production URL (public)** | https://bookstack.jdlennoxs.com |
| **Front door** | The `jdlennoxs.com` domain — the main site is hosted on Vercel and links here (as `?username=jdlennoxs`); the `bookstack` subdomain is the public entry point for this app |
| **Origin / hosting** | [Cloudflare Pages](https://pages.cloudflare.com/) — project `book-stack` (see `name` in `wrangler.toml`), served at https://book-stack.pages.dev |
| **Frontend** | Static Vite SPA, built to `dist/` |
| **Backend** | Cloudflare Pages Functions (`functions/[[path]].js`) — no separate server |
| **Cache / rate-limit store** | Cloudflare Workers KV namespace `BOOK_STACK_CACHE` (binding declared in `wrangler.toml`) |
| **Source** | This repo, `github.com/jdlennoxs/book-stack`, production branch `main` |

There is no GitHub Actions deploy workflow in this repo — deployment
is handled by Cloudflare Pages. The `bookstack.jdlennoxs.com`
subdomain (configured in DNS, outside this repo) `CNAME`s to the
Pages project, `book-stack.pages.dev`, so both URLs serve the same
deployment; `bookstack.jdlennoxs.com` is the one linked from
`jdlennoxs.com` and the one to share.

### What runs where

- **Static assets** — the built SPA in `dist/` is served by Pages.
- **`functions/[[path]].js`** — a catch-all Pages Function. Anything it
  doesn't handle falls through with `context.next()` to the static
  assets. It implements two same-origin-only endpoints (direct browser
  navigation and cross-origin fetches are rejected):
  - `GET /graphql?username=<name>` — proxies the Hardcover GraphQL
    query (`api.hardcover.app/v1/graphql`) using a server-side token,
    so the token never reaches the browser. Responses are cached in
    KV for 1 hour per username, with a KV-based rate limit of
    60 requests/minute.
  - `GET /image-proxy?url=<url>` — proxies book-cover images (with a
    24h `Cache-Control`, `Set-Cookie` stripped) so textures load
    without CORS problems. The frontend builds these URLs in
    `src/config.ts`.
- **Secrets** — `HARDCOVER_API_TOKEN` is set as a Pages environment
  variable in production (never committed). Locally it lives in
  `.dev.vars`, which is gitignored. If unset, the function sends an
  empty `Authorization` header.
- **Analytics** — PostHog, same EU project as astro-lane (406070).
  See the next section.

### Analytics (PostHog)

Ported from astro-lane's setup (`src/analytics/posthog.ts`): the
async snippet is loaded (no `posthog-js` bundle) and initialised
with exception autocapture and `posthog.logger` logs under the
service name `book-stack-web`, plus the usual `$pageview`
autocapture. It is skipped entirely on `localhost`, so local dev
never pollutes the production project.

Configuration is by environment variable (see `.env.example`):

- `VITE_POSTHOG_PROJECT_TOKEN` — the project's `phc_` token, the
  same value as astro-lane's `PUBLIC_POSTHOG_PROJECT_TOKEN`. Set it
  in Cloudflare Pages (Settings → Environment Variables →
  **Production**) for production; the token is publishable, so it
  ships in the built JS by design.
- `VITE_POSTHOG_HOST` — optional, defaults to
  `https://eu.i.posthog.com`.

If the token is missing on a production (main-branch) Cloudflare
build, the build **fails loudly** (`vite.config.ts` guard) rather
than silently deploying an app that captures nothing — the same
lesson astro-lane learned the hard way. Preview and local builds
stay permissive, and a missing token at runtime logs a console
error.

Events captured: `book_pinned` / `book_unpinned` (with book title
and id), `share_clicked` (year and stack height), and
`username_lookup_submitted` — the submitted username itself is
never sent.

### Deploying

Build the static site and publish it to the Pages project:

```bash
pnpm build
npx wrangler pages deploy dist --project-name book-stack
```

Requires Wrangler authentication (`wrangler login` or a
`CLOUDFLARE_API_TOKEN` environment variable).

## Local development

```bash
pnpm install
pnpm dev        # Vite only on http://localhost:5173
pnpm dev:all    # Vite + Pages Functions/KV emulation via Wrangler
```

`pnpm dev:all` runs
`wrangler pages dev --proxy 5173 --kv=BOOK_STACK_CACHE -- npm run dev`,
so `/graphql` and `/image-proxy` work locally. It reads
`HARDCOVER_API_TOKEN` from `.dev.vars` (create that file yourself;
see `wrangler.toml` for the KV binding). Plain `pnpm dev` serves the
UI but the two API endpoints above won't exist outside Pages.

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` | Vite dev server |
| `pnpm dev:all` | Wrangler Pages dev (Functions + KV) proxying Vite |
| `pnpm build` | `tsc -b && vite build` → `dist/` |
| `pnpm preview` | Preview the production build locally |
| `pnpm lint` | ESLint |
| `pnpm test` | Vitest unit tests |
| `npx playwright test` | Visual snapshot tests (`tests/visual.spec.ts`) against the dev server |

## URL parameters

- `?username=<name>` — show that Hardcover user's stacks (also set
  from the UI and written back to the URL).
- `?testPhysics=false` — disable physics (used by visual tests).
- `?testHeight=<metres>&testAngle=flat|isometric` — mock a stack of a
  given height/angle for screenshots and visual tests.

## Tech stack

React 19 + TypeScript + Vite, Tailwind CSS (via `@tailwindcss/vite`)
with DaisyUI components, Three.js via `@react-three/fiber` /
`@react-three/drei`, and `@react-three/rapier` for physics. The build
splits Three.js and Rapier into their own chunks (`manualChunks` in
`vite.config.ts`) because they're heavy.

## Project layout

```text
src/
  App.tsx               Main 3D view, state, hover/pin handling
  Book.tsx              One 3D book (spines/covers generated as textures)
  BookData.tsx          Bundled fallback dataset
  components/           CameraManager, BottomControls, TopOverlay,
                        ModernBookCard, BookGallery, YearlyBookPiles, ...
  utils/                Hardcover API client, book dimensions, camera math
functions/
  [[path]].js           Pages Function: /graphql + /image-proxy
wrangler.toml           Pages project name + KV binding
```

