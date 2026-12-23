/**
 * Tests for the checking engine. Run with: npm test
 *
 * The CINs marked "real" below are published ones, used so the happy path is
 * tested against identifiers MCA has actually issued rather than ones invented
 * to match the code.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkBatch,
  checkOne,
  countEntries,
  detect,
  normalise,
  statusOf,
  tokenize,
} from '../src/cin.js';

/** Check one identifier against a fixed year, so the tests never go stale. */
const check = (raw, thisYear = 2026) => checkOne(raw, {}, { thisYear });
const codes = (r) => r.issues.map((i) => i.code);

/* ---------------------------------------------------------------- *
 * Valid identifiers
 * ---------------------------------------------------------------- */

test('a real CIN is valid and fully decoded', () => {
  const r = check('L17110MH1973PLC019786'); // real
  assert.equal(r.status, 'valid');
  assert.equal(r.kind, 'cin');
  assert.deepEqual(
    {
      listing: r.decoded.listing,
      state: r.decoded.stateName,
      year: r.decoded.year,
      type: r.decoded.classLabel,
      industry: r.decoded.industryName,
      registration: r.decoded.registration,
    },
    {
      listing: 'Listed',
      state: 'Maharashtra',
      year: 1973,
      type: 'Public limited company',
      industry: 'Manufacture of paper and paper products',
      registration: '019786',
    },
  );
});

test('an unlisted private company decodes as such', () => {
  const r = check('U72900UR2019PTC010035'); // real
  assert.equal(r.status, 'valid');
  assert.equal(r.decoded.listing, 'Unlisted');
  assert.equal(r.decoded.stateName, 'Uttarakhand');
  assert.equal(r.decoded.classLabel, 'Private limited company');
  assert.equal(r.decoded.industryName, 'Scientific research and development');
});

test('a valid LLPIN decodes as an LLP', () => {
  const r = check('AAA-1234');
  assert.equal(r.status, 'valid');
  assert.equal(r.kind, 'llpin');
  assert.equal(r.decoded.entity, 'llp');
  assert.equal(r.decoded.number, '1234');
});

test('every state code MCA uses is recognised, not flagged', () => {
  // A CIN built on each of the 36 current codes must come back clean.
  const current = 'AN AP AR AS BR CH CT DL DN GA GJ HP HR JH JK KA KL LD LH MH ML MN MP MZ NL OD PB PY RJ SK TG TN TR UP UR WB'.split(
    ' ',
  );
  assert.equal(current.length, 36);
  for (const code of current) {
    const r = check(`U72900${code}2019PTC010035`);
    assert.equal(r.status, 'valid', `${code} should be valid, got ${r.issues[0]?.message}`);
    assert.ok(r.decoded.stateName, `${code} should have a name`);
  }
});

/* ---------------------------------------------------------------- *
 * Structure
 * ---------------------------------------------------------------- */

test('each field reports its own error, with positions', () => {
  const r = check('X1711AMH197APLCA19786');
  assert.equal(r.status, 'invalid');
  assert.deepEqual(codes(r), ['cin_listing', 'cin_industry', 'cin_year', 'cin_registration']);
  assert.deepEqual(r.issues[1].positions, [6]);
  assert.deepEqual(r.issues[2].positions, [12]);
  assert.deepEqual(r.issues[3].positions, [16]);
});

test('a letter typed for a digit is named with the digit meant', () => {
  const r = check('L1711OMH1973PLC019786');
  assert.equal(r.issues[0].code, 'cin_industry');
  assert.match(r.issues[0].hint, /Did you mean the digit “0”/);
});

test('a digit typed for a letter is named with the letter meant', () => {
  const r = check('L17110M01973PLC019786');
  assert.equal(r.issues[0].code, 'cin_state');
  assert.match(r.issues[0].hint, /Did you mean the letter “O”/);
});

test('a Cyrillic lookalike is named and never converted', () => {
  const r = check('L17110\u041CH1973PLC019786'); // Cyrillic М
  assert.equal(r.status, 'invalid');
  assert.equal(r.issues[0].code, 'cin_state');
  assert.match(r.issues[0].hint, /U\+041C/);
  assert.match(r.issues[0].hint, /looks like “M”/);
  assert.ok(r.value.includes('\u041C'), 'the character must survive into the checked value');
});

