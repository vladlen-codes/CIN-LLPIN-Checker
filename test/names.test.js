/**
 * Tests for reading a company-name file.
 *
 * The point of this reader is that it should cope with whatever file someone
 * actually has, rather than one exact format, so most of these tests are
 * awkward real-world shapes: no header, odd column order, quoted names with
 * commas in them, semicolons, tabs, a BOM from Excel.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { parseDelimited, readNameFile } from '../src/names.js';

test('a plain CSV with headers is read', () => {
  const out = readNameFile(
    ['CIN,Company Name', 'L17110MH1973PLC019786,RELIANCE INDUSTRIES LIMITED'].join('\n'),
  );
  assert.equal(out.ok, true);
  assert.deepEqual(out.columns, { key: 'CIN', name: 'Company Name' });
  assert.equal(out.names.get('L17110MH1973PLC019786'), 'RELIANCE INDUSTRIES LIMITED');
});

test('the name column may come before the identifier', () => {
  const out = readNameFile(['Name,Registration', 'WIPRO LIMITED,L32102KA1945PLC020800'].join('\n'));
  assert.equal(out.ok, true);
  assert.equal(out.names.get('L32102KA1945PLC020800'), 'WIPRO LIMITED');
});

test('a file with no header row still works', () => {
  const out = readNameFile('L17110MH1973PLC019786,RELIANCE INDUSTRIES LIMITED\nAAA-1234,A LLP');
  assert.equal(out.ok, true);
  assert.equal(out.names.size, 2);
  assert.equal(out.names.get('AAA-1234'), 'A LLP');
});

test('identifiers are matched after clean-up, not on the raw text', () => {
  // The file may hold a lower-case or spaced CIN; it must still match what
  // the user pasted into the page.
  const out = readNameFile('cin,name\n l17110 mh1973 plc019786 ,RELIANCE INDUSTRIES LIMITED');
  assert.equal(out.names.get('L17110MH1973PLC019786'), 'RELIANCE INDUSTRIES LIMITED');
});

test('a quoted name containing a comma is kept whole', () => {
  const out = readNameFile('CIN,Name\nL17110MH1973PLC019786,"SMITH, JONES AND CO LIMITED"');
  assert.equal(out.names.get('L17110MH1973PLC019786'), 'SMITH, JONES AND CO LIMITED');
});

test('escaped quotes inside a name survive', () => {
  const out = readNameFile('CIN,Name\nL17110MH1973PLC019786,"THE ""BIG"" COMPANY LIMITED"');
  assert.equal(out.names.get('L17110MH1973PLC019786'), 'THE "BIG" COMPANY LIMITED');
});

test('semicolons, tabs and CRLF are all handled', () => {
  const semi = readNameFile('CIN;Name\r\nL17110MH1973PLC019786;RELIANCE INDUSTRIES LIMITED\r\n');
  assert.equal(semi.names.get('L17110MH1973PLC019786'), 'RELIANCE INDUSTRIES LIMITED');

  const tab = readNameFile('CIN\tName\nL17110MH1973PLC019786\tRELIANCE INDUSTRIES LIMITED');
  assert.equal(tab.names.get('L17110MH1973PLC019786'), 'RELIANCE INDUSTRIES LIMITED');
});

test('a leading BOM from Excel does not break the first column', () => {
  const out = readNameFile('\uFEFFCIN,Name\nL17110MH1973PLC019786,RELIANCE INDUSTRIES LIMITED');
  assert.equal(out.columns.key, 'CIN');
  assert.equal(out.names.get('L17110MH1973PLC019786'), 'RELIANCE INDUSTRIES LIMITED');
});

test('the identifier column is found among several other columns', () => {
  const out = readNameFile(
    [
      'Sr,Status,Company Name,Registration No,Date',
      '1,Active,RELIANCE INDUSTRIES LIMITED,L17110MH1973PLC019786,1973-05-08',
      '2,Active,WIPRO LIMITED,L32102KA1945PLC020800,1945-12-29',
    ].join('\n'),
  );
  assert.equal(out.ok, true);
  assert.equal(out.columns.name, 'Company Name');
  assert.equal(out.names.size, 2);
});

test('rows missing a name or an identifier are skipped, not guessed at', () => {
  const out = readNameFile(
    ['CIN,Name', 'L17110MH1973PLC019786,RELIANCE INDUSTRIES LIMITED', 'L32102KA1945PLC020800,', ',ORPHAN LIMITED'].join(
      '\n',
    ),
  );
  assert.equal(out.names.size, 1);
  assert.equal(out.skipped, 2);
});

test('the first name wins when an identifier appears twice', () => {
  const out = readNameFile(
    ['CIN,Name', 'L17110MH1973PLC019786,FIRST NAME LIMITED', 'L17110MH1973PLC019786,SECOND NAME LIMITED'].join('\n'),
  );
  assert.equal(out.names.get('L17110MH1973PLC019786'), 'FIRST NAME LIMITED');
});

test('a file with no identifiers is refused with a reason', () => {
  const out = readNameFile('Name,Town\nSOME COMPANY LIMITED,Mumbai');
  assert.equal(out.ok, false);
  assert.match(out.reason, /looks like a list of CINs/);
});

test('an empty file is refused with a reason', () => {
  assert.equal(readNameFile('').ok, false);
  assert.equal(readNameFile('CIN,Name\n').ok, false);
});

test('parseDelimited drops blank lines and keeps every column', () => {
  const rows = parseDelimited('a,b,c\n\n1,2,3\n');
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['1', '2', '3'],
  ]);
});
