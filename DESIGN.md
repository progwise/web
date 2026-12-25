# Progwise website design guidelines

Preserve the Progwise identity across the English and German homepages, booking pages and workshops. A request to rewrite copy, fix navigation or add a page does not grant permission to redesign the brand.

**Ask Michael before changing the logo, fonts, colours or established visual style.** Describe the proposed change and why it is needed. If a design decision is unclear, keep the current treatment while working on the rest of the task. Once a change is approved, update this guide and the shared implementation together.

## Logo

Use the [shared header](src/components/Header.astro) everywhere. The logo links to the homepage and stays the same size on phones and desktops.

| Element | Specification |
| --- | --- |
| Planet | [Original SVG](public/planet-progwise.svg), 1.3em wide (28.6px), natural aspect ratio |
| Wordmark | Lowercase **progwise**, Outfit, 22px, weight 600 |
| Letter spacing | −0.01em (−0.22px) |
| Colour | `#24292f` on white |
| Alignment | Vertically centred with 9px between planet and wordmark |

Preserve the planet geometry. Use brand blue (#005bff) on white. Avoid extra spacing, artificial bolding, stretching or a hover underline on the wordmark. When the lettering looks wrong, check whether Outfit has loaded before adjusting sizes or spacing.

The homepage share image uses the unchanged blue planet centred on a white 1200 × 630 canvas. Workshops keeps its own series image.

## Typography and colour

Use [global.css](src/styles/global.css) for shared styles. Load DM Sans at weights 400, 500 and 600 and Outfit at 600. Use a generic sans-serif fallback while fonts load.

- Use DM Sans for headings, body copy, navigation, lists and links. Reserve Outfit for the wordmark.
- Use white (`#ffffff`) for the page and header, dark grey (`#24292f`) for text and blue (`#005bff`) for emphasis, actions and keyboard focus.
- Use #0046d6 for hovered primary actions, #0036ac for pressed actions, #f7f8fa for panels and #525e6c for secondary text. Use a light grey (`#d4dae1`) divider under the header. Keep the same heading hierarchy, spacing and section rules across pages.
- Use 18px body text on desktop and 17px on phones. Body text uses weight 400 and headings use 600. Keep long passages to approximately 60 characters per line where space allows.

## Navigation and layout

Open every external HTTP(S) link in a new tab with `target="_blank"` and `rel="noopener"`. This includes links in article text and links to other Progwise products such as pforte.dev. Internal navigation and language switches stay in the current tab.

- Use the sticky shared header. The logo links home. Solutions lists the three problems, followed by Live Workshops, verQ in a new tab and the language switch. Keep booking actions in the content beside the relevant offer. Workshop registration links to Luma from the workshop page.
- On solution pages underline the section in blue, check the current item in the menu and repeat its localized label above the main heading. Use the same labels on all screen sizes.
- Keep the header on one row. On mobile, group the navigation links in the menu and keep the language switch visible. Keep the header stationary during short page transitions. Respect reduced motion.
- Keep the skip link, visible keyboard focus and at least 44px of vertical tap area for mobile navigation links.
- Stack section headings above their content on narrow screens. Allow for longer German words. Avoid clipping, horizontal scrolling and overlapping links.

## Before opening or updating a pull request

1. Run `npm run build`, then run `python3 scripts/check-external-links.py` to check the rendered pages. Preview `/`, `/de/` and `/workshops/`.
2. Check desktop and phone widths, including 320px. Compare the logo with the approved version at the same zoom after fonts load.
3. Check section links, language switching, contact and workshop registration destinations. Verify keyboard navigation and readable text at increased zoom.
