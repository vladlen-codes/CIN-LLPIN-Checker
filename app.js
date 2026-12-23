/**
 * The page. It holds no validation rules of its own: everything it shows comes
 * from checkBatch() in src/cin.js, so the engine stays the single source of
 * truth and can be tested without a browser.
 */

import {
  CIN_LENGTH,
  DEFAULT_LIMIT,
  SEGMENTS,
  STATUS_LABEL,
  checkBatch,
  countEntries,
  decodeCin,
} from './src/cin.js';
import { readNameFile } from './src/names.js';

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const PER_PAGE = 50;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Everything the page is currently showing. */
const state = {
  results: [],
  summary: null,
  truncated: 0,
  search: '',
  status: 'all',
  kind: 'all',
  page: 1,
  open: new Set(),
  /** CIN or LLPIN -> company name, from a file the user supplies. */
  names: new Map(),
  nameSource: null,
};

/** The company name for a result, if a name file has been loaded. */
const nameFor = (r) => state.names.get(r.value) ?? null;

/* ================================================================ Samples */

const SAMPLES = {
  cin: [
    'L17110MH1973PLC019786',
    'U99999AP1966PLC001119',
    'L32102KA1945PLC020800',
    'U72900UR2019PTC010035',
    'U01500AN2024PTC006120',
    'U85194GA2004PTC003482',
  ].join('\n'),

  llpin: ['AAA-1234', 'AAB-5678', 'ABC-0293', 'AAE-4411'].join('\n'),

  // Deliberately awful: every line exercises a different rule.
  messy: [
    '  l17110 mh1973 plc019786  ',
    'CIN: U72900UR2019PTC010035',
    'aaa1234',
    'U72900UK2019PTC010035',
    'L72900MH2019PTC010035',
    'U72900MH2001OPC010035',
    'U72900MH2019PTC000000',
    'L17110MH2099PLC019786',
    'L1711OMH1973PLC019786',
    'U72900MH2019XYZ010035',
    'L17110MH1973PLC01978',
    'Reliance Industries Ltd (L17110MH1973PLC019786) Mumbai',
    'AAA-1234, AAB-5678, ABC-0293',
    'L17110MH1973PLC019786',
    'not a company number',
  ].join('\n'),
};

/* ================================================================ Chrome */

