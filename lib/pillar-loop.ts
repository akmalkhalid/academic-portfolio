// Pillar loop — the engine behind the three research pillars on the home page.
//
// One small design problem (a 9 × 9 game level) goes round the whole loop, so each pillar
// can SHOW what its name means instead of describing it:
//   GENERATE  a recipe (how cluttered, how winding) grows a level;
//   EVALUATE  a simulated player walks it, and the walk gives a game-refinement value
//             GR = √G / T, where G = steps on the route and T = options weighed on the way
//             (backing out of a wrong turn costs extra, like a guess in the Sudoku demo);
//   SEARCH    a particle swarm climbs the landscape of recipes, where height = how close the
//             levels of that recipe come to the comfortable zone. Its best recipe is what
//             GENERATE uses next.
//
// The landscape is measured, not drawn by hand: buildTerrain() generates and plays real
// levels for every recipe. This is an illustrative teaching model of the published idea,
// like lib/puzzle-loop.ts, whose GR scale it shares. Pure TypeScript, no DOM.

import { rng, zone, GR_LO, GR_HI } from './puzzle-loop'

export const N = 9                       // levels are N × N cells
export const START = 0, GOAL = N * N - 1 // opposite corners
type R = () => number
export type Recipe = { clutter: number; winding: number }   // both 0..1
export type Level = { walls: Uint8Array; recipe: Recipe }
export type Play = { walk: number[]; weighed: number[]; route: number[]; G: number; T: number; gr: number; quality: number; verdict: string }

const neighbours = (i: number) => {
  const x = i % N, y = (i / N) | 0, out: number[] = []
  if (x < N - 1) out.push(i + 1)
  if (y < N - 1) out.push(i + N)
  if (x > 0) out.push(i - 1)
  if (y > 0) out.push(i - N)
  return out
}

/** Shortest route from START to GOAL, or null when the walls close it off. */
export function shortest(walls: Uint8Array): number[] | null {
  const from = new Int16Array(N * N).fill(-1), queue = [START]
  from[START] = START
  for (let h = 0; h < queue.length; h++) {
    const c = queue[h]
    if (c === GOAL) {
      const path = [c]
      while (path[0] !== START) path.unshift(from[path[0]])
      return path
    }
    for (const n of neighbours(c)) if (!walls[n] && from[n] < 0) { from[n] = c; queue.push(n) }
  }
  return null
}

// ---------- GENERATE ----------
export function generate(recipe: Recipe, r: R): Level {
  const walls = new Uint8Array(N * N)
  // winding: long barriers with a single gap turn the way through into a guess
  for (let y = 1; y < N - 1; y += 2) {
    if (r() >= recipe.winding) continue
const gap = (r() * N) | 0
    for (let x = 0; x < N; x++) if (x !== gap) walls[y * N + x] = 1
  }
  // clutter: single blocks scattered over the open floor
  for (let i = 0; i < N * N; i++) if (r() < recipe.clutter * 0.42) walls[i] = 1
  walls[START] = walls[GOAL] = 0
  // open blocks at random until a player can get through
  while (!shortest(walls)) {
    const shut: number[] = []
    walls.forEach((w, i) => { if (w) shut.push(i) })
    walls[shut[(r() * shut.length) | 0]] = 0
  }
  return { walls, recipe }
}

// ---------- EVALUATE ----------
const WRONG_TURN = 3                     // options charged for each step back out of a dead end
/** A player who heads for the goal, tries the nearest-looking way first, and backs out of dead ends. */
export function play(level: Level): Play {
  const { walls } = level, seen = new Uint8Array(N * N), stack = [START]
  const toGoal = (i: number) => (N - 1 - (i % N)) + (N - 1 - ((i / N) | 0))
  const walk = [START], weighed: number[] = []
  seen[START] = 1
  while (stack[stack.length - 1] !== GOAL) {
    const c = stack[stack.length - 1]
    const options = neighbours(c).filter((n) => !walls[n] && !seen[n])
    weighed.push(options.length || WRONG_TURN)
    if (options.length) {
      options.sort((a, b) => toGoal(a) - toGoal(b))
      seen[options[0]] = 1; stack.push(options[0])
    } else stack.pop()
    walk.push(stack[stack.length - 1])
  }
  const G = stack.length - 1, T = weighed.reduce((a, b) => a + b, 0), gr = Math.sqrt(G) / T
  const miss = gr < GR_LO ? GR_LO - gr : gr > GR_HI ? gr - GR_HI : 0
  return { walk, weighed, route: stack, G, T, gr, quality: Math.max(0, 1 - miss / 0.06), verdict: zone(gr) }
}

