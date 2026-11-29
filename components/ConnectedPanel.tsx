'use client'

// components/ConnectedPanel.tsx — "Connected to this", the strip under the topic map on /research.
//
// It answers one question for whatever is in focus on the page (a paper, a topic, a stage,
// a year, a search, or nothing): WHAT ELSE BELONGS WITH IT?
//
//     Grants      Students      Co-authors      The idea behind it
//
// How an item earns its place (the small tags under each item say which rule applied):
//   same topic   the grant or thesis is linked to the topic in content/research-links.yml
//   same stage   it carries the same research stage (Generate / Evaluate / Search)
//   in 2021      it was running in the year in focus (for a paper: its publication year)
// Items are ranked by how many rules they meet; "same topic" counts three times.
// When a topic or a paper is in focus the bar is higher, so the list stays meaningful:
//   topic  only items linked to that topic (if there are none, items of its stage instead)
//   paper  items linked to its topic, plus items of its stage that were running that year
// With nothing in focus the panel shows what is active now. It never claims that a grant paid
// for a paper: "running in 2021" only means the dates overlap.
//
// The cards are glass (translucent, blurred backdrop) over two soft lights in the colour of
// the stage in focus. They drift slowly and re-enter when the focus changes. All motion is
// CSS (.cx-* in app/globals.css) and is switched off for prefers-reduced-motion.

import type { ReactNode } from 'react'
import type { Pillar } from '@/lib/pillars'

export type CxGrant = { t: string; agency: string; amt: number; pi: boolean; y0: number; y1: number; status: string; pl: Pillar; tps: number[] }
export type CxStudent = { name: string; thesis: string; degree: string; status: string; y0: number; y1: number | null; pl: Pillar; tps: number[] }
export type CxPaper = { au: string; pl: Pillar; tp: number; y: number }
export type CxStage = { verb: string; col: string; q: string; demo: { href: string; label: string }; slot: { level: string; funding: string; title: string } }
export type Focus = {
  kind: 'paper' | 'topic' | 'stage' | 'year' | 'search' | 'all'
  label: string                 // shown after "Connected to"
  topic: number | null; pl: Pillar | null; year: number | null
}

const MONO = "'JetBrains Mono',monospace", HEAD = "'Space Grotesk',system-ui,sans-serif"
const rm = (n: number) => 'RM ' + (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n ? Math.round(n / 1e3) + 'k' : '0')
const SELF = /^khalid,\s*m/i                                    // the site owner, left out of the co-author list
// "Yusof, Umi Kalsom" -> "Umi Kalsom Yusof"
const display = (name: string) => { const [last, first] = name.split(',').map((x) => x.trim()); return first ? `${first} ${last}` : last }
const authorsOf = (au: string) => au.split(/\s+and\s+/).map((x) => x.trim()).filter((x) => x && !SELF.test(x) && !/^others$/i.test(x))

const SHOWN = 2          // grants and students listed per card; the rest sit behind "+ n more"

type Ranked<T> = { item: T; why: string[] }

// Score every record against the focus and keep those that meet at least one rule.
function rank<T extends { pl: Pillar; tps: number[] }>(list: T[], f: Focus, runsIn: (x: T, y: number) => boolean, size: (x: T) => number, activeNow: (x: T) => boolean): Ranked<T>[] {
  if (f.kind === 'all' || (f.topic == null && !f.pl && f.year == null)) {
    return list.filter(activeNow).sort((a, b) => size(b) - size(a)).map((item) => ({ item, why: ['active now'] }))
  }
  const scored = list.map((item) => {
    const why: string[] = []; let score = 0
    if (f.topic != null && item.tps.includes(f.topic)) { why.push('same topic'); score += 3 }
    if (f.pl && item.pl === f.pl) { why.push('same stage'); score += 1 }
    if (f.year != null && runsIn(item, f.year)) { why.push('in ' + f.year); score += 1 }
    return { item, why, score }
  })
  const strong = scored.filter((x) => x.score >= 3)                     // linked to the topic in focus
  const kept = f.topic == null ? scored.filter((x) => x.score > 0)
    : f.kind === 'paper' ? scored.filter((x) => x.score >= 2)            // same topic, or same stage and running that year
    : strong.length ? strong : scored.filter((x) => x.score > 0)
  return kept.sort((a, b) => b.score - a.score || size(b.item) - size(a.item))
}