let toastTimer;
function toast(message) {
  const node = $('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
}

const announce = (message) => {
  $('announcer').textContent = message;
};

/* ================================================================ Paste box */

const paste = $('paste');
const gutter = $('gutter');

/** Line numbers beside the box, including blank lines, so they match the input. */
function drawGutter() {
  const lines = paste.value.split('\n').length;
  gutter.textContent = Array.from({ length: Math.max(lines, 1) }, (_, i) => i + 1).join('\n');
  gutter.scrollTop = paste.scrollTop;
}

function drawTally() {
  const n = countEntries(paste.value);
  const node = $('tally');
  node.classList.toggle('over', n > DEFAULT_LIMIT);
  node.innerHTML = '';

  if (n === 0) {
    node.textContent = 'No identifiers yet';
    return;
  }
  node.append(el('b', null, n.toLocaleString('en-IN')));
  node.append(` ${n === 1 ? 'identifier' : 'identifiers'} ready`);
  if (n > DEFAULT_LIMIT) node.append(` · over the ${DEFAULT_LIMIT.toLocaleString('en-IN')} limit`);
}

function onInput() {
  drawGutter();
  drawTally();
  hideNotice();
}

paste.addEventListener('input', onInput);
paste.addEventListener('scroll', () => {
  gutter.scrollTop = paste.scrollTop;
});

/* ================================================================ Notices */

function hideNotice() {
  const box = $('notice');
  box.hidden = true;
  box.innerHTML = '';
}

function showNotice(kind, title, body, action) {
  const box = $('notice');
  box.hidden = false;
  box.innerHTML = '';

  const wrap = el('div', `notice notice-${kind}`);
  wrap.append(el('span', 'glyph', kind === 'bad' ? '!' : 'i'));

  const copy = el('div');
  copy.append(el('strong', null, title), document.createTextNode(' '), document.createTextNode(body));
  if (action) {
    const button = el('button', 'btn btn-outline btn-sm', action.label);
    button.type = 'button';
    button.addEventListener('click', action.run);
    copy.append(el('div'), button);
  }
  wrap.append(copy);
  box.append(wrap);
}

/* ================================================================ Checking */

function run(options = {}) {
  const text = paste.value;

  if (countEntries(text) === 0) {
    showNotice(
      'warn',
      'Nothing to check.',
      'Paste at least one CIN or LLPIN above, one per line. The “Try” buttons will fill the box with examples.',
    );
    paste.focus();
    return;
  }

  const outcome = checkBatch(text, options);

  if (!outcome.ok) {
    const { count, limit } = outcome.error;
    showNotice(
      'bad',
      `That is ${count.toLocaleString('en-IN')} identifiers.`,
      `This page checks up to ${limit.toLocaleString('en-IN')} at a time, so nothing has been checked yet and nothing was dropped.`,
      {
        label: `Check the first ${limit.toLocaleString('en-IN')}`,
        run: () => run({ truncate: true }),
      },
    );
    announce(`Too many identifiers: ${count}. The limit is ${limit}.`);
    return;
  }

  hideNotice();
  state.results = outcome.results;
  state.summary = outcome.summary;
  state.truncated = outcome.truncated;
  state.page = 1;
  state.open.clear();

  if (outcome.truncated) {
    showNotice(
      'warn',
      `Checked the first ${outcome.results.length.toLocaleString('en-IN')}.`,
      `The remaining ${outcome.truncated.toLocaleString('en-IN')} were not checked.`,
    );
  }

  $('results').hidden = false;
  draw();
  drawNamesBar();

  const s = outcome.summary;
  announce(
    `Checked ${s.total} identifiers: ${s.valid} valid, ${s.notes} valid with notes, ${s.review} need a look, ${s.invalid} not valid, ${s.duplicates} duplicates.`,
  );
  $('results-heading').focus();
  $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ================================================================ Filtering */

function visible() {
  const q = state.search.trim().toLowerCase();

  return state.results.filter((r) => {
    if (state.status !== 'all' && r.status !== state.status) return false;
    if (state.kind === 'duplicates' && r.duplicateOf === null) return false;
    if ((state.kind === 'cin' || state.kind === 'llpin') && r.kind !== state.kind) return false;
    if (!q) return true;

    const d = r.decoded ?? {};
    return [r.value, r.raw, String(r.line), nameFor(r), d.stateName, d.classLabel, d.industryName, d.listing]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  });
}

/* ================================================================ Drawing */

function draw() {
  drawScoreboard();
  drawRows();
}

function drawScoreboard() {
  const s = state.summary;
  const board = $('scoreboard');
  board.innerHTML = '';

  const cards = [
    { key: 'all', cls: 'is-total', n: s.total, label: 'checked' },
    { key: 'valid', cls: 'is-valid', n: s.valid, label: STATUS_LABEL.valid },
    { key: 'notes', cls: 'is-notes', n: s.notes, label: STATUS_LABEL.notes },
    { key: 'review', cls: 'is-review', n: s.review, label: STATUS_LABEL.review },
    { key: 'invalid', cls: 'is-invalid', n: s.invalid, label: STATUS_LABEL.invalid },
  ];

  for (const card of cards) {
    const button = el('button', `score ${card.cls}`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(state.status === card.key));
    button.append(el('span', 'n', card.n.toLocaleString('en-IN')));

    const k = el('span', 'k');
    k.append(el('span', 'dot'), document.createTextNode(card.label));
    button.append(k);

    button.addEventListener('click', () => {
      state.status = state.status === card.key ? 'all' : card.key;
      $('filter-status').value = state.status;
      state.page = 1;
      draw();
    });
    board.append(button);
  }

  const bits = [`${s.cin} ${s.cin === 1 ? 'company' : 'companies'}`, `${s.llpin} LLP${s.llpin === 1 ? '' : 's'}`];
  if (s.listed) bits.push(`${s.listed} listed`);
  if (s.duplicates) bits.push(`${s.duplicates} duplicate${s.duplicates === 1 ? '' : 's'}`);
  if (s.unknown) bits.push(`${s.unknown} unrecognised`);
  $('results-meta').textContent = bits.join(' · ');
}

const lineLabel = (r) => (r.parts > 1 ? `${r.line}·${r.part}` : String(r.line));

/** The CIN written out with each field in its own colour. */
function colouredId(r) {
  const wrap = document.createDocumentFragment();
  if (r.kind !== 'cin' || r.value.length !== CIN_LENGTH || !r.decoded) {
    // For a line that is not an identifier at all, the cleaned-up version is
    // meaningless, so show what was actually pasted.
    const shown = r.kind === 'unknown' ? r.raw.trim() : r.value;
    wrap.append(document.createTextNode(shown || r.raw.trim() || '–'));
    return wrap;
  }
  for (const seg of SEGMENTS) {
    wrap.append(el('span', `seg-${seg.key}`, r.value.slice(seg.start - 1, seg.end)));
  }
  return wrap;
}

function drawRows() {
  const all = visible();
  const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
  state.page = Math.min(state.page, pages);
  const page = all.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);

  const body = $('rows');
  body.innerHTML = '';

  if (all.length === 0) {
    const tr = el('tr');
    const td = el('td');
    td.colSpan = 9;
    const blank = el('div', 'blank-slate');
    blank.append(
      el('b', null, 'Nothing matches those filters.'),
      el('span', null, 'Clear the search box, or choose “All statuses”.'),
    );
    td.append(blank);
    tr.append(td);
    body.append(tr);
  }

  for (const r of page) {
    body.append(rowFor(r));
    if (state.open.has(r)) body.append(detailFor(r));
  }

  const paging = $('paging');
  paging.hidden = pages <= 1;
  $('page-label').textContent = `Page ${state.page} of ${pages} · ${all.length.toLocaleString('en-IN')} shown`;
  $('prev').disabled = state.page === 1;
  $('next').disabled = state.page === pages;
}

function rowFor(r) {
  const d = r.decoded ?? {};
  const tr = el('tr', 'row' + (state.open.has(r) ? ' open' : ''));
  tr.tabIndex = 0;
  tr.setAttribute('aria-expanded', String(state.open.has(r)));

  const cell = (className, label, content) => {
    const td = el('td', className);
    if (label) td.dataset.label = label;
    if (content instanceof Node) td.append(content);
    else if (content !== null && content !== undefined && content !== '') td.textContent = content;
    else td.append(el('span', 'nil', '–'));
    return td;
  };

  tr.append(cell('col-line', null, lineLabel(r)));

  const id = cell('col-id', 'Number', colouredId(r));
  const name = nameFor(r);
  if (name) id.append(el('span', 'company', name));
  if (r.duplicateOf !== null) id.append(el('span', 'dup', `Also on line ${r.duplicateOf}`));
  tr.append(id);

  const badge = el('span', `badge ${r.status}`);
  badge.append(el('span', 'dot'), document.createTextNode(STATUS_LABEL[r.status]));
  tr.append(cell(null, 'Status', badge));

  const entity = r.kind === 'cin' ? 'Company' : r.kind === 'llpin' ? 'LLP' : null;
  tr.append(cell(null, 'Entity', entity ? el('span', 'tag', entity) : null));
  tr.append(cell(null, 'Listing', d.listing ?? null));
  tr.append(cell(null, 'State', d.stateName ?? (d.stateCode ? `${d.stateCode} (not known)` : null)));
  tr.append(cell('col-year', 'Year', d.year ?? null));
  tr.append(cell(null, 'Company type', d.classLabel ?? (d.classCode ? `${d.classCode} (not known)` : null)));

  const chev = el('td', 'col-expand');
  chev.innerHTML =
    '<span class="chevron"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></span>';
  tr.append(chev);

  const toggle = () => {
    if (state.open.has(r)) state.open.delete(r);
    else state.open.add(r);
    drawRows();
  };

  tr.addEventListener('click', toggle);
  tr.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle();
    }
  });

  return tr;
}

