# Development notes

Notes on how this project was built and why it is shaped the way it is.

> **This is not a chat log.** It is a summary written after the fact. The
> actual AI conversations are in [`ai-chats/`](ai-chats/), exported verbatim
> from the session transcripts. Where the two differ, the chats are the record.

---

## How it started

The brief was to build a CIN checker and, using a reference implementation from
the same company, work out what that checker was missing. The first thing the
session did was clone
[`filesure-cin-checker`](https://github.com/maximus16042002-cmyk/filesure-cin-checker)
and read it — its README, its `docs/VALIDATION_RULES.md`, its validators, and
its reference data — before writing any code. The gaps found there set the
scope for everything below.

## The arc of the build

Eight instructions over two days, in this order:

1. **Build it, after analysing the reference checker.** Engine, tests, page and
   design, in one pass.
2. **"remove —"** — a copy-editing pass that removed 69 em dashes across page
   copy, engine messages, code comments and the README.
3. **"all the companies are not there"** — the bug that mattered most. See
   below.
4. **"The company name is not showing"** — a limitation, not a bug, but the
   page was hiding it. See below.
5. **Two header trims**, then confirmation the result was right.
6. **A video script** for the submission walkthrough.

## The two findings worth keeping

### Titan, and the state codes

*"All the companies are not there"* was checked against real CINs rather than
guessed at. Titan Company (`L74999TZ1984PLC001456`) came back as **Needs a
look** because `TZ` was not in the state table — and `TZ` is a genuine MCA code
for Tamil Nadu, used by the Coimbatore Registrar.

The table had been written from general knowledge, and a wrong entry in it is
invisible: you can review a function, but you cannot review 36 state codes by
reading them. Fixing `TZ` alone would have left the same class of error in
place. So the fix was a regression net — `test/real-cins.test.js`, which
asserts that 28 published CINs still decode cleanly — plus the second-register
codes and the five from the 2026 RoC split.

**The general lesson:** AI output is most dangerous where it looks like *data*
rather than *logic*. Logic gets reviewed. Data gets trusted.

### A CIN contains no name

*"The company name is not showing"* has no code fix. Those 21 characters are
fully accounted for — listing status, industry, state, year, class, serial —
and no algorithm derives a name from them. The name exists only in MCA's master
data, keyed by CIN, and a page with no backend cannot fetch it. (The reference
checker hit the same wall and scoped it out; data.gov.in needs an API key,
which cannot be kept secret in a frontend.)

The *page* was still wrong, though, because it omitted the name silently, which
reads as a bug. Three changes:

- A **"Company name" row** in every expanded result saying the number does not
  carry one.
- **"Get the name from MCA ↗"** as the primary button, copying the CIN to the
  clipboard on the way out — MCA's master-data page is a form POST, so the CIN
  cannot go in the URL.
- An **importer for a name list you already have** (`src/names.js`), which works
  out which column holds the CIN and which holds the name.

## Decisions that constrain future changes

| # | Decision | Why | Where it lives |
| --- | --- | --- | --- |
| 1 | Format and encoding only — never existence or status | MCA reissues CINs, so a decoded field is historical, not current | README scope note |
| 2 | Rules live in `src/cin.js`, never in `app.js` | The page cannot disagree with the tested engine | Module boundary |
| 3 | Never substitute a lookalike character | A silent fix to an identifier is worse than a loud complaint | `characterHint()` |
| 4 | Four statuses, not two | `99999` industry and `000000` registration are neither errors nor clean | `statusOf()` |
| 5 | Never invent a state or class for an unrecognised code | Fabricated reference data is indistinguishable from real data | `src/data.js`, `explainUnknown()` |
| 6 | Never silently drop entries over the limit | Truncation goes unnoticed until it matters | `checkBatch()` |
| 7 | Zero dependencies | `dist/index.html` opens from disk, indefinitely | `package.json`, `build.js` |
| 8 | One colour per CIN field, everywhere | Teaches the mapping once, then needs no legend | `styles.css` tokens |

## Where the AI was wrong

- **The state table was unverifiable by inspection.** Covered above. The Titan
  failure is what exposed it.
- **A regex corrupted text instead of rejecting it.** The pass that handled
  non-CIN input turned `not a company number` into `TACOMPANYNUMBER`. It was
  found by looking at the rendered page, not by reading the code — the code
  looked fine.
- **Two test failures were the tests' fault, not the engine's.** One asserted
  wrong behaviour for a 1973-era number; the other expected a less useful
  message than the engine produced. The tests were fixed, not the engine.

The first two are different kinds of failure, and the contrast is the point:
one is caught in ten seconds by looking at the screen, the other only by
checking output against reality.

## Reproducing

```bash
npm test          # 84 tests, 0 failures
npm run build     # → dist/index.html, single file, no dependencies
npm start         # → local preview
```

Last verified 25 December 2026: `npm test` → `pass 84 / fail 0`.