function Card({ n, title, count, children, more }: { n: number; title: string; count?: number; children: ReactNode; more?: ReactNode }) {
  return (
    <div className="cx-card" data-n={n}>
      <div className="cx-head"><span>{title}</span>{count != null ? <b>{count}</b> : null}</div>
      <div className="cx-body">{children}</div>
      {more}
    </div>
  )
}
const Why = ({ why, col }: { why: string[]; col: string }) => (
  <span className="cx-why">{why.map((w) => (<i key={w} style={w === 'same topic' ? { color: col, borderColor: col + '88' } : undefined}>{w}</i>))}</span>
)

export default function ConnectedPanel({
  focus, focusKey, grants, students, papers, matched, selectedAuthors, stages, demo, thisYear, topicName, onOpen, onStage, onSearch,
}: {
  focus: Focus
  focusKey: string                           // changes whenever the focus changes; restarts the entrance animation
  grants: CxGrant[]; students: CxStudent[]
  papers: CxPaper[]; matched: boolean[]      // matched[i]: paper i is in the current selection
  selectedAuthors: string | null             // author string of the paper in focus, if any
  stages: Record<Pillar, CxStage>
  demo: { href: string; label: string } | null   // demo of the topic in focus, if it has one
  thisYear: number
  topicName: string | null
  onOpen: (tab: 'grants' | 'people' | 'ideas') => void
  onStage: (pl: Pillar) => void
  onSearch: (text: string) => void
}) {
  const col = focus.pl ? stages[focus.pl].col : '#8b7bf0'
  const G = rank(grants, focus, (g, y) => g.y0 < y + 1 && g.y1 >= y, (g) => g.amt, (g) => g.status === 'Active')
  const S = rank(students, focus, (st, y) => st.y0 <= y && y <= (st.y1 ?? thisYear), (st) => st.y0, (st) => st.status === 'Ongoing')

  // co-authors: of the paper in focus, or the most frequent across the papers in the selection
  // One person can be spelled several ways across papers ("Yusof, Umi Kalsom", "Yusof, U. K.").
  // personKey() gives every spelling of a person the same key:
  //   - the same words in the name, in any order              -> the same person
  //   - an initials-only spelling ("Yusof, U. K.") joins a full spelling with the same surname
  //     and the same initials, but only if exactly one such person exists (otherwise it stays apart)
  // The card then shows the SHORTER spelling of each person.
  const split = (a: string) => { const [last, given = ''] = a.split(',').map((x) => x.trim()); return { last: last.toLowerCase(), words: given.toLowerCase().split(/[\s.]+/).filter(Boolean) } }
  // full names are compared as a bag of words, so "Kader, Nur Izzati Ab" and "Ab Kader, Nur Izzati" are one person
  const fullKey = (a: string) => { const x = split(a); return [...x.last.split(/\s+/), ...x.words].sort().join(' ') }
  const initialsKey = (a: string) => { const x = split(a); return x.last + '|' + x.words.map((w) => w[0]).join('') }
  const initialsOnly = (a: string) => split(a).words.every((w) => w.length === 1)
  const fullByInitials = new Map<string, Set<string>>()          // "yusof|uk" -> the full spellings it could mean
  papers.forEach((p) => authorsOf(p.au).forEach((a) => { if (!initialsOnly(a)) fullByInitials.set(initialsKey(a), (fullByInitials.get(initialsKey(a)) || new Set<string>()).add(fullKey(a))) }))
  const personKey = (a: string) => {
    if (!initialsOnly(a)) return fullKey(a)
    const candidates = fullByInitials.get(initialsKey(a))
    return candidates && candidates.size === 1 ? [...candidates][0] : fullKey(a)
  }
  const joint = new Map<string, number>(), inFocus = new Map<string, number>(), spelled = new Map<string, string>()
  papers.forEach((p, i) => new Set(authorsOf(p.au).map((a) => {
    const k = personKey(a), now = spelled.get(k)
    if (!now || display(a).length < display(now).length) spelled.set(k, a)      // keep the shorter spelling
    return k
  })).forEach((k) => { joint.set(k, (joint.get(k) || 0) + 1); if (matched[i]) inFocus.set(k, (inFocus.get(k) || 0) + 1) }))
  const A: [string, number][] = (selectedAuthors != null
    ? [...new Set(authorsOf(selectedAuthors).map(personKey))].map((k) => [k, joint.get(k) || 1] as [string, number])
    : [...inFocus.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  ).map(([k, n]) => [spelled.get(k) || k, n] as [string, number])

  const stage = focus.pl ? stages[focus.pl] : null
  const more = (n: number, tab: 'grants' | 'people', word: string) => n > 0
    ? <button type="button" className="cx-more" onClick={() => onOpen(tab)}>+ {n} more {word} ↓</button> : null

  return (
    <section className="cx" aria-label="Connected to the current selection" style={{ ['--cx' as string]: col }}>
      <span className="cx-aura cx-a1" aria-hidden="true" /><span className="cx-aura cx-a2" aria-hidden="true" />
      <div className="cx-top">
        <h2 style={{ fontFamily: HEAD }}>Connected to <em>{focus.label}</em></h2>
        <span style={{ fontFamily: MONO }}>{focus.kind === 'all' ? 'pick a topic, a stage or a paper and this follows' : 'tags show why each item is here'}</span>
      </div>

      <div className="cx-grid" key={focusKey}>
        <Card n={0} title="Grants" count={G.length}
          more={more(G.length - SHOWN, 'grants', 'grants')}>
          {G.length ? G.slice(0, SHOWN).map(({ item: g, why }) => (
            <button key={g.t} type="button" className="cx-item" onClick={() => onOpen('grants')}>
              <span className="cx-t">{g.t}</span>
              <span className="cx-m">{rm(g.amt)} · {g.agency}{g.pi ? ' · led as PI' : ''} · {Math.floor(g.y0)} to {Math.floor(g.y1)}</span>
              <Why why={why} col={col} />
            </button>
          )) : <p className="cx-none">No grant is linked to this{focus.kind === 'paper' ? ' paper' : ''} yet.</p>}
        </Card>

        <Card n={1} title="Students" count={S.length} more={more(S.length - SHOWN, 'people', 'students')}>
          {S.length ? S.slice(0, SHOWN).map(({ item: st, why }) => (
            <button key={st.name + st.thesis} type="button" className="cx-item" onClick={() => onOpen('people')}>
              <span className="cx-t">{st.thesis}</span>
              <span className="cx-m">{st.name} · {st.degree} · {st.status === 'Graduated' ? 'graduated' : 'since ' + st.y0}</span>
              <Why why={why} col={col} />
            </button>
          )) : <p className="cx-none">No student is linked to this yet.</p>}
        </Card>

        <Card n={2} title={selectedAuthors != null ? 'Written with' : 'Most frequent co-authors'} count={A.length}>
          {A.length ? (
            <div className="cx-people">
              {A.slice(0, 6).map(([name, n]) => (
                <button key={name} type="button" className="cx-person" title="Show the papers written with this co-author (searches surname and first initial, so every spelling is found)" onClick={() => onSearch(name.replace(/^([^,]+),\s*(\S).*$/, '$1, $2'))}>
                  <span>{display(name)}</span><b>{n}</b>
                </button>
              ))}
            </div>
          ) : <p className="cx-none">{selectedAuthors != null ? 'A single-author paper.' : 'No co-authors in this selection.'}</p>}
          {A.length ? <p className="cx-foot">{selectedAuthors != null ? 'number = papers written together, all years' : 'number = papers together in this selection'}</p> : null}
        </Card>

        <Card n={3} title="The idea behind it">
          {stage ? (<>
            <p className="cx-idea"><b style={{ color: stage.col }}>{stage.verb}.</b> {stage.q}{topicName ? <> <span>{topicName} sits in this stage.</span></> : null}</p>
            <a className="cx-link" href={(demo || stage.demo).href}><span>Live demo</span>{(demo || stage.demo).label} →</a>
            <button type="button" className="cx-link" onClick={() => onOpen('ideas')}><span>Open {stage.slot.level} topic · {stage.slot.funding}</span>{stage.slot.title} ↓</button>
          </>) : (<>
            <p className="cx-idea">Every record belongs to one stage of a loop. Pick one:</p>
            {(Object.keys(stages) as Pillar[]).map((k) => (
              <button key={k} type="button" className="cx-link" onClick={() => onStage(k)}><span style={{ color: stages[k].col }}>{stages[k].verb}</span>{stages[k].q}</button>
            ))}
          </>)}
        </Card>
      </div>
    </section>
  )
}