/* ================================================================ Detail */

const ISSUE_GLYPH = { error: '!', review: '?', warning: '!', note: 'i' };

/**
 * Issue text, with any “x” quoted single character set in the mono face.
 * Without this an O and a 0 in the same sentence look identical, which is
 * exactly the mistake these messages exist to explain.
 */
function issueText(message) {
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const match of message.matchAll(/[“"](.)[”"]/gu)) {
    frag.append(document.createTextNode(message.slice(last, match.index)));
    frag.append(el('code', null, match[1]));
    last = match.index + match[0].length;
  }
  frag.append(document.createTextNode(message.slice(last)));
  return frag;
}

function detailFor(r) {
  const tr = el('tr', 'detail');
  const td = el('td');
  td.colSpan = 9;
  const body = el('div', 'detail-body');

  // 1. The number broken into its parts, same colours as the explainer.
  if (r.kind === 'cin' && r.decoded) {
    const section = el('section');
    section.append(el('h3', null, 'What this number says'));
    const strip = el('div', 'anatomy');
    renderAnatomy(strip, r.value, r.decoded);
    section.append(strip);
    body.append(section);
  }

  // 2. The facts, as plain labelled values.
  const facts = el('div', 'facts');
  const fact = (label, value, note) => {
    if (value === null || value === undefined) return;
    const box = el('div', 'fact');
    box.append(el('span', 'label', label));
    const v = el('div', 'value', String(value));
    if (note) v.append(el('small', null, note));
    box.append(v);
    facts.append(box);
  };

  const d = r.decoded;
  if (d && r.kind === 'cin') {
    fact('Entity', 'Company');
    fact(
      'Company name',
      nameFor(r) ?? 'Not carried by the number',
      nameFor(r)
        ? `From ${state.nameSource}.`
        : 'A CIN encodes no name. Load a file of names, or use the lookup below.',
    );
    fact('Listing', d.listing, d.listed ? 'The L marks a company whose shares were listed.' : null);
    fact('State', d.stateName ? `${d.stateName} (${d.stateCode})` : `${d.stateCode} (not known)`, d.stateNote);
    fact('Year of incorporation', d.year, `${new Date().getFullYear() - d.year} years ago`);
    fact(
      'Company type',
      d.classLabel ? `${d.classLabel} (${d.classCode})` : `${d.classCode} (not known)`,
      d.classConfidence === 'reported'
        ? 'This code is widely reported but we have not confirmed it in an MCA document.'
        : null,
    );
    fact(
      'Industry',
      d.industryName ?? d.industryCode,
      d.industryName ? `NIC division ${d.industryDivision} · code ${d.industryCode}` : null,
    );
    fact('Registration number', d.registration, 'The serial number given by the Registrar.');
  } else if (d && r.kind === 'llpin') {
    fact('Entity', 'Limited Liability Partnership');
    if (nameFor(r)) fact('Name', nameFor(r), `From ${state.nameSource}.`);
    fact('LLPIN', r.value);
    fact('State', 'Not encoded', 'An LLPIN carries no state code.');
    fact('Year of incorporation', 'Not encoded', 'An LLPIN carries no year.');
    fact('Listing', 'Not applicable', 'An LLP has no listed or unlisted status.');
  }
  if (r.duplicateOf !== null) fact('Duplicate', `First seen on line ${r.duplicateOf}`);

  if (facts.children.length) {
    const section = el('section');
    section.append(el('h3', null, 'Details'));
    section.append(facts);
    body.append(section);
  }

  // 3. What is wrong, or worth knowing.
  if (r.issues.length) {
    const section = el('section');
    const errors = r.issues.filter((i) => i.severity === 'error').length;
    section.append(el('h3', null, errors ? `${errors} problem${errors === 1 ? '' : 's'}` : 'Notes'));

    const list = el('div', 'issues');
    for (const i of r.issues) {
      const box = el('div', `issue ${i.severity}`);
      box.append(el('span', 'glyph', ISSUE_GLYPH[i.severity] ?? 'i'));
      const copy = el('div');
      copy.append(issueText(i.message));
      if (i.hint) {
        const hint = el('span', 'hint');
        hint.append(issueText(i.hint));
        copy.append(hint);
      }
      box.append(copy);
      list.append(box);
    }
    section.append(list);
    body.append(section);
  }

  // 4. Where exactly the bad characters are.
  const flagged = new Set(r.issues.filter((i) => i.severity === 'error').flatMap((i) => i.positions ?? []));
  if (flagged.size && r.value) {
    const section = el('section');
    section.append(el('h3', null, 'Character by character'));
    const map = el('div', 'charmap');
    [...r.value].forEach((char, i) => {
      map.append(el('span', flagged.has(i + 1) ? 'flag' : null, char));
    });
    section.append(map);
    body.append(section);
  }

  // 5. What was pasted versus what was checked, plus the actions.
  const section = el('section');
  section.append(el('h3', null, 'As pasted'));
  const pair = el('dl', 'raw-pair');
  const row = (dt, dd) => {
    const line = el('div');
    line.append(el('dt', null, dt), el('dd', null, dd));
    pair.append(line);
  };
  row('You pasted', r.raw.trim() || '(nothing)');
  if (r.raw.trim() !== r.value) row('Checked as', r.value || '(nothing)');
  section.append(pair);

  const actions = el('div', 'detail-actions');
  actions.style.marginTop = '14px';
  const copyBtn = el('button', 'btn btn-outline btn-sm', 'Copy this number');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    copy(r.value, 'Number copied');
  });
  actions.append(copyBtn);

  if (r.kind === 'cin' && r.decoded) {
    // MCA's master-data page is a form post, so the CIN cannot be put in the
    // URL. Copying it on the way out leaves one paste to do, not a retype.
    const mca = el('a', 'btn btn-primary btn-sm', 'Get the name from MCA ↗');
    mca.href = 'https://www.mca.gov.in/mcafoportal/viewCompanyMasterData.do';
    mca.target = '_blank';
    mca.rel = 'noopener noreferrer';
    mca.addEventListener('click', (e) => {
      e.stopPropagation();
      copy(r.value, 'CIN copied. Paste it into the MCA form.');
    });

    const web = el('a', 'btn btn-outline btn-sm', 'Search the web ↗');
    web.href = `https://www.google.com/search?q=${encodeURIComponent(r.value)}`;
    web.target = '_blank';
    web.rel = 'noopener noreferrer';
    web.addEventListener('click', (e) => e.stopPropagation());

    actions.append(mca, web);
  }
  section.append(actions);
  body.append(section);

  td.append(body);
  tr.append(td);
  return tr;
}

