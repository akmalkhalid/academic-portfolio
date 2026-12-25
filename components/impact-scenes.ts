// impact-scenes — what the three rows of components/ImpactStage.tsx draw and do.
//
// Each row is a pillar scene on the left (the same ones as the home page, from
// components/pillar-scenes.ts) and an impact scene on the right, in one coordinate space:
// the left scene covers x from 0 to L, the right one from L to L + R. The pillar hands its
// result over the border, and the impact scene goes to work on it:
//
//   ludogenist      the generated level becomes something to play with: change a block, get
//                   three variants back, keep one. A drawn hand plays until a visitor does.
//   explainability  the score is traced to the places and causes behind it, then tested by
//                   changing one cell. Visitors can test any cell.
//   sustainability  the search is pointed at a toy production line and packs the same work
//                   into fewer stations; the rest are switched off.
//
// The numbers come from lib/impact-loop.ts. No React here.

import { N, TN, START, GOAL, buildTerrain, propose, Swarm, type Level } from '@/lib/pillar-loop'
import { GR_LO, GR_HI } from '@/lib/puzzle-loop'
import {
  CYCLE, STATIONS, explain, idle, loads, puzzling, rebalance, toggle, variants, whatIf,
  type Change, type Line, type Offer, type Reasons,
} from '@/lib/impact-loop'
import {
  block, cell, clamp, diamond, dot, drawEvaluate, drawGenerate, drawLevel, drawSearch, ease, groundAt, half, light, mix, poly, scatterPoints,
  EVA, EY, GEN, GY, PALE, SEA, type Ctx, type Search, type Shape, type Tone,
} from '@/components/pillar-scenes'

export type Env = { r: () => number; still: boolean; size: { L: number; R: number }; say: (side: 0 | 1, text: string) => void }
export type Scene = {
  step(dt: number): void
  draw(c: Ctx, side: 0 | 1): void
  act(side: 0 | 1, n: number): void                   // button n under a scene
  tap?(x: number, y: number): void                    // a click on the right-hand scene, in row coordinates
  settle(): void                                      // jump to the finished picture (reduced motion)
}

const MONO = "11.5px 'JetBrains Mono', monospace", GREY = '#a8a3b8'
const TRANSIT = 1.3
const fmt = (gr: number) => gr.toFixed(3)
const narrow = (e: Env) => e.size.R < 560
function text(c: Ctx, t: string, x: number, y: number, col = GREY, align: CanvasTextAlign = 'left', font = MONO) {
  c.font = font; c.fillStyle = col; c.textAlign = align; c.fillText(t, x, y)
}
const shape = (level: Level, r: () => number): Shape => ({ level, from: scatterPoints(r, 0, 0) })

