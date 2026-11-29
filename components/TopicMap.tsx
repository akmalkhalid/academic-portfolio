'use client'

// components/TopicMap.tsx — the two flat (2D) pictures at the top of /research.
//
//   TopicAtlas   WHAT the work is about. One disc per topic; topics that share vocabulary
//                sit close together. Each dot is a paper. Inside a disc the oldest paper is
//                in the middle and newer ones spiral outward, so a topic visibly grows.
//   TopicStreams WHEN each topic was alive. One row per topic, one column per year; a line
//                runs from a topic's first paper to its last. Curves are citations between
//                the author's own papers; they appear only for the topic or paper in focus,
//                because all of them at once (about 150) hide the rows.
//
// Both are plain SVG: no 3D library, no canvas. The positions are not decided here. They
// come from lib/topic-map.ts, which works them out at build time (see the four steps in
// that file). This file only draws them and reports clicks.
//
// Both pictures obey the same four inputs, so they always agree with the lists below them:
//   matched[i]  does paper i match the page's current selection (stage, year, search)?
//   upTo        the year slider: papers after this year are hidden ("the map as of 2019")
//   topic       the topic in focus, or null
//   selected    the paper in focus, or null

import type { Topic } from '@/lib/topic-map'
import type { Pillar } from '@/lib/pillars'

export type CLink = { a: number; b: number; kind: 'cite' | 'coauthor' | 'similar'; w: number }
export type MapPaper = { t: string; y: number; pl: Pillar; q: string; tp: number; dx: number; dy: number }

export const PILLAR_COL: Record<Pillar, string> = { gen: '#8b7bf0', eva: '#f2683f', sea: '#21b3a0' }
const RING: Record<string, string> = { Q1: '#f5c84c', Q2: '#cfcad9' }      // JCR Q1 and Q2 papers get a ring
const TEXT = '#ECEAF3', MUTED = '#9b96aa', FAINT = '#56516a'
const HEAD = "'Space Grotesk',system-ui,sans-serif", MONO = "'JetBrains Mono',monospace"

type Shared = {
  papers: MapPaper[]; topics: Topic[]
  topicPl: Pillar[]          // the stage most of a topic's papers belong to (sets its colour)
  matched: boolean[]; upTo: number; topic: number | null; selected: number | null
  onTopic: (k: number | null) => void; onSelect: (i: number | null) => void
}

// One paper dot. Hidden (not removed) when it is later than the slider, so it can fade in.
function Dot({ p, i, x, y, r, sh }: { p: MapPaper; i: number; x: number; y: number; r: number; sh: Shared }) {
  const born = p.y <= sh.upTo, lit = sh.matched[i] && (sh.topic == null || sh.topic === p.tp), on = sh.selected === i
  return (
    <g className="tm-dot" style={{ opacity: born ? (lit ? 1 : 0.16) : 0, pointerEvents: born ? 'auto' : 'none' }}
      onClick={(e) => { e.stopPropagation(); sh.onSelect(on ? null : i) }}>
      <title>{`${p.t} (${p.y})`}</title>
      <circle cx={x} cy={y} r={r + 1.6} fill="transparent" />
      <circle cx={x} cy={y} r={on ? r + 1.4 : r} fill={PILLAR_COL[p.pl]} stroke={on ? '#fff' : RING[p.q] || 'none'} strokeWidth={on ? 1.8 : 1.1} />
    </g>
  )
}

const key = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() } }

/* ---------------- Atlas: topics in space ---------------- */