/* ================================================================ Anatomy */

const PART_NOTE = {
  listing: (d) => (d.listed ? 'Listed on a stock exchange' : 'Not listed on a stock exchange'),
  industry: (d) => d.industryName ?? (d.industryUnclassified ? 'Not classified by MCA' : 'Industry code'),
  state: (d) => d.stateName ?? 'Not a code MCA uses',
  year: (d) => `Incorporated in ${d.year}`,
  class: (d) => d.classLabel ?? 'Not a class we recognise',
  registration: () => 'Serial number with the Registrar',
};

function renderAnatomy(target, cin, decoded) {
  target.innerHTML = '';
  for (const seg of SEGMENTS) {
    const part = el('div', 'part');
    part.style.setProperty('--part', `var(--seg-${seg.key})`);

    // The characters and the rule under them size to the characters; the
    // label and note below size to the column, so they never collide with
    // the next part when a segment is only one or two characters wide.
    const marks = el('div', 'marks');
    const glyphs = el('div', 'glyphs');
    for (const char of cin.slice(seg.start - 1, seg.end)) glyphs.append(el('span', null, char));
    marks.append(glyphs, el('div', 'rule'));
    part.append(marks);

    part.append(el('div', 'part-label', seg.short));
    part.append(el('div', 'part-value', PART_NOTE[seg.key](decoded)));
    target.append(part);
  }
}