/* ======================== Generate -> Ludogenist ======================== */
export function ludogenist(e: Env): Scene {
  const { r } = e
  type Gen = Shape & { others: Level[] }
  const born = (): Gen => {
    const p = propose({ clutter: 0.15 + r() * 0.5, winding: 0.2 + r() * 0.7 }, r, 7)
    return { level: p.level, others: p.others, from: scatterPoints(r, e.size.L / 2, GY) }
  }
  let gen = born(), made = 1, built = 0, transit = -1, time = 0
  let table: Shape = gen, offers: Offer[] = [], kept: Level[] = [], picks = 0
  // what the hand on the right is doing: reach for a block, wait for variants, reach for one, bring it in
  let phase: 'reach' | 'offer' | 'choose' | 'bring' = 'reach', t = 0, target = 0, choice = 0
  let mine = false, quiet = 0                       // a visitor is playing, and for how long they have paused
  const LONG = { reach: 1.1, offer: 2.2, choose: 1, bring: 0.8 }

  const seat = () => narrow(e) ? { x: e.size.L + e.size.R / 2, y: 118, w: Math.min(12.5, e.size.R / 27) } : { x: e.size.L + e.size.R * 0.24, y: 150, w: Math.min(14.5, e.size.R / 48) }
  const spot = (k: number) => narrow(e)
    ? { x: e.size.L + e.size.R * (0.18 + 0.32 * k), y: 256, w: 4.8 }
    : { x: e.size.L + e.size.R * (0.56 + 0.17 * k), y: 88, w: 5.6 }
  const shelf = (k: number) => narrow(e) ? { x: e.size.L + 36 + k * 52, y: 368, w: 2.6 } : { x: e.size.L + e.size.R * 0.52 + k * Math.min(62, e.size.R * 0.085), y: 222, w: 2.9 }

  const reach = () => {
    let i = 0
    do { i = (r() * N * N) | 0 } while (!toggle(table.level, i))
    target = i; phase = 'reach'; t = 0
  }
  const change = (i: number) => {
    const next = toggle(table.level, i)
    if (!next) return false
    table = { ...table, level: next }; offers = variants(next, r); phase = 'offer'; t = 0
    return true
  }
  const take = (k: number) => { choice = k; phase = 'bring'; t = 0 }
  const arrive = () => {
    const o = offers[choice]
    if (!o) return
    kept.push(table.level); if (kept.length > 6) kept.shift()
    table = shape(o.level, r); picks++; offers = []
    if (mine) { offers = variants(table.level, r); phase = 'offer'; t = 0 } else reach()
  }
  const best = () => offers.reduce((b, o, k) => (o.play.quality > offers[b].play.quality ? k : b), 0)
  const start = () => { table = gen; kept = []; offers = []; picks = 0; reach() }
  start(); gen = born(); made++

  function mini(c: Ctx, l: Level, x: number, y: number, w: number, a: number, was?: Level) {
    diamond(c, x, y, N * w + 2, `rgba(22,20,34,${0.9 * a})`, `rgba(${GEN},${0.6 * a})`)
    for (let i = 0; i < N * N; i++) {
      const p = cell(i, x, y, w), moved = was && was.walls[i] !== l.walls[i]     // what the machine changed is white
      if (l.walls[i]) diamond(c, p.x, p.y - w * 0.4, w * 0.92, moved ? `rgba(255,255,255,${a})` : `rgba(${GEN},${0.9 * a})`)
      else if (moved) diamond(c, p.x, p.y, w * 0.7, undefined, `rgba(255,255,255,${0.8 * a})`)
    }
  }
  function hand(c: Ctx, x: number, y: number) {
    c.lineWidth = 1.4; c.lineJoin = 'round'
    poly(c, [x, y, x + 1, y + 19, x + 6, y + 14.5, x + 10, y + 22, x + 13.5, y + 20, x + 9.8, y + 13, x + 16, y + 12.500], '#fff', '#16142e')
  }
  function play(dt: number) {
    if (mine) { quiet += dt; if (quiet > 14) { mine = false; if (phase === 'offer') { phase = 'choose'; t = 0; choice = best() } } }
    t += dt / LONG[phase]
    if (t < 1) return
    if (phase === 'reach') { if (!change(target)) reach() }
    else if (phase === 'offer') { if (mine) t = 1; else { phase = 'choose'; t = 0; choice = best() } }
    else if (phase === 'choose') take(choice)
    else arrive()
  }
  const told = () => {
    if (mine && phase === 'offer') return 'Your move: tap a block to change it, or take a variant.'
    if (phase === 'reach') return kept.length ? `${picks} kept so far. Trying another change…` : 'A person changes one block…'
    if (phase === 'bring') return `Variant ${choice + 1} is kept and becomes the next idea.`
    return 'The machine answers with three variants. White marks what it changed.'
  }

  return {
    step(dt) {
      time += dt; built = Math.min(1, built + dt / 3.4)
      if (transit >= 0) {
        transit += dt / TRANSIT
        if (transit >= 1) { transit = -1; start(); gen = born(); made++; built = 0 }
        return
      }
      play(dt)
      if (!mine && built >= 1 && picks >= 4 && phase === 'reach') transit = 0
    },
    settle() { built = 1; if (phase === 'bring') arrive(); if (!offers.length) offers = variants(table.level, r); phase = 'offer'; t = 1; mine = true; quiet = -Infinity },
    act(side, n) {
      if (side === 0) { gen = born(); made++; built = 0; transit = -1; return }
      if (transit >= 0) { transit = -1; start(); gen = born(); made++; built = 0 }
      mine = true; quiet = 0
      if (n < 3) { if (phase === 'bring') return; if (!offers.length) offers = variants(table.level, r); take(n) }
      else { reach(); while (!change(target)) reach() }
    },
    tap(x, y) {
      if (transit >= 0 || phase === 'bring') return
      mine = true; quiet = 0
      const s = seat(), a = (x - s.x) / s.w, b = (y - s.y) / (s.w / 2)
      const X = Math.round((a + b + N - 1) / 2), Y = Math.round((b - a + N - 1) / 2)
      if (X >= 0 && Y >= 0 && X < N && Y < N) { if (!change(Y * N + X)) { if (!offers.length) offers = variants(table.level, r); phase = 'offer'; t = 0.5 } return }
      const k = [0, 1, 2].findIndex((i) => { const q = spot(i); return Math.abs(x - q.x) < 9 * q.w + 6 && Math.abs(y - q.y) < 5 * q.w + 22 })
      if (k >= 0 && offers.length) take(k)
      else if (!offers.length) { offers = variants(table.level, r); phase = 'offer'; t = 0 }
    },
    draw(c, side) {
      const { L } = e.size, s = seat()
      if (side === 0) drawGenerate(c, gen, L / 2, L, built, transit, time)
      if (side === 1) {
        const gone = transit >= 0 ? 1 - ease(transit * 2) : 1
        // the shelf of ideas that led here
        text(c, 'ideas kept on the way', shelf(0).x - 27, shelf(0).y + (narrow(e) ? 36 : 40), GREY)
        c.lineWidth = 1                               // empty places, so it is clear where things will land
        for (let k = 0; k < 3; k++) { const q = spot(k); diamond(c, q.x, q.y, N * q.w + 2, undefined, `rgba(${GEN},.22)`) }
        for (let k = kept.length; k < 6; k++) { const q = shelf(k); diamond(c, q.x, q.y, N * q.w + 2, undefined, `rgba(${GEN},.22)`) }
        kept.forEach((l, k) => {
          const q = shelf(k)
          if (k) { const p = shelf(k - 1); c.strokeStyle = `rgba(${GEN},${0.7 * gone})`; c.lineWidth = 1.4; c.beginPath(); c.moveTo(p.x + 9 * p.w, p.y); c.lineTo(q.x - 9 * q.w, q.y); c.stroke() }
          mini(c, l, q.x, q.y, q.w, gone * (0.45 + (0.55 * (k + 1)) / kept.length))
        })
        if (transit < 0) {
          drawLevel(c, table, s.x, s.y, s.w, 1, phase === 'bring' ? 1 - 0.75 * ease(t) : 1, time)
          if (phase === 'reach') { const p = cell(target, s.x, s.y, s.w); c.lineWidth = 2; diamond(c, p.x, p.y - (table.level.walls[target] ? s.w * 0.72 : 0), s.w, `rgba(255,255,255,${0.25 + 0.2 * Math.sin(time * 6)})`, '#fff') }
        }
        offers.forEach((o, k) => {
          const q = spot(k), grow = phase === 'offer' ? ease(t * 2.4 - k * 0.45) : 1, mineK = phase === 'bring' && k === choice
          const a = (phase === 'bring' && !mineK ? 1 - ease(t * 1.6) : grow) * gone
          const x = mineK ? mix(q.x, s.x, ease(t)) : mix(s.x, q.x, grow), y = mineK ? mix(q.y, s.y, ease(t)) : mix(s.y, q.y, grow)
          mini(c, o.level, x, y, mineK ? mix(q.w, s.w, ease(t)) : q.w * (0.4 + 0.6 * grow), a, mineK ? undefined : table.level)
          if (phase === 'choose' && k === choice) { c.lineWidth = 2; diamond(c, q.x, q.y, N * q.w + 7, undefined, `rgba(255,255,255,${ease(t * 2 - 1)})`) }
          if (!mineK && a > 0.6) text(c, `${k + 1}: ${o.play.verdict === 'comfortable' ? 'just right' : o.play.verdict}`, q.x, q.y + 5 * q.w + 20, o.play.verdict === 'comfortable' ? '#fff' : GREY, 'center')
        })
        // the hand that plays while nobody else does
        if (!mine && transit < 0) {
          const home = { x: s.x + s.w * 8, y: s.y + s.w * 7 }, p = cell(target, s.x, s.y, s.w), q = spot(choice)
          if (phase === 'reach') { const f = ease(t * 1.3); hand(c, mix(home.x, p.x, f), mix(home.y, p.y - 4, f)) }
          else if (phase === 'offer') { const f = ease(t * 1.5); hand(c, mix(p.x, home.x, f), mix(p.y - 4, home.y, f)) }
          else if (phase === 'choose') { const f = ease(t * 1.3); hand(c, mix(home.x, q.x, f), mix(home.y, q.y, f)) }
          else { const f = ease(t); hand(c, mix(q.x, home.x, f), mix(q.y, home.y, f)) }
        }
      }
      if (transit >= 0) { const f = ease(transit); drawLevel(c, gen, mix(L / 2, s.x, f), mix(GY, s.y, f), mix(half(L), s.w, f), 1, 1, time) }
      link(c, e, GEN, transit)
      e.say(0, `design ${made}, best of 7`); e.say(1, told())
    },
  }
}

