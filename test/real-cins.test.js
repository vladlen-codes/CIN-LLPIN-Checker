/**
 * Regression test against real, published CINs.
 *
 * The other test file checks the rules. This one checks reality: every CIN
 * below belongs to a well-known listed Indian company, so each one must come
 * back clean. It is what catches a state or class code that exists at MCA but
 * is missing from src/data.js, which no amount of rule testing would find.
 *
 * Adding a company here is the right way to prove a new code is real.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { checkOne } from '../src/cin.js';

/** company, CIN, expected state, expected class. */
const REAL = [
  ['Reliance Industries', 'L17110MH1973PLC019786', 'Maharashtra', 'Public limited company'],
  ['Tata Steel', 'L27100MH1907PLC000260', 'Maharashtra', 'Public limited company'],
  ['Tata Consultancy Services', 'L22210MH1995PLC084781', 'Maharashtra', 'Public limited company'],
  ['Infosys', 'L85110KA1981PLC013115', 'Karnataka', 'Public limited company'],
  ['Wipro', 'L32102KA1945PLC020800', 'Karnataka', 'Public limited company'],
  ['HDFC Bank', 'L65920MH1994PLC080618', 'Maharashtra', 'Public limited company'],
  ['ICICI Bank', 'L65190GJ1994PLC021012', 'Gujarat', 'Public limited company'],
  ['Axis Bank', 'L65110GJ1993PLC020769', 'Gujarat', 'Public limited company'],
  ['Kotak Mahindra Bank', 'L65110MH1985PLC038137', 'Maharashtra', 'Public limited company'],
  ['ITC', 'L16005WB1910PLC001985', 'West Bengal', 'Public limited company'],
  ['Hindustan Unilever', 'L15140MH1933PLC002030', 'Maharashtra', 'Public limited company'],
  ['Asian Paints', 'L24220MH1945PLC004598', 'Maharashtra', 'Public limited company'],
  ['Larsen & Toubro', 'L99999MH1946PLC004768', 'Maharashtra', 'Public limited company'],
  ['Bharti Airtel', 'L74899DL1995PLC070609', 'Delhi', 'Public limited company'],
  ['Maruti Suzuki', 'L34103DL1981PLC011375', 'Delhi', 'Public limited company'],
  ['Sun Pharmaceutical', 'L24230GJ1993PLC019050', 'Gujarat', 'Public limited company'],
  ['Bajaj Finance', 'L65910MH1987PLC042961', 'Maharashtra', 'Public limited company'],
  // TZ, not TN: Tamil Nadu companies on the Coimbatore register.
  ['Titan Company', 'L74999TZ1984PLC001456', 'Tamil Nadu', 'Public limited company'],
  ['Nestle India', 'L15202DL1959PLC003786', 'Delhi', 'Public limited company'],
  ['Adani Enterprises', 'L51100GJ1993PLC019067', 'Gujarat', 'Public limited company'],
  ['Mahindra & Mahindra', 'L65990MH1945PLC004558', 'Maharashtra', 'Public limited company'],
  ['UltraTech Cement', 'L26940MH2000PLC128420', 'Maharashtra', 'Public limited company'],
  // GOI: the government-company class, which few test sets ever exercise.
  ['Power Grid Corporation', 'L40101DL1989GOI038121', 'Delhi', 'Government company (Union Government)'],
  ['NTPC', 'L40101DL1975GOI007966', 'Delhi', 'Government company (Union Government)'],
  ['Oil & Natural Gas Corporation', 'L74899DL1993GOI054155', 'Delhi', 'Government company (Union Government)'],
  ['Coal India', 'L23109WB1973GOI028844', 'West Bengal', 'Government company (Union Government)'],
  ['Indian Oil Corporation', 'L23201MH1959GOI011388', 'Maharashtra', 'Government company (Union Government)'],
  ['Eternal (Zomato)', 'L93030DL2010PLC198141', 'Delhi', 'Public limited company'],
];

for (const [company, cin, state, type] of REAL) {
  test(`${company} decodes cleanly`, () => {
    const r = checkOne(cin, {}, { thisYear: 2026 });

    // "notes" is allowed: an old CIN carries a pre-2008 industry code, which
    // is worth flagging but is not a fault. "review" is not allowed, because
    // on a real CIN it means a code is missing from our tables.
    assert.ok(
      r.status === 'valid' || r.status === 'notes',
      `${cin} came back ${r.status}: ${r.issues.map((i) => i.message).join(' ')}`,
    );
    assert.equal(r.decoded.listed, true, `${cin} should read as listed`);
    assert.equal(r.decoded.stateName, state);
    assert.equal(r.decoded.classLabel, type);
  });
}

test('every real CIN above is distinct', () => {
  assert.equal(new Set(REAL.map(([, cin]) => cin)).size, REAL.length);
});