export function TopicAtlas({ layout, size, near, ...sh }: Shared & { layout: 'wide' | 'tall'; size: [number, number]; near: [number, number][] }) {
  const [W, H] = size
  const at = (k: number) => sh.topics[k][layout]
  const grown = sh.topics.map((_, k) => sh.papers.filter((p) => p.tp === k && p.y <= sh.upTo).length)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={'tm-svg tm-' + layout} role="group" aria-label="Topic map of the publications" onClick={() => sh.onTopic(null)}>
      {near.map(([a, b]) => (
        <line key={a + '-' + b} x1={at(a)[0]} y1={at(a)[1]} x2={at(b)[0]} y2={at(b)[1]} stroke="rgba(255,255,255,.16)" strokeWidth="1" strokeDasharray="3 4" />
      ))}
      {sh.topics.map((t, k) => {
        const [cx, cy] = at(k), on = sh.topic === k, dim = (sh.topic != null && !on) || !grown[k], col = PILLAR_COL[sh.topicPl[k]]
        const toggle = () => sh.onTopic(on ? null : k)
        return (
          <g key={t.id} className="tm-topic" role="button" tabIndex={0} aria-pressed={on} aria-label={`${t.name}: ${t.n} papers, ${t.first} to ${t.last}`}
            onClick={(e) => { e.stopPropagation(); toggle() }} onKeyDown={key(toggle)} style={{ opacity: dim ? 0.42 : 1 }}>
            <circle cx={cx} cy={cy} r={t.r} fill={col} fillOpacity={on ? 0.2 : 0.09} stroke={col} strokeOpacity={on ? 0.95 : 0.4} strokeWidth={on ? 1.6 : 1} />
            <text x={cx} y={cy - t.r - 5} textAnchor="middle" fontFamily={HEAD} fontSize="11.5" fontWeight="600" fill={on ? '#fff' : TEXT}>{t.short}</text>
            <text x={cx} y={cy + t.r + 11} textAnchor="middle" fontFamily={MONO} fontSize="8.5" fill={MUTED}>{grown[k]}</text>
          </g>
        )
      })}
      {sh.papers.map((p, i) => { const [cx, cy] = at(p.tp); return <Dot key={i} p={p} i={i} x={cx + p.dx} y={cy + p.dy} r={2.9} sh={sh} /> })}
    </svg>
  )
}

/* ---------------- Constellation: topics in time ---------------- */

