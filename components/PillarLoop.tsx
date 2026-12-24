'use client'

// PillarLoop — the three research pillars on the home page, each one DOING what it is called.
//
//   Generate   scattered blocks condense into a new game level, with rival proposals around it
//   Evaluate   a player walks that level while a dial reads its game-refinement value
//   Search     a swarm explores a dark landscape of recipes, lighting it up as it climbs
//
// It is one loop, not three pictures: the level built on the left slides into the middle to be
// played, its result lands on the landscape on the right, and the swarm's best recipe runs back
// along the dashed line to seed the next level. Engine: lib/pillar-loop.ts (nothing is faked).
//
// Drawing: three canvases share one coordinate space. Canvas k shows x from k·W to (k+1)·W, so
// anything that moves between pillars is simply drawn in all of them. On phones the pillars
// stack, and things leave one scene at its right edge and enter the next at its left.
//
// Behaviour: pauses off-screen and with the Pause button. With prefers-reduced-motion it shows
// one finished round as a still, and the buttons change it without animation.
// The definitions under each scene arrive as `items`, so they work without JavaScript.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  N, TN, buildTerrain, heightAt, propose, Swarm,
  type Level, type Play, type Recipe, type Terrain,
} from '@/lib/pillar-loop'
import { rng, GR_LO, GR_HI } from '@/lib/puzzle-loop'

export type PillarItem = { n: string; verb: string; accent: string; title: string; question: string; line: string; impact: string; record: ReactNode }

const H = 300                              // scene height in CSS pixels
const GEN = '139,123,240', EVA = '242,104,63', SEA = '33,179,160', PALE = '236,234,243'
const PROPOSALS = 8                        // levels grown per round; the best one is shown large
const ROUNDS = 4                           // rounds before the swarm starts over somewhere new
const WORK = [3.4, 6.2, 5.2], TRANSIT = 1.3, STEP = 0.42   // seconds: each stage, the handover, one swarm move
const ACTIONS = ['New design', 'Play again', 'Scatter the swarm']

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const ease = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
type Ctx = CanvasRenderingContext2D
type Round = { level: Level; play: Play; others: Level[]; id: number; from: { x: number; y: number; at: number }[] }
type Pin = { u: number; v: number; good: boolean }

/* ---------- small isometric kit ---------- */
function poly(c: Ctx, pts: number[], fill?: string, stroke?: string) {
  c.beginPath(); c.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1])
  c.closePath()
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.stroke() }
}
const diamond = (c: Ctx, x: number, y: number, w: number, fill?: string, stroke?: string) => poly(c, [x, y - w / 2, x + w, y, x, y + w / 2, x - w, y], fill, stroke)
function block(c: Ctx, x: number, y: number, w: number, h: number, a: number) {
  poly(c, [x - w, y - h, x, y + w / 2 - h, x, y + w / 2, x - w, y], `rgba(74,62,160,${a})`)
  poly(c, [x + w, y - h, x, y + w / 2 - h, x, y + w / 2, x + w, y], `rgba(104,90,204,${a})`)
  diamond(c, x, y - h, w, `rgba(174,162,255,${a})`)
}
const dot = (c: Ctx, x: number, y: number, r: number, fill: string) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill() }
const cell = (i: number, cx: number, cy: number, w: number) => ({ x: cx + ((i % N) - ((i / N) | 0)) * w, y: cy + ((i % N) + ((i / N) | 0) - (N - 1)) * w * 0.5 })

/** A level at (cx, cy) with half-tile w. `build` 0..1 condenses its blocks out of the scatter.
 *  `onFloor` draws between floor and blocks, so a route passes behind the walls in front of it. */
