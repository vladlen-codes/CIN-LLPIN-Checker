# CIN & LLPIN Checker

Paste a list of Indian company numbers and get back, for each one, whether it
is valid, **exactly what is wrong** when it is not, and what it encodes:
company or LLP, listed or unlisted, state, year of incorporation and company
type.

Everything runs in the browser. Nothing you paste leaves the page.

> **Scope.** This checks the *format* of a CIN or LLPIN and reads what the
> number itself encodes. It cannot tell you whether a company exists or is
> still active. MCA reissues a CIN when listing status, state or company type
> changes, so a decoded field describes the company as it was when that number
> was issued.

---

## What it does

- **Paste up to 10,000 numbers.** One per line, or a comma-separated row
  straight out of a spreadsheet, which is split automatically while keeping the
  original line number. Drag a `.txt` or `.csv` onto the box instead if you
  prefer. `⌘↵` / `Ctrl ↵` runs the check.
- **Four outcomes:** Valid, Valid with notes, Needs a look, Not valid. Every
  problem names the exact character positions, and common typos get a
  suggestion, *"O" is a letter. Did you mean the digit "0"?*, without
  anything being changed for you.
- **A summary across the batch:** counts per status, how many companies and
  LLPs, how many listed, and duplicates (matched after clean-up, so
  `l17110mh…` and `L17110MH…` count as one).
- **Search and filter** by number, state, company type or line; filter by
  status, by entity, or to duplicates only; 50 rows a page.
- **Open any row** for the number split into its six parts, each fact spelled
  out, every issue with its rule, a character-by-character map of what is
  wrong, and what you pasted next to what was checked.
- **Export** the filtered results as CSV (opens cleanly in Excel) or JSON, or
  copy every valid number at once.
- **Add company names** from a list you already have. See below.

### What it reads out of a CIN

| Positions | Field | Example | What you get |
| --- | --- | --- | --- |
| 1 | Listing status | `L` | Listed / Unlisted |
| 2–6 | Industry code | `17110` | NIC-2008 division, named |
| 7–8 | State | `MH` | All 36 state codes, the second-register codes (`TZ`, `PN`), the five created by the 2026 RoC split, and historical ones |
| 9–12 | Year of incorporation | `1973` | Rejected if zero or in the future |
| 13–15 | Company class | `PLC` | Public, private, OPC, government, Section 8, … |
| 16–21 | Registration number | `019786` | Flagged if `000000` |

An LLPIN (`AAA-1234`) encodes no state, year or listing status, and the page
says so rather than guessing.

### Company names

A CIN does not contain the company's name, so no tool can read one out of the
number. Every result links straight to MCA for the name, with the CIN already
copied to your clipboard, because MCA's master-data page is a form post and
takes no URL parameter.

If you already hold a list of names, **Add company names** joins it to the
results. Any delimited file works, and the columns are worked out for you:

```csv
CIN,Company Name
L17110MH1973PLC019786,RELIANCE INDUSTRIES LIMITED
l32102ka1945plc020800,WIPRO LIMITED
```

- CSV, TSV or semicolon-separated; a header row is optional.
- The identifier column is found by looking at the values, not the heading, so
  column order does not matter.
- Identifiers are matched after clean-up, so a lower-case or spaced CIN in the
  file still matches what you pasted.
- The page says which two columns it used and how many rows matched, so a
  wrong guess is visible rather than silent.
- Names appear under each number, in the detail view, and in both exports.
- The file is read in your browser. It is not uploaded anywhere.

---

## Run it

Node 20 or newer. No dependencies to install.

```bash
npm start     # http://localhost:5173
npm test      # 84 unit tests, no browser needed
npm run build # bundles everything into dist/index.html
```

`npm start` exists only because browsers refuse to load ES modules off the file
system. The published site is just the files in this folder.

## Put it online

The site is plain static files, so any free host works.

- **GitHub Pages.** Push this folder to a repository, then Settings → Pages →
  deploy from branch, root. Nothing to configure.
- **Netlify / Vercel.** Drag the folder in, or connect the repository. No build
  command, no output directory.
- **A single file.** `npm run build` writes `dist/index.html` with the CSS and
  JavaScript inlined. Drop that one file anywhere.

---

## How it is put together

```
index.html        The page
styles.css        Design tokens and layout: the one place to re-theme
app.js            Draws the page; holds no validation rules of its own
src/cin.js        The checking engine: pure functions, no DOM, no dependencies
src/data.js       Reference data: state codes, company classes, NIC divisions
src/names.js      Reads a company-name file and works out its columns
test/             Unit tests, run with Node's own test runner:
                  cin.test.js covers the rules, real-cins.test.js checks
                  28 published CINs still decode cleanly, names.test.js
                  covers the column detection in src/names.js
build.js          Bundles the above into dist/index.html
serve.js          Static file server for local preview
demo/             Lists to drop onto the page: a clean batch, a name CSV,
                  and one over the 10,000-entry limit (not published)
tools/            export-chats.py, which writes ai-chats/ from the Claude
                  Code session transcripts
```

How it was built, and the two findings worth reading, are in
[DEVELOPMENT-NOTES.md](DEVELOPMENT-NOTES.md). The AI sessions themselves are
exported verbatim in [ai-chats/](ai-chats/).

The split that matters is `src/cin.js` against `app.js`. Every rule lives in
the engine, which takes text and returns plain objects, so the whole of the
logic can be tested in Node without a browser and the page cannot quietly
disagree with it.

### Design

The visual language follows [legacybridge.software](https://legacybridge.software):
white page, near-black green ink (`#082a1c`), a lime accent (`#cdff8c`), Geist
set with tight negative tracking, 12px radii, and a dark rounded panel carrying
the hero. Those values are the tokens at the top of `styles.css`.

Two decisions worth calling out:

- **The six parts of a CIN keep one colour everywhere.** The anatomy strip on
  the landing view teaches the colours; the results table and every expanded
  row reuse them. After one glance at the strip, `MH` being amber in a table of
  500 rows needs no legend.
- **On a phone the table becomes cards, not a sideways scroll.** Each row
  stacks with its field names, so nothing is hidden behind a horizontal
  scrollbar on the device where these lists are most often checked.

### What it refuses to do

- Never converts a Unicode lookalike into the Latin letter it resembles. It
  names it and leaves the number alone.
- Never invents a state or company class for a code it does not recognise.
- Never silently drops entries: over the limit it checks nothing until you ask
  it to check the first 10,000, and then says how many were left out.

---

## Sources

- CIN structure and field meanings: MCA company master data and MoSPI,
  *Classifying the Non-Financial Private Corporate Sector* (2021).
- State codes: MCA company master data published on data.gov.in.
- Industry codes: National Industrial Classification 2008 (MoSPI), divisions.
- LLPIN format: MCA, *List of LLPs*.

Where a company class code is widely reported but not confirmed in an MCA
document, the expanded row says so rather than presenting it as settled.