/* ======================== Evaluate -> Explainability ======================== */
export function explainability(e: Env): Scene {
  const { r } = e
  type Case = Shape & Offer & { why: Reasons }
  const next = (): Case => { const p = puzzling(r); return { ...p, from: scatterPoints(r, 0, 0) } }
  const HOT: Tone = ['140,48,24', '196,76,40', '255,150,112'], DIM: Tone = ['44,39,84', '58,52,108', '92,84,150']
  let now = next(), told = next()                    // now: being played on the left; told: being explained on the right
  let test: Change = told.why.fix, own = false, refused = false
  let played = 0, age = 0, transit = -1, time = 0
  const SHOW = 7.5                                   // seconds to tell the whole story; then it rests
  const seat = () => narrow(e) ? { x: e.size.L + e.size.R / 2, y: 130, w: Math.min(13, e.size.R / 26) } : { x: e.size.L + e.size.R * 0.26, y: 168, w: Math.min(14.5, e.size.R / 47) }
  const hand = () => { told = now; test = told.why.fix; own = refused = false; age = 0; now = next(); played = 0 }

  function causes(w: Reasons) {
    return [
      { name: 'steps with one way on', v: w.forced },
      { name: 'choices between ways', v: w.choices },
      { name: 'backing out of dead ends', v: w.wrong },
    ]
  }
  function sentence() {
    if (refused) return 'That cell can’t change: it is the start, the goal or the only way through.'
    const p = told.play, top = causes(told.why).reduce((a, b) => (b.v > a.v ? b : a))
    const v = p.verdict === 'too hard' ? 'Too hard' : p.verdict === 'too easy' ? 'Too easy' : 'Comfortable'
    if (age / SHOW < 0.55) return `${v}: ${p.T} options weighed on a route of ${p.G} steps, mostly ${top.name}.`
    const g = test.play
    return `${own ? 'Your test: ' : ''}${test.opens ? 'open' : 'close'} the marked cell and GR goes from ${fmt(p.gr)} to ${fmt(g.gr)}, ${g.verdict}.`.replace(/^./, (x) => x.toUpperCase())
  }

  return {
    step(dt) {
      time += dt
      if (transit >= 0) { transit += dt / TRANSIT; if (transit >= 1) { transit = -1; hand() } return }
      played = Math.min(1, played + dt / 6.2); age += dt
      if (played >= 1 && age > SHOW + (own ? 12 : 3)) transit = 0
    },
    settle() { if (transit >= 0) { transit = -1; hand() } played = 1; age = SHOW },
    act(side) {
      if (transit >= 0) { transit = -1; hand(); return }
      if (side === 0) { now = next(); played = 0; return }
      played = 1; transit = 0
    },
    tap(x, y) {
      if (transit >= 0) return
      const s = seat(), a = (x - s.x) / s.w, b = (y - s.y) / (s.w / 2)
      const X = Math.round((a + b + N - 1) / 2), Y = Math.round((b - a + N - 1) / 2)
      if (X < 0 || Y < 0 || X >= N || Y >= N) return
      const w = whatIf(told.level, Y * N + X)
      own = true; refused = !w; age = SHOW * 0.56
      if (w) test = w
    },
    draw(c, side) {
      const { L, R } = e.size, s = seat()
      if (side === 0) drawEvaluate(c, now, L / 2, L, played, transit, time)
      else {
        const p = clamp(age / SHOW), gone = transit >= 0 ? 1 - ease(transit * 2.2) : 1
        const grow = ease(p / 0.35), ask = ease((p - 0.55) / 0.12), after = ease((p - 0.7) / 0.2)
        c.globalAlpha = gone
        // the level, with every place raised by the options weighed there
        drawLevel(c, { ...told, level: { ...told.level, walls: new Uint8Array(N * N) } }, s.x, s.y, s.w, 1, 1, time)
        for (let i = 0; i < N * N; i++) {
          const q = cell(i, s.x, s.y, s.w), h = told.why.heat[i], marked = ask > 0 && i === test.cell && !refused
          if (told.level.walls[i]) {
            const lift = marked && test.opens ? after : 0
            block(c, q.x, q.y - lift * 26, s.w * 0.94, s.w * 0.5, 1 - lift * 0.85, DIM)
          } else if (h) {
            const d = clamp(grow * 1.8 - ((i % N) + ((i / N) | 0)) / (2 * N))   // the heat rises from start to goal
            if (d) block(c, q.x, q.y, s.w * 0.74, h * s.w * 0.27 * d, 0.92, HOT)
          }
          if (marked) {
            if (!test.opens) block(c, q.x, q.y - (1 - after) * 26, s.w * 0.94, s.w * 0.72, after, ['150,146,170', '196,192,214', '255,255,255'])
          }
        }
        if (ask > 0 && !refused) {                    // ring the cell under test, over everything in front of it
          const q = cell(test.cell, s.x, s.y, s.w)
          c.lineWidth = 2; diamond(c, q.x, q.y, s.w * (1.05 + 0.12 * Math.sin(time * 5)), undefined, `rgba(255,255,255,${ask})`)
        }
        for (const i of [START, GOAL]) { const q = cell(i, s.x, s.y, s.w); text(c, i ? 'goal' : 'start', q.x, i ? q.y + s.w + 9 : q.y - s.w - 14, GREY, 'center') }

        // the reasons: T split by cause, then the score before and after the test
        const x = narrow(e) ? L + 22 : L + R * 0.55, w = narrow(e) ? R - 44 : R * 0.45 - 24, y = narrow(e) ? 238 : 36
        text(c, `Why ${told.play.T} options were weighed`, x, y, '#fff')
        const max = Math.max(...causes(told.why).map((k) => k.v), 1)
        causes(told.why).forEach((k, n) => {
          const f = ease((p - 0.08 - n * 0.09) / 0.2), Y = y + 26 + n * 34
          text(c, k.name, x, Y); text(c, String(Math.round(k.v * f)), x + w, Y, '#fff', 'right')
          c.fillStyle = `rgba(${PALE},.1)`; c.fillRect(x, Y + 7, w, 7)
          c.fillStyle = k.v === max ? `rgb(${EVA})` : `rgba(${EVA},.55)`; c.fillRect(x, Y + 7, (w * k.v * f) / max, 7)
        })
        const lo = 0.03, hi = 0.15, at = (g: number) => x + w * clamp((g - lo) / (hi - lo)), Y = y + 152
        c.fillStyle = `rgba(${PALE},.14)`; c.fillRect(x, Y, w, 8)
        c.fillStyle = `rgb(${EVA})`; c.fillRect(at(GR_LO), Y - 2, at(GR_HI) - at(GR_LO), 12)
        const g0 = at(told.play.gr), g1 = at(test.play.gr), g = refused ? g0 : mix(g0, g1, after)
        c.fillStyle = `rgba(255,255,255,${after ? 0.35 : 1})`; c.fillRect(g0 - 1.5, Y - 7, 3, 22)
        if (after && !refused) {
          c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(g0, Y - 11); c.quadraticCurveTo((g0 + g) / 2, Y - 11 - Math.min(16, Math.abs(g - g0) * 0.3), g, Y - 11); c.stroke()
          c.fillStyle = '#fff'; c.fillRect(g - 1.5, Y - 9, 3, 26)
        }
        text(c, 'too hard', x, Y + 30); text(c, 'too easy', x + w, Y + 30, GREY, 'right'); text(c, `GR ${fmt(refused || p < 0.7 ? told.play.gr : mix(told.play.gr, test.play.gr, after))}`, x + w / 2, Y + 30, '#fff', 'center')
        c.globalAlpha = 1
      }
      if (transit >= 0) { const f = ease(transit); drawLevel(c, now, mix(L / 2, s.x, f), mix(EY, s.y, f), mix(half(L) * 0.9, s.w, f), 1, 1, time) }
      link(c, e, EVA, transit)
      e.say(0, played >= 0.88 ? `GR ${fmt(now.play.gr)}, ${now.play.verdict}` : 'playing the level…')
      e.say(1, sentence())
    },
  }
}