/* ================================================================ Export */

const CSV_COLUMNS = [
  ['line', (r) => lineLabel(r)],
  ['pasted', (r) => r.raw.trim()],
  ['checked', (r) => r.value],
  ['company_name', (r) => nameFor(r) ?? ''],
  ['entity', (r) => (r.kind === 'cin' ? 'Company' : r.kind === 'llpin' ? 'LLP' : 'Unrecognised')],
  ['status', (r) => STATUS_LABEL[r.status]],
  ['listing', (r) => r.decoded?.listing ?? ''],
  ['state_code', (r) => r.decoded?.stateCode ?? ''],
  ['state', (r) => r.decoded?.stateName ?? ''],
  ['year', (r) => r.decoded?.year ?? ''],
  ['class_code', (r) => r.decoded?.classCode ?? ''],
  ['company_type', (r) => r.decoded?.classLabel ?? ''],
  ['industry_code', (r) => r.decoded?.industryCode ?? ''],
  ['industry', (r) => r.decoded?.industryName ?? ''],
  ['registration_number', (r) => r.decoded?.registration ?? ''],
  ['duplicate_of_line', (r) => (r.duplicateOf === null ? '' : r.duplicateOf)],
  ['issues', (r) => r.issues.map((i) => i.message).join(' | ')],
];

