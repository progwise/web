# Progwise website

Single page for the workshop series "Code, Review, Release with AI: Who is in charge?" of Progwise Ltd, with a short note on verQ. Built with Astro and deployed to www.progwise.net by the existing GitHub Pages workflow.

## Development

Use Node.js 22 and run `npm ci`, then `npm run dev`.

## Verification

Run `npm run build`. The static output is written to `dist/`.

Content lives in `src/pages/index.astro` and styling in `src/styles/global.css`. The contact link uses the existing info@progwise.net address.

## Sessions

The sessions of the series are in `src/data/sessions.ts`, one entry each: date, title, who it is for, and where people register. A session without `registrationUrl` is listed with "Registration opens soon". A session with a `price` gets "Book a seat" and the price on its link; payment itself is taken where people register. What the page says about cost follows the entries: while no session has a price, the top of the page says the sessions are free; once one has, that sentence goes and every session says "Free" or its price.

`public/series.png` is the image shown when the site is shared as a link.

A push to `main` triggers production deployment. Repository history contains the previous website.
