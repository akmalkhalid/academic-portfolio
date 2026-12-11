// scripts/slim-html.mjs
// Runs after `next build` (see "postbuild" in package.json) on the finished static site in out/.
//
// Why: the hand-made pages in public/ (talk decks, workshop kits, course pages) are self-contained
// HTML files with every image embedded as base64. That keeps them easy to edit and upload, but a
// deck like talks/ai-radiography weighs 53 MB, and a phone has to download all of it before the
// first slide shows.
//
// What it does, for each .html in out/ larger than MIN_HTML_BYTES:
//   1. Finds every embedded image or video (data:image/png|jpeg|webp|gif, data:video/mp4|webm) larger than
//      MIN_IMAGE_BYTES. Small ones (icons, logos) stay inline: a separate request would cost more.
//   2. Writes each image once to out/inline-img/<hash>.<ext>, as WebP when that is smaller:
//        JPEG  -> WebP quality 82
//        PNG   -> the smallest of lossless WebP, near-lossless WebP, and (for photo-like images only)
//                 lossy WebP quality 88; lossless is preferred unless lossy is far smaller
//        WebP, GIF, MP4, WebM -> copied as they are
//      Only images larger than 4K (MAX_SIDE px on the longest side) are scaled down, so photos stay
//      sharp even full-screen on high-resolution displays. The original is kept if WebP is not smaller.
//      A strict Content-Security-Policy in the page (img-src data: blob:) gets 'self' added to
//      img-src and media-src, and nothing else in the policy changes.
//   3. Replaces the data: URL with /inline-img/<hash>.<ext>. This works the same in <img src>,
//      CSS url(), JavaScript strings and iframe srcdoc, so nothing in the page has to change.
//   4. Gives <img> tags after the first FIRST_EAGER ones loading="lazy" decoding="async", and adds
//      a tiny script that, once the page has loaded, fetches the rest in the background (unless the
//      visitor has Data Saver on), so the next slides are ready while presenting.
//
// The source files in public/ are never touched: keep uploading self-contained HTML as before.
// Usage: node scripts/slim-html.mjs [outDir]          (default: out)
//        node scripts/slim-html.mjs out --dry-run     (report only, write nothing)

import fs from 'node:fs'
import path from 'node:path'

// Position of the last </body> (any case). Searches the original text: lowercasing a copy can
// change its length (some Unicode characters) and shift every index after them.
function lastBodyClose(html) { let at = -1; for (const m of html.matchAll(/<\/body\s*>/gi)) at = m.index; return at }
import crypto from 'node:crypto'
import sharp from 'sharp'

const OUT = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'out')
const DRY = process.argv.includes('--dry-run')
const MIN_HTML_BYTES = 300 * 1024
const MIN_IMAGE_BYTES = 6 * 1024        // decoded size; smaller images stay inline
const MAX_SIDE = 3840
const FIRST_EAGER = 3
const IMG_DIR = 'inline-img'
const IMG_URL = '/' + IMG_DIR + '/'

const DATA_URL = /data:(?:image|video)\/(png|jpeg|jpg|webp|gif|mp4|webm);base64,([A-Za-z0-9+/]+={0,2})/g
const done = new Map() // hash -> public url (images shared by several pages are written once)

function walk(dir, list = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== IMG_DIR && e.name !== '_next') walk(p, list) }
    else if (e.name.endsWith('.html') && fs.statSync(p).size > MIN_HTML_BYTES) list.push(p)
  }
  return list
}

async function encode(kind, buf) {
  if (kind === 'mp4' || kind === 'webm') return { ext: kind, data: buf } // videos: moved out, never re-encoded
  const meta = await sharp(buf, { animated: true }).metadata()
  if (kind === 'gif' || (meta.pages && meta.pages > 1)) return { ext: kind === 'jpg' ? 'jpeg' : kind, data: buf }
  const big = Math.max(meta.width || 0, meta.height || 0) > MAX_SIDE
  const base = () => {
    const s = sharp(buf)
    return big ? s.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true }) : s
  }
  const orig = { ext: kind === 'jpg' ? 'jpeg' : kind, data: buf }
  let best = orig
  const consider = (c) => { if (c.data.length < best.data.length) best = c }

  if (kind === 'webp') {
    if (big) consider({ ext: 'webp', data: await base().webp({ quality: 85, effort: 4 }).toBuffer() })
    return best
  }
  if (kind === 'jpeg' || kind === 'jpg') {
    consider({ ext: 'webp', data: await base().webp({ quality: 82, effort: 4 }).toBuffer() })
    return best
  }
  // PNG: prefer lossless unless the picture is photo-like and lossy is far smaller.
  const lossless = await base().webp({ lossless: true, effort: 4 }).toBuffer()
  const near = await base().webp({ nearLossless: true, quality: 60, effort: 4 }).toBuffer()
  const lossy = await base().webp({ quality: 88, alphaQuality: 100, effort: 4 }).toBuffer()
  consider({ ext: 'webp', data: lossless })
  consider({ ext: 'webp', data: near })
  if (lossy.length < 0.4 * Math.min(lossless.length, near.length)) consider({ ext: 'webp', data: lossy })
  return best
}