/**
 * RFC 4180 quoting. A leading =, +, - or @ makes Excel treat a cell as a
 * formula, so those are prefixed with an apostrophe.
 */
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /["\n\r,]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = el('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const stamp = () => new Date().toISOString().slice(0, 10);

function exportAs(format) {
  const rows = visible();
  if (!rows.length) return toast('Nothing to export with these filters');

  if (format === 'csv') {
    const lines = [
      CSV_COLUMNS.map(([name]) => name).join(','),
      ...rows.map((r) => CSV_COLUMNS.map(([, read]) => csvCell(read(r))).join(',')),
    ];
    // The BOM makes Excel open UTF-8 correctly.
    download(`cin-check-${stamp()}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  } else {
    const payload = {
      checkedOn: new Date().toISOString(),
      shown: rows.length,
      ofTotal: state.results.length,
      results: rows.map((r) => ({
        line: r.line,
        pasted: r.raw,
        checked: r.value,
        companyName: nameFor(r),
        entity: r.kind,
        status: r.status,
        statusLabel: STATUS_LABEL[r.status],
        decoded: r.decoded,
        duplicateOfLine: r.duplicateOf,
        issues: r.issues.map(({ code, severity, message, hint, positions }) => ({
          code,
          severity,
          message,
          hint,
          positions,
        })),
      })),
    };
    download(`cin-check-${stamp()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  toast(`Exported ${rows.length.toLocaleString('en-IN')} ${rows.length === 1 ? 'row' : 'rows'}`);
}

async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast('Your browser would not let the page copy that');
  }
}

/* ================================================================ Files */

function readFile(file) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) return toast('That file is larger than 8 MB');

  const reader = new FileReader();
  reader.onload = () => {
    paste.value = String(reader.result ?? '');
    onInput();
    toast(`Loaded ${file.name}`);
    run();
  };
  reader.onerror = () => toast('That file could not be read');
  reader.readAsText(file);
}

const composer = $('composer');
['dragenter', 'dragover'].forEach((type) =>
  composer.addEventListener(type, (e) => {
    e.preventDefault();
    composer.classList.add('dropping');
  }),
);
['dragleave', 'drop'].forEach((type) =>
  composer.addEventListener(type, (e) => {
    e.preventDefault();
    if (type === 'dragleave' && composer.contains(e.relatedTarget)) return;
    composer.classList.remove('dropping');
  }),
);
composer.addEventListener('drop', (e) => readFile(e.dataTransfer?.files?.[0]));

/* ================================================================ Wiring */

$('check').addEventListener('click', () => run());

$('clear').addEventListener('click', () => {
  paste.value = '';
  onInput();
  state.results = [];
  state.summary = null;
  $('results').hidden = true;
  paste.focus();
});

document.querySelectorAll('[data-sample]').forEach((button) =>
  button.addEventListener('click', () => {
    paste.value = SAMPLES[button.dataset.sample];
    onInput();
    run();
  }),
);

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    run();
  }
});

$('search').addEventListener('input', (e) => {
  state.search = e.target.value;
  state.page = 1;
  drawRows();
});