export function TopicStreams({ layout, width, years, links, year, onYear, ...sh }: Shared & {
  layout: 'wide' | 'tall'; width: number; years: [number, number]; links: CLink[]
  year?: number | null; onYear?: (y: number) => void        // the page's year filter: click a year label to set or clear it
}) {
  const [Y0, Y1] = years, N = Y1 - Y0 + 1
  const LABEL = layout === 'wide' ? 122 : 100, TOP = 6, AXIS = 20, STEP = 5.6
  const colW = (width - LABEL - 8) / N
  const perRow = Math.max(1, Math.floor((colW - 3) / STEP))

  // rows: topics grouped by stage, then by the year of their first paper
  const STAGES: Pillar[] = ['gen', 'eva', 'sea']
  const order = sh.topics.map((_, k) => k).filter((k) => sh.topics[k].n).sort((a, b) =>
    STAGES.indexOf(sh.topicPl[a]) - STAGES.indexOf(sh.topicPl[b]) || sh.topics[a].first - sh.topics[b].first)
  // papers of one topic in one year sit in a small block; a busy year needs a taller row
  const cell = new Map<string, number[]>()
  sh.papers.forEach((p, i) => { const id = p.tp + ':' + p.y; cell.set(id, [...(cell.get(id) || []), i]) })
  const rowsNeeded = (k: number) => Math.max(1, ...Array.from({ length: N }, (_, n) => Math.ceil((cell.get(k + ':' + (Y0 + n))?.length || 0) / perRow)))
  const laneH = order.map((k) => Math.max(layout === 'wide' ? 21 : 24, rowsNeeded(k) * STEP + 12))
  const laneY: number[] = []; let yy = TOP
  laneH.forEach((h) => { laneY.push(yy + h / 2); yy += h })
  const H = yy + AXIS
  const X = (year: number) => LABEL + (year - Y0 + 0.5) * colW
  const rowOf = new Map(order.map((k, n) => [k, n]))

  const pos: [number, number][] = sh.papers.map(() => [0, 0])
  cell.forEach((list, id) => {
    const [k, year] = id.split(':').map(Number), lane = rowOf.get(k)
    if (lane == null) return
    const rows = Math.ceil(list.length / perRow)
    list.forEach((i, n) => {
      const r = Math.floor(n / perRow), inRow = r === rows - 1 ? list.length - r * perRow : perRow, c = n % perRow
      pos[i] = [X(year) + (c - (inRow - 1) / 2) * STEP, laneY[lane] + (r - (rows - 1) / 2) * STEP]
    })
  })
  const cites = links.filter((l) => l.kind === 'cite')

  return (
    <svg viewBox={`0 0 ${width} ${H}`} className={'tm-svg tm-' + layout} role="group" aria-label="Topics over time" onClick={() => sh.onTopic(null)}>
      {Array.from({ length: N }, (_, n) => (
        <g key={n}>
          {n % 2 === 0 || year === Y0 + n ? <rect x={LABEL + n * colW} y={TOP} width={colW} height={H - TOP - AXIS} fill={year === Y0 + n ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.022)'} /> : null}
          <g className="tm-year" role="button" tabIndex={0} aria-pressed={year === Y0 + n} aria-label={`Show only ${Y0 + n}`}
            onClick={(e) => { e.stopPropagation(); onYear?.(Y0 + n) }} onKeyDown={key(() => onYear?.(Y0 + n))}>
            <rect x={LABEL + n * colW} y={H - AXIS} width={colW} height={AXIS} fill="transparent" />
            <text x={LABEL + (n + 0.5) * colW} y={H - 6} textAnchor="middle" fontFamily={MONO} fontSize="9" fontWeight={year === Y0 + n ? 700 : 400}
              fill={year === Y0 + n ? '#fff' : Y0 + n === sh.upTo ? TEXT : FAINT}>{layout === 'wide' ? Y0 + n : "'" + String(Y0 + n).slice(2)}</text>
          </g>
        </g>
      ))}
      {order.map((k, n) => {
        const t = sh.topics[k], on = sh.topic === k, col = PILLAR_COL[sh.topicPl[k]], dim = (sh.topic != null && !on) || t.first > sh.upTo
        const toggle = () => sh.onTopic(on ? null : k)
        const end = Math.min(t.last, sh.upTo)
        return (
          <g key={t.id} className="tm-topic" role="button" tabIndex={0} aria-pressed={on} aria-label={`${t.name}: ${t.n} papers, ${t.first} to ${t.last}`}
            onClick={(e) => { e.stopPropagation(); toggle() }} onKeyDown={key(toggle)} style={{ opacity: dim ? 0.38 : 1 }}>
            <rect x="0" y={laneY[n] - laneH[n] / 2} width={width} height={laneH[n]} fill={on ? col : 'transparent'} fillOpacity="0.1" />
            <rect x="8" y={laneY[n] - 5} width="3" height="10" rx="1.5" fill={col} />
            <text x="16" y={laneY[n] + 3.5} fontFamily={HEAD} fontSize={layout === 'wide' ? 11 : 10.5} fontWeight="600" fill={on ? '#fff' : TEXT}>{t.short}</text>
            {end >= t.first ? <line x1={X(t.first)} y1={laneY[n]} x2={X(end)} y2={laneY[n]} stroke={col} strokeOpacity="0.45" strokeWidth="1.2" /> : null}
          </g>
        )
      })}
      {cites.map((l, n) => {
        const a = sh.papers[l.a], b = sh.papers[l.b]
        if (a.y > sh.upTo || b.y > sh.upTo) return null
        const hot = sh.selected === l.a || sh.selected === l.b                      // a citation of the paper in focus
        const inTopic = sh.topic != null && (a.tp === sh.topic || b.tp === sh.topic)   // a citation into or out of the topic in focus
        if (!hot && !inTopic) return null
        const [x1, y1] = pos[l.a], [x2, y2] = pos[l.b]
        const mx = (x1 + x2) / 2 + (y2 - y1) * 0.18, my = (y1 + y2) / 2 - Math.abs(x2 - x1) * 0.12 - 6
        return <path key={n} d={`M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`} fill="none" stroke={hot ? '#fff' : 'rgba(255,255,255,.34)'} strokeWidth={hot ? 1.3 : 0.7} pointerEvents="none" />
      })}
      {sh.papers.map((p, i) => (rowOf.has(p.tp) ? <Dot key={i} p={p} i={i} x={pos[i][0]} y={pos[i][1]} r={2.4} sh={sh} /> : null))}
    </svg>
  )
}
