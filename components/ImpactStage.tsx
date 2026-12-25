'use client'

// ImpactStage — the pillar-to-impact rows on /about, as live scenes.
//
//   Generate  ──▶  Ludogenist        play with a level; the machine answers with variants
//   Evaluate  ──▶  Explainability    a score traced to its causes and tested
//   Search    ──▶  Sustainability    the same work on fewer stations
//
// Each row is a pillar scene (as on the home page) that hands its result to a wider impact
// scene, with the definitions underneath. What is drawn: components/impact-scenes.ts. The
// text: ROWS in components/ImpactBridge.tsx, which /research still shows as plain cards.
//
// Behaviour matches the home page: rows stop off-screen and with the Pause button, and with
// prefers-reduced-motion each shows a finished still that the buttons change at once.

import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from 'react'
import { rng } from '@/lib/puzzle-loop'
import { ROWS, Continuity, type PillarStats } from '@/components/ImpactBridge'
import { ludogenist, explainability, sustainability, H, H_NARROW, type Env, type Scene } from '@/components/impact-scenes'
import type { Pillar } from '@/lib/pillars'

const SCENES: Record<Pillar, { make: (e: Env) => Scene; left: string; right: string[]; tap: boolean }> = {
  gen: { make: ludogenist, left: 'New design', right: ['Take 1', 'Take 2', 'Take 3', 'Change a block'], tap: true },
  eva: { make: explainability, left: 'New design', right: ['Explain another'], tap: true },
  sea: { make: sustainability, left: 'Scatter the swarm', right: ['New workload'], tap: false },
}

function Row({ row, n, stats, playing, resume }: { row: (typeof ROWS)[number]; n: number; stats: PillarStats; playing: MutableRefObject<boolean>; resume: () => void }) {
  const kit = SCENES[row.key]
  const root = useRef<HTMLElement>(null)
  const left = useRef<HTMLCanvasElement>(null), right = useRef<HTMLCanvasElement>(null)
  const reads = useRef<(HTMLSpanElement | null)[]>([])
  const api = useRef<{ act: (side: 0 | 1, n: number) => void; tap: (x: number, y: number) => void }>({ act: () => {}, tap: () => {} })

  useEffect(() => {
    const cs = [left.current!, right.current!], ctx = cs.map((c) => c.getContext('2d')!)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const said = ['', '']
    const env: Env = {
      r: rng((Date.now() & 0xffff) + n * 977), still, size: { L: 0, R: 0 },
      say: (k, t) => { if (said[k] !== t) { said[k] = t; const el = reads.current[k]; if (el) el.textContent = t } },
    }
    let scene: Scene | null = null, raf = 0, last = 0
    const draw = () => {
      if (!scene || !env.size.L) return
      ctx.forEach((c, k) => {
        c.save(); c.clearRect(0, 0, cs[k].clientWidth, H_NARROW)
        if (k) c.translate(-env.size.L, 0)
        scene!.draw(c, k as 0 | 1); c.restore()
      })
    }
    const size = () => {
      env.size.L = cs[0].clientWidth; env.size.R = cs[1].clientWidth
      const d = Math.min(2, window.devicePixelRatio || 1)
      cs.forEach((c, k) => { c.width = Math.round(c.clientWidth * d); c.height = Math.round(c.clientHeight * d); ctx[k].setTransform(d, 0, 0, d, 0, 0) })
      draw()
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      if (!playing.current) return
      scene!.step(dt); draw()
    }
    const after = () => { if (still) { scene!.settle(); draw() } else resume() }
    api.current = {
      act: (side, k) => { if (scene) { scene.act(side, k); after() } },
      tap: (x, y) => { if (scene?.tap) { scene.tap(env.size.L + x, y); after() } },
    }
    size()
    const ro = new ResizeObserver(size); ro.observe(cs[0]); ro.observe(cs[1])
    const io = new IntersectionObserver(([en]) => {
      cancelAnimationFrame(raf)
      if (!en.isIntersecting) return
      if (!scene) { scene = kit.make(env); if (still) scene.settle(); draw() }      // built only when first needed
      if (!still) { last = performance.now(); raf = requestAnimationFrame(loop) }
    }, { rootMargin: '80px' })
    io.observe(root.current!)
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect() }
  }, [kit, n, playing, resume])

  return (
    <article ref={root} className="im-row" style={{ '--c': row.col, '--hn': H_NARROW + 'px' } as CSSProperties}>
      <div className="pl-col">
        <div className="pl-scene">
          <canvas ref={left} style={{ height: H }} aria-hidden="true" onClick={() => api.current.act(0, 0)} />
          <div className="pl-read">
            <span ref={(el) => { reads.current[0] = el }} />
            <button type="button" onClick={() => api.current.act(0, 0)}>{kit.left}</button>
          </div>
        </div>
        <div className="pl-def">
          <h3><span>{String(n).padStart(2, '0')}</span>{row.verb}</h3>
          <span className="pl-title">{row.field}</span>
          <p className="im-does">{row.does}</p>
          <span className="im-since">since {stats[row.key].since}, {stats[row.key].papers} papers</span>
        </div>
      </div>
      <div className="pl-col">
        <div className="pl-scene im-wide">
          <canvas ref={right} aria-hidden="true" style={kit.tap ? undefined : { cursor: 'default' }}
            onClick={(ev) => { const b = ev.currentTarget.getBoundingClientRect(); api.current.tap(ev.clientX - b.left, ev.clientY - b.top) }} />
          <div className="pl-read">
            <span ref={(el) => { reads.current[1] = el }} />
            <div className="im-acts">{kit.right.map((t, k) => (<button key={t} type="button" onClick={() => api.current.act(1, k)}>{t}</button>))}</div>
          </div>
        </div>
        <div className="pl-def">
          <h3>{row.impact}<em>{row.value}</em></h3>
          <div className="im-text">
            <div>
              <p>{row.promise}</p>
              <p><strong>Aim:</strong> {row.expected}</p>
            </div>
            <ol>{row.steps.map(([name, what]) => (<li key={name}><strong>{name}.</strong> {what}</li>))}</ol>
          </div>
          <div className="im-ground"><span>Grounded in</span>
            {row.grounded.map(([t, href]) => href ? <a key={t} href={href}>{t} →</a> : <i key={t}>{t}</i>)}
          </div>
        </div>
      </div>
    </article>
  )
}

export default function ImpactStage({ stats }: { stats: PillarStats }) {
  const playing = useRef(true)
  const [on, setOn] = useState(true), [still, setStill] = useState(false)
  const set = (p: boolean) => { playing.current = p; setOn(p) }
  const resume = useRef(() => set(true)).current
  useEffect(() => setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches), [])
  return (
    <div className="im">
      {ROWS.map((row, k) => (<Row key={row.key} row={row} n={k + 1} stats={stats} playing={playing} resume={resume} />))}
      {still ? null : <button type="button" className="pl-pause" onClick={() => set(!on)}>{on ? 'Pause' : 'Play'} the scenes</button>}
      <Continuity />
    </div>
  )
}
