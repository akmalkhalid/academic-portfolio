// pillar-scenes — the drawing kit shared by the home page's pillars (components/PillarLoop.tsx)
// and the pillar-to-impact rows on /about (components/ImpactStage.tsx).
//
// Plain canvas functions, no React: small isometric shapes, a 9 x 9 level, and one function
// for each pillar's scene. Every scene is drawn around a centre `cx` in a space W wide, so a
// caller can place scenes side by side and slide things from one to the next.

import { N, TN, heightAt, Swarm, type Level, type Play, type Terrain } from '@/lib/pillar-loop'
import { GR_LO, GR_HI } from '@/lib/puzzle-loop'

export const GEN = '139,123,240', EVA = '242,104,63', SEA = '33,179,160', PALE = '236,234,243'
export const GY = 152, EY = 196                    // height of the level in Generate and in Evaluate
export const half = (W: number) => Math.min(14.5, W / 25)   // half-tile of a full-size level

export const clamp = (v: number) => Math.max(0, Math.min(1, v))
export const ease = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x) }
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export type Ctx = CanvasRenderingContext2D
/** A level plus the scattered points its blocks condense from. */
export type Shape = { level: Level; from: { x: number; y: number; at: number }[] }
export type Pin = { u: number; v: number; good: boolean }
export type Search = { terrain: Terrain; swarm: Swarm; lit: Float32Array }

export const scatterPoints = (r: () => number, cx: number, cy: number) => Array.from({ length: N * N }, () => {
  const a = r() * 6.283, d = 60 + r() * 100
  return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.8, at: r() }
})
/** The swarm lights the ground it has visited. */
export function light({ swarm, lit }: Search) {
  for (const s of swarm.all) for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const d = Math.hypot(s.u * (TN - 1) - i, s.v * (TN - 1) - j)
    if (d < 2.6) lit[j * TN + i] = Math.max(lit[j * TN + i], 1 - d / 2.6)
  }
}

/* ---------- small isometric kit ---------- */
export function poly(c: Ctx, pts: number[], fill?: string, stroke?: string) {
  c.beginPath(); c.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1])
  c.closePath()
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.stroke() }
}
export const diamond = (c: Ctx, x: number, y: number, w: number, fill?: string, stroke?: string) => poly(c, [x, y - w / 2, x + w, y, x, y + w / 2, x - w, y], fill, stroke)
export type Tone = [left: string, right: string, top: string]
export const VIOLET: Tone = ['74,62,160', '104,90,204', '174,162,255']
export function block(c: Ctx, x: number, y: number, w: number, h: number, a: number, tone: Tone = VIOLET) {
  poly(c, [x - w, y - h, x, y + w / 2 - h, x, y + w / 2, x - w, y], `rgba(${tone[0]},${a})`)
  poly(c, [x + w, y - h, x, y + w / 2 - h, x, y + w / 2, x + w, y], `rgba(${tone[1]},${a})`)
  diamond(c, x, y - h, w, `rgba(${tone[2]},${a})`)
}
export const dot = (c: Ctx, x: number, y: number, r: number, fill: string) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill() }
export const cell = (i: number, cx: number, cy: number, w: number) => ({ x: cx + ((i % N) - ((i / N) | 0)) * w, y: cy + ((i % N) + ((i / N) | 0) - (N - 1)) * w * 0.5 })

/** A level at (cx, cy) with half-tile w. `build` 0..1 condenses its blocks out of the scatter.
 *  `onFloor` draws between floor and blocks, so a route passes behind the walls in front of it. */
export function drawLevel(c: Ctx, r: Shape, cx: number, cy: number, w: number, build: number, alpha: number, time: number, onFloor?: () => void) {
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

/* ---------- the three scenes ---------- */
/** Generate: the level condensing at (cx, GY), with rival proposals around it in a scene W wide. */
export function drawGenerate(c: Ctx, s: Shape & { others: Level[] }, cx: number, W: number, built: number, transit: number, time: number) {
  const fade = transit >= 0 ? 1 - ease(transit * 2) : ease(built * 3)
  s.others.slice(0, 6).forEach((o, k) => {   // the rival proposals, real levels from the same recipe
    const x = cx + [-0.37, 0.37, -0.2, 0.2, -0.38, 0.38][k] * W, y = [66, 66, 40, 40, 244, 244][k], w = 3.6
    const a = fade * clamp(built * 7 - k) * (0.62 - 0.32 * ease(built * 2 - 1))
    diamond(c, x, y, N * w + 2, undefined, `rgba(${GEN},${a * 0.7})`)
    for (let i = 0; i < N * N; i++) if (o.walls[i]) { const p = cell(i, x, y, w); diamond(c, p.x, p.y - 1.5, w * 0.9, `rgba(${GEN},${a})`) }
  })
  if (transit < 0) drawLevel(c, s, cx, GY, half(W), built, 1, time)
}

/** Evaluate: a player walks the level at (cx, EY) while the dial above reads its GR. */
export function drawEvaluate(c: Ctx, s: Shape & { play: Play }, cx: number, W: number, progress: number, transit: number, time: number) {
  const w = half(W) * 0.9, p = s.play
  const steps = p.weighed.length, at = clamp((progress - 0.04) / 0.84) * steps, k = Math.min(steps, at | 0)
  const over = k >= steps, show = transit >= 0 ? 1 - ease(transit * 2) : 1
  if (transit < 0) {
    const pt = (i: number) => cell(p.walk[i], cx, EY, w)
    const line = (cells: number[], col: string, lw: number) => {
      c.beginPath(); cells.forEach((i, n) => { const q = cell(i, cx, EY, w); if (n) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y) })
      c.strokeStyle = col; c.lineWidth = lw; c.stroke()
    }
    drawLevel(c, s, cx, EY, w, 1, 1, time, () => {
      c.lineJoin = c.lineCap = 'round'
      line(p.walk.slice(0, k + 1), `rgba(${EVA},${over ? 0.4 : 0.85})`, 2.5)
      if (over) { line(p.route, `rgb(${EVA})`, 3.5); return }        // the route that counted, without the wrong turns
      const here = p.walk[k], been = new Set(p.walk.slice(0, k + 1)), x = here % N, y = (here / N) | 0
      for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {     // the ways the player is weighing right now
        const X = x + a, Y = y + b, i = Y * N + X
        if (X < 0 || Y < 0 || X >= N || Y >= N || s.level.walls[i] || been.has(i)) continue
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

/** A recipe's point on the landscape. */
export function groundAt(terrain: Terrain, u: number, v: number, cx: number, W: number) {
  const w = Math.min(158, W * 0.44), a = u - 0.5, b = 0.5 - v
  return { x: cx + (a - b) * w, y: 186 + (a + b) * w * 0.56 - heightAt(terrain, u, v) * 74 }
}
/** Search: the swarm lighting up the landscape. `f` 0..1 is how far each searcher is into its move. */
export function drawSearch(c: Ctx, m: Search, cx: number, W: number, f: number, pins: Pin[] = []) {
  const { terrain, lit, swarm } = m, ground = (u: number, v: number) => groundAt(terrain, u, v, cx, W)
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