/* ======================== Search -> Sustainability ======================== */
export function sustainability(e: Env): Scene {
  const { r } = e
  const terrain = buildTerrain(), m: Search = { terrain, swarm: new Swarm(terrain, r), lit: new Float32Array(TN * TN) }
  const scatter = () => { m.swarm.scatter(); m.lit.fill(0); light(m) }
  const FIRST = 1.4, MOVE = 1.05, REST = 4, STEP = 0.42, TEAL: Tone = ['16,92,84', '24,138,124', '110,226,208'], LIT: Tone = ['120,190,182', '170,226,218', '255,255,255']
  let line: Line = rebalance(r), age = 0, transit = -1, clock = 0
  const moves = () => line.states.length - 1, end = () => FIRST + moves() * MOVE
  scatter()

  /** Bottom of every task's slab: which station, and how much work sits under it. */
  const stack = (at: number[]) => { const sum = new Array(STATIONS).fill(0); return at.map((s, t) => { const b = sum[s]; sum[s] += line.times[t]; return { s, b } }) }
  const geo = () => {
    const { L, R } = e.size, gap = (R - 28) / STATIONS
    return { x: (s: number) => L + 14 + gap * (s + 0.5), base: narrow(e) ? 372 : 254, u: narrow(e) ? 9 : 6.6, w: Math.min(26, gap * 0.4) }
  }
  return {
    step(dt) {
      clock += dt; if (clock > STEP) { clock = 0; m.swarm.step(); light(m) }
      if (transit >= 0) { transit += dt / TRANSIT; if (transit >= 1) { transit = -1; age = FIRST * 0.6; scatter() } return }
      age += dt
      if (age > end() + REST) { line = rebalance(r); age = 0; transit = 0 }
    },
    settle() { transit = -1; for (let i = 0; i < 22; i++) { m.swarm.step(); light(m) } age = end() + 0.01 },
    act(side) { transit = -1; if (side === 0) scatter(); else { line = rebalance(r); age = 0; if (!e.still) transit = 0 } },
    draw(c, side) {
      const { L, R } = e.size, g = geo()
      const at = clamp((age - FIRST) / (moves() * MOVE)) * moves(), k = Math.min(moves() - 1, at | 0), f = ease((at - k) * 1.35)
      if (side === 0) drawSearch(c, m, L / 2, L, e.still ? 1 : ease(clock / STEP))
      else {
        const A = stack(line.states[k]), B = stack(line.states[k + 1]), l0 = loads(line, line.states[k]), l1 = loads(line, line.states[k + 1])
        const top = g.base - CYCLE * g.u
        for (let s = 0; s < STATIONS; s++) {
          const x = g.x(s), load = mix(l0[s], l1[s], f), off = load < 0.05
          diamond(c, x, g.base, g.w * 1.16, off ? 'rgba(14,13,20,.9)' : 'rgba(26,40,44,.95)', `rgba(${off ? PALE : SEA},${off ? 0.16 : 0.7})`)
          // the paid-for time in which this station would wait
          if (!off) { const y = g.base - load * g.u; poly(c, [x - g.w, y, x - g.w, top, x, top - g.w / 2, x + g.w, top, x + g.w, y, x, y + g.w / 2], `rgba(${EVA},.13)`, `rgba(${EVA},.38)`) }
          text(c, off ? 'off' : `${Math.round(load)}`, x, g.base + g.w / 2 + 16, off ? GREY : '#fff', 'center')
        }
        const moved = line.states[k].findIndex((s, t) => s !== line.states[k + 1][t])
        const slab = (t: number) => {
          const p = A[t], q = B[t], fly = t === moved && f > 0 && f < 1
          const x = mix(g.x(p.s), g.x(q.s), f), y = g.base - mix(p.b, q.b, f) * g.u - (t === moved ? Math.sin(f * Math.PI) * 46 : 0)
          c.lineWidth = 1; block(c, x, y, g.w * 0.9, line.times[t] * g.u - 2.5, 1, fly ? LIT : TEAL)
          if (fly) { const Y = y - line.times[t] * g.u - 9; dot(c, x, Y, 7, `rgba(${PALE},.2)`); dot(c, x, Y, 3.2, '#fff') }   // the searcher that carries it
        }
        line.times.forEach((_, t) => { if (t !== moved) slab(t) }); slab(moved)
        c.setLineDash([4, 5]); c.lineWidth = 1.2; c.strokeStyle = `rgba(${PALE},.4)`; c.beginPath(); c.moveTo(L + 8, top); c.lineTo(L + R - 8, top); c.stroke(); c.setLineDash([])
        // what it costs to run
        const i0 = idle(line, line.states[k]), i1 = idle(line, line.states[k + 1]), was = idle(line, line.states[0])
        const share = Math.round(mix(i0.share, i1.share, f) * 100), on = f > 0.95 ? i1.on : i0.on
        const cols = [
          { v: `${share}%`, n: 'idle time', from: at > 0 ? `was ${Math.round(was.share * 100)}%` : '' },
          { v: `${on} of ${STATIONS}`, n: 'stations on', from: '' },
          { v: `${CYCLE} min`, n: narrow(e) ? 'cycle, fixed' : 'cycle time, unchanged', from: '' },
        ]
        cols.forEach((q, n) => {
          const x = L + 22 + n * (narrow(e) ? (R - 30) / 3 : 170)
          text(c, q.v, x, 38, '#fff', 'left', "600 24px 'Space Grotesk', system-ui, sans-serif"); text(c, q.n, x, 57)
          if (q.from) text(c, q.from, x, 74, '#ffab8e')
        })
      }
      if (transit >= 0) {                              // the swarm leaves the landscape for the production line
        const f = ease(transit)
        m.swarm.all.forEach((p, n) => {
          const a = groundAt(terrain, p.u, p.v, L / 2, L), x = mix(a.x, g.x(n % STATIONS), f), y = mix(a.y, g.base - CYCLE * g.u - 14, f) - Math.sin(f * Math.PI) * 40
          dot(c, x, y, 7, `rgba(${PALE},.18)`); dot(c, x, y, 3.2, '#fff')
        })
      }
      link(c, e, SEA, transit)
      const a = idle(line, line.states[0]), b = idle(line, line.states[moves()]), over = at >= moves()
      e.say(0, `highest found ${Math.round(m.swarm.best * 100)}%`)
      e.say(1, at <= 0 ? 'A toy line: each stack is a station, orange is time spent waiting.' : over
        ? `Same work, same cycle time: ${STATIONS - b.on} stations switched off, idle time from ${Math.round(a.share * 100)}% to ${Math.round(b.share * 100)}%.`
        : `Move ${k + 1} of ${moves()}: shifting work so fewer stations wait.`)
    },
  }
}

/** The dashed line under a row, with a pulse running from the pillar to its impact. */
function link(c: Ctx, e: Env, col: string, transit: number) {
  const { L, R } = e.size, ys = [H - 9, (narrow(e) ? H_NARROW : H) - 9]
  ys.forEach((y, k) => {
    const a = k ? L : 0, b = k ? L + R : L
    c.setLineDash([2, 6]); c.lineWidth = 1.4; c.strokeStyle = `rgba(${PALE},.22)`; c.beginPath(); c.moveTo(a, y); c.lineTo(b, y); c.stroke(); c.setLineDash([])
    if (transit < 0) return
    const x = ease(transit) * (L + R * 0.5)
    if (x < a || x - 90 > b) return
    const g = c.createLinearGradient(x - 90, 0, x, 0); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},.95)`)
    c.strokeStyle = g; c.lineWidth = 3; c.beginPath(); c.moveTo(Math.max(a, x - 90), y); c.lineTo(Math.min(b, x), y); c.stroke()
    if (x <= b) dot(c, x, y, 4, `rgb(${col})`)
  })
}
export const H = 300, H_NARROW = 440                 // scene heights; the wide scene is taller on phones
