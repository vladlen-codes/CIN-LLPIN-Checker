/**
 * CIN / LLPIN checking engine.
 *
 * Pure functions, no DOM, no dependencies. The page in index.html does nothing
 * but call checkBatch() and draw what it returns, so the whole of the logic
 * below can be tested on its own (see test/cin.test.js).
 *
 * What it does:  checks the format of an identifier and reads what the
 *                identifier itself encodes.
 * What it never does: claim a company exists, is active, or that its CIN is
 *                current. MCA reissues a CIN when listing status, state or
 *                company type changes, so a decoded field describes the company
 *                as it was when that CIN was issued.
 */

import {
  CLASSES,
  NIC_2008_FROM,
  NIC_DIVISIONS,
  NIC_UNCLASSIFIED,
  STATE_CONFUSIONS,
  STATES,
} from './data.js';

export const CIN_LENGTH = 21;
export const DEFAULT_LIMIT = 10000;

/** The six fields of a CIN, in order. `start`/`end` are 1-based, inclusive. */
export const SEGMENTS = [
  { key: 'listing', label: 'Listing status', short: 'Listing', start: 1, end: 1, accepts: 'LU' },
  { key: 'industry', label: 'Industry code', short: 'Industry', start: 2, end: 6, accepts: 'digits' },
  { key: 'state', label: 'State', short: 'State', start: 7, end: 8, accepts: 'letters' },
  { key: 'year', label: 'Year of incorporation', short: 'Year', start: 9, end: 12, accepts: 'digits' },
  { key: 'class', label: 'Company class', short: 'Class', start: 13, end: 15, accepts: 'letters' },
  { key: 'registration', label: 'Registration number', short: 'Registration', start: 16, end: 21, accepts: 'digits' },
];

/* ---------------------------------------------------------------- *
 * Characters
 * ---------------------------------------------------------------- */

const isDigit = (c) => c >= '0' && c <= '9';
const isLetter = (c) => c >= 'A' && c <= 'Z';

/** Digits that are commonly typed as letters, and the other way round. */
const DIGIT_FOR_LETTER = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' };
const LETTER_FOR_DIGIT = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 6: 'G', 8: 'B' };

/** Non-Latin letters that look like Latin ones. Named, never substituted. */
const LOOKALIKES = {
  // Cyrillic
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T',
  У: 'Y', Х: 'X', Ѕ: 'S', І: 'I', Ј: 'J', Ү: 'Y', Ԛ: 'Q', Ԝ: 'W', Ғ: 'F',
  // Greek
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O',
  Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
};

