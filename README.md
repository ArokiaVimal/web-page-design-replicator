# Web Page Design Replicator

**For marketers who need a landing page and can't get a designer or developer. Show Claude a page you like, and get the same design back with your own content and visuals.**

Created by **Arokia Vimal** ([@ArokiaVimal](https://github.com/ArokiaVimal))

## What it does

This is a skill for Claude. It measures how a page is designed and rebuilds that design as a new page for you. It copies the sections, layout, spacing, text sizes, buttons and phone version, then fills them with your text, images and brand.

You can show it the design in any of these ways:

| Give Claude | How it reads it |
|---|---|
| **A website address** | Opens the page, measures it, and finds every screen width where the layout changes |
| **A page open in your Chrome** | Measures it through the Claude in Chrome extension. Useful when a site blocks automated visits or needs your login |
| **A Figma link** | Reads the design through the Figma connector |
| **A PDF**, such as a Figma export | Reads the positions, sizes, colours and text from the file |

## What it is used for

- Making a landing page based on one you like, for any company or product
- Adding a new page that matches a website you already have
- Getting the colours, fonts, spacing and buttons of a site as a ready-to-use style guide
- Seeing how a site behaves on phones and tablets: what stacks, what hides and how text sizes change
- Turning a Figma design or PDF into a working web page
- Launching campaign pages without waiting for a designer or developer

## What you can ask for

**The same page with your content**
> I like this landing page: https://example.com. Make me the same page for my company. Our website is https://example.org.

**A page from a design file**
> Turn this Figma design into a landing page, and use the text in my document. (Add the Figma link or PDF.)

**A new page that matches a site you already have**
> Make a pricing page for our site. It should match https://example.com.

**Just the style**
> Get me the colours, fonts, spacing and buttons used on https://example.com.

## What you need

- Claude Code, or another Claude app that can use skills and run commands on your computer
- Google Chrome (Edge, Brave and Chromium also work)
- [Node.js](https://nodejs.org) version 22 or newer

Only for some designs:

- **Figma links:** the Figma connector, and access to the file
- **Pages open in your own Chrome:** the Claude in Chrome extension
- **PDFs:** Python 3. Claude adds one free package, pdfplumber, inside your project

## Install

Put this folder in your Claude skills folder. To use it in every project:

```bash
git clone https://github.com/ArokiaVimal/web-page-design-replicator.git ~/.claude/skills/web-page-design-replicator
```

To use it in one project only, clone it into `.claude/skills/web-page-design-replicator` inside that project.

Start a new Claude session, then ask for a page in your own words, as in the examples above.

## What to have ready

You will get a better page if you give Claude:

- The page you like: its address, a Figma link or a PDF
- Your own website, or the text you want to use
- Your logo, product screenshots and photos
- Your brand colours and fonts, if you have them
- Real customer quotes and numbers, if the page needs them

Claude does not make up quotes, numbers or prices. Anything missing is marked `TODO` on the page.

## What you get

| File | What it is |
|---|---|
| The finished page | HTML and CSS that work on desktop, tablet and phone |
| `style-guide.html` | Every colour, text style, button and card on one page, with the sizes used at each screen width |
| `DESIGN.md` | The measurements, and notes on what gives the site its look |
| `RESPONSIVE.md` | Every width where the page changes, and what changes there |
| `BLUEPRINT.md` | Every section of the original, with positions and sizes |
| `content.json` | Every piece of text and every picture to replace |

These are saved in your project. This folder stays unchanged.

## How it works

1. **Measure.** Reads the real values from the page, the Figma file or the PDF.
2. **Resize.** For a web page, finds the widths where the layout changes and what changes at each one. This uses the copy already saved, so the site is not visited again.
3. **Plan.** Lists every section and every piece of content to replace.
4. **Build.** Rebuilds each section in the same order with your content, and changes at the same widths.
5. **Check.** Compares the new page with the original at each screen size and flags layout differences, and any text or pictures left over from it.

## Good to know

- **The match is very close, not pixel for pixel.** Different words and pictures change the page slightly, and Claude tells you what differs.
- **A live page gives the best result.** A PDF does not show hover effects, and a Figma PDF does not name its fonts, so Claude may ask you for them.
- **Replace what belongs to the original's owner:** logo, wording, photos, illustrations and paid fonts. Layout and spacing can match closely.
- **Do not use it to pose as another company**, for example by copying its sign-in or payment page.
- **Menus and pop-ups** are only measured if they are open when the page loads.
- **Pages behind a login** open in a window where you sign in yourself. Your password is never requested or stored.
- **Some sites block automated visits.** Claude will tell you when that happens, stops asking, and never saves the block page as a measurement. If the desktop size was read first, the smaller sizes can still be worked out from the page's own CSS.
- **Changes made by scripts**, such as a header that shrinks when you scroll, are not in the responsive report. Claude looks at those in a normal browser window.

## For maintainers

- `SKILL.md`: the instructions Claude follows
- `references/sources.md`: the ways a design can be supplied
- `references/building.md`: detailed advice on building pages
- `scripts/capture.mjs`, `scripts/extract.js`: measure a live page
- `scripts/responsive.mjs`: finds the breakpoints and what changes at each one, from the saved copy
- `scripts/chrome.mjs`, `scripts/load.mjs`, `scripts/responsive_kit.mjs`: shared parts
- `scripts/from_browser.mjs`: measures a page in the user's own browser
- `scripts/from_pdf.py`: measures a PDF
- `scripts/build_kit.mjs`: makes the style files and style guide
- `scripts/replicate.mjs`: makes the blueprint and checks a rebuilt page
- `scripts/check_page.mjs`: checks colours, fonts, sizes and breakpoints
- `tests/`: run `node --test tests/*.test.mjs` after a change. It uses a small sample page on your own computer

Keep this repo free of any one company's content. Finished pages and kits belong in the project they were made for.

## Licence

MIT. You can use, change and share it, as long as you keep the licence notice.

## Author

Designed and maintained by **Arokia Vimal**.
GitHub: [@ArokiaVimal](https://github.com/ArokiaVimal)

If you share or build on this skill, please keep this credit.
