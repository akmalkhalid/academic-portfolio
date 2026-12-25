// Impact loop — the engine behind the three impact scenes on /about (components/ImpactStage.tsx).
//
// Each impact continues the pillar on its left, on the same small problems:
//   LUDOGENIST      a person changes a level, the machine answers with variants, the person
//                   keeps what they like: variants() and toggle();
//   EXPLAINABILITY  a score is taken apart into what caused it, and tested by changing one
//                   block at a time: explain() and whatIf();
//   SUSTAINABILITY  a search moves work along a toy production line until fewer stations do
//                   the same work in the same cycle time: rebalance().
//
// Every number shown on the page is computed here. These are teaching models, not the
// published methods. Pure TypeScript, no DOM.

import { N, START, GOAL, generate, play, shortest, type Level, type Play } from './pillar-loop'

type R = () => number
export type Offer = { level: Level; play: Play }

// ---------- LUDOGENIST ----------
/** Open or close one cell. Null when it is the start, the goal, or the only way through. */
export function toggle(level: Level, i: number): Level | null {
  if (i === START || i === GOAL) return null
  const walls = Uint8Array.from(level.walls)
  walls[i] = walls[i] ? 0 : 1
  return shortest(walls) ? { ...level, walls } : null
}
/** `count` different variations on a level, each a few changes away from it. */
export function variants(level: Level, r: R, count = 3): Offer[] {
  const out: Offer[] = [], seen = new Set([level.walls.join('')])
  while (out.length < count) {
    let v = level
    for (let k = 3 + ((r() * 5) | 0); k > 0; k--) v = toggle(v, (r() * N * N) | 0) ?? v
    const key = v.walls.join('')
    if (!seen.has(key)) { seen.add(key); out.push({ level: v, play: play(v) }) }
  }
  return out
}

// ---------- EXPLAINABILITY ----------
export type Change = { cell: number; opens: boolean; play: Play }
export type Reasons = { forced: number; choices: number; wrong: number; heat: Float32Array; fix: Change }

export function whatIf(level: Level, cell: number): Change | null {
  const next = toggle(level, cell)
  return next && { cell, opens: !!level.walls[cell], play: play(next) }
}
/** Split T (the options weighed) by cause and by place, and find the best single change. */
export function explain(level: Level, p: Play): Reasons {
  let forced = 0, choices = 0, wrong = 0
  const heat = new Float32Array(N * N), left = new Set<number>()   // cells the player has backed out of
  p.weighed.forEach((w, i) => {
    const from = p.walk[i], to = p.walk[i + 1]
    heat[from] += w
    // a step back is one onto a cell that was already walked
    const back = p.walk.indexOf(to) <= i
    if (back) { wrong += w; left.add(from) } else if (w > 1) choices += w
    else forced += w
  })
  let fix: Change | null = null
  for (let c = 0; c < N * N; c++) {
    const w = whatIf(level, c)
    if (w && (!fix || w.play.quality > fix.play.quality)) fix = w
  }
  return { forced, choices, wrong, heat, fix: fix! }
}
/** A level that plays outside the comfortable zone and that one change brings into it. */
export function puzzling(r: R): Offer & { why: Reasons } {
  let last: (Offer & { why: Reasons }) | null = null
  for (let k = 0; k < 40; k++) {
    const level = generate({ clutter: 0.2 + r() * 0.45, winding: 0.3 + r() * 0.6 }, r), p = play(level)
    if (p.verdict === 'comfortable' || p.quality < 0.35 || p.quality > 0.92) continue   // clearly off, but not hopeless
    last = { level, play: p, why: explain(level, p) }
    if (last.why.fix.play.verdict === 'comfortable') return last
  }
  return last ?? puzzling(r)
}

// ---------- SUSTAINABILITY ----------
export const STATIONS = 8, CYCLE = 20         // stations on the line, time each one has per product
export type Line = { times: number[]; states: number[][] }   // states[k][task] = station after k moves

export const loads = (line: Line, at: number[]) => at.reduce((l, s, t) => { l[s] += line.times[t]; return l }, new Array(STATIONS).fill(0) as number[])
/** Share of the paid-for station time in which nothing happens (stations that are off cost nothing). */
export function idle(line: Line, at: number[]) {
  const l = loads(line, at), on = l.filter(Boolean).length
  return { on, share: 1 - l.reduce((a, b) => a + b, 0) / (on * CYCLE) }
}
/** Build a toy line of ordered tasks, spread over every station, then search for a tighter one.
 *  Tasks keep their order along the line and no station may exceed the cycle time. */
export function rebalance(r: R): Line {
  for (;;) {
    const times: number[] = [], at: number[] = []
    for (let s = 0; s < STATIONS; s++) {
      const n = 2 + ((r() * 2) | 0)
      for (let k = 0; k < n; k++) { times.push(3 + ((r() * 5) | 0)); at.push(s) }
    }
    const line: Line = { times, states: [at] }
    if (Math.max(...loads(line, at)) > CYCLE) continue
    // greedy search: always take the move that packs the line best (sum of squared loads)
    const packed = (a: number[]) => loads(line, a).reduce((x, l) => x + l * l, 0)
    for (;;) {
      const now = line.states[line.states.length - 1]
      let best: number[] | null = null, score = packed(now)
      now.forEach((s, t) => {
        // a task may move until it meets the task before or after it
        const lo = t ? now[t - 1] : 0, hi = t < now.length - 1 ? now[t + 1] : STATIONS - 1
        for (let to = lo; to <= hi; to++) {
          if (to === s) continue
          const next = now.slice(); next[t] = to
          if (loads(line, next)[to] > CYCLE) continue
          const v = packed(next)
          if (v > score) { score = v; best = next }
        }
      })
      if (!best) break
      line.states.push(best)
    }
    const a = idle(line, line.states[0]), b = idle(line, line.states[line.states.length - 1])
    if (b.on <= STATIONS - 2 && b.share < a.share - 0.15 && line.states.length <= 20) return line
  }
}