const codePoint = (c) =>
  'U+' + (c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');

/**
 * A short, concrete hint about one wrong character, or null.
 * Three cases, in order: a non-Latin lookalike, a digit/letter mix-up, nothing.
 */
function characterHint(char, wants) {
  if (char === undefined || char === '') return null;

  if (char.charCodeAt(0) > 127) {
    const upper = char.toUpperCase();
    const latin =
      LOOKALIKES[upper] ??
      (/^[A-Za-z0-9]$/.test(char.normalize('NFKD')) ? char.normalize('NFKD').toUpperCase() : null);
    const name = `${codePoint(char)} is not a Latin letter or digit`;
    return latin ? `${name}. It looks like “${latin}”, which is probably what was meant.` : `${name}.`;
  }

  const upper = char.toUpperCase();
  if (wants === 'digits' && DIGIT_FOR_LETTER[upper]) {
    return `“${char}” is a letter. Did you mean the digit “${DIGIT_FOR_LETTER[upper]}”?`;
  }
  if (wants === 'letters' && LETTER_FOR_DIGIT[char]) {
    return `“${char}” is a digit. Did you mean the letter “${LETTER_FOR_DIGIT[char]}”?`;
  }
  return null;
}

/* ---------------------------------------------------------------- *
 * Tokenising
 *
 * Newlines separate entries. Commas, semicolons and tabs do too, because the
 * lists people actually paste come out of a spreadsheet column or an email.
 * The original line number is kept either way, so a result can always be
 * traced back to the line it came from.
 * ---------------------------------------------------------------- */

export function tokenize(text) {
  const tokens = [];
  const lines = String(text ?? '').split(/\r\n|\r|\n/);

  lines.forEach((line, i) => {
    const pieces = line.split(/[,;\t|]/).filter((p) => p.trim() !== '');
    pieces.forEach((raw, j) => {
      tokens.push({ raw, line: i + 1, part: j + 1, parts: pieces.length });
    });
  });

  return tokens;
}

/** How many identifiers are in this text, without checking any of them. */
export const countEntries = (text) => tokenize(text).length;

/* ---------------------------------------------------------------- *
 * Cleaning up
 *
 * Only changes that cannot alter the meaning of an identifier: whitespace,
 * invisible characters, letter case, and the LLPIN hyphen. Every change is
 * reported as a note. Lookalike characters are never converted (that would
 * invent an identifier the user did not paste).
 * ---------------------------------------------------------------- */

/**
 * Characters that are invisible but survive a copy and paste. The soft hyphen
 * matters most: Word and PDF insert it at a line break, so a CIN copied out of
 * a filing can carry one and come back as 22 characters with no visible fault.
 */
const INVISIBLE =
  /[\u00AD\u034F\u200B-\u200F\u2060\u2066-\u2069\uFEFF\u00A0\u202A-\u202E]/;
const LLPIN_NO_HYPHEN = /^[A-Z]{3}[0-9]{4}$/;
const LLPIN_WRONG_DASH = /^[A-Z]{3}[\u2010-\u2015\u2212_.\s][0-9]{4}$/;

export function normalise(raw) {
  const notes = [];
  let value = String(raw ?? '');

  if (INVISIBLE.test(value)) {
    value = value.replace(new RegExp(INVISIBLE.source, 'g'), '');
    notes.push(note('invisible_removed', 'Invisible characters were removed before checking.'));
  }

  value = value.trim();

  if (/[\s]/.test(value)) {
    value = value.replace(/\s+/g, '');
    notes.push(note('spaces_removed', 'Spaces were removed before checking.'));
  }

  // ASCII a–z only: toUpperCase() would also change Cyrillic and full-width
  // letters, which must stay visible as the errors they are.
  if (/[a-z]/.test(value)) {
    value = value.replace(/[a-z]/g, (c) => c.toUpperCase());
    notes.push(note('uppercased', 'Converted to capitals before checking.'));
  }

  // A label people paste in front of the number. It is only removed when what
  // is left is itself a well-formed identifier, so a line like
  // "not a company number" is never quietly turned into something else.
  const prefixed = value.match(/^(CIN|LLPIN)(?:NO|NUMBER)?[:.\-#]*(.+)$/);
  if (prefixed && (CIN_SHAPE.test(prefixed[2]) || /^[A-Z]{3}-?[0-9]{4}$/.test(prefixed[2]))) {
    value = prefixed[2];
    notes.push(note('label_removed', `The label “${prefixed[1]}” was removed before checking.`));
  }

  if (LLPIN_NO_HYPHEN.test(value)) {
    value = `${value.slice(0, 3)}-${value.slice(3)}`;
    notes.push(note('hyphen_added', 'An LLPIN is written with a hyphen: AAA-1234.'));
  } else if (LLPIN_WRONG_DASH.test(value)) {
    value = `${value.slice(0, 3)}-${value.slice(4)}`;
    notes.push(note('hyphen_fixed', 'The separator was replaced with a plain hyphen.'));
  }

  return { value, notes };
}

/* ---------------------------------------------------------------- *
 * Issues
 * ---------------------------------------------------------------- */

const issue = (severity) => (code, message, extra = {}) => ({
  code,
  severity,
  message,
  positions: extra.positions ?? null,
  hint: extra.hint ?? null,
  segment: extra.segment ?? null,
});

const error = issue('error');
const review = issue('review');
const warning = issue('warning');
const note = issue('note');

/** The worst issue decides the status. Notes never change it. */
export function statusOf(issues) {
  if (issues.some((i) => i.severity === 'error')) return 'invalid';
  if (issues.some((i) => i.severity === 'review')) return 'review';
  if (issues.some((i) => i.severity === 'warning')) return 'notes';
  return 'valid';
}

export const STATUS_LABEL = {
  valid: 'Valid',
  notes: 'Valid, with notes',
  review: 'Needs a look',
  invalid: 'Not valid',
};

/* ---------------------------------------------------------------- *
 * What kind of identifier is this?
 * ---------------------------------------------------------------- */

const CIN_SHAPE = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;
const LLPIN_SHAPE = /^[A-Z]{3}-[0-9]{4}$/;

export function detect(value) {
  const chars = [...value];
  if (LLPIN_SHAPE.test(value)) return 'llpin';
  if (chars.length === CIN_LENGTH) return 'cin';
  // 7 or 8 characters with a letter in them is an LLPIN that went wrong,
  // not an unrecognisable string: say what an LLPIN should look like.
  if ((chars.length === 7 || chars.length === 8) && /\p{L}/u.test(value)) return 'llpin';
  return 'unknown';
}

/* ---------------------------------------------------------------- *
 * CIN
 * ---------------------------------------------------------------- */

const accepts = {
  LU: (c) => c === 'L' || c === 'U',
  digits: isDigit,
  letters: isLetter,
};

const listFor = (positions) =>
  positions.length === 1
    ? `position ${positions[0]}`
    : `positions ${positions.slice(0, -1).join(', ')} and ${positions[positions.length - 1]}`;

/** Structural check. Reports every broken field, each with its positions. */
export function checkCinShape(value, thisYear) {
  const chars = [...value];
  const issues = [];

  for (const seg of SEGMENTS) {
    const bad = [];
    for (let p = seg.start; p <= seg.end; p++) {
      const char = chars[p - 1] ?? '';
      if (!accepts[seg.accepts](char)) bad.push({ char, position: p });
    }

    if (bad.length) {
      const positions = bad.map((b) => b.position);
      const wanted =
        seg.accepts === 'LU'
          ? 'must be L for a listed company or U for an unlisted one'
          : seg.accepts === 'digits'
            ? `must be ${seg.end - seg.start + 1} digits`
            : `must be ${seg.end - seg.start + 1} capital letters A–Z`;

      issues.push(
        error(
          `cin_${seg.key}`,
          `${seg.label} (${
            seg.start === seg.end ? `position ${seg.start}` : `positions ${seg.start}–${seg.end}`
          }) ${wanted}. Found ${bad.map((b) => `“${b.char}”`).join(', ')} at ${listFor(positions)}.`,
          { positions, segment: seg.key, hint: characterHint(bad[0].char, seg.accepts) },
        ),
      );
      continue;
    }

    if (seg.key === 'year') {
      const year = Number(chars.slice(8, 12).join(''));
      if (year === 0) {
        issues.push(
          error('cin_year_zero', 'Year of incorporation cannot be 0000.', {
            positions: [9, 10, 11, 12],
            segment: 'year',
          }),
        );
      } else if (year > thisYear) {
        issues.push(
          error(
            'cin_year_future',
            `Year of incorporation is ${year}, which is in the future. The current year is ${thisYear}.`,
            { positions: [9, 10, 11, 12], segment: 'year' },
          ),
        );
      }
    }
  }

  return issues;
}

/** What a structurally sound CIN encodes. Call only when checkCinShape passes. */
export function decodeCin(value) {
  const part = (seg) => value.slice(seg.start - 1, seg.end);
  const [listing, industry, state, year, klass, registration] = SEGMENTS.map(part);

  const stateInfo = STATES[state] ?? null;
  const classInfo = CLASSES[klass] ?? null;
  const division = industry.slice(0, 2);

  return {
    entity: 'company',
    listed: listing === 'L',
    listing: listing === 'L' ? 'Listed' : 'Unlisted',
    industryCode: industry,
    industryDivision: division,
    industryName:
      industry === NIC_UNCLASSIFIED ? null : (NIC_DIVISIONS[division] ?? NIC_DIVISIONS[Number(division)] ?? null),
    industryUnclassified: industry === NIC_UNCLASSIFIED,
    stateCode: state,
    stateName: stateInfo?.name ?? null,
    stateNote: stateInfo?.note ?? null,
    stateHistorical: stateInfo?.historical ?? false,
    year: Number(year),
    classCode: klass,
    classLabel: classInfo?.label ?? null,
    classConfidence: classInfo?.confidence ?? null,
    registration,
  };
}

/** Things worth saying about a CIN that is structurally fine. */
export function reviewCin(decoded, thisYear) {
  const issues = [];

  if (decoded.stateName === null) {
    const instead = STATE_CONFUSIONS[decoded.stateCode];
    issues.push(
      review('state_unknown', `“${decoded.stateCode}” is not a state code MCA uses.`, {
        positions: [7, 8],
        segment: 'state',
        hint: instead
          ? `MCA uses “${instead}” for that state.`
          : 'Check the two letters against the certificate of incorporation.',
      }),
    );
  } else if (decoded.stateHistorical) {
    issues.push(
      warning('state_historical', decoded.stateNote, { positions: [7, 8], segment: 'state' }),
    );
  }

  if (decoded.classLabel === null) {
    issues.push(
      review('class_unknown', `“${decoded.classCode}” is not a company class we recognise.`, {
        positions: [13, 14, 15],
        segment: 'class',
        hint: 'The common codes are PLC, PTC, OPC, NPL, GOI, SGC, FTC and FLC.',
      }),
    );
  }

  // A listed company cannot be a private one.
  if (decoded.listed && CLASSES[decoded.classCode]?.private) {
    issues.push(
      warning(
        'listed_private',
        `Marked listed (L) but the class ${decoded.classCode} is a private company, which cannot be listed on an exchange.`,
        { positions: [1, 13, 14, 15], segment: 'listing' },
      ),
    );
  }

  // One Person Companies only exist from the Companies Act 2013, in force 2014.
  const since = CLASSES[decoded.classCode]?.since;
  if (since && decoded.year < since) {
    issues.push(
      warning(
        'class_too_early',
        `${CLASSES[decoded.classCode].label} was introduced by the Companies Act 2013 and could not be incorporated in ${decoded.year}.`,
        { positions: [9, 10, 11, 12, 13, 14, 15], segment: 'class' },
      ),
    );
  }

  if (/^0{6}$/.test(decoded.registration)) {
    issues.push(
      review('registration_zero', 'The registration number is 000000, which MCA does not issue.', {
        positions: [16, 17, 18, 19, 20, 21],
        segment: 'registration',
      }),
    );
  }

  if (decoded.year < 1850) {
    issues.push(
      warning(
        'year_early',
        `Year of incorporation is ${decoded.year}, earlier than any Indian company law. Worth checking.`,
        { positions: [9, 10, 11, 12], segment: 'year' },
      ),
    );
  }

  if (decoded.industryUnclassified) {
    issues.push(
      note(
        'industry_unclassified',
        'Industry code 99999 is MCA’s placeholder for “not classified”. It is common on older records.',
        { positions: [2, 3, 4, 5, 6], segment: 'industry' },
      ),
    );
  } else if (decoded.industryName === null) {
    issues.push(
      note(
        'industry_unknown',
        `${decoded.industryDivision} is not a division in NIC-2008, so the industry cannot be named.`,
        { positions: [2, 3, 4, 5, 6], segment: 'industry' },
      ),
    );
  } else if (decoded.year < NIC_2008_FROM) {
    issues.push(
      note(
        'industry_old_nic',
        `Incorporated in ${decoded.year}, before MCA moved to NIC-2008, so this industry reading is indicative only.`,
        { positions: [2, 3, 4, 5, 6], segment: 'industry' },
      ),
    );
  }

  void thisYear;
  return issues;
}

/* ---------------------------------------------------------------- *
 * LLPIN
 * ---------------------------------------------------------------- */

export function checkLlpin(value) {
  const chars = [...value];
  const issues = [];
  const hyphen = chars.indexOf('-');

  const letters = hyphen === -1 ? chars.slice(0, 3) : chars.slice(0, hyphen);
  const digits = hyphen === -1 ? chars.slice(3) : chars.slice(hyphen + 1);

  if (letters.length !== 3) {
    issues.push(
      error(
        'llpin_letter_count',
        `An LLPIN starts with 3 capital letters. This one has ${letters.length}.`,
        { segment: 'letters' },
      ),
    );
  }
  if (digits.length !== 4) {
    issues.push(
      error('llpin_digit_count', `An LLPIN ends with 4 digits. This one has ${digits.length}.`, {
        segment: 'digits',
      }),
    );
  }

  letters.forEach((char, i) => {
    if (!isLetter(char)) {
      issues.push(
        error('llpin_letters', `“${char}” at position ${i + 1} is not a capital letter A–Z.`, {
          positions: [i + 1],
          segment: 'letters',
          hint: characterHint(char, 'letters'),
        }),
      );
    }
  });

  const offset = hyphen === -1 ? 3 : hyphen + 1;
  digits.forEach((char, i) => {
    if (!isDigit(char)) {
      issues.push(
        error('llpin_digits', `“${char}” at position ${offset + i + 1} is not a digit.`, {
          positions: [offset + i + 1],
          segment: 'digits',
          hint: characterHint(char, 'digits'),
        }),
      );
    }
  });

  return issues;
}

export const decodeLlpin = (value) => ({
  entity: 'llp',
  letters: value.slice(0, 3),
  number: value.slice(4),
});

/* ---------------------------------------------------------------- *
 * Neither one nor the other
 * ---------------------------------------------------------------- */

const CIN_INSIDE = /[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}/;
const LLPIN_INSIDE = /[A-Z]{3}-[0-9]{4}/;

export function explainUnknown(value) {
  const length = [...value].length;

  if (length === 0) return [error('empty', 'This line is empty.')];

  // One good identifier wrapped in something else: that is the useful thing to say.
  for (const [kind, pattern] of [
    ['CIN', CIN_INSIDE],
    ['LLPIN', LLPIN_INSIDE],
  ]) {
    const found = value.match(pattern);
    if (found) {
      return [
        error(
          'embedded',
          `This line contains a ${kind} (${found[0]}) with other characters around it.`,
          {
            hint: `Remove everything except ${found[0]} and check again. Nothing was removed automatically.`,
          },
        ),
      ];
    }
  }

  const expectation =
    'A CIN is 21 characters (L17110MH1973PLC019786) and an LLPIN is 3 letters, a hyphen and 4 digits (AAA-1234).';

  if (length > CIN_LENGTH) {
    return [
      error('too_long', `${length} characters, ${length - CIN_LENGTH} too many for a CIN.`, {
        hint: expectation,
      }),
    ];
  }
  if (length > 8) {
    return [
      error('too_short', `${length} characters, ${CIN_LENGTH - length} short of a CIN.`, {
        hint: expectation,
      }),
    ];
  }
  return [
    error('unrecognised', `“${value}” is not a CIN or an LLPIN.`, { hint: expectation }),
  ];
}

/* ---------------------------------------------------------------- *
 * Putting it together
 * ---------------------------------------------------------------- */

const yearInIndia = (now) =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(now));

/** Check one identifier. Duplicates need a batch, so duplicateOf is always null. */
export function checkOne(raw, token = {}, options = {}) {
  const thisYear = options.thisYear ?? yearInIndia(options.now ?? new Date());
  const { value, notes } = normalise(raw);
  const kind = detect(value);

  let issues = [];
  let decoded = null;

  if (kind === 'cin') {
    issues = checkCinShape(value, thisYear);
    if (issues.length === 0) {
      decoded = decodeCin(value);
      issues = reviewCin(decoded, thisYear);
    }
  } else if (kind === 'llpin') {
    issues = checkLlpin(value);
    if (issues.length === 0) decoded = decodeLlpin(value);
  } else {
    issues = explainUnknown(value);
  }

  const all = [...issues, ...notes];

  return {
    line: token.line ?? 1,
    part: token.part ?? 1,
    parts: token.parts ?? 1,
    raw: String(raw ?? ''),
    value,
    kind,
    status: statusOf(all),
    issues: all,
    decoded,
    duplicateOf: null,
  };
}

function summarise(results) {
  const s = {
    total: results.length,
    valid: 0,
    notes: 0,
    review: 0,
    invalid: 0,
    duplicates: 0,
    cin: 0,
    llpin: 0,
    unknown: 0,
    listed: 0,
  };
  for (const r of results) {
    s[r.status]++;
    s[r.kind]++;
    if (r.duplicateOf !== null) s.duplicates++;
    if (r.decoded?.listed) s.listed++;
  }
  return s;
}

/**
 * Check a pasted list.
 *
 * Over the limit it returns ok:false with the exact count, so the page can
 * offer to check the first `limit` instead of silently dropping anything.
 * Pass `truncate: true` to do that.
 */
export function checkBatch(text, options = {}) {
  const limit = options.limit ?? DEFAULT_LIMIT;
  let tokens = tokenize(text);
  const count = tokens.length;
  let truncated = 0;

  if (count > limit) {
    if (!options.truncate) {
      return { ok: false, error: { code: 'too_many', count, limit } };
    }
    truncated = count - limit;
    tokens = tokens.slice(0, limit);
  }

  // One year for the whole batch, so every row is judged the same way.
  const thisYear = options.thisYear ?? yearInIndia(options.now ?? new Date());
  const results = tokens.map((t) => checkOne(t.raw, t, { thisYear }));

  const firstSeen = new Map();
  for (const r of results) {
    if (!r.value) continue;
    const seen = firstSeen.get(r.value);
    if (seen === undefined) firstSeen.set(r.value, r.line);
    else r.duplicateOf = seen;
  }

  return { ok: true, results, summary: summarise(results), truncated, thisYear };
}