test('year 0000 and a future year are both rejected', () => {
  assert.equal(codes(check('L17110MH0000PLC019786'))[0], 'cin_year_zero');
  const future = check('L17110MH2099PLC019786');
  assert.equal(codes(future)[0], 'cin_year_future');
  assert.match(future.issues[0].message, /2099/);
});

test('a CIN from this year is accepted, next year is not', () => {
  assert.equal(check('U72900UR2026PTC010035', 2026).status, 'valid');
  assert.equal(check('U72900UR2027PTC010035', 2026).status, 'invalid');
});

/* ---------------------------------------------------------------- *
 * Codes we do not know
 * ---------------------------------------------------------------- */

test('the state codes created by the 2026 RoC split are recognised', () => {
  // MCA notification S.O. 4850(E) split ten Registrar offices. New CINs issued
  // since February 2026 carry codes that did not exist before it.
  const split = [
    ['DC', 'Delhi'],
    ['MR', 'Maharashtra'],
    ['ME', 'Maharashtra'],
    ['UW', 'Uttar Pradesh'],
    ['WR', 'West Bengal'],
  ];
  for (const [code, state] of split) {
    const r = check(`U62099${code}2026PTC123456`);
    assert.equal(r.status, 'valid', `${code} should be valid, got ${r.issues[0]?.message}`);
    assert.equal(r.decoded.stateName, state);
  }
});

test('the second register in a state is recognised, not flagged', () => {
  // Coimbatore and Pune have long had their own codes, apart from TN and MH.
  assert.equal(check('L74999TZ1984PLC001456').decoded.stateName, 'Tamil Nadu');
  assert.equal(check('U72900PN2015PTC054321').decoded.stateName, 'Maharashtra');
});

test('both the old and the new code are accepted for a renamed state', () => {
  for (const [code, state] of [
    ['TG', 'Telangana'],
    ['TS', 'Telangana'],
    ['UR', 'Uttarakhand'],
    ['UT', 'Uttarakhand'],
  ]) {
    const r = check(`U72900${code}2019PTC010035`);
    assert.equal(r.status, 'valid', `${code} should be valid`);
    assert.equal(r.decoded.stateName, state);
  }
});

test('an unused state code needs a look and suggests the real one', () => {
  const r = check('U72900UK2019PTC010035');
  assert.equal(r.status, 'review');
  assert.equal(r.issues[0].code, 'state_unknown');
  assert.match(r.issues[0].hint, /uses “UT”/);
});

test('a historical state code is accepted with a note explaining it', () => {
  const r = check('U72900OR1995PTC010035');
  assert.equal(r.status, 'notes');
  assert.equal(r.decoded.stateName, 'Odisha');
  assert.ok(codes(r).includes('state_historical'));
});

test('an unknown company class needs a look', () => {
  const r = check('U72900MH2019XYZ010035');
  assert.equal(r.status, 'review');
  assert.equal(r.issues[0].code, 'class_unknown');
});

/* ---------------------------------------------------------------- *
 * Combinations that do not add up
 * ---------------------------------------------------------------- */

test('listed plus a private class is flagged', () => {
  const r = check('L72900MH2019PTC010035');
  assert.equal(r.status, 'notes');
  assert.ok(codes(r).includes('listed_private'));
});

test('an OPC before 2014 is flagged', () => {
  const r = check('U72900MH2001OPC010035');
  assert.equal(r.status, 'notes');
  assert.ok(codes(r).includes('class_too_early'));
});

test('a registration number of 000000 needs a look', () => {
  const r = check('U72900MH2019PTC000000');
  assert.equal(r.status, 'review');
  assert.ok(codes(r).includes('registration_zero'));
});

test('industry 99999 is explained, not treated as a fault', () => {
  const r = check('U99999AP1966PLC001119'); // real
  assert.equal(r.status, 'valid');
  assert.equal(r.decoded.industryName, null);
  assert.ok(codes(r).includes('industry_unclassified'));
});

