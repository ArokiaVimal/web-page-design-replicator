# Building a page from the kit

Contents: Plan · Layout · Type · Colour · Header and footer · Fonts · Images · Interaction · Phones · What goes wrong · A kit for a team

## Plan

Write one sentence first: who arrives, from where, and the one thing they should do. Then list the sections. Next to each, note the section of the real site it is based on:

```
1 Hero            follows section 1 of the home page (dark, form on the right)
2 Customer logos  follows section 4 (small centred label, one row)
3 Three benefits  follows section 5 (three cards)
```

This is for a new page in an existing style. To rebuild one page with new content, follow its own sections in order (step 5A in `SKILL.md`).

If nothing on the site fits, build the section from existing parts: its cards, its grid, its heading style. Tell the user it is new.

Give the user a choice when the direction is open, such as two hero options. Do not ask about details the kit already answers.

## Layout

This is what people notice when a page feels "off", more often than colour.

- **Column width.** Use `--container` for most sections. Sites often use a narrower column for text and FAQs; the section table shows which width goes with which kind of section.
- **Space between sections.** "Space above" and "Space below" in the section table are the gaps you actually see, from the edge of the band to the content. `--section-pad` is the typical one. Use the figure from the section you are following if it differs.
- **Space inside a section.** Look in `data.json` at `layout.grids` (columns, item width, gaps), and measure heading to text to button in the section image. These gaps are usually smaller than instinct suggests.
- **Alignment.** The "Heading align" column shows whether headings are centred or left. Follow it for each kind of section. Left and right edges of neighbouring sections should line up.
- **Rhythm.** Note the order of backgrounds down the page (white, tinted, dark) and keep a similar pattern.

## Type

- Use `.t-display`, `.t-heading-1` and so on, or the matching variables. They change size on smaller screens already.
- One size often carries different weights in different sections. Check "Other combinations at large sizes" in `DESIGN.md` for the section you are following.
- Choose heading levels (`h1`, `h2`) by meaning, and the class by looks.
- Keep line length close to the original by copying the text block's max-width.
- Some sites have one font family per weight. `tokens.css` says so when this is the case. There, choose the family and leave `font-weight` alone; adding `bold` makes the browser fake a second, uglier bold.
- Copy the site's habits: sentence case or title case, full stops in headings or not, typical headline length.

## Colour

- Count how often the strong colour appears per screen on the original and do not exceed it.
- Text on a dark band needs the colours the site uses on its own dark bands. Check `colors.text` in `data.json`.
- `DESIGN.md` gives contrast figures. If the original falls below 4.5 for body text, use a darker shade already in the palette and mention it.

## Header and footer

For a page on the **same site**, visitors expect the identical header and footer. In order of preference:

1. Use the project's own header and footer files, include or component.
2. Rebuild them from the live page: structure, links and logo from `page.html`, measurements from the capture.
3. For a short campaign page, a reduced header with just the logo and one button, if the user agrees.

For a **different business**, keep the proportions and behaviour (height, sticky or not, menu position) with their own logo and links.

## Fonts

- **Same site:** use the site's font files (`--fonts`), or link them the way the site does.
- **Different business:** look up the licence. Fonts from Google Fonts and other open-licence fonts are fine to reuse. A commercial font (often seen as a hosted Adobe or Monotype file, or a foundry name) needs the user's own licence.
- **Substitutes:** choose one with similar letter width and x-height, set the same text in both, and adjust size or letter spacing until line breaks match. Name the substitute in the hand-over.

## Images

- Follow the treatment: ratio, corner radius, shadow, background shape, how products are shown.
- On the user's own site, reuse their approved images. Otherwise use images they supply or draw simple product visuals in HTML and SVG. An empty grey box is acceptable only as a labelled placeholder that you list at the end.
- Product mock-ups should look finished and hold believable content that is clearly sample data.
- Set width and height on images so the page does not jump while loading.

## Interaction

- `components.css` has the measured hover and focus styles. If no focus style was found, add a clear one in the site's link or primary colour, because keyboard users need it.
- Copy the site's motion speeds. If the site is still, keep the new page still. Respect `prefers-reduced-motion`.
- Forms: visible labels, correct input types, and a clear message after sending. Say plainly if a form is not connected to anything.

## Phones

Start from `RESPONSIVE.md`, or "Responsive behaviour" in `DESIGN.md`. They list the widths where the site changes and what changes there.

- **Use the site's breakpoints, and only those.** A page that changes at 960px on a site that changes at 1024px looks wrong on tablets.
- **Copy the kind of change.** If the site jumps from 56px to 44px, use steps. If the text slides with the window, use the `clamp()` in `tokens.css`.
- **Compare tables, menus and button rows one by one.** These are where sites differ most: a table may become cards or may scroll, and buttons may stay side by side or fill the width.
- **Look at `shots/390-full.jpg` too, when there is one.** Check anything scripts change, such as the menu, in a normal browser window.
- Touch targets should be at least 44px high, even when the site's own are smaller.

## What goes wrong

| It looks | Usual cause |
|---|---|
| Generic, like any template | Sections were invented instead of following real ones. Rounded cards, small pills and icon rows were added that the site does not use |
| Too loose or too tight | Section padding was guessed. Compare with "Space above" and "Space below" |
| Heavier or lighter text | Wrong family or weight, or the font file did not load. The checker reports a fallback font |
| Right colours but too loud | Strong colour on areas where the site uses white or a tint |
| Fine on desktop, broken on phones | Fixed widths. The checker reports sideways scrolling |
| Right on desktop and phone, wrong in between | Breakpoints were invented. The checker lists any the site does not have |

## A kit for a team

When several people will build pages for the same site, turn the kit into a small project they can share:

```
README.md        what it is and how to start
CLAUDE.md        rules for the assistant: read DESIGN.md, use tokens, never invent facts, run the check
assets/          tokens.css, fonts.css, components.css, fonts, logos
partials/        real header and footer, in one place
components/      one HTML file per section pattern (hero, logos, benefits, steps, FAQ, form...)
pages/           each new page in its own folder
style-guide.html
kit.json         for check_page.mjs
```

Build `components/` from the sections in `DESIGN.md`, with neutral text that describes what belongs there. Copy `scripts/` from this skill into the project so the check works without it. Only do this when asked, or when it is clear that many pages are coming.