$('filter-status').addEventListener('change', (e) => {
  state.status = e.target.value;
  state.page = 1;
  draw();
});

$('filter-kind').addEventListener('change', (e) => {
  state.kind = e.target.value;
  state.page = 1;
  drawRows();
});

$('prev').addEventListener('click', () => {
  state.page = Math.max(1, state.page - 1);
  drawRows();
  $('results-heading').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('next').addEventListener('click', () => {
  state.page += 1;
  drawRows();
  $('results-heading').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('copy-valid').addEventListener('click', () => {
  const good = visible().filter((r) => r.status === 'valid' || r.status === 'notes');
  if (!good.length) return toast('No valid numbers to copy');
  copy(good.map((r) => r.value).join('\n'), `Copied ${good.length} valid ${good.length === 1 ? 'number' : 'numbers'}`);
});

/* ================================================================ Names */

/**
 * A CIN carries no company name, so names can only come from a list the user
 * already has. Any delimited file with a column of identifiers and a column
 * of names will do; readNameFile works out which column is which.
 */
function loadNames(file) {
  if (!file) return;
  if (file.size > 32 * 1024 * 1024) return toast('That file is larger than 32 MB');

  const reader = new FileReader();
  reader.onload = () => {
    const outcome = readNameFile(String(reader.result ?? ''));
    if (!outcome.ok) {
      drawNamesBar();
      return toast(outcome.reason);
    }

    state.names = outcome.names;
    state.nameSource = file.name;
    drawNamesBar(outcome.columns);
    drawRows();
    toast(`Loaded ${outcome.names.size.toLocaleString('en-IN')} company names`);
    announce(`${outcome.names.size} company names loaded from ${file.name}.`);
  };
  reader.onerror = () => toast('That file could not be read');
  reader.readAsText(file);
}

function drawNamesBar(columns) {
  const bar = $('names-bar');
  bar.innerHTML = '';

  if (!state.names.size) {
    bar.hidden = true;
    return;
  }

  const matched = state.results.filter((r) => state.names.has(r.value)).length;
  bar.hidden = false;
  bar.append(
    el('b', null, `${state.names.size.toLocaleString('en-IN')} names`),
    document.createTextNode(
      ` from ${state.nameSource}` +
        (columns ? ` (${columns.key} and ${columns.name})` : '') +
        `. Matched ${matched.toLocaleString('en-IN')} of ${state.results.length.toLocaleString('en-IN')} rows.`,
    ),
  );

  const clear = el('button', null, 'Remove');
  clear.type = 'button';
  clear.addEventListener('click', () => {
    state.names = new Map();
    state.nameSource = null;
    drawNamesBar();
    drawRows();
    toast('Company names removed');
  });
  bar.append(clear);
}

$('load-names').addEventListener('click', () => $('name-file').click());
$('name-file').addEventListener('change', (e) => {
  loadNames(e.target.files?.[0]);
  e.target.value = '';
});

const exportButton = $('export-open');
const exportMenu = $('export-menu');

exportButton.addEventListener('click', (e) => {
  e.stopPropagation();
  const open = exportMenu.hidden;
  exportMenu.hidden = !open;
  exportButton.setAttribute('aria-expanded', String(open));
});

exportMenu.addEventListener('click', (e) => {
  const button = e.target.closest('[data-export]');
  if (!button) return;
  exportAs(button.dataset.export);
  exportMenu.hidden = true;
  exportButton.setAttribute('aria-expanded', 'false');
});

document.addEventListener('click', () => {
  if (!exportMenu.hidden) {
    exportMenu.hidden = true;
    exportButton.setAttribute('aria-expanded', 'false');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !exportMenu.hidden) {
    exportMenu.hidden = true;
    exportButton.setAttribute('aria-expanded', 'false');
    exportButton.focus();
  }
});

/* ================================================================ Start */

$('shortcut').textContent = MAC ? '⌘↵' : 'Ctrl ↵';
renderAnatomy($('anatomy'), 'L17110MH1973PLC019786', decodeCin('L17110MH1973PLC019786'));
drawGutter();
drawTally();
