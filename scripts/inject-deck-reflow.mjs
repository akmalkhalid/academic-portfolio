// scripts/inject-deck-reflow.mjs
// Runs after `next build` (postbuild). Adds <script src="/shared/deck-reflow.js"> to each deck listed
// in scripts/deck-reflow.json, inside the built copy in out/. The uploaded HTML in public/ is not
// changed, so a re-uploaded deck keeps its phone scroll view automatically.
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve(process.argv[2] || 'out')
const cfg = JSON.parse(fs.readFileSync(path.resolve('scripts/deck-reflow.json'), 'utf8'))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
let done = 0
for (const [rel, opt] of Object.entries(cfg.decks)) {
  const file = path.join(OUT, rel)
  if (!fs.existsSync(file)) { console.warn(`deck-reflow: missing ${rel} (skipped)`); continue }
  let html = fs.readFileSync(file, 'utf8')
  if (html.includes('/shared/deck-reflow.js')) continue
  const attrs = [opt.slides && `data-slides="${esc(opt.slides)}"`, opt.css && `data-css="${esc(opt.css)}"`].filter(Boolean).join(' ')
  const tag = `<script src="/shared/deck-reflow.js" defer${attrs ? ' ' + attrs : ''}></script>`
  const at = html.toLowerCase().lastIndexOf('</body>')
  html = at > -1 ? html.slice(0, at) + tag + html.slice(at) : html + tag
  fs.writeFileSync(file, html)
  done++
}
console.log(`deck-reflow: phone scroll view added to ${done} decks`)
