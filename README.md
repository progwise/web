# Progwise website

Read the [design guidelines](DESIGN.md) before changing the website. Ask Michael before changing the logo, typography, colours or established visual style.

English and German pages for Progwise custom software development. Astro and the booking API run together on Hetzner Docker Swarm behind Cloudflare. See the [operations guide](ops/README.md) for deployment, recovery and monitoring.

For custom software content, follow the [editorial guidance](AGENTS.md). Customers control their software from day one and can continue developing it with their own AI tools or experts of their choice.

## Development

Use Node.js 22 and run `npm ci`, then `npm run dev`.

## Verification

Run `npm run build`. The static output is written to `dist/`.

The English (`/`) and German (`/de/`) routes use the shared component src/components/Home.astro and src/styles/global.css. Both pages explain the development process, AI responsibilities and customer independence.

The build writes a sitemap to `dist/sitemap-index.xml`, and `public/robots.txt` points to it. When you mark a page `noindex`, also add its path to `noindex` in `astro.config.mjs`.

## Appointments

The [booking service](BOOKING.md) runs with the site in Docker. The separate GitHub Pages fallback links to the production booking form. Both builds use Luma for workshop registration.

## Workshops

The English workshop series remains available at `/workshops/` via `src/pages/workshops.astro`. The homepage share image is `public/progwise.png`. All three routes share `src/components/Header.astro` and `src/styles/global.css`.

The sessions of the series are in `src/data/sessions.ts`, one entry each: date, title, who it is for, and where people register. Sessions before the current date in Berlin show “Session ended.” in place of registration. The date is checked at build time and on page load. An upcoming session without `registrationUrl` is listed with "Registration opens soon". A session with a `price` gets "Book a seat" and the price on its link; payment itself is taken where people register. What the page says about cost follows the entries: while no session has a price, the top of the page says the sessions are free; once one has, that sentence goes and every session says "Free" or its price.

`public/series.png` is the image shown when the workshop page is shared as a link.

## Operations

After checks pass on the current `main` commit, GitHub Actions publishes an image to GHCR and updates the production web service. Infrastructure changes require a separate operator rollout. The GitHub Pages workflow still builds the static fallback.

- [Architecture and incident checks](ops/README.md)
- [Provisioning, releases and rollback](ops/DEPLOY.md)
- [Backups, alerts and disaster recovery](ops/RECOVERY.md)
- [Service dependencies, costs and credential rotation](ops/ACCESS.md)
