// Uploads the book files into the ORDERS KV namespace as binary parts of up to 20 MB.
// books/ holds the PDF already split (pdf.0, pdf.1) and the whole EPUB.
// Run from this folder after the KV id is set in wrangler.toml:  node upload-books.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const PART = 20 * 1024 * 1024;
const win = process.platform === 'win32';
const put = (key, args) => {
  console.log('put', key);
  execFileSync(win ? 'npx.cmd' : 'npx', ['wrangler', 'kv', 'key', 'put', key, ...args, '--binding', 'ORDERS', '--remote'], { stdio: 'inherit', shell: win });
};
const tmp = '.parts';
mkdirSync(tmp, { recursive: true });
const sources = {
  pdf: existsSync('books/Built_to_Think.pdf') ? ['books/Built_to_Think.pdf'] : ['books/pdf.0', 'books/pdf.1'],
  epub: ['books/Built_to_Think.epub'],
};
for (const [fmt, list] of Object.entries(sources)) {
  const buf = Buffer.concat(list.map((p) => readFileSync(p)));
  const n = Math.ceil(buf.length / PART);
  console.log(`${fmt}: ${(buf.length / 1048576).toFixed(1)} MB in ${n} part(s)`);
  for (let i = 0; i < n; i++) {
    const p = join(tmp, `${fmt}.${i}`);
    writeFileSync(p, buf.subarray(i * PART, (i + 1) * PART));
    put(`file:${fmt}:${i}`, ['--path', p]);
  }
  put(`file:${fmt}:parts`, [String(n)]);
}
rmSync(tmp, { recursive: true, force: true });
console.log('Done. Both books are in KV.');
