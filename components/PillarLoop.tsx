'use client'

// PillarLoop — the three research pillars on the home page, each one DOING what it is called.
//
//   Generate   scattered blocks condense into a new game level, with rival proposals around it
//   Evaluate   a player walks that level while a dial reads its game-refinement value
//   Search     a swarm explores a dark landscape of recipes, lighting it up as it climbs
//
// It is one loop, not three pictures: the level built on the left slides into the middle to be
// played, its result lands on the landscape on the right, and the swarm's best recipe runs back
// along the dashed line to seed the next level. Engine: lib/pillar-loop.ts (nothing is faked);
// the scenes themselves are drawn by components/pillar-scenes.ts, shared with /about.
//
// Drawing: three canvases share one coordinate space. Canvas k shows x from k·W to (k+1)·W, so
// anything that moves between pillars is simply drawn in all of them. On phones the pillars
// stack, and things leave one scene at its right edge and enter the next at its left.
//
// Behaviour: pauses off-screen and with the Pause button. With prefers-reduced-motion it shows
// one finished round as a still, and the buttons change it without animation.
// The definitions under each scene arrive as `items`, so they work without JavaScript.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { TN, buildTerrain, propose, Swarm, type Level, type Play, type Recipe, type Terrain } from '@/lib/pillar-loop'
import { rng } from '@/lib/puzzle-loop'
import {
  drawEvaluate, drawGenerate, drawLevel, drawSearch, dot, ease, groundAt, half, light as lightUp, mix, scatterPoints,
  EY, GY, PALE, SEA, type Ctx, type Pin, type Shape,
} from '@/components/pillar-scenes'

export type PillarItem = { n: string; verb: string; accent: string; title: string; question: string; line: string; impact: string; record: ReactNode }

const H = 300                              // scene height in CSS pixels
const PROPOSALS = 8                        // levels grown per round; the best one is shown large
const ROUNDS = 4                           // rounds before the swarm starts over somewhere new
const WORK = [3.4, 6.2, 5.2], TRANSIT = 1.3, STEP = 0.42   // seconds: each stage, the handover, one swarm move
const ACTIONS = ['New design', 'Play again', 'Scatter the swarm']

type Round = Shape & { play: Play; others: Level[]; id: number }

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
      return { ...p, id: ++made, from: scatterPoints(r, W / 2, 150) }
    }
    const light = () => lightUp({ terrain, swarm, lit })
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
    const ground = (u: number, v: number) => groundAt(terrain, u, v, 2.5 * W, W)
    function drawBetween(c: Ctx) {
      const y = H - 9
      c.setLineDash([2, 6]); c.lineWidth = 1.4; c.strokeStyle = `rgba(${PALE},.22)`
      c.beginPath(); c.moveTo(0, y); c.lineTo(3 * W, y); c.stroke(); c.setLineDash([])
      if (transit < 0) return
      const t = ease(transit)
      drawLevel(c, gen, mix(0.5, 1.5, t) * W, mix(GY, EY, t), half(W) * mix(1, 0.9, t), 1, 1, time)
      const to = ground(eva.level.recipe.clutter, eva.level.recipe.winding)       // the played level lands on the landscape
      drawLevel(c, eva, mix(1.5 * W, to.x, t), mix(EY, to.y, t) - Math.sin(t * Math.PI) * 40, half(W) * mix(0.9, 0.04, t), 1, 1 - 0.7 * t, time)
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
        if (k === 0) drawGenerate(c, gen, W / 2, W, done[0], transit, time)
        else if (k === 1) drawEvaluate(c, eva, 1.5 * W, W, done[1], transit, time)
        else drawSearch(c, { terrain, swarm, lit }, 2.5 * W, W, reduce ? 1 : ease(moveClock / STEP), pins)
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