test('a pre-2008 CIN says the industry reading is indicative', () => {
  const r = check('L32102KA1945PLC020800'); // real
  assert.equal(r.status, 'valid');
  assert.ok(codes(r).includes('industry_old_nic'));
});

/* ---------------------------------------------------------------- *
 * Cleaning up
 * ---------------------------------------------------------------- */

test('lower case, spaces and invisible characters are cleaned up, with a note each', () => {
  const r = check('\uFEFF l17110 mh1973 plc019786 ');
  assert.equal(r.status, 'valid');
  assert.equal(r.value, 'L17110MH1973PLC019786');
  for (const code of ['invisible_removed', 'spaces_removed', 'uppercased']) {
    assert.ok(codes(r).includes(code), `expected a ${code} note`);
  }
});

test('invisible characters that survive a copy and paste are stripped', () => {
  // A soft hyphen from a Word or PDF line break is the common one: it makes a
  // CIN 22 characters long with nothing visibly wrong.
  for (const [what, value] of [
    ['soft hyphen', 'L17110MH1973\u00ADPLC019786'],
    ['left-to-right mark', '\u200EL17110MH1973PLC019786'],
    ['word joiner', 'L17110MH\u20601973PLC019786'],
    ['zero-width space', 'L17110MH1973PLC019786\u200B'],
  ]) {
    const r = check(value);
    assert.equal(r.status, 'valid', `${what} should not break a good CIN`);
    assert.equal(r.value, 'L17110MH1973PLC019786');
    assert.ok(codes(r).includes('invisible_removed'), `${what} should be reported`);
  }
});

test('a pasted "CIN:" label is removed and reported', () => {
  const r = check('CIN: L17110MH1973PLC019786');
  assert.equal(r.status, 'valid');
  assert.ok(codes(r).includes('label_removed'));
});

test('a label is only stripped when what is left is an identifier', () => {
  // "not a company number" starts with "no", and must not lose it.
  const r = check('not a company number');
  assert.equal(r.value, 'NOTACOMPANYNUMBER');
  assert.equal(r.status, 'invalid');
  assert.ok(!codes(r).includes('label_removed'));

  const kept = check('CINEMA HALL');
  assert.equal(kept.value, 'CINEMAHALL');
  assert.ok(!codes(kept).includes('label_removed'));
});

test('an LLPIN without a hyphen is accepted and the hyphen noted', () => {
  const r = check('aaa1234');
  assert.equal(r.status, 'valid');
  assert.equal(r.value, 'AAA-1234');
  assert.ok(codes(r).includes('hyphen_added'));
});

test('an en dash in an LLPIN is replaced with a hyphen', () => {
  const r = check('AAA\u20131234');
  assert.equal(r.status, 'valid');
  assert.equal(r.value, 'AAA-1234');
  assert.ok(codes(r).includes('hyphen_fixed'));
});

/* ---------------------------------------------------------------- *
 * Lines that are not an identifier
 * ---------------------------------------------------------------- */

test('an identifier buried in other text is named', () => {
  const r = check('Reliance Industries Ltd (L17110MH1973PLC019786) Mumbai');
  assert.equal(r.status, 'invalid');
  assert.equal(r.issues[0].code, 'embedded');
  assert.match(r.issues[0].message, /L17110MH1973PLC019786/);
});

test('the wrong length says how far off it is', () => {
  assert.match(check('L17110MH1973PLC01978').issues[0].message, /1 short of a CIN/);
  assert.match(check('L17110MH1973PLC0197-6-6').issues[0].message, /2 too many/);
});

test('an extra character on the end points at the CIN inside, which is more use', () => {
  const r = check('L17110MH1973PLC0197866');
  assert.equal(r.issues[0].code, 'embedded');
  assert.match(r.issues[0].hint, /Remove everything except L17110MH1973PLC019786/);
});

test('a short LLPIN attempt is judged as an LLPIN, not as junk', () => {
  const r = check('AB-1234');
  assert.equal(r.kind, 'llpin');
  assert.equal(r.issues[0].code, 'llpin_letter_count');
});

