// /creator — things I make, games first. Everything is driven by
// content/creations.yml: this file only groups the items by kind and renders a
// card per item. Kinds with no items yet are not shown, so the page grows as
// entries are added. Cards use background: var(--panel), so they pick up the
// site's 3D panel treatment and both themes without extra CSS.
import type { Metadata } from 'next'
import { s } from '@/lib/style'
import { getCreations, type Creation } from '@/lib/content'
import PageBanner from '@/components/PageBanner'

export const metadata: Metadata = {
  title: 'Creator — Mohd Nor Akmal Khalid',
  description:
    'Games and interactive pieces I build to make ideas from computing playable: Reboot in Orbit, a computer architecture game aboard a silent satellite, Kopi Kabur, a fuzzy logic game at a Malaysian kopitiam, and Gred Mangga, a neural network game at a mango stall.',
}

const stack = "'Space Grotesk', system-ui, sans-serif"
const mono = (css: string) => s(`font-family:'JetBrains Mono',monospace;${css}`)

function Card({ c, kindId }: { c: Creation; kindId: string }) {
  const cta = c.cta || (kindId === 'games' ? 'Play' : 'Open')
  return (
    <article id={c.id} className="cr-card" style={s('background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column')}>
      <a href={c.href} className="cr-cover" aria-label={`${cta} ${c.title}`} tabIndex={-1}>
        {c.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.cover} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="cr-emoji" aria-hidden="true">{c.emoji || '✦'}</span>
        )}
      </a>

      <div style={s('padding:20px 22px 22px;display:flex;flex-direction:column;gap:10px;flex:1')}>
        <div>
          <h3 style={s(`font-family:${stack};font-size:22px;font-weight:600;line-height:1.2;margin:0;color:var(--ink)`)}>{c.title}</h3>
          <p style={s('margin:4px 0 0;font-size:14px;color:var(--muted)')}>{c.tagline}</p>
        </div>

        <p style={s('margin:0;font-size:14.5px;line-height:1.6;color:var(--body)')}>{c.blurb}</p>

        {c.topics && c.topics.length > 0 && (
          <ul className="cr-topics" aria-label="Concepts">
            {c.topics.map((t) => (
              <li key={t} style={mono('font-size:11.5px;padding:3px 9px;border-radius:5px;background:var(--tag-purple-bg);color:var(--tag-purple-fg)')}>{t}</li>
            ))}
          </ul>
        )}

        <div className="cr-foot">
          <div style={mono('font-size:11.5px;letter-spacing:.04em;color:var(--faint);display:flex;flex-wrap:wrap;gap:4px 10px')}>
            {(c.facts || []).map((f) => <span key={f}>{f}</span>)}
            {c.course && (
              <a href={c.course.href} className="cr-course">Built for {c.course.label}</a>
            )}
          </div>
          <a href={c.href} className="cr-play" style={mono('')}>
            {cta} →
          </a>
        </div>
      </div>
    </article>
  )
}

export default function CreatorPage() {
  const { kinds, items } = getCreations()
  const groups = kinds
    .map((k) => ({ ...k, items: items.filter((c) => c.kind === k.id) }))
    .filter((g) => g.items.length > 0)

  return (
    <div data-screen-label="Creator" style={s('min-height:100vh;overflow-x:hidden')}>
      <PageBanner
        eyebrow="/ creator · things I make"
        title="Ideas you can play with."
        lede="Games and interactive pieces I build so that an idea from computing can be felt before it is formalised. Each one runs in the browser and keeps your progress on your own device."
      >
        {groups.length > 1 &&
          groups.map((g) => (
            <a key={g.id} href={`#${g.id}`} className="banner-jump">↓ {g.title}</a>
          ))}
      </PageBanner>

      {groups.map((g) => (
        <section key={g.id} id={g.id} style={s('max-width:1120px;margin:0 auto;padding:44px 28px 10px')}>
          <header style={s('display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:6px')}>
            <h2 style={s(`font-family:${stack};font-size:28px;font-weight:600;margin:0;color:var(--ink)`)}>{g.title}</h2>
            <span style={mono('font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint)')}>
              {g.items.length} {g.items.length === 1 ? 'piece' : 'pieces'}
            </span>
          </header>
          {g.lede && <p style={s('margin:0 0 22px;max-width:720px;font-size:15px;line-height:1.6;color:var(--body)')}>{g.lede}</p>}
          <div className="cr-grid">
            {g.items.map((c) => <Card key={c.id} c={c} kindId={g.id} />)}
          </div>
        </section>
      ))}

      <div style={s('height:70px')} />
    </div>
  )
}
