# Progwise website

Read the [design guidelines](DESIGN.md) before changing the website. Ask Michael before changing the logo, typography, colours or established visual style.

English and German pages for Progwise custom software development. Built with Astro and deployed to www.progwise.net by the existing GitHub Pages workflow.

For custom software content, follow the [editorial guidance](AGENTS.md). Customers control their software from day one and can continue developing it with their own AI tools or experts of their choice.

## Development

Use Node.js 22 and run `npm ci`, then `npm run dev`.

## Verification

Run `npm run build`. The static output is written to `dist/`.

The English (`/`) and German (`/de/`) routes use the shared component src/components/Home.astro and src/styles/global.css. Both pages explain the development process, AI responsibilities and customer independence.

## Appointments

Both languages use the same two public Google Calendar schedules in `src/components/Home.astro`. Each CTA opens the booking page for its audience in a new tab. Edit availability, questions and reminders in Google Calendar. If a schedule is replaced, update its public link and verify the booking title before deploying. Workshop registrations stay on Luma.

## Workshops

The English workshop series remains available at `/workshops/` via `src/pages/workshops.astro`. The homepage share image is `public/progwise.png`. All three routes share `src/components/Header.astro` and `src/styles/global.css`.

The sessions of the series are in `src/data/sessions.ts`, one entry each: date, title, who it is for, and where people register. Sessions before the current date in Berlin show “Session ended.” in place of registration. The date is checked at build time and on page load. An upcoming session without `registrationUrl` is listed with "Registration opens soon". A session with a `price` gets "Book a seat" and the price on its link; payment itself is taken where people register. What the page says about cost follows the entries: while no session has a price, the top of the page says the sessions are free; once one has, that sentence goes and every session says "Free" or its price.

`public/series.png` is the image shown when the workshop page is shared as a link.

A push to `main` triggers production deployment. Repository history contains the previous website.