test('plain words are rejected with an example of each format', () => {
  const r = check('hello');
  assert.equal(r.status, 'invalid');
  assert.match(r.issues[0].hint, /L17110MH1973PLC019786/);
  assert.match(r.issues[0].hint, /AAA-1234/);
});

/* ---------------------------------------------------------------- *
 * Batches
 * ---------------------------------------------------------------- */

test('a line pasted from a spreadsheet splits on commas and keeps the line number', () => {
  const tokens = tokenize('AAA-1234, AAA-5678\nAAA-9999');
  assert.deepEqual(
    tokens.map((t) => [t.raw.trim(), t.line, t.part, t.parts]),
    [
      ['AAA-1234', 1, 1, 2],
      ['AAA-5678', 1, 2, 2],
      ['AAA-9999', 2, 1, 1],
    ],
  );
});

test('blank lines are skipped and not counted', () => {
  assert.equal(countEntries('AAA-1234\n\n   \n\nAAA-5678'), 2);
  assert.equal(countEntries(''), 0);
});

test('duplicates point at the first line they appeared on', () => {
  const out = checkBatch('L17110MH1973PLC019786\nAAA-1234\nl17110mh1973plc019786', {
    thisYear: 2026,
  });
  assert.equal(out.results[0].duplicateOf, null);
  assert.equal(out.results[2].duplicateOf, 1, 'matched after cleaning up, not on the raw text');
  assert.equal(out.summary.duplicates, 1);
});

test('the summary counts statuses, kinds and listed companies', () => {
  const out = checkBatch(
    ['L17110MH1973PLC019786', 'U72900UK2019PTC010035', 'AAA-1234', 'hello'].join('\n'),
    { thisYear: 2026 },
  );
  assert.equal(out.summary.total, 4);
  assert.deepEqual(
    { v: out.summary.valid, r: out.summary.review, i: out.summary.invalid },
    { v: 2, r: 1, i: 1 },
  );
  assert.deepEqual(
    { cin: out.summary.cin, llpin: out.summary.llpin, listed: out.summary.listed },
    { cin: 2, llpin: 1, listed: 1 },
  );
});

test('over the limit nothing is checked until asked, then exactly the limit is', () => {
  const text = Array.from({ length: 12 }, () => 'AAA-1234').join('\n');
  const refused = checkBatch(text, { limit: 10 });
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.error, { code: 'too_many', count: 12, limit: 10 });

  const done = checkBatch(text, { limit: 10, truncate: true, thisYear: 2026 });
  assert.equal(done.ok, true);
  assert.equal(done.results.length, 10);
  assert.equal(done.truncated, 2);
});

test('a large batch is checked in good time', () => {
  const text = Array.from({ length: 5000 }, (_, i) =>
    `U72900MH20${String(10 + (i % 10))}PTC${String(i).padStart(6, '0')}`,
  ).join('\n');
  const started = Date.now();
  const out = checkBatch(text, { thisYear: 2026 });
  assert.equal(out.summary.total, 5000);
  assert.ok(Date.now() - started < 2000, 'should take well under two seconds');
});

/* ---------------------------------------------------------------- *
 * Small pieces
 * ---------------------------------------------------------------- */

test('detect tells the three kinds apart', () => {
  assert.equal(detect('L17110MH1973PLC019786'), 'cin');
  assert.equal(detect('AAA-1234'), 'llpin');
  assert.equal(detect('AAA1234'), 'llpin');
  assert.equal(detect('hello'), 'unknown');
});

test('the worst issue sets the status and notes never do', () => {
  assert.equal(statusOf([]), 'valid');
  assert.equal(statusOf([{ severity: 'note' }]), 'valid');
  assert.equal(statusOf([{ severity: 'warning' }, { severity: 'note' }]), 'notes');
  assert.equal(statusOf([{ severity: 'review' }, { severity: 'warning' }]), 'review');
  assert.equal(statusOf([{ severity: 'error' }, { severity: 'review' }]), 'invalid');
});

test('normalise leaves a clean identifier untouched and says nothing', () => {
  const { value, notes } = normalise('L17110MH1973PLC019786');
  assert.equal(value, 'L17110MH1973PLC019786');
  assert.deepEqual(notes, []);
});
