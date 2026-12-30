# Where the design can come from

Contents: Which route · Chrome extension · Figma link · PDF · Pictures only

## Which route

| They give you | Route | What you get |
|---|---|---|
| A web address | `scripts/capture.mjs` (step 2 in `SKILL.md`) | Everything, at three screen sizes, plus what changes at every breakpoint |
| A web address that the script cannot open, or a page they are signed in to | Chrome extension | Everything except hover states and pictures; take screenshots yourself |
| A Figma link | Figma connector, plus a PDF export for the checks | Exact values, fonts, images and icons |
| A PDF, including one exported from Figma | `scripts/from_pdf.py` | Positions, sizes, colours, text. No hover states, and fonts are sometimes hidden |
| Screenshots only | By eye | An approximation. Say so |

The address, Chrome and PDF routes all end in the same kind of folder: `<work>/capture/<page>/data.json` and `shots/`. Steps 3 to 7 then work the same way. If they have both a live page and a design file, use the live page and look at the file only for what is not live yet.

## Chrome extension

This works with any tool that can run JavaScript in the user's open browser, such as Claude in Chrome. The page sends its measurements to a small helper on the user's own computer, and nowhere else.

1. Start the helper in the background: `node SKILL/scripts/from_browser.mjs listen <work>/capture`. It prints one line of code.
2. Open the page in a new tab and run that line in it. It scrolls the page, measures it, and puts it back as it was. The result says how many sections were found.
3. For the phone version, make the window narrow and run the line again. Desktop Chrome windows often stop at about 500px, which is narrow enough to show the phone layout on most sites. If the window cannot be resized, say that the phone layout was not measured.
4. Take a screenshot of each screenful and save them in `shots/` if the tool allows it. Otherwise look at the page while you build.
5. Stop the helper and close the tab you opened.

If the site blocks the connection, `from_browser.mjs snippet` prints a longer version that saves a small file to the user's Downloads folder. Ask before using it. Then run `from_browser.mjs import <work>/capture <file>`.

On a page the user is signed in to, `data.json` will hold whatever text was on the screen. Tell them, and leave personal details out of the new page.

## Figma link

You need the Figma connector and access to the file. If the connector is missing, tell the user how to connect it, or ask for a PDF export instead.

1. The link should point at one frame (it contains `node-id`). If it points at a whole file, list the pages and frames and ask which one is the page. Look for a phone frame beside the desktop one.
2. Follow the connector's own instructions, including any design-to-code guide it asks you to load first.
3. Read the structure of the frame for the sections, then read the design of **one section at a time**. A whole page in one request is usually cut short.
4. Read the variables. They are the designer's own names for colours and sizes, so use those names in `tokens.css`.
5. Download images and icons through the connector if the user has the right to use them. Links from Figma expire, so never leave them in the page.
6. The code Figma returns is a reference. Keep its values, but rebuild fixed positions as normal flexible layout, or the page will not work on phones.

To use the blueprint and the checks as well, export the same frame as a PDF (through the connector, or File, Export in Figma) and run it through the PDF route. The PDF gives positions for the whole page. The connector gives the fonts, weights and images that the PDF leaves out.

## PDF

```bash
python3 -m venv <work>/pdfenv && <work>/pdfenv/bin/pip install pdfplumber
<work>/pdfenv/bin/python SKILL/scripts/from_pdf.py <design.pdf> <work>/capture --phone <phone.pdf>
```

`--phone` is optional. The install is a download, so ask the user first.

- **`FONT HIDDEN`**: PDFs exported from Figma leave out the font names and how bold each text is. Ask for the font name, run again with `--font "Name"`, and set weights by looking at `shots/`. Neighbouring lines that differ only in weight may be joined into one piece of text.
- **Almost no text found**: the design was probably flattened to a picture. Ask for another export, or work from the pictures.
- **Wrong size**: the script works out the scale from the program that made the PDF. If text sizes look odd, such as 13.5px body text, add `--width 1440` (or the real width of the design).
- **Several pages**: they are stacked from top to bottom. If they are different web pages, use `--pages` and run once for each.
- **Sections** are cut at colour bands and large gaps. If a cut is in the wrong place, follow the pictures instead.
- **No phone design** exists unless one is supplied. Design the phone version yourself following "Phones" in `building.md`, and tell the user it is new.

## Pictures only

Read sizes from the picture by comparing with something known, such as a 1440px page width. Sample colours from flat areas. Tell the user that fonts and exact spacing are estimates, and ask for the address or the design file, which gives a much closer result.
