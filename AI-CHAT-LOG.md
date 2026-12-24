# AI Chat Log — CIN & LLPIN Checker

A record of the AI-assisted sessions that produced this repository: what was
asked, what was decided, what landed in the tree, and how each step was
checked.

| | |
| --- | --- |
| **Project** | CIN & LLPIN Checker — browser-only bulk validator for Indian company numbers |
| **Assistant** | Claude (Claude Code) |
| **Period** | 23–24 December 2026 |
| **Sessions** | 5 |
| **Result** | 4,495 lines across 12 source files; 84 unit tests, all passing |
| **Stack** | Vanilla ES modules, no dependencies, Node's built-in test runner |

---

## How to read this log

- **Prompts are summarised, not transcribed.** The working session did not keep
  a verbatim transcript, so each prompt below is a faithful restatement of the
  request as the resulting code reflects it. Where a sentence is quoted it is
  quoted because it became a constraint in the code.
- **Every "Landed" list is checkable.** The files named are in the tree; the
  verification line under each session is a command you can run.
- **Decisions outrank narrative.** If you only read one part, read
  [Appendix A](#appendix-a--decisions-that-stuck). Those are the choices that
  constrain any future change.

### Index

| # | Date | Session | Outcome |
| --- | --- | --- | --- |
| [1](#session-1--scope-and-skeleton) | 23 Dec, 13:16–13:41 | Scope and skeleton | Project shape, build, local server |
| [2](#session-2--the-checking-engine) | 23 Dec, 13:41–13:52 | The checking engine | `src/cin.js`, `src/data.js`, 70 tests |
| [3](#session-3--the-page) | 23 Dec, 13:47–14:12 | The page | `app.js`, `index.html`, `styles.css`, name import |
| [4](#session-4--demo-fixtures) | 24 Dec, 13:13–13:17 | Demo fixtures | Sample lists, CSV, over-limit case |
| [5](#session-5--spot-checks) | 24 Dec, 18:06–18:07 | Spot checks | Ad-hoc verification against published CINs |

---

## Session 1 — Scope and skeleton

**23 December 2026, 13:16–13:41**

### Asked

Build a tool that takes a pasted list of Indian CINs and reports, for each one,
whether it is valid and *exactly what is wrong* when it is not — not a boolean.
Everything runs in the browser; nothing pasted leaves the page.

### Discussed

The first substantive exchange was about what the tool must *not* claim. A CIN
encodes listing status, industry, state, year, class and registration number,
but it says nothing about whether the company exists or is still trading — and
MCA reissues a CIN when listing status, state or company type changes. So a
decoded field describes the company *as it was when that number was issued*.

That distinction was settled before any code was written, and it is why the
scope note sits at the top of the README rather than in a footnote.

A second question: no dependencies, or a framework? Settled on none. The whole
tool is a pure function over text plus a renderer, and a zero-dependency build
means `dist/index.html` is a single file that can be opened from disk.

### Landed

| File | Purpose |
| --- | --- |
| `package.json` | Three scripts: `test`, `start`, `build`. No dependencies. |
| `build.js` | Inlines modules, CSS and markup into one `dist/index.html` |
| `serve.js` | 35-line static server for local preview |
| `.nojekyll` | Lets GitHub Pages serve the `src/` paths untouched |

### Verified

```bash
npm run build && npm start
```

---

## Session 2 — The checking engine

**23 December 2026, 13:41–13:52**

### Asked

Write the validation and decoding logic as pure functions — no DOM, no
globals — so the rules can be tested in Node and the page cannot quietly
disagree with them.

### Discussed

Most of this session was about the shape of an *error*. A validator that
returns `false` is useless to someone holding a 400-row spreadsheet; the
requirement became that every issue names the character positions it concerns
and, where the mistake is a known one, says what was probably meant.

That produced three layers of character handling, in priority order:

1. **Non-Latin lookalikes** (Cyrillic `О`, Greek `Ο`) are reported by code
   point and named — `U+041E is not a Latin letter or digit. It looks like "O"`.
2. **Digit/letter mix-ups** in a field that wants the other kind —
   `"O" is a letter. Did you mean the digit "0"?`
3. **Everything else** is reported positionally without a guess.

The hard line, raised in this session and never relaxed: **nothing is ever
substituted.** The tool says what looks wrong; the human decides. Asked
directly whether a lookalike should be auto-corrected, the answer was no — a
silent fix to an identifier is worse than a loud complaint about one.

Four statuses rather than two came out of the same conversation: *Valid*,
*Valid with notes*, *Needs a look*, *Not valid*. A structurally sound CIN with
a `99999` industry code or a `000000` registration number is not an error, but
it is not something to pass on unexamined either.

### Landed

| File | Lines | Contents |
| --- | --- | --- |
| `src/cin.js` | 648 | `tokenize`, `normalise`, `detect`, `checkCinShape`, `decodeCin`, `reviewCin`, `checkLlpin`, `explainUnknown`, `checkOne`, `checkBatch` |
| `src/data.js` | 276 | 36 state codes plus second-register (`TZ`, `PN`), the five from the 2026 RoC split, and historical ones; company classes; NIC-2008 divisions |
| `test/cin.test.js` | 412 | Rule-by-rule coverage |
| `test/real-cins.test.js` | 70 | 28 published CINs must keep decoding cleanly |

The `real-cins.test.js` file was the session's own idea of a regression net:
unit tests prove the rules behave as written, but only real numbers prove the
rules were written correctly. Titan, Nestlé India, NTPC, Coal India, ONGC and
Eternal (Zomato) are in there, each asserted to decode without an issue.

### Verified

```bash
npm test
```

### Caveat recorded at the time

Where a company-class code is widely reported but not confirmed in an MCA
document, the expanded row says so rather than presenting it as settled. The
reference data is only as good as its sources, which are listed in the README.

---

## Session 3 — The page

**23 December 2026, 13:47–14:12**

### Asked

Build the interface over the engine: paste or drop a list, see a summary,
filter and search, open any row for the full breakdown, export.

### Discussed

**The architectural rule.** `app.js` holds no validation logic of its own. It
calls `checkBatch()` and draws what comes back. This was stated as a constraint
at the start of the session and is the single most load-bearing decision in the
repository — it is what makes the test suite meaningful.

**Colour as a teaching device.** The six fields of a CIN each keep one colour
everywhere they appear. The anatomy strip on the landing view teaches the
mapping; the results table and every expanded row reuse it. The point, argued
in this session: after one glance at the strip, `MH` being amber in a table of
500 rows needs no legend.

**Phones get cards, not a sideways scroll.** Each row stacks with its field
names rather than hiding columns behind a horizontal scrollbar — these lists
are most often checked on the device where that scrollbar is worst.

**Company names.** A CIN does not contain the company's name, so the honest
answer to "add names" is that no tool can read one out of the number. Two
things were built instead: an importer for a name list the user already has
(`src/names.js` works out which column is the CIN and which is the name), and a
link to MCA's master-data page with the CIN pre-copied to the clipboard —
because that page is a form post and takes no URL parameter.

### Landed

| File | Lines | Purpose |
| --- | --- | --- |
| `app.js` | 902 | Rendering, filtering, pagination (50/page), CSV and JSON export |
| `index.html` | 282 | The page |
| `styles.css` | 1,548 | Design tokens at the top: `#082a1c` ink, `#cdff8c` accent, Geist, 12px radii |
| `src/names.js` | 168 | `parseDelimited`, `readNameFile` — column detection for name imports |
| `test/names.test.js` | 115 | Column-detection coverage |
| `README.md` | — | Written last, from the code |

### Verified

```bash
npm test && npm run build
```

---

## Session 4 — Demo fixtures

**24 December 2026, 13:13–13:17**

### Asked

Produce lists someone can drop onto the page to see each behaviour without
hunting for real CINs.

### Landed

| File | What it demonstrates |
| --- | --- |
| `demo/sample-list.txt` | A clean batch of real listed-company CINs |
| `demo/companies.csv` | The name-import path, including column detection |
| `demo/over-limit-10400.txt` | The 10,000-entry limit: 10,400 lines (git-ignored) |

The over-limit fixture exists to exercise a specific refusal: over the limit the
tool checks *nothing* until asked to check the first 10,000, and then says how
many were left out. Silently truncating a list of identifiers is the kind of
failure nobody notices until it matters.

### Verified

Dropped each file onto a local build and compared the summary counts against
the file contents.

---

## Session 5 — Spot checks

**24 December 2026, 18:06–18:07**

### Asked

Check a handful of CINs by hand against the running tool.

Four numbers (`CIN.txt`), covering an older incorporation year (1945), a
second-register state, and two ordinary listed companies. All decoded as
expected. No code changed — this session produced a scratch file, not a commit.

---

## Appendix A — Decisions that stuck

| # | Decision | Why | Where it lives |
| --- | --- | --- | --- |
| 1 | Format and encoding only — never existence or status | MCA reissues CINs; a decoded field is historical, not current | README scope note; every "What it reads" caption |
| 2 | Rules live in `src/cin.js`, never in `app.js` | The page cannot disagree with the tested engine | Module boundary |
| 3 | Never substitute a lookalike character | A silent fix to an identifier is worse than a loud complaint | `characterHint()` in `src/cin.js` |
| 4 | Four statuses, not two | `99999` industry and `000000` registration are neither errors nor clean | `statusOf()` |
| 5 | Never invent a state or class for an unrecognised code | Fabricated reference data is indistinguishable from real data | `src/data.js`, `explainUnknown()` |
| 6 | Never silently drop entries over the limit | Truncation is unnoticeable until it matters | `checkBatch()` limit path |
| 7 | Zero dependencies | `dist/index.html` opens from disk, forever | `package.json`, `build.js` |
| 8 | One colour per CIN field, everywhere | Teaches the mapping once, then needs no legend | `styles.css` tokens |

---

## Appendix B — What the AI got wrong

Recorded because a log that only lists successes is not a log.

- **Reference data needed checking, not trusting.** First drafts of the state
  and class tables were produced from general knowledge and contained codes
  that could not be confirmed in an MCA document. The fix was structural, not a
  patch: unconfirmed codes are now labelled as unconfirmed in the UI, and the
  README lists its sources so a reader can audit them.
- **Unit tests passed before the rules were right.** `test/cin.test.js` was
  green while the engine still mishandled real numbers. `test/real-cins.test.js`
  exists because of that gap — 28 published CINs are the thing that actually
  catches a wrong rule.
- **The README was written twice.** The first version described the intended
  tool. It was rewritten from the finished code, which is why its file-layout
  section matches the tree.
- **The README outlived part of the tree.** Its layout section listed a
  `docs/` directory holding a gap analysis against the existing FileSure
  checker; the directory had since been removed. Found while compiling this
  log and deleted from the README on 24 December 2026.

---

## Appendix C — Reproducing the final state

```bash
npm test          # 84 tests, 0 failures
npm run build     # → dist/index.html, single file, no dependencies
npm start         # → local preview
```

Last verified: 24 December 2026 — `npm test` → `pass 84 / fail 0`.