function drawLevel(c: Ctx, r: Round, cx: number, cy: number, w: number, build: number, alpha: number, time: number, onFloor?: () => void) {
  const e = N * w + 3
  poly(c, [cx, cy - e / 2, cx + e, cy, cx, cy + e / 2, cx - e, cy], `rgba(22,20,34,${0.9 * alpha})`, `rgba(${GEN},${0.5 * alpha})`)
  for (let i = 0; i < N * N; i++) {
    const p = cell(i, cx, cy, w)
    diamond(c, p.x, p.y, w * 0.9, `rgba(${PALE},${(i === 0 || i === N * N - 1 ? 0.3 : 0.055) * alpha})`)
  }
  onFloor?.()
  for (let i = 0; i < N * N; i++) {
    if (!r.level.walls[i]) continue
    const p = cell(i, cx, cy, w), f = r.from[i], t = ease((build - f.at * 0.55) / 0.45)
    const wob = (1 - t) * 9
    const x = mix(f.x, p.x, t) + Math.sin(time * 1.7 + i) * wob, y = mix(f.y, p.y, t) + Math.cos(time * 1.3 + i * 2) * wob
    if (t < 0.55) {
      dot(c, x, y, 1.6 + t * 2, `rgba(${GEN},${(0.6 + t * 0.4) * alpha})`)
      const o = r.from[N * N - 1 - i], q = r.from[(i * 7 + 13) % (N * N)]      // two companions that fall in with it
      for (const z of [o, q]) dot(c, mix(z.x, p.x, t * 1.6), mix(z.y, p.y, t * 1.6), 1.1, `rgba(${GEN},${0.55 * alpha})`)
    }
    else { const g = (t - 0.55) / 0.45; block(c, x, y, w * (0.3 + 0.64 * g), w * 0.72 * g, alpha) }
  }
}

