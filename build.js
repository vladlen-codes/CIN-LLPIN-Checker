/**
 * Bundles the site into one self-contained dist/index.html.
 *
 * The site works perfectly well as the plain files in this folder. This
 * exists only so the whole thing can be handed over, emailed or dropped onto
 * a host as a single file with no module loading at all.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = import.meta.dirname;
const read = (path) => readFile(join(root, path), 'utf8');

/** Strips ES module syntax so the files can be concatenated into one script. */
const flatten = (source) =>
  source
    .replace(/^import\s+[\s\S]*?from\s+'[^']+';\s*$/gm, '')
    .replace(/^export\s+(?=const|function|class|let)/gm, '')
    .trim();

const [html, css, data, cin, app] = await Promise.all([
  read('index.html'),
  read('styles.css'),
  read('src/data.js'),
  read('src/cin.js'),
  read('app.js'),
]);

const script = [data, cin, app].map(flatten).join('\n\n');

const bundled = html
  .replace('<link rel="stylesheet" href="styles.css" />', `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="app.js"></script>', `<script type="module">\n${script}\n</script>`);

await mkdir(join(root, 'dist'), { recursive: true });
await writeFile(join(root, 'dist/index.html'), bundled);

const kb = (bundled.length / 1024).toFixed(0);
console.log(`dist/index.html written: ${kb} KB, no external files but the fonts.`);