/** One round of proposals: grow `count` levels from a recipe and keep the one that plays best. */
export function propose(recipe: Recipe, r: R, count: number) {
  const batch = Array.from({ length: count }, () => { const level = generate(recipe, r); return { level, play: play(level) } })
  batch.sort((a, b) => b.play.quality - a.play.quality)
  return { ...batch[0], others: batch.slice(1).map((x) => x.level) }
}

// ---------- SEARCH ----------
export const TN = 15                     // the landscape is sampled at TN × TN recipes
export type Terrain = Float32Array       // heights 0..1, row = winding, column = clutter

function smooth(t: Terrain): Terrain {
  const out = new Float32Array(TN * TN)
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    let v = 0, w = 0
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = i + a, y = j + b
      if (x < 0 || y < 0 || x >= TN || y >= TN) continue
      const k = (a ? 1 : 2) * (b ? 1 : 2)
      v += t[y * TN + x] * k; w += k
    }
    out[j * TN + i] = v / w
  }
  return out
}

/** Mean quality of `samples` real levels per recipe, smoothed and stretched to 0..1.
 *  Every recipe gets the same seeds, so neighbours differ by recipe and not by luck. */
export function buildTerrain(samples = 16, seed = 11): Terrain {
  let out: Terrain = new Float32Array(TN * TN)
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    let q = 0
    for (let k = 0; k < samples; k++) q += play(generate({ clutter: i / (TN - 1), winding: j / (TN - 1) }, rng(seed + k * 101))).quality
    out[j * TN + i] = q / samples
  }
  for (let pass = 0; pass < 3; pass++) out = smooth(out)
  const lo = Math.min(...out), hi = Math.max(...out)
  return out.map((v) => (v - lo) / (hi - lo || 1))
}

/** Height at any recipe (bilinear). */
export function heightAt(t: Terrain, u: number, v: number) {
  const x = Math.min(TN - 1.001, Math.max(0, u * (TN - 1))), y = Math.min(TN - 1.001, Math.max(0, v * (TN - 1)))
  const i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * TN + i
  return (t[k] * (1 - a) + t[k + 1] * a) * (1 - b) + (t[k + TN] * (1 - a) + t[k + TN + 1] * a) * b
}

export type Searcher = { u: number; v: number; du: number; dv: number; bu: number; bv: number; best: number; trail: [number, number][] }

/** Particle swarm over the landscape. One step() is one move of every searcher. */
export class Swarm {
  all: Searcher[] = []
  u = 0; v = 0; best = -1
  constructor(private t: Terrain, private r: R, private size = 12) { this.scatter() }

  scatter() {
    this.best = -1
    this.all = Array.from({ length: this.size }, () => {
      // start low, on the worst of a few random spots, so there is something to climb
      let u = 0, v = 0, h = 2
      for (let k = 0; k < 4; k++) { const a = this.r(), b = this.r(), c = heightAt(this.t, a, b); if (c < h) { u = a; v = b; h = c } }
      if (h > this.best) { this.best = h; this.u = u; this.v = v }
      return { u, v, du: 0, dv: 0, bu: u, bv: v, best: h, trail: [[u, v]] as [number, number][] }
    })
  }
  step() {
    const r = this.r, clamp = (x: number) => Math.min(1, Math.max(0, x))
    for (const p of this.all) {
      const pull = (own: number, all: number, at: number) => 1.1 * r() * (own - at) + 0.7 * r() * (all - at) + (r() - 0.5) * 0.05
      p.du = Math.max(-0.09, Math.min(0.09, 0.7 * p.du + pull(p.bu, this.u, p.u)))
      p.dv = Math.max(-0.09, Math.min(0.09, 0.7 * p.dv + pull(p.bv, this.v, p.v)))
      p.u = clamp(p.u + p.du); p.v = clamp(p.v + p.dv)
      p.trail.push([p.u, p.v]); if (p.trail.length > 9) p.trail.shift()
      const h = heightAt(this.t, p.u, p.v)
      if (h > p.best) { p.best = h; p.bu = p.u; p.bv = p.v }
      if (h > this.best) { this.best = h; this.u = p.u; this.v = p.v }
    }
  }
}
