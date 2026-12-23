/**
 * Reading a company-name file.
 *
 * A CIN carries no company name, so the only way to show one is to join the
 * results against a list the user already has. This takes any delimited file
 * with a column of identifiers and a column of names, works out which column
 * is which, and returns a lookup keyed by the cleaned-up identifier so that
 * "l17110 mh1973 plc019786" in the file still matches the pasted CIN.
 *
 * No assumptions about column order, header wording or delimiter: a file
 * exported from Tally, MCA or a spreadsheet should all just work.
 */

import { detect, normalise } from './cin.js';

/** Commas, semicolons and tabs are all used; pick whichever rules line one. */
function guessDelimiter(text) {
  const line = text.slice(0, text.indexOf('\n') === -1 ? text.length : text.indexOf('\n'));
  const counts = [',', ';', '\t', '|'].map((d) => [d, line.split(d).length - 1]);
  const [best, n] = counts.sort((a, b) => b[1] - a[1])[0];
  return n > 0 ? best : ',';
}

/** RFC 4180 reader: handles quoted fields, escaped quotes and CRLF. */
export function parseDelimited(text) {
  const body = text.replace(/^\uFEFF/, '');
  const delimiter = guessDelimiter(body);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < body.length; i++) {
    const char = body[i];

    if (quoted) {
      if (char === '"') {
        if (body[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field === '') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

const looksLikeIdentifier = (value) => detect(normalise(value).value) !== 'unknown';

/** The column holding identifiers, judged on the data rather than the header. */
function findKeyColumn(rows) {
  const sample = rows.slice(0, 40);
  let best = -1;
  let bestHits = 0;

  for (let col = 0; col < Math.max(...sample.map((r) => r.length)); col++) {
    const hits = sample.filter((r) => r[col] && looksLikeIdentifier(r[col])).length;
    if (hits > bestHits) {
      bestHits = hits;
      best = col;
    }
  }
  return bestHits >= Math.max(1, Math.floor(sample.length * 0.3)) ? best : -1;
}

/** The name column: the header that says so, else the wordiest other column. */
function findNameColumn(rows, header, keyColumn) {
  if (header) {
    const named = header.findIndex(
      (h, i) => i !== keyColumn && /name|company|entity|firm|organisation|organization/i.test(h),
    );
    if (named !== -1) return named;
  }

  const sample = rows.slice(0, 40);
  const width = Math.max(...sample.map((r) => r.length));
  let best = -1;
  let bestScore = 0;

  for (let col = 0; col < width; col++) {
    if (col === keyColumn) continue;
    const values = sample.map((r) => (r[col] ?? '').trim()).filter(Boolean);
    if (!values.length) continue;
    // Prefer the column that is longest on average and mostly letters.
    const wordy = values.filter((v) => /[A-Za-z]{3}/.test(v)).length / values.length;
    const score = (values.reduce((n, v) => n + v.length, 0) / values.length) * wordy;
    if (score > bestScore) {
      bestScore = score;
      best = col;
    }
  }
  return best;
}

/**
 * Builds the lookup. Returns the map plus what it worked out, so the page can
 * tell the user which columns were used instead of silently guessing.
 */
export function readNameFile(text) {
  const rows = parseDelimited(text);
  if (!rows.length) return { ok: false, reason: 'That file has no rows in it.' };

  // If the first row holds an identifier it is data, not a header.
  const headerRow = rows[0].some((cell) => looksLikeIdentifier(cell)) ? null : rows[0];
  const body = headerRow ? rows.slice(1) : rows;
  if (!body.length) return { ok: false, reason: 'That file has a header but no rows.' };

  const keyColumn = findKeyColumn(body);
  if (keyColumn === -1) {
    return {
      ok: false,
      reason: 'No column in that file looks like a list of CINs or LLPINs.',
    };
  }

  const nameColumn = findNameColumn(body, headerRow, keyColumn);
  if (nameColumn === -1) {
    return { ok: false, reason: 'That file has identifiers but no column of names beside them.' };
  }

  const names = new Map();
  let skipped = 0;
  for (const row of body) {
    const key = normalise(row[keyColumn] ?? '').value;
    const name = (row[nameColumn] ?? '').trim();
    if (!key || !name) {
      skipped++;
      continue;
    }
    if (!names.has(key)) names.set(key, name);
  }

  if (!names.size) return { ok: false, reason: 'No usable rows in that file.' };

  return {
    ok: true,
    names,
    skipped,
    columns: {
      key: headerRow?.[keyColumn]?.trim() || `column ${keyColumn + 1}`,
      name: headerRow?.[nameColumn]?.trim() || `column ${nameColumn + 1}`,
    },
  };
}