export default function PillarLoop({ items, href }: { items: PillarItem[]; href: string }) {
  const root = useRef<HTMLDivElement>(null)
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])
  const reads = useRef<(HTMLSpanElement | null)[]>([])
  const act = useRef<(k: number) => void>(() => {})
  const playingRef = useRef(true)
  const [playing, setPlaying] = useState(true)
  const [still, setStill] = useState(false)       // reduced motion: nothing to pause
  const setPlay = (p: boolean) => { playingRef.current = p; setPlaying(p) }

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setStill(reduce)
    const ctxs = canvases.current.map((c) => c!.getContext('2d')!)
    const r = rng((Date.now() & 0xffff) + 1)
    let terrain: Terrain, swarm: Swarm, lit: Float32Array
    let gen: Round, eva: Round, pins: Pin[] = []
    let made = 0, rounds = 0, W = 0, raf = 0, last = 0, time = 0, moveClock = 0
    let done = [0, 0, 0], transit = -1             // progress of each stage 0..1; handover 0..1, or -1
    let ready = false, visible = false

    /* ---------- the loop ---------- */
    const make = (recipe: Recipe): Round => {
      const p = propose(recipe, r, PROPOSALS)
      const from = Array.from({ length: N * N }, () => {
        const a = r() * 6.283, d = 60 + r() * 100
        return { x: W / 2 + Math.cos(a) * d, y: 150 + Math.sin(a) * d * 0.8, at: r() }
      })
      return { ...p, id: ++made, from }
    }
    const light = () => {                          // the swarm lights the ground it has visited
      for (const s of swarm.all) for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
        const d = Math.hypot(s.u * (TN - 1) - i, s.v * (TN - 1) - j)
        if (d < 2.6) lit[j * TN + i] = Math.max(lit[j * TN + i], 1 - d / 2.6)
      }
    }
    const scatter = () => { swarm.scatter(); lit.fill(0); light(); pins = []; rounds = 0 }
    const best = (): Recipe => ({ clutter: swarm.u, winding: swarm.v })
    const land = () => { pins.push({ u: eva.level.recipe.clutter, v: eva.level.recipe.winding, good: eva.play.verdict === 'comfortable' }) }
    const setup = () => {
      terrain = buildTerrain(); lit = new Float32Array(TN * TN); swarm = new Swarm(terrain, r)
      light()
      eva = make({ clutter: r() * 0.5, winding: r() * 0.4 })
      if (reduce) { for (let i = 0; i < 22; i++) { swarm.step(); light() } ; gen = eva = make(best()); done = [1, 1, 1]; land() }
      else gen = make(best())
      ready = true
    }
    act.current = (k) => {
      if (!ready) return
      if (reduce) {
        if (k === 2) { scatter(); for (let i = 0; i < 22; i++) { swarm.step(); light() } }
        if (k !== 1) { gen = eva = make(best()); land() }
        draw(); return
      }
      setPlay(true)
      if (transit >= 0) { transit = -1; hand() }
      if (k === 0) gen = make(best())
      if (k === 2) scatter()
      done[k] = 0
    }
    function hand() {                              // everything moves on by one pillar
      land(); eva = gen; done = [0, 0, 0]
      if (++rounds >= ROUNDS) scatter()
      gen = make(best())
    }
    function advance(dt: number) {
      time += dt
      moveClock += dt
      if (moveClock > STEP) { moveClock = 0; swarm.step(); light() }
      if (transit >= 0) { transit += dt / TRANSIT; if (transit >= 1) { transit = -1; hand() } return }
      done = done.map((d, k) => Math.min(1, d + dt / WORK[k]))
      if (done.every((d) => d >= 1)) transit = 0
    }

    /* ---------- scenes ---------- */
    const half = () => Math.min(14.5, W / 25)      // half-tile of a full-size level
    const GY = 152, EY = 196                       // height of the level in Generate and in Evaluate
    const ground = (u: number, v: number) => {     // recipe -> point on the landscape
      const w = Math.min(158, W * 0.44), a = u - 0.5, b = 0.5 - v
      return { x: 2 * W + W / 2 + (a - b) * w, y: 186 + (a + b) * w * 0.56 - heightAt(terrain, u, v) * 74 }
    }

    function drawGenerate(c: Ctx) {
      const cx = W / 2, built = done[0], fade = transit >= 0 ? 1 - ease(transit * 2) : ease(built * 3)
      gen.others.slice(0, 6).forEach((o, k) => {   // the rival proposals, real levels from the same recipe
        const x = cx + [-0.37, 0.37, -0.2, 0.2, -0.38, 0.38][k] * W, y = [66, 66, 40, 40, 244, 244][k], w = 3.6
        const a = fade * clamp(built * 7 - k) * (0.62 - 0.32 * ease(built * 2 - 1))
        diamond(c, x, y, N * w + 2, undefined, `rgba(${GEN},${a * 0.7})`)
        for (let i = 0; i < N * N; i++) if (o.walls[i]) { const p = cell(i, x, y, w); diamond(c, p.x, p.y - 1.5, w * 0.9, `rgba(${GEN},${a})`) }
      })
      if (transit < 0) drawLevel(c, gen, cx, GY, half(), built, 1, time)
    }

    function drawEvaluate(c: Ctx) {
      const cx = 1.5 * W, w = half() * 0.9, p = eva.play
      const steps = p.weighed.length, at = clamp((done[1] - 0.04) / 0.84) * steps, k = Math.min(steps, at | 0)
      const over = k >= steps, show = transit >= 0 ? 1 - ease(transit * 2) : 1
      if (transit < 0) {
        const pt = (i: number) => cell(p.walk[i], cx, EY, w)
        const line = (cells: number[], col: string, lw: number) => {
          c.beginPath(); cells.forEach((i, n) => { const q = cell(i, cx, EY, w); if (n) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y) })
          c.strokeStyle = col; c.lineWidth = lw; c.stroke()
        }
        drawLevel(c, eva, cx, EY, w, 1, 1, time, () => {
          c.lineJoin = c.lineCap = 'round'
          line(p.walk.slice(0, k + 1), `rgba(${EVA},${over ? 0.4 : 0.85})`, 2.5)
          if (over) { line(p.route, `rgb(${EVA})`, 3.5); return }        // the route that counted, without the wrong turns
          const here = p.walk[k], been = new Set(p.walk.slice(0, k + 1)), x = here % N, y = (here / N) | 0
          for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {     // the ways the player is weighing right now
            const X = x + a, Y = y + b, i = Y * N + X
            if (X < 0 || Y < 0 || X >= N || Y >= N || eva.level.walls[i] || been.has(i)) continue
            const q = cell(i, cx, EY, w); c.lineWidth = 1.5; diamond(c, q.x, q.y, w * 0.8, `rgba(${EVA},.35)`, `rgb(${EVA})`)
          }
        })
        const A = pt(k), B = pt(Math.min(steps, k + 1)), f = over ? 0 : at - k
        const px = mix(A.x, B.x, f), py = mix(A.y, B.y, f) - 5 - Math.sin(f * Math.PI) * 4
        dot(c, px, py, 9, `rgba(${EVA},.3)`); dot(c, px, py, 4.5, '#fff')
      }
      // the dial: too hard on the left, too easy on the right, the comfortable band between
      let T = 0, G = 0
      for (let i = 0; i < k; i++) { T += p.weighed[i]; G = Math.max(G, p.route.indexOf(p.walk[i + 1])) }
      const gr = over ? p.gr : T ? Math.sqrt(Math.max(1, G)) / T : 0.2
      const lo = 0.03, hi = 0.15, ang = (g: number) => Math.PI * (1 + clamp((g - lo) / (hi - lo)))
      const dy = 92, R = 58
      const arc = (a: number, b: number, col: string, lw: number) => { c.beginPath(); c.arc(cx, dy, R, a, b); c.strokeStyle = col; c.lineWidth = lw; c.stroke() }
      c.lineCap = 'butt'
      arc(Math.PI, 2 * Math.PI, `rgba(${PALE},.16)`, 7)
      const hit = over && p.verdict === 'comfortable'
      arc(ang(GR_LO), ang(GR_HI), `rgba(${EVA},${hit ? 1 : 0.75})`, hit ? 13 : 9)
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 + i / 12); c.beginPath(); c.moveTo(cx + Math.cos(a) * (R - 8), dy + Math.sin(a) * (R - 8)); c.lineTo(cx + Math.cos(a) * (R - 12), dy + Math.sin(a) * (R - 12)); c.strokeStyle = `rgba(${PALE},.35)`; c.lineWidth = 1; c.stroke() }
      const a = ang(show < 1 ? mix(0.15, gr, show) : gr)
      c.lineCap = 'round'; c.beginPath(); c.moveTo(cx, dy); c.lineTo(cx + Math.cos(a) * (R - 6), dy + Math.sin(a) * (R - 6)); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke()
      dot(c, cx, dy, 4.5, '#fff')
      c.font = "11.5px 'JetBrains Mono', monospace"; c.fillStyle = '#9b96aa'
      c.textAlign = 'right'; c.fillText('too hard', cx - R - 10, dy); c.textAlign = 'left'; c.fillText('too easy', cx + R + 10, dy)
    }

    function drawSearch(c: Ctx) {
      const g = (i: number, j: number) => ground(i / (TN - 1), j / (TN - 1))
      c.lineWidth = 0.7
      for (let j = TN - 2; j >= 0; j--) for (let i = 0; i < TN - 1; i++) {      // back to front
        const A = g(i, j + 1), B = g(i + 1, j + 1), C = g(i + 1, j), D = g(i, j), k = j * TN + i
        const h = (terrain[k] + terrain[k + 1] + terrain[k + TN] + terrain[k + TN + 1]) / 4
        const l = Math.max(lit[k], lit[k + 1], lit[k + TN], lit[k + TN + 1])
        const s = 0.12 + l * (0.16 + 0.72 * h * h)
        poly(c, [A.x, A.y, B.x, B.y, C.x, C.y, D.x, D.y], `rgb(${mix(14, 40, s) | 0},${mix(15, 205, s) | 0},${mix(24, 180, s) | 0})`, `rgba(${PALE},${0.05 + l * 0.13})`)
      }
      for (const q of pins) { const p = ground(q.u, q.v); c.lineWidth = 1.5; dot(c, p.x, p.y, 3.4, q.good ? `rgb(${EVA})` : 'rgba(14,13,20,.7)'); c.strokeStyle = `rgb(${EVA})`; c.stroke() }
      const f = reduce ? 1 : ease(moveClock / STEP)
      c.lineCap = 'round'
      for (const s of swarm.all) {
        const t = s.trail, n = t.length - 1, a = t[Math.max(0, n - 1)], b = t[n]
        const u = mix(a[0], b[0], f), v = mix(a[1], b[1], f)
        for (let i = 1; i <= n; i++) {
          const p = ground(t[i - 1][0], t[i - 1][1]), q = i === n ? ground(u, v) : ground(t[i][0], t[i][1])
          c.beginPath(); c.moveTo(p.x, p.y - 3); c.lineTo(q.x, q.y - 3); c.strokeStyle = `rgba(${PALE},${(0.6 * i) / n})`; c.lineWidth = 1.2; c.stroke()
        }
        const p = ground(u, v); dot(c, p.x, p.y - 3, 6.5, `rgba(${PALE},.16)`); dot(c, p.x, p.y - 3, 2.8, '#fff')
      }
      const p = ground(swarm.u, swarm.v), top = p.y - 34                          // flag on the best recipe so far
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x, top); c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.stroke()
      poly(c, [p.x, top, p.x + 15, top + 5, p.x, top + 10], '#5fe3d0')
    }

    function drawBetween(c: Ctx) {
      const y = H - 9
      c.setLineDash([2, 6]); c.lineWidth = 1.4; c.strokeStyle = `rgba(${PALE},.22)`
      c.beginPath(); c.moveTo(0, y); c.lineTo(3 * W, y); c.stroke(); c.setLineDash([])
      if (transit < 0) return
      const t = ease(transit)
      drawLevel(c, gen, mix(0.5, 1.5, t) * W, mix(GY, EY, t), half() * mix(1, 0.9, t), 1, 1, time)
      const to = ground(eva.level.recipe.clutter, eva.level.recipe.winding)       // the played level lands on the landscape
      drawLevel(c, eva, mix(1.5 * W, to.x, t), mix(EY, to.y, t) - Math.sin(t * Math.PI) * 40, half() * mix(0.9, 0.04, t), 1, 1 - 0.7 * t, time)
      const x = mix(2.5, 0.5, t) * W                                              // the best recipe goes back to Generate
      const g = c.createLinearGradient(x, 0, x + 90, 0); g.addColorStop(0, `rgba(${SEA},.95)`); g.addColorStop(1, `rgba(${SEA},0)`)
      c.strokeStyle = g; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 90, y); c.stroke(); dot(c, x, y, 4, '#8ff0e2')
    }

    const said = ['', '', '']
    function say(k: number, text: string) { if (said[k] !== text) { said[k] = text; const el = reads.current[k]; if (el) el.textContent = text } }
    function draw() {
      if (!ready || !W) return
      ctxs.forEach((c, k) => {
        c.save(); c.clearRect(0, 0, W, H); c.translate(-k * W, 0)
        ;[drawGenerate, drawEvaluate, drawSearch][k](c)
        drawBetween(c); c.restore()
      })
      const over = done[1] >= 0.88
      say(0, `design ${gen.id}, best of ${PROPOSALS}`)
      say(1, over ? `GR ${eva.play.gr.toFixed(3)}, ${eva.play.verdict}` : 'playing the level…')
      say(2, `highest found ${Math.round(swarm.best * 100)}%`)
    }

    /* ---------- sizing and clock ---------- */
    const size = () => {
      const w = canvases.current[0]!.clientWidth, d = Math.min(2, window.devicePixelRatio || 1)
      if (!w) return
      W = w
      canvases.current.forEach((c, k) => { c!.width = Math.round(w * d); c!.height = Math.round(H * d); ctxs[k].setTransform(c!.width / w, 0, 0, d, 0, 0) })
      draw()
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      if (!playingRef.current) return
      advance(dt); draw()
    }
    size()
    const ro = new ResizeObserver(size); ro.observe(canvases.current[0]!)
    const io = new IntersectionObserver(([en]) => {
      visible = en.isIntersecting
      cancelAnimationFrame(raf)
      if (!visible) return
      if (!ready) { setup(); draw() }              // the landscape is measured only when it is first needed
      if (!reduce) { last = performance.now(); raf = requestAnimationFrame(loop) }
    }, { rootMargin: '80px' })
    io.observe(root.current!)
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect() }
  }, [])

  return (
    <div ref={root} className="pl">
      <div className="pl-cols">
        {items.map((it, k) => (
          <article key={it.verb} className="pl-col" style={{ '--c': it.accent } as CSSProperties}>
            <div className="pl-scene">
              <canvas ref={(el) => { canvases.current[k] = el }} aria-hidden="true" onClick={() => act.current(k)} />
              <div className="pl-read">
                <span ref={(el) => { reads.current[k] = el }} />
                <button type="button" onClick={() => act.current(k)}>{ACTIONS[k]}</button>
              </div>
            </div>
            <a href={href} className="pl-def">
              <h3><span>{it.n}</span>{it.verb}</h3>
              <span className="pl-title">{it.title}</span>
              <span className="pl-q">{it.question}</span>
              <span className="pl-line">{it.line}</span>
              <span className="pl-impact">→ {it.impact}</span>
              {it.record}
            </a>
          </article>
        ))}
      </div>
      {still ? null : <button type="button" className="pl-pause" onClick={() => setPlay(!playing)}>{playing ? 'Pause' : 'Play'} the loop</button>}
    </div>
  )
}