async function slimFile(file) {
  const before = fs.statSync(file).size
  let html = fs.readFileSync(file, 'utf8')
  const found = new Map() // full data URL -> {kind, b64}
  for (const m of html.matchAll(DATA_URL)) {
    if (found.has(m[0])) continue
    if ((m[2].length * 3) / 4 < MIN_IMAGE_BYTES) continue
    found.set(m[0], { kind: m[1], b64: m[2] })
  }
  if (!found.size) return null

  const urls = new Map()
  for (const [full, { kind, b64 }] of found) {
    const buf = Buffer.from(b64, 'base64')
    const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)
    if (!done.has(hash)) {
      let out
      try { out = await encode(kind, buf) } catch (e) { console.warn(`  skip unreadable image in ${path.relative(OUT, file)}: ${e.message}`); continue }
      const name = `${hash}.${out.ext}`
      if (!DRY) {
        fs.mkdirSync(path.join(OUT, IMG_DIR), { recursive: true })
        fs.writeFileSync(path.join(OUT, IMG_DIR, name), out.data)
      }
      done.set(hash, { url: IMG_URL + name, bytes: out.data.length })
    }
    urls.set(full, done.get(hash).url)
  }
  // Replace longest first so no data URL is a prefix of another that has not been replaced yet.
  for (const full of [...urls.keys()].sort((a, b) => b.length - a.length)) html = html.split(full).join(urls.get(full))

  // A page with a strict Content-Security-Policy (e.g. img-src data: blob:) would now block its own
  // images and videos. Allow 'self' for img-src and media-src only; every other directive stays as written.
  // Also matches the HTML-escaped copy inside iframe srcdoc (&lt;meta http-equiv=&quot;...&quot;).
  const Q = `(?:\\\\"|"|'|&quot;|&#34;|&#x22;)` // also \" inside JSON strings
  const cspMeta = new RegExp(`(http-equiv=${Q}Content-Security-Policy${Q}[^>]*?content=)(${Q})(.*?)\\2`, 'gi')
  html = html.replace(cspMeta, (m, head, q, csp) => {
    // Quote 'self' the same way the policy already quotes its keywords (raw ' or an entity).
    const sq = (csp.match(/&#x27;|&#39;|&apos;|'/) || ["'"])[0]
    const self = `${sq}self${sq}`
    const parts = csp.split(';').map((s) => s.trim()).filter(Boolean)
    for (const dir of ['img-src', 'media-src']) {
      const i = parts.findIndex((p) => p.toLowerCase().startsWith(dir))
      if (i > -1) { if (!parts[i].includes(self)) parts[i] = dir + ' ' + self + parts[i].slice(dir.length) }
      else if (parts.some((p) => /^default-src\b/i.test(p) && !p.includes(self) && !p.includes('*'))) parts.push(`${dir} ${self} data: blob:`)
    }
    return head + q + parts.join('; ') + q
  })

  // Lazy-load extracted images after the first few, in real <img> tags only.
  let seen = 0
  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (!tag.includes(IMG_URL)) return tag
    seen++
    if (seen <= FIRST_EAGER || /\sloading\s*=/i.test(tag)) return tag
    return tag.replace(/^<img\b/i, '<img loading="lazy" decoding="async"')
  })
  if (seen > FIRST_EAGER && !html.includes('data-slim-warm')) {
    const warm = `<script data-slim-warm>addEventListener('load',function(){var c=navigator.connection;if(c&&c.saveData)return;` +
      `var go=function(){document.querySelectorAll('img[loading="lazy"]').forEach(function(i){if(i.src.indexOf('${IMG_URL}')>-1)i.loading='eager'})};` +
      `('requestIdleCallback' in window)?requestIdleCallback(go,{timeout:4000}):setTimeout(go,2000)})</script>`
    const at = lastBodyClose(html)
    html = at > -1 ? html.slice(0, at) + warm + html.slice(at) : html + warm
  }
  if (!DRY) fs.writeFileSync(file, html)
  return { file: path.relative(OUT, file), before, after: Buffer.byteLength(html), images: urls.size }
}

const t0 = Date.now()
if (!fs.existsSync(OUT)) { console.error(`slim-html: ${OUT} not found; run next build first`); process.exit(1) }
const rows = []
for (const f of walk(OUT)) {
  const r = await slimFile(f)
  if (r) rows.push(r)
}
const imgBytes = [...done.values()].reduce((a, b) => a + b.bytes, 0)
const mb = (n) => (n / 1048576).toFixed(1).padStart(6) + ' MB'
console.log(`slim-html${DRY ? ' (dry run)' : ''}: ${rows.length} pages, ${done.size} images (${mb(imgBytes).trim()} as files) in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
for (const r of rows.sort((a, b) => b.before - a.before)) console.log(`${mb(r.before)} -> ${mb(r.after)}  ${String(r.images).padStart(4)} img  ${r.file}`)
