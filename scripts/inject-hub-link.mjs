// scripts/inject-hub-link.mjs
// Runs after `next build` (postbuild). Inlines public/shared/hub-link.js into every built kit and
// deck under out/talks/ and out/workshops/ (not the two hub pages), so each one carries a small
// "← All talks / All workshops" pill back to its hub. The uploaded HTML in public/ is not changed,
// so re-uploaded kits and decks keep the pill automatically.
// Inline rather than <script src>, because some decks ship a Content-Security-Policy that allows
// inline scripts only.
import fs from 'node:fs'
import path from 'node:path'

// Position of the last </body> (any case). Searches the original text: lowercasing a copy can
// change its length (some Unicode characters) and shift every index after them.
function lastBodyClose(html) { let at = -1; for (const m of html.matchAll(/<\/body\s*>/gi)) at = m.index; return at }

const OUT = path.resolve(process.argv[2] || 'out')
const code = fs.readFileSync(path.resolve('public/shared/hub-link.js'), 'utf8')
const tag = `<script data-hub-link>${code.replace(/<\/script/gi, '<\\/script')}</script>`

function walk(dir, list = []) {
  if (!fs.existsSync(dir)) return list
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, list)
    else if (e.name.endsWith('.html')) list.push(p)
  }
  return list
}

let done = 0
for (const hub of ['talks', 'workshops']) {
  const root = path.join(OUT, hub)
  for (const file of walk(root)) {
    if (path.relative(root, file) === 'index.html') continue // the hub page itself
    let html = fs.readFileSync(file, 'utf8')
    if (html.includes('data-hub-link')) continue
    const at = lastBodyClose(html)
    html = at > -1 ? html.slice(0, at) + tag + html.slice(at) : html + tag
    fs.writeFileSync(file, html)
    done++
  }
}
console.log(`hub-link: back-to-hub pill added to ${done} kit and deck pages`)
