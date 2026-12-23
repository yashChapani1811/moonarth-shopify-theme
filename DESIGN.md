# Dazzluxe Jewellery: theme design system

## Brand
Fine jewellery designed in India and made to order: lab-grown diamonds, moissanite and solid gold, shipped worldwide. The site should feel like a quiet showroom. Photographs carry the drama, everything around them stays calm.

## Thesis
Deep burgundy and cream, a book-like serif, and one strict left edge. If a page needs a box, a gradient or a second accent colour to look finished, the layout is wrong.

## Colour
| Token | Value | Use |
| --- | --- | --- |
| `--mn-wine` | #2A070C | Text, primary buttons, dark bands, footer |
| `--mn-cream` | #DDC8B3 | Button on dark, rules, text on dark |
| `--mn-ivory` | #FFFDFA | Page background, headings on dark |
| `--mn-ivory-light` | #F8F2EA | Alternate section background |
| `--mn-line` | #E6D9CB | Hairlines, field borders |
| `--mn-wine-light` | #7A2E38 | Icons and small accents on light |

Dark bands are solid wine. No gradients except the shade behind text on a photo. Never put `--mn-wine-light` text on wine.

## Typography
- Headings: Newsreader, weight 400. Body and interface: Figtree, 400 and 500.
- Title or sentence case. No all-caps headings, no wide tracking.
- H1 `--mn-h1`, H2 `--mn-h2`, H3 `--mn-h3` (2.1rem). Body 1.6rem, never below 1.4rem.
- Text blocks stop at about 65 to 70 characters.

## Layout
- One rail: `--mn-rail` 144rem with `--mn-gutter` 4rem (2rem below 990px). Every section starts on the same left edge.
- Section headings are left aligned. Only text over a full photo may be centred.
- Section padding is `--mn-space`. Two neighbours on the same background share one gap.
- Alternate ivory, cream and at most a few wine bands per page.

## Components
- Buttons: 5.2rem tall, 4px corners, sentence case. One filled and one outlined at most.
- Card lists: a hairline on top, no frame, no fill.
- Category cards: 3:4 photo with the name on it. Four across with arrows on desktop, two across on mobile.
- Product cards: square photo, name in Figtree, price in medium weight.
- FAQ and forms: heading in the left 4 columns, content in the right 8.
- Tables: ruled, no filled header. Our own column is tinted.

## Motion
200 to 250ms ease on hover. Small rise on scroll. All of it is off under `prefers-reduced-motion`.

## Files
`assets/mn-system.css` loads last and holds these rules. Change tokens there or in `assets/moonarth.css` before writing page-specific styles.
